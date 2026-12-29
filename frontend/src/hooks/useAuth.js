import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { authApi, SESSION_EXPIRED, TOKEN_KEY, USER_KEY } from "../lib/api";

const AuthContext = createContext(null);

function storedUser() {
  try {
    if (!localStorage.getItem(TOKEN_KEY)) return null;
    return JSON.parse(localStorage.getItem(USER_KEY) || "null");
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(storedUser);
  // A returning reader sees the app at once; their token is checked behind it.
  const [ready, setReady] = useState(() => Boolean(storedUser()) || !localStorage.getItem(TOKEN_KEY));

  const clear = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setUser(null);
  }, []);

  const open = useCallback((session) => {
    localStorage.setItem(TOKEN_KEY, session.access_token);
    localStorage.setItem(USER_KEY, JSON.stringify(session.user));
    setUser(session.user);
    return session.user;
  }, []);

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    authApi
      .me()
      .then((current) => {
        setUser(current);
        localStorage.setItem(USER_KEY, JSON.stringify(current));
      })
      // Only a rejected token ends the session (see below), not an outage.
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    const expired = () => {
      if (!localStorage.getItem(TOKEN_KEY)) return;
      clear();
      toast.info("Your session has ended. Sign in again to continue.");
    };
    window.addEventListener(SESSION_EXPIRED, expired);
    return () => window.removeEventListener(SESSION_EXPIRED, expired);
  }, [clear]);

  const login = useCallback((form) => authApi.login(form).then(open), [open]);
  const signup = useCallback((form) => authApi.signup(form).then(open), [open]);
  const guest = useCallback(() => authApi.guest().then(open), [open]);
  const logout = useCallback(() => {
    sessionStorage.clear(); // unsent drafts
    clear();
  }, [clear]);

  const value = useMemo(
    () => ({ user, ready, login, signup, guest, logout }),
    [user, ready, login, signup, guest, logout]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
