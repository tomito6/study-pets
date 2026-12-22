// O login com Google do app de computador (`desktop/google-signin.cjs`): o servidor de
// volta em 127.0.0.1, o PKCE, a troca do code e o que o navegador mostra no fim. Aqui o
// "navegador" é um fetch pro endereço de volta e o "Google" é um fetch de mentira — o
// que só o Google de verdade prova (o cliente OAuth aceitar o redirect, o Firebase
// aceitar o token) está listado no PR e em "App de computador (Windows)" no CLAUDE.md.

import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

type Result = { ok: true; idToken: string; accessToken: string | null } | { ok: false; reason: string };
interface GoogleSignInModule {
  CONFIG_FILE: string;
  GOOGLE_FLAG: string;
  readGoogleClient(dir: string, env?: Record<string, string>): { clientId: string; clientSecret: string } | null;
  pkcePair(): { verifier: string; challenge: string };
  authUrl(o: Record<string, string | undefined>): string;
  createGoogleSignIn(o: {
    client: { clientId: string; clientSecret: string };
    openExternal: (url: string) => Promise<void> | void;
    fetchImpl: (url: string, init: { method: string; body: string }) => Promise<Response>;
    authEndpoint?: string;
    tokenEndpoint?: string;
    timeoutMs?: number;
  }): (o?: { loginHint?: string }) => Promise<Result>;
}

const g = createRequire(import.meta.url)('../desktop/google-signin.cjs') as GoogleSignInModule;

const CLIENT = { clientId: 'cliente-123.apps.googleusercontent.com', clientSecret: 'nao-e-segredo' };
const TOKEN_URL = 'https://oauth2.example/token';

const pastas: string[] = [];
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});

describe('o cliente OAuth do app', () => {
  const pastaCom = (conteudo: unknown): string => {
    const dir = mkdtempSync(join(tmpdir(), 'sp-google-'));
    pastas.push(dir);
    writeFileSync(join(dir, g.CONFIG_FILE), JSON.stringify(conteudo));
    return dir;
  };

  it('lê o JSON que o Google Cloud baixa pra um cliente "App para computador"', () => {
    const dir = pastaCom({ installed: { client_id: 'id-1', client_secret: 'sec-1', redirect_uris: ['http://localhost'] } });
    expect(g.readGoogleClient(dir)).toEqual({ clientId: 'id-1', clientSecret: 'sec-1' });
  });

  it('sem o arquivo, ou com um cliente de outro tipo, não há Google', () => {
    const vazia = mkdtempSync(join(tmpdir(), 'sp-google-'));
    pastas.push(vazia);
    expect(g.readGoogleClient(vazia)).toBeNull();
    // Um cliente "web" não aceita voltar pro 127.0.0.1 — melhor não oferecer o botão.
    expect(g.readGoogleClient(pastaCom({ web: { client_id: 'id', client_secret: 'sec' } }))).toBeNull();
    expect(g.readGoogleClient(pastaCom({ installed: { client_id: '', client_secret: 'sec' } }))).toBeNull();
    expect(g.readGoogleClient(pastaCom('isto não é um cliente'))).toBeNull();
  });

  it('as variáveis vencem o arquivo, e só valem as duas juntas', () => {
    const dir = pastaCom({ installed: { client_id: 'do-arquivo', client_secret: 'sec' } });
    expect(g.readGoogleClient(dir, { SP_GOOGLE_CLIENT_ID: 'da-env', SP_GOOGLE_CLIENT_SECRET: 's' })).toEqual({
      clientId: 'da-env',
      clientSecret: 's',
    });
    expect(g.readGoogleClient(dir, { SP_GOOGLE_CLIENT_ID: 'só-o-id' })?.clientId).toBe('do-arquivo');
    // O teste da casca desliga o Google mesmo numa máquina que tem o arquivo.
    expect(g.readGoogleClient(dir, { SP_GOOGLE: 'off' })).toBeNull();
  });
});

