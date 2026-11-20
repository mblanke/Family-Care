import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "../api/client";

export interface User { id: number; username: string; display_name: string;
  role: "admin" | "family" | "parent"; font_scale: "compact" | "normal" | "large"; person_id: number | null; }

interface AuthState { user: User | null; displayName: string; loading: boolean;
  login: (u: string, p: string) => Promise<void>; logout: () => Promise<void>; refresh: () => Promise<void>; }

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [displayName, setDisplayName] = useState("Home Board");
  const [loading, setLoading] = useState(true);

  async function refresh() {
    try {
      const me = await api.get<{ user: User; app_display_name: string }>("/api/auth/me");
      setUser(me.user); setDisplayName(me.app_display_name);
    } catch { setUser(null); } finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);

  // The SW keeps a NetworkFirst copy of GET /api/* responses (offline mode).
  // That cache is keyed by URL only, so on a shared tablet a role change could
  // serve one user's cached data to the next — drop it at every session edge.
  async function clearApiCache() {
    try { await caches.delete("api-cache"); } catch { /* no Cache Storage (http, old browser) */ }
  }

  async function login(username: string, password: string) {
    await api.post("/api/auth/login", { username, password });
    await clearApiCache();
    await refresh();
  }
  async function logout() {
    await api.post("/api/auth/logout");
    await clearApiCache();
    setUser(null);
  }

  return <Ctx.Provider value={{ user, displayName, loading, login, logout, refresh }}>{children}</Ctx.Provider>;
}
export function useAuth() {
  const c = useContext(Ctx); if (!c) throw new Error("useAuth outside provider"); return c;
}
