// O login com Google do app de computador.
//
// Dentro do app o popup do Firebase não funciona: a página mora em `app://study-pets`,
// que não é um domínio que o Firebase Auth aceite, e o Google recusa login dentro de
// navegador embutido. O caminho que o Google documenta pra app de computador ("OAuth 2.0
// for Mobile & Desktop Apps", fluxo de loopback com PKCE) é este:
//
//   1. a casca abre um servidor só em 127.0.0.1, numa porta livre;
//   2. abre o navegador do sistema na tela de login do Google, com o redirect apontando
//      pra esse servidor;
//   3. o Google devolve um `code` pro servidor; a casca o troca pelo `id_token`;
//   4. a página recebe o token e entra no Firebase com `signInWithCredential`.
//
// O cliente OAuth é do tipo "App para computador", criado no Google Cloud do MESMO projeto
// do Firebase — por isso o Firebase aceita o token dele sem configuração a mais. Ele mora
// em `desktop/google-oauth.json` (o arquivo que o Google Cloud baixa ao criar o cliente),
// fora do git. Sem o arquivo, a casca não oferece o Google e a tela de login fica como
// era: só e-mail e senha. Ver "App de computador (Windows)" no CLAUDE.md.
//
// Puro do lado do Electron (só `node:`), pra o Vitest da raiz cobrar sem instalar nada.

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const CONFIG_FILE = 'google-oauth.json';
/** Quem abriu o navegador e foi embora não deixa um servidor aberto pra sempre. */
const TIMEOUT_MS = 5 * 60 * 1000;
/** O que a casca passa pra página dizendo "aqui tem Google" (ver preload.cjs). */
const GOOGLE_FLAG = '--study-pets-google';

class GoogleSignInError extends Error {
  /** @param {'cancelled' | 'timeout' | 'failed'} reason */
  constructor(reason, detail) {
    super(`google sign-in ${reason}${detail ? `: ${detail}` : ''}`);
    this.name = 'GoogleSignInError';
    this.reason = reason;
  }
}

/**
 * O cliente OAuth do app, ou `null` se não há. Lê o JSON que o Google Cloud baixa
 * (`{ "installed": { client_id, client_secret, … } }`) — só o tipo "installed": um
 * cliente "web" não aceita redirect pro 127.0.0.1. As variáveis `SP_GOOGLE_CLIENT_ID` e
 * `SP_GOOGLE_CLIENT_SECRET` vencem o arquivo, e `SP_GOOGLE=off` desliga o Google mesmo
 * com o arquivo na pasta (é o que o teste da casca usa).
 *
 * O "segredo" de um cliente de app de computador não é segredo: ele vai dentro de todo
 * instalador, e o Google diz isso com todas as letras. Quem protege a conta é o PKCE e a
 * porta que só escuta 127.0.0.1. Fica fora do git só por higiene.
 */
function readGoogleClient(dir, env = {}) {
  if (env.SP_GOOGLE === 'off') return null;
  if (env.SP_GOOGLE_CLIENT_ID && env.SP_GOOGLE_CLIENT_SECRET) {
    return { clientId: env.SP_GOOGLE_CLIENT_ID, clientSecret: env.SP_GOOGLE_CLIENT_SECRET };
  }
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(path.join(dir, CONFIG_FILE), 'utf8'));
  } catch {
    return null;
  }
  const c = raw && typeof raw === 'object' ? raw.installed : null;
  if (!c || typeof c.client_id !== 'string' || typeof c.client_secret !== 'string') return null;
  if (!c.client_id || !c.client_secret) return null;
  return { clientId: c.client_id, clientSecret: c.client_secret };
}

const base64url = (buf) => buf.toString('base64url');

