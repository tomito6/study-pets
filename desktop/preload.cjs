// O que a casca conta pra página: "você está rodando dentro do app de computador" — é o
// que `isNativeApp()` (src/infrastructure/platform.ts) lê, o mesmo papel que
// `window.Capacitor` faz no iPhone — e, quando a casca tem o cliente do Google, a porta
// do login com Google (ver google-signin.cjs). Nenhuma API do Node ou do Electron é
// exposta: a página continua sendo uma página, e o único canal com o processo principal
// é esse, com um nome só.

const { contextBridge, ipcRenderer } = require('electron');

// O processo principal acrescenta esta bandeira (`additionalArguments`) só quando achou o
// `desktop/google-oauth.json`. É o mesmo valor de GOOGLE_FLAG em google-signin.cjs — o
// preload roda em sandbox e não pode importar arquivo local.
const google = process.argv.includes('--study-pets-google');

contextBridge.exposeInMainWorld('studyPetsDesktop', {
  shell: 'desktop',
  platform: process.platform,
  google,
  /** Abre o login do Google no navegador do sistema e devolve o token, ou o motivo de não ter. */
  googleSignIn: (loginHint) =>
    google
      ? ipcRenderer.invoke('study-pets:google-sign-in', typeof loginHint === 'string' ? loginHint : undefined)
      : Promise.resolve({ ok: false, reason: 'failed' }),
});
