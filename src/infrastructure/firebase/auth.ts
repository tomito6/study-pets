// Auth via Google e via e-mail/senha, por cima do Firebase Auth.

import type { FirebaseApp } from 'firebase/app';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { AuthError, authErrorReasonFromCode } from '../../domain/auth';
import { desktopGoogleSignIn, isNativeApp } from '../platform';
import { DeleteAccountError, type AuthPort, type AuthUser } from '../ports';

const providerOf = (u: User): NonNullable<AuthUser['provider']> =>
  u.providerData[0]?.providerId === 'password' ? 'password' : 'google';

const toAuthUser = (u: User): AuthUser => ({
  uid: u.uid,
  displayName: u.displayName,
  email: u.email,
  provider: providerOf(u),
});

const toAuthError = (e: unknown): AuthError =>
  new AuthError(authErrorReasonFromCode((e as { code?: string } | null)?.code), e);

export function createFirebaseAuth(app: FirebaseApp): AuthPort {
  // No app nativo (Capacitor) o `getAuth` de sempre não serve: ele prepara o login por
  // popup/redirect, que carrega um iframe do Google — e dentro do WebView do iOS, servido
  // de `capacitor://localhost`, esse iframe nunca responde e o auth fica pendurado sem
  // erro nenhum (nem a tela de login aparece). `initializeAuth` só com a persistência em
  // IndexedDB não monta nada disso. No site nada muda.
  const native = isNativeApp();
  const auth = native ? initializeAuth(app, { persistence: indexedDBLocalPersistence }) : getAuth(app);
  const provider = new GoogleAuthProvider();
  // No app de computador o Google entra pelo navegador do sistema: a casca devolve o token
  // e o Firebase recebe por `signInWithCredential` — sem popup, sem iframe. No iPhone ainda
  // não existe (`null`).
  const desktopGoogle = desktopGoogleSignIn();
  const googleFromDesktop = async (loginHint?: string) => {
    if (!desktopGoogle) throw new Error('Login com Google ainda não existe neste app');
    const r = await desktopGoogle(loginHint);
    if (!r.ok) throw new Error(`Login com Google no app: ${r.reason}`);
    return GoogleAuthProvider.credential(r.idToken, r.accessToken);
  };

  return {
    onAuthStateChanged(cb) {
      return onAuthStateChanged(auth, (u) => cb(u ? toAuthUser(u) : null));
    },

    currentUser() {
      return auth.currentUser ? toAuthUser(auth.currentUser) : null;
    },

    async signIn() {
      // Popup não existe dentro do app. No computador o Google vem pela casca; no iPhone
      // ainda não (vai ser plugin nativo) — lá a tela de login nem mostra o botão, e a
      // recusa de `googleFromDesktop` é só o cinto.
      if (native) {
        await signInWithCredential(auth, await googleFromDesktop());
        return;
      }
      await signInWithPopup(auth, provider);
    },

    async signUpWithEmail(email, password) {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        // Barato e não bloqueia nada — ver decisão em IDEIAS.md/plan.
        try {
          await sendEmailVerification(cred.user);
        } catch (e) {
          console.error('sendEmailVerification failed:', e);
        }
      } catch (e) {
        throw toAuthError(e);
      }
    },

    async signInWithEmail(email, password) {
      try {
        await signInWithEmailAndPassword(auth, email, password);
      } catch (e) {
        throw toAuthError(e);
      }
    },

    async sendPasswordReset(email) {
      try {
        await sendPasswordResetEmail(auth, email);
      } catch (e) {
        throw toAuthError(e);
      }
    },

    async signOut() {
      await signOut(auth);
    },

    async deleteCurrentUser(opts) {
      const user = auth.currentUser;
      if (!user) throw new DeleteAccountError('delete', new Error('no user signed in'));
      try {
        await deleteUser(user);
      } catch (e) {
        const code = (e as { code?: string } | null)?.code;
        // Firebase exige login recente pra apagar conta — reautentica e tenta de novo.
        if (code === 'auth/requires-recent-login') {
          opts?.onReauthRequired?.();
          try {
            if (providerOf(user) === 'password' && opts?.password && user.email) {
              const credential = EmailAuthProvider.credential(user.email, opts.password);
              await reauthenticateWithCredential(user, credential);
            } else if (native) {
              // Mesmo caminho do `signIn`, já com a conta certa sugerida no navegador.
              await reauthenticateWithCredential(user, await googleFromDesktop(user.email ?? undefined));
            } else {
              await reauthenticateWithPopup(user, provider);
            }
            await deleteUser(user);
          } catch (e2) {
            throw new DeleteAccountError('reauth', e2);
          }
        } else {
          throw new DeleteAccountError('delete', e);
        }
      }
    },
  };
}
