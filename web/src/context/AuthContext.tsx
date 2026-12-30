import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  api,
  ApiError,
  setUnauthorizedHandler,
  type AppUser,
} from "../lib/api";
import { signInWithPasskey } from "../lib/passkeys";

interface AuthState {
  user: AppUser | null;
  loading: boolean;
  loginNonce: number;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<AppUser>;
  loginWithPasskey: (email?: string) => Promise<AppUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [loginNonce, setLoginNonce] = useState(0);

  async function refresh() {
    try {
      const { user } = await api.me();
      setUser(user);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        queryClient.clear();
        setUser(null);
      } else {
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      queryClient.clear();
      setUser(null);
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient]);

  async function login(email: string, password: string) {
    const { user } = await api.login(email, password);
    queryClient.clear();
    setUser(user);
    setLoginNonce((n) => n + 1);
    return user;
  }

  async function loginWithPasskey(email?: string) {
    const user = await signInWithPasskey(email);
    queryClient.clear();
    setUser(user);
    setLoginNonce((n) => n + 1);
    return user;
  }

  async function logout() {
    try {
      await api.logout();
    } finally {
      queryClient.clear();
      setUser(null);
    }
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, loginNonce, refresh, login, loginWithPasskey, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
