import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { Salesman, User } from '../types';
import { useData } from '../hooks/useData';
import { KEYS, getSessionRaw } from '../lib/storage';
import { login as loginSvc, logout as logoutSvc, canUser, type Perm } from '../services/core';

interface AuthCtx {
  user: User | null;
  salesmanId: string | null;
  login: typeof loginSvc;
  logout: typeof logoutSvc;
  can: (...perms: Perm[]) => boolean;
}

const Ctx = createContext<AuthCtx>({
  user: null,
  salesmanId: null,
  login: loginSvc,
  logout: logoutSvc,
  can: () => false,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const users = useData<User>(KEYS.users);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const session = getSessionRaw();
  const sessionUserId = session?.userId;

  const user = useMemo(() => (sessionUserId ? users.find((u) => u.id === sessionUserId && u.active) ?? null : null), [sessionUserId, users]);
  const salesmanId = useMemo(() => (user ? salesmen.find((s) => s.userId === user.id)?.id ?? null : null), [user, salesmen]);

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      salesmanId,
      login: loginSvc,
      logout: logoutSvc,
      can: (...perms: Perm[]) => canUser(user, ...perms),
    }),
    [user, salesmanId],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  return useContext(Ctx);
}