/** O par do PKCE (S256): o verificador fica aqui, só o desafio vai pro navegador. */
function pkcePair() {
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

/** O endereço da tela de login do Google, que o navegador do sistema abre. */
function authUrl({ endpoint = AUTH_ENDPOINT, clientId, redirectUri, state, challenge, loginHint }) {
  const url = new URL(endpoint);
  const params = {
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    // Quem tem duas contas do Google escolhe — senão entra calado na que estiver aberta.
    prompt: 'select_account',
  };
  if (loginHint) params.login_hint = loginHint;
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

/** A página que o navegador mostra no fim. Curta: quem está lendo quer voltar pro app. */
function resultPage(ok) {
  const [title, sub] = ok
    ? ['Pronto.', 'Pode voltar pro Study Pets.']
    : ['Não deu certo.', 'Volte pro Study Pets e tente de novo.'];
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Study Pets</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6efe3;color:#40382e;font:16px/1.5 system-ui,sans-serif}main{text-align:center;padding:32px}h1{font-size:22px;margin:0 0 4px}p{margin:0;color:#6e6455}</style></head><body><main><h1>${title}</h1><p>${sub}</p></main></body></html>`;
}

/**
 * Abre o servidor de volta em 127.0.0.1 (porta livre) e espera o Google redirecionar pra
 * ele. Resolve com `{ redirectUri, callback, close }`: `callback` resolve com o `code` e
 * um `reply(ok)` que responde ao navegador — a resposta espera a troca do code, então a
 * página diz a verdade. Pedido com `state` errado (uma aba velha, outro processo) é
 * recusado e a espera continua.
 */
function startLoopback(state, timeoutMs = TIMEOUT_MS) {
  return new Promise((resolveStart, rejectStart) => {
    let settle;
    const callback = new Promise((res, rej) => {
      settle = { res, rej };
    });
    // Ninguém fica pendurado numa rejeição que só acontece depois de um close().
    callback.catch(() => {});
    let done = false;
    const server = http.createServer((req, res) => {
      const send = (status, body) => {
        res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close', 'Cache-Control': 'no-store' });
        res.end(body);
      };
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (req.method !== 'GET' || url.pathname !== '/') {
        res.writeHead(404, { Connection: 'close' });
        res.end();
        return;
      }
      if (done || url.searchParams.get('state') !== state) {
        send(400, resultPage(false));
        return;
      }
      const code = url.searchParams.get('code');
      if (!code) {
        send(200, resultPage(false));
        finish(new GoogleSignInError(url.searchParams.get('error') === 'access_denied' ? 'cancelled' : 'failed'));
        return;
      }
      done = true;
      clearTimeout(timer);
      settle.res({
        code,
        reply(ok) {
          send(200, resultPage(ok));
          shutdown();
        },
      });
    });
    const shutdown = () => {
      server.close();
      server.closeAllConnections?.();
    };
    function finish(err) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      shutdown();
      settle.rej(err);
    }
    const timer = setTimeout(() => finish(new GoogleSignInError('timeout')), timeoutMs);
    server.on('error', (e) => {
      clearTimeout(timer);
      rejectStart(e);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolveStart({
        redirectUri: `http://127.0.0.1:${port}`,
        callback,
        close: () => finish(new GoogleSignInError('cancelled')),
      });
    });
  });
}

/** Troca o `code` pelo `id_token` (e o `access_token`), com o verificador do PKCE. */
async function exchangeCode({ endpoint = TOKEN_ENDPOINT, clientId, clientSecret, code, verifier, redirectUri, fetchImpl }) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    code_verifier: verifier,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  });
  let res;
  try {
    res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
  } catch (e) {
    throw new GoogleSignInError('failed', e && e.message);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.id_token !== 'string' || !data.id_token) {
    throw new GoogleSignInError('failed', data.error || `HTTP ${res.status}`);
  }
  return { idToken: data.id_token, accessToken: typeof data.access_token === 'string' ? data.access_token : null };
}

/**
 * O login inteiro, uma tentativa por vez: um segundo clique desiste do primeiro (que
 * responde `cancelled`) e abre o navegador de novo. Nunca rejeita — devolve
 * `{ ok: true, idToken, accessToken }` ou `{ ok: false, reason }`, que atravessa o IPC
 * sem virar uma mensagem de erro embrulhada pelo Electron.
 */
function createGoogleSignIn({
  client,
  openExternal,
  fetchImpl,
  authEndpoint = AUTH_ENDPOINT,
  tokenEndpoint = TOKEN_ENDPOINT,
  timeoutMs = TIMEOUT_MS,
}) {
  let current = null;
  return async function signIn({ loginHint } = {}) {
    if (current) current.close();
    const state = base64url(crypto.randomBytes(24));
    const { verifier, challenge } = pkcePair();
    let loop;
    try {
      loop = await startLoopback(state, timeoutMs);
    } catch {
      return { ok: false, reason: 'failed' };
    }
    current = loop;
    try {
      const hint = typeof loginHint === 'string' && loginHint.length <= 320 ? loginHint : undefined;
      await openExternal(
        authUrl({ endpoint: authEndpoint, clientId: client.clientId, redirectUri: loop.redirectUri, state, challenge, loginHint: hint }),
      );
      const cb = await loop.callback;
      try {
        const tokens = await exchangeCode({
          endpoint: tokenEndpoint,
          clientId: client.clientId,
          clientSecret: client.clientSecret,
          code: cb.code,
          verifier,
          redirectUri: loop.redirectUri,
          fetchImpl,
        });
        cb.reply(true);
        return { ok: true, ...tokens };
      } catch (e) {
        cb.reply(false);
        throw e;
      }
    } catch (e) {
      loop.close();
      return { ok: false, reason: e instanceof GoogleSignInError ? e.reason : 'failed' };
    } finally {
      if (current === loop) current = null;
    }
  };
}

module.exports = {
  AUTH_ENDPOINT,
  TOKEN_ENDPOINT,
  CONFIG_FILE,
  GOOGLE_FLAG,
  GoogleSignInError,
  readGoogleClient,
  pkcePair,
  authUrl,
  resultPage,
  startLoopback,
  exchangeCode,
  createGoogleSignIn,
};

// `node google-signin.cjs --check` (o `predist` do instalador): avisa, sem travar o build,
// quando o instalador vai sair sem o Google — o arquivo fica fora do git, e um build feito
// numa pasta nova sairia sem o botão, calado.
if (require.main === module && process.argv.includes('--check')) {
  if (readGoogleClient(__dirname)) {
    console.log('Login com Google: ok (desktop/google-oauth.json).');
  } else {
    console.warn(
      '\n⚠  Sem desktop/google-oauth.json: o app sai SEM o login com Google (só e-mail e senha).\n' +
        '   Ver "App de computador (Windows)" no CLAUDE.md.\n',
    );
  }
}
