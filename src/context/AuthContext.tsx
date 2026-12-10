import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import type { AuthUser, UserRole } from '../types/domain';
import { api, setAuthToken } from '../services/api';
import {
  auth,
  signInWithGooglePopup,
  signOutFirebase,
  testFirestoreConnection,
} from '../lib/firebase';

interface AuthContextValue {
  user: AuthUser | null;
  authReady: boolean;
  isAdmin: boolean;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (payload: {
    email: string;
    password: string;
    displayName: string;
    department: string;
  }) => Promise<void>;
  claimLocalAdmin: (payload: {
    email: string;
    displayName: string;
    password: string;
  }) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  enterDemo: (role?: UserRole) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const enterDemo = useCallback(async (role: UserRole = 'Administrator') => {
    const res = await api.enterDemoSession(role);
    setAuthToken(res.token);
    setUser(res.user);
  }, []);

  useEffect(() => {
    testFirestoreConnection();

    // Support ?autostart=1 for immediate control centre evaluation
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      enterDemo('Administrator')
        .catch(() => {})
        .finally(() => setAuthReady(true));
      return;
    }

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && fbUser.email) {
        try {
          const res = await api.exchangeFirebaseProfile({
            uid: fbUser.uid,
            email: fbUser.email,
            displayName: fbUser.displayName || 'Utility Operator',
          });
          setAuthToken(res.token);
          setUser(res.user);
        } catch {
          // Keep local login intact if exchange fails
        }
      }
      setAuthReady(true);
    });

    return () => unsub();
  }, [enterDemo]);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    const res = await api.login({ email, password });
    setAuthToken(res.token);
    setUser(res.user);
  }, []);

  const registerWithEmail = useCallback(
    async (payload: {
      email: string;
      password: string;
      displayName: string;
      department: string;
    }) => {
      const res = await api.register(payload);
      setAuthToken(res.token);
      setUser(res.user);
    },
    [],
  );

  const claimLocalAdmin = useCallback(
    async (payload: { email: string; displayName: string; password: string }) => {
      const res = await api.claimLocalAdmin(payload);
      setAuthToken(res.token);
      setUser(res.user);
    },
    [],
  );

  const loginWithGoogle = useCallback(async () => {
    const fbUser = await signInWithGooglePopup();
    if (!fbUser.email) throw new Error('Google account did not return an email address.');
    const res = await api.exchangeFirebaseProfile({
      uid: fbUser.uid,
      email: fbUser.email,
      displayName: fbUser.displayName || 'Utility Operator',
    });
    setAuthToken(res.token);
    setUser(res.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Ignore if session already expired
    }
    try {
      await signOutFirebase();
    } catch {
      // Ignore if not signed into Firebase
    }
    setAuthToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        isAdmin: user?.role === 'Administrator',
        loginWithEmail,
        registerWithEmail,
        claimLocalAdmin,
        loginWithGoogle,
        enterDemo,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
