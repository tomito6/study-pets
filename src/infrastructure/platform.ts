// Em que casca o app está rodando: o site (navegador ou PWA), o app nativo de iPhone
// (Capacitor — ver capacitor.config.ts e "App nativo (iPhone)" no CLAUDE.md) ou o app de
// computador (Electron — ver desktop/ e "App de computador (Windows)").
//
// As duas cascas se anunciam ANTES de a página carregar — a ponte nativa do Capacitor
// injeta `window.Capacitor`, e o preload do Electron expõe `window.studyPetsDesktop` —,
// então a pergunta é síncrona e vale desde a primeira linha do boot. Lê os globais em vez
// de importar `@capacitor/core` de propósito: no site os objetos simplesmente não existem,
// e nenhum byte de casca entra no bundle da Vercel só pra responder "não".

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
}

/** O que a casca de computador devolve do login com Google (ver desktop/google-signin.cjs). */
export type DesktopGoogleResult =
  | { ok: true; idToken: string; accessToken: string | null }
  | { ok: false; reason: string };

interface DesktopGlobal {
  shell?: string;
  google?: boolean;
  googleSignIn?: (loginHint?: string) => Promise<DesktopGoogleResult>;
}

/** O app está rodando dentro do app de computador (a janela do Electron)? */
export function isDesktopApp(): boolean {
  const desk = (globalThis as { studyPetsDesktop?: DesktopGlobal }).studyPetsDesktop;
  return desk?.shell === 'desktop';
}

/**
 * A porta do login com Google do app de computador, ou `null`. Ela só existe quando a
 * casca achou o cliente OAuth dela (`desktop/google-oauth.json`): o login abre no
 * navegador do sistema e o token volta pela casca.
 */
export function desktopGoogleSignIn(): ((loginHint?: string) => Promise<DesktopGoogleResult>) | null {
  if (!isDesktopApp()) return null;
  const desk = (globalThis as { studyPetsDesktop?: DesktopGlobal }).studyPetsDesktop;
  return desk?.google === true && typeof desk.googleSignIn === 'function' ? desk.googleSignIn : null;
}

/**
 * Dá pra entrar com Google aqui? No site, sempre (popup). No app de computador, quando a
 * casca trouxe o cliente do Google. No iPhone, ainda não — lá é plugin nativo, e a App
 * Store pede "Entrar com a Apple" junto.
 */
export function googleSignInAvailable(): boolean {
  return !isNativeApp() || desktopGoogleSignIn() !== null;
}

/**
 * O app está rodando dentro de um app instalado (iPhone ou computador), e não num
 * navegador? É a pergunta que separa as cascas do site: nelas o login por popup não
 * existe e um link pra fora sai da janela.
 */
export function isNativeApp(): boolean {
  if (isDesktopApp()) return true;
  const cap = (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;
  try {
    return cap?.isNativePlatform?.() === true;
  } catch {
    return false;
  }
}

/**
 * O app está rodando no SITE DE TESTE — a prévia que a Vercel publica pra cada PR, em
 * modo memória (`vite build --mode previa`, ver `.env.previa`)? Não é o `dev:teste` nem
 * o e2e: esses continuam com uma conta nova por aba e sem etiqueta na tela.
 */
export function isTestSite(): boolean {
  return import.meta.env.VITE_TEST_SITE === '1';
}
