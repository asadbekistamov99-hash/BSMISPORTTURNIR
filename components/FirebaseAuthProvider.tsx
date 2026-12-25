'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  getUserProfileDoc,
  logOutFirebase,
  signInWithGoogle,
  testConnection,
  upsertUserProfileDoc,
  type FirestoreUserProfile,
  type ProfileUpdateOverrides,
} from '@/lib/firebase-client';

export type SyncedProfileResult = {
  profile: {
    id: string;
    firstName: string;
    lastName: string;
    faculty: string;
    course: number | null;
  } | null;
  registrations: any[];
};

type FirebaseAuthContextValue = {
  firebaseUser: User | null;
  firestoreProfile: FirestoreUserProfile | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string;
  clearAuthError: () => void;
  signInWithGoogleAccount: () => Promise<SyncedProfileResult | null>;
  signOutGoogleAccount: () => Promise<void>;
  syncProfileToFirestore: (fields: ProfileUpdateOverrides) => Promise<FirestoreUserProfile | null>;
  refreshFirestoreProfile: () => Promise<FirestoreUserProfile | null>;
};

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | null>(null);

async function bridgeGoogleSession(
  user: User,
  extra?: { firstName?: string; lastName?: string; faculty?: string; course?: number | null },
): Promise<SyncedProfileResult> {
  const idToken = await user.getIdToken();
  const res = await fetch('/api/auth/google', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({
      idToken,
      ...(extra ?? {}),
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || 'Google sessiyasini tasdiqlab bo‘lmadi');
  }
  const data = await res.json();
  return {
    profile: data.profile ?? null,
    registrations: Array.isArray(data.registrations) ? data.registrations : [],
  };
}

export function FirebaseAuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firestoreProfile, setFirestoreProfile] = useState<FirestoreUserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const syncedUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    testConnection();

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        syncedUidRef.current = null;
        setFirestoreProfile(null);
        return;
      }

      if (syncedUidRef.current !== user.uid) {
        syncedUidRef.current = user.uid;
        try {
          let existingDoc = await getUserProfileDoc(user.uid);
          if (!existingDoc) {
            existingDoc = await upsertUserProfileDoc(user);
          }
          setFirestoreProfile(existingDoc);
          await bridgeGoogleSession(user, existingDoc ?? undefined);
        } catch {
          // Keep Firebase Auth state active even if Firestore read/sync fails transiently
        }
      }
    });

    return unsubscribe;
  }, []);

  const signInWithGoogleAccount = useCallback(async (): Promise<SyncedProfileResult | null> => {
    setAuthBusy(true);
    setAuthError('');
    try {
      const user = await signInWithGoogle();
      setFirebaseUser(user);
      syncedUidRef.current = user.uid;

      let existingDoc: FirestoreUserProfile | null = null;
      try {
        existingDoc = await getUserProfileDoc(user.uid);
      } catch {
        existingDoc = null;
      }

      let savedDoc: FirestoreUserProfile | null = existingDoc;
      if (!existingDoc) {
        try {
          savedDoc = await upsertUserProfileDoc(user);
        } catch {
          savedDoc = null;
        }
      }
      if (savedDoc) {
        setFirestoreProfile(savedDoc);
      }

      const bridged = await bridgeGoogleSession(user, savedDoc ?? undefined);
      return bridged;
    } catch (error: any) {
      const code = error?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Google kirish oynasi yopildi');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Brauzer qalqib chiquvchi oynani blokladi. Iltimos, popup oynaga ruxsat bering.');
      } else {
        setAuthError(error?.message || 'Google orqali kirishda xatolik yuz berdi');
      }
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signOutGoogleAccount = useCallback(async () => {
    setAuthBusy(true);
    setAuthError('');
    try {
      await logOutFirebase();
      await fetch('/api/profile', {
        method: 'DELETE',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      }).catch(() => {});
      syncedUidRef.current = null;
      setFirebaseUser(null);
      setFirestoreProfile(null);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const syncProfileToFirestore = useCallback(
    async (fields: ProfileUpdateOverrides): Promise<FirestoreUserProfile | null> => {
      const current = auth.currentUser;
      if (!current) return null;
      try {
        const updated = await upsertUserProfileDoc(current, fields);
        setFirestoreProfile(updated);
        return updated;
      } catch {
        return null;
      }
    },
    [],
  );

  const refreshFirestoreProfile = useCallback(async (): Promise<FirestoreUserProfile | null> => {
    const current = auth.currentUser;
    if (!current) return null;
    try {
      const docData = await getUserProfileDoc(current.uid);
      if (docData) setFirestoreProfile(docData);
      return docData;
    } catch {
      return null;
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(''), []);

  return (
    <FirebaseAuthContext.Provider
      value={{
        firebaseUser,
        firestoreProfile,
        authReady,
        authBusy,
        authError,
        clearAuthError,
        signInWithGoogleAccount,
        signOutGoogleAccount,
        syncProfileToFirestore,
        refreshFirestoreProfile,
      }}
    >
      {children}
    </FirebaseAuthContext.Provider>
  );
}

export function useFirebaseAuth(): FirebaseAuthContextValue {
  const ctx = useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseAuthProvider');
  }
  return ctx;
}