describe('o pedido que vai pro Google', () => {
  it('o PKCE é S256: o desafio é o sha256 do verificador, em base64url', () => {
    const { verifier, challenge } = g.pkcePair();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(g.pkcePair().verifier).not.toBe(verifier);
  });

  it('pede código, só openid/email/perfil, deixa escolher a conta, e sugere a conta quando há', () => {
    const url = new URL(
      g.authUrl({ clientId: 'id', redirectUri: 'http://127.0.0.1:5000', state: 'st', challenge: 'ch', loginHint: 'eu@x.com' }),
    );
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'id',
      redirect_uri: 'http://127.0.0.1:5000',
      response_type: 'code',
      scope: 'openid email profile',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
      state: 'st',
      prompt: 'select_account',
      login_hint: 'eu@x.com',
    });
    expect(new URL(g.authUrl({ clientId: 'id', redirectUri: 'r', state: 's', challenge: 'c' })).searchParams.has('login_hint')).toBe(
      false,
    );
  });
});

describe('o login inteiro', () => {
  /**
   * Monta um login com um "Google" de mentira. `browser` recebe o endereço que a casca
   * abriria no navegador do sistema e faz o papel de quem está lá.
   */
  function montar(opts: {
    browser: (url: URL) => Promise<void>;
    token?: (body: URLSearchParams) => Response;
    timeoutMs?: number;
  }) {
    const trocas: URLSearchParams[] = [];
    const abertos: URL[] = [];
    const signIn = g.createGoogleSignIn({
      client: CLIENT,
      tokenEndpoint: TOKEN_URL,
      timeoutMs: opts.timeoutMs,
      openExternal: (u) => {
        const url = new URL(u);
        abertos.push(url);
        // Como o navegador de verdade: abre e segue a vida, sem a casca esperar por ele.
        void opts.browser(url);
      },
      fetchImpl: async (url, init) => {
        expect(url).toBe(TOKEN_URL);
        expect(init.method).toBe('POST');
        const body = new URLSearchParams(init.body);
        trocas.push(body);
        return (opts.token ?? (() => Response.json({ id_token: 'id-tok', access_token: 'acc-tok' })))(body);
      },
    });
    return { signIn, trocas, abertos };
  }

  /** O Google devolvendo pro endereço de volta, como o navegador faria. */
  const voltar = async (url: URL, params: Record<string, string>): Promise<{ status: number; html: string }> => {
    const destino = new URL(url.searchParams.get('redirect_uri')!);
    for (const [k, v] of Object.entries(params)) destino.searchParams.set(k, v);
    const res = await fetch(destino);
    return { status: res.status, html: await res.text() };
  };

  it('o navegador volta com o código, a casca troca pelo token e a página diz "Pronto"', async () => {
    let pagina: { status: number; html: string } | null = null;
    const { signIn, trocas, abertos } = montar({
      browser: async (url) => {
        pagina = await voltar(url, { code: 'codigo-1', state: url.searchParams.get('state')!, scope: 'openid' });
      },
    });

    const r = await signIn({ loginHint: 'eu@x.com' });
    expect(r).toEqual({ ok: true, idToken: 'id-tok', accessToken: 'acc-tok' });

    // O servidor de volta só escuta a própria máquina.
    const redirect = new URL(abertos[0]!.searchParams.get('redirect_uri')!);
    expect(redirect.hostname).toBe('127.0.0.1');
    expect(abertos[0]!.searchParams.get('login_hint')).toBe('eu@x.com');

    // A troca leva o verificador cujo sha256 é o desafio que foi pro navegador.
    const troca = trocas[0]!;
    expect(Object.fromEntries(troca)).toMatchObject({
      client_id: CLIENT.clientId,
      client_secret: CLIENT.clientSecret,
      code: 'codigo-1',
      grant_type: 'authorization_code',
      redirect_uri: redirect.origin,
    });
    expect(createHash('sha256').update(troca.get('code_verifier')!).digest('base64url')).toBe(
      abertos[0]!.searchParams.get('code_challenge'),
    );

    await expect.poll(() => pagina?.status).toBe(200);
    expect(pagina!.html).toContain('Pronto.');

    // Acabou: a porta fecha.
    await expect(fetch(redirect)).rejects.toThrow();
  });

  it('uma volta com o state errado é recusada e a espera continua', async () => {
    const recusas: number[] = [];
    const { signIn } = montar({
      browser: async (url) => {
        recusas.push((await voltar(url, { code: 'de-outro', state: 'state-de-outra-aba' })).status);
        await voltar(url, { code: 'o-certo', state: url.searchParams.get('state')! });
      },
    });
    const r = await signIn();
    expect(recusas).toEqual([400]);
    expect(r.ok).toBe(true);
  });

  it('quem cancela no Google volta pro app sem login, e o navegador não diz "Pronto"', async () => {
    let html = '';
    const { signIn, trocas } = montar({
      browser: async (url) => {
        html = (await voltar(url, { error: 'access_denied', state: url.searchParams.get('state')! })).html;
      },
    });
    expect(await signIn()).toEqual({ ok: false, reason: 'cancelled' });
    expect(trocas).toEqual([]);
    await expect.poll(() => html).toContain('Não deu certo.');
  });

  it('se o Google recusa o código, a página diz que não deu, e nada de token', async () => {
    let html = '';
    const { signIn } = montar({
      browser: async (url) => {
        html = (await voltar(url, { code: 'velho', state: url.searchParams.get('state')! })).html;
      },
      token: () => Response.json({ error: 'invalid_grant' }, { status: 400 }),
    });
    expect(await signIn()).toEqual({ ok: false, reason: 'failed' });
    await expect.poll(() => html).toContain('Não deu certo.');
  });

  it('quem abriu o navegador e foi embora não deixa a porta aberta', async () => {
    let redirect: URL | null = null;
    const { signIn } = montar({
      browser: async (url) => {
        redirect = new URL(url.searchParams.get('redirect_uri')!);
      },
      timeoutMs: 150,
    });
    expect(await signIn()).toEqual({ ok: false, reason: 'timeout' });
    await expect(fetch(redirect!)).rejects.toThrow();
  });

  it('um segundo clique desiste do primeiro e abre o navegador de novo', async () => {
    const urls: URL[] = [];
    const { signIn, abertos } = montar({
      browser: async (url) => {
        urls.push(url);
      },
    });
    const primeiro = signIn();
    await expect.poll(() => urls.length).toBe(1);
    const segundo = signIn();
    expect(await primeiro).toEqual({ ok: false, reason: 'cancelled' });
    await expect.poll(() => urls.length).toBe(2);
    // A aba velha volta tarde: a porta dela já fechou.
    await expect(voltar(urls[0]!, { code: 'x', state: urls[0]!.searchParams.get('state')! })).rejects.toThrow();
    await voltar(urls[1]!, { code: 'novo', state: urls[1]!.searchParams.get('state')! });
    expect((await segundo).ok).toBe(true);
    expect(abertos[0]!.searchParams.get('state')).not.toBe(abertos[1]!.searchParams.get('state'));
  });

  it('um navegador que não abre vira um "não deu", não uma porta pendurada', async () => {
    const signIn = g.createGoogleSignIn({
      client: CLIENT,
      openExternal: () => {
        throw new Error('sem navegador');
      },
      fetchImpl: async () => Response.json({}),
    });
    expect(await signIn()).toEqual({ ok: false, reason: 'failed' });
  });

  it('a bandeira que a casca passa pra página é a que o preload procura', async () => {
    const { readFileSync } = await import('node:fs');
    const preload = readFileSync(new URL('../desktop/preload.cjs', import.meta.url), 'utf8');
    expect(preload).toContain(`process.argv.includes('${g.GOOGLE_FLAG}')`);
  });
});
