import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, token, setUnauthorizedHandler } from './api';
import { resetCache } from './lib/cache';

const AuthContext = createContext(null);

/** Who is logged in: { user, doctor?, shops? } — shops are the ones a shopkeeper works at. */
export function AuthProvider({ children }) {
  const [me, setMe] = useState(null);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    if (!token.get()) { setMe(null); setReady(true); return null; }
    try {
      const out = await api('/auth/me');
      if (out.user.role === 'SHOPKEEPER') out.shops = (await api('/shops', { query: { mine: true, isActive: true } })).items;
      setMe(out);
      return out;
    } catch {
      token.clear(); setMe(null); return null;
    } finally {
      setReady(true);
    }
  }, []);

  const logout = useCallback(() => { token.clear(); resetCache(); setMe(null); }, []);
  useEffect(() => { setUnauthorizedHandler(logout); load(); }, [load, logout]);

  const login = useCallback(async (t) => { token.set(t); resetCache(); return load(); }, [load]);
  const value = useMemo(() => ({ me, ready, login, logout, reload: load }), [me, ready, login, logout, load]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export function homeFor(me) {
  if (!me) return '/login';
  if (me.user.role === 'DOCTOR') return '/doctor/find';
  if (me.user.role === 'SHOPKEEPER') return '/shop/requests';
  return '/admin/users';
}

/** The shop a shopkeeper is working at right now (first one; switchable when they work at several). */
const SHOP_KEY = 'dosely.shop';
export function useCurrentShop() {
  const { me } = useAuth();
  const shops = (me && me.shops) || [];
  const [id, setId] = useState(() => Number(sessionStorage.getItem(SHOP_KEY)) || null);
  const shop = shops.find((s) => s.id === id) || shops[0] || null;
  const choose = (newId) => { sessionStorage.setItem(SHOP_KEY, String(newId)); setId(newId); };
  return { shop, shops, choose };
}
