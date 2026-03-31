import { createContext, useState, useEffect, useCallback } from "react";
import { login as apiLogin, getMe } from "../api/auth";
import useTheme from "./ThemeContext";

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const { setTheme } = useTheme();

  // On mount, check if we have a stored token and fetch user
  useEffect(() => {
    const token = localStorage.getItem("access_token");
    if (token) {
      getMe()
        .then(({ data }) => {
          if (data && !data.is_system_owner && data.is_active_member === false) {
            // Deactivated while session exists — force logout (system owners exempt)
            localStorage.removeItem("access_token");
            localStorage.removeItem("refresh_token");
            setUser(null);
          } else {
            setUser(data);
          }
        })
        .catch(() => {
          localStorage.removeItem("access_token");
          localStorage.removeItem("refresh_token");
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = useCallback(async (identifier, password) => {
    const { data } = await apiLogin(identifier, password);
    localStorage.setItem("access_token", data.access);
    localStorage.setItem("refresh_token", data.refresh);
    // Sync theme from backend preference
    const me = await getMe();
    setUser(me.data);
    if (me.data?.theme) {
      setTheme(me.data.theme);
    }
    return me.data;
  }, [setTheme]);

  const logout = useCallback(() => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const me = await getMe();
      if (me.data && !me.data.is_system_owner && me.data.is_active_member === false) {
        localStorage.removeItem("access_token");
        localStorage.removeItem("refresh_token");
        setUser(null);
        return;
      }
      setUser(me.data);
    } catch {
      // token expired or invalid
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}
