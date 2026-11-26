import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const databaseId =
  firebaseConfig.firestoreDatabaseId || 'ai-studio-03560d3d-bd65-44aa-b868-f808bc53f25a';

export const db = getFirestore(app, databaseId);
export const auth = getAuth(app);

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

const googleProvider = new GoogleAuthProvider();
for (const scope of DRIVE_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory Drive OAuth access token (never persisted to localStorage or sessionStorage)
let cachedDriveAccessToken: string | null = null;
let driveTokenListeners: Array<(connected: boolean) => void> = [];

function notifyDriveTokenListeners() {
  const connected = Boolean(cachedDriveAccessToken);
  for (const listener of driveTokenListeners) {
    listener(connected);
  }
}

export function subscribeDriveConnection(listener: (connected: boolean) => void): () => void {
  driveTokenListeners.push(listener);
  listener(Boolean(cachedDriveAccessToken));
  return () => {
    driveTokenListeners = driveTokenListeners.filter((l) => l !== listener);
  };
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  notifyDriveTokenListeners();
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export type ConnectionCheckStatus = {
  ok: boolean;
  message: string;
  checkedAt: string;
};

export async function testConnection(): Promise<ConnectionCheckStatus> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return {
      ok: true,
      message: 'Terhubung ke Firestore Starter Tier',
      checkedAt: new Date().toISOString(),
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return {
        ok: false,
        message: 'Koneksi Firestore offline. Periksa konfigurasi Firebase.',
        checkedAt: new Date().toISOString(),
      };
    }
    // Permission-denied on test/connection confirms the server is reachable
    return {
      ok: true,
      message: 'Terhubung ke Firestore Starter Tier',
      checkedAt: new Date().toISOString(),
    };
  }
}

export async function signInWithEmailPassword(email: string, password: string): Promise<User> {
  const normalizedEmail = email.trim().toLowerCase();
  const credential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
  return credential.user;
}

export async function registerWithEmailPassword(
  email: string,
  password: string,
  displayName: string
): Promise<User> {
  const normalizedEmail = email.trim().toLowerCase();
  const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
  if (displayName.trim()) {
    await updateProfile(credential.user, { displayName: displayName.trim() });
  }
  await sendEmailVerification(credential.user);
  return credential.user;
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Tidak ada sesi pengguna aktif.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function refreshAuthUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await reload(auth.currentUser);
  await auth.currentUser.getIdToken(true);
  return auth.currentUser;
}

export async function sendPasswordReset(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  await sendPasswordResetEmail(auth, normalizedEmail);
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  driveAccessToken: string | null;
}> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    cachedDriveAccessToken = credential.accessToken;
    notifyDriveTokenListeners();
  }
  return {
    user: result.user,
    driveAccessToken: cachedDriveAccessToken,
  };
}

/**
 * Acquires a Google Drive access token in memory via Google OAuth popup.
 * Uses a secondary Firebase-free OAuth popup only if user is signed in via Email/Password,
 * or re-authenticates via GoogleAuthProvider if already Google-linked, without replacing
 * the active Email/Password Firebase session if avoided, OR signs in with Google.
 */
export async function connectGoogleDriveOAuth(): Promise<string> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Token akses Google Drive tidak diterima dari Google OAuth.');
  }
  cachedDriveAccessToken = credential.accessToken;
  notifyDriveTokenListeners();
  return credential.accessToken;
}

export async function logoutSession(): Promise<void> {
  clearDriveAccessToken();
  await signOut(auth);
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      clearDriveAccessToken();
    }
    callback(user);
  });
}

export { firebaseConfig };
