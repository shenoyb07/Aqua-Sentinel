import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  serverTimestamp,
  collection,
  addDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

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

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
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
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied on nonexistent test/connection confirms live server reachability
    return true;
  }
}

export async function signInWithGooglePopup(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  const role =
    user.email === 'spanduniha@gmail.com'
      ? 'Administrator'
      : 'Water Management Officer';

  try {
    await setDoc(
      doc(db, 'users', user.uid),
      {
        uid: user.uid,
        email: user.email || '',
        displayName: (user.displayName || 'Utility Operator').slice(0, 100),
        role,
        department: 'Municipal Water Distribution',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: false },
    );
  } catch {
    // Profile may already exist; update allowed fields cleanly
    try {
      await setDoc(
        doc(db, 'users', user.uid),
        {
          displayName: (user.displayName || 'Utility Operator').slice(0, 100),
          department: 'Municipal Water Distribution',
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } catch (innerErr) {
      // Non-fatal if rules deny duplicate creation; keep auth session working
      console.warn('Profile sync notice:', innerErr instanceof Error ? innerErr.message : innerErr);
    }
  }
  return user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export async function syncAuditLogToFirestore(entry: {
  action: string;
  target: string;
  detail: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const path = 'auditLogs';
  try {
    await addDoc(collection(db, path), {
      action: entry.action.slice(0, 80),
      target: entry.target.slice(0, 120),
      detail: entry.detail.slice(0, 320),
      actorEmail: (user.email || '').slice(0, 160),
      ownerId: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncThresholdToFirestore(thresholds: {
  leakHighThreshold: number;
  leakCriticalThreshold: number;
  anomalyThreshold: number;
  minPressureBar: number;
  shortageDeficitPercent: number;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const path = `thresholds/${user.uid}`;
  try {
    await setDoc(doc(db, 'thresholds', user.uid), {
      ...thresholds,
      ownerId: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
