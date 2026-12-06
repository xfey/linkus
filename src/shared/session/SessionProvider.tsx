import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { CreateSessionRequest, SessionDTO, UpdateProfileRequest, User } from '../../../shared/contracts';
import { api, ApiError, mutationKey } from '../api/client';
import type { ApiClient } from '../api/client';

type SessionStatus = 'loading' | 'ready' | 'anonymous' | 'unavailable';
interface SessionContextValue {
  user: User | null;
  status: SessionStatus;
  isChangingIdentity: boolean;
  error: Error | null;
  /** Changes after identity replacement; App composition clears transient UI. */
  revision: number;
  refresh: () => Promise<void>;
  onboard: (input: CreateSessionRequest) => Promise<void>;
  switchIdentity: (userId: string) => Promise<void>;
  updateProfile: (input: UpdateProfileRequest) => Promise<void>;
}
const SessionContext = createContext<SessionContextValue | null>(null);
const SYNC_KEY = 'linkus:identity-changed';

export function SessionProvider({ children, client = api }: { children: ReactNode; client?: ApiClient }) {
  const cache = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [error, setError] = useState<Error | null>(null);
  const [isChangingIdentity, setChanging] = useState(false);
  const [revision, setRevision] = useState(0);
  const current = useRef<User | null>(null);
  const epoch = useRef(0);
  const locked = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  const apply = useCallback(async (data: SessionDTO, requestEpoch: number, force = false) => {
    if (force || current.current?.id !== data.user?.id) {
      await cache.cancelQueries();
      if (!mounted.current || requestEpoch !== epoch.current) return;
      cache.clear();
      setRevision(v => v + 1);
    }
    current.current = data.user;
    setUser(data.user);
    setStatus(data.user ? 'ready' : 'anonymous');
    setError(null);
  }, [cache]);

  const refresh = useCallback(async () => {
    if (locked.current) return;
    const requestEpoch = ++epoch.current;
    controller.current?.abort();
    const pending = new AbortController();
    controller.current = pending;
    try {
      const data = await client.session.get({ signal: pending.signal });
      if (mounted.current && requestEpoch === epoch.current) await apply(data, requestEpoch);
    } catch (failure) {
      if (!mounted.current || requestEpoch !== epoch.current || pending.signal.aborted) return;
      setError(failure instanceof Error ? failure : new Error('暂时连不上'));
      if (!current.current) setStatus('unavailable');
    }
  }, [apply, client]);

  const change = useCallback(async (operation: (signal: AbortSignal) => Promise<SessionDTO>) => {
    if (locked.current) throw new ApiError('IDEMPOTENCY_CONFLICT', '正在切换，稍等一下', 409);
    locked.current = true;
    const requestEpoch = ++epoch.current;
    controller.current?.abort();
    const pending = new AbortController();
    controller.current = pending;
    setChanging(true);
    setError(null);
    await cache.cancelQueries();
    try {
      const data = await operation(pending.signal);
      if (!mounted.current) return;
      await apply(data, requestEpoch, true);
      // Contains no profile or credentials; refresh the HttpOnly cookie session in other tabs.
      try { localStorage.setItem(SYNC_KEY, mutationKey()); } catch { /* Private browsing still works in this tab. */ }
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure : new Error('暂时没能切换'));
      throw failure;
    } finally {
      locked.current = false;
      if (mounted.current) setChanging(false);
    }
  }, [apply, cache]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const onStorage = (event: StorageEvent) => { if (event.key === SYNC_KEY) void refresh(); };
    const onFocus = () => { void refresh(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      mounted.current = false;
      ++epoch.current;
      controller.current?.abort();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  return <SessionContext.Provider value={{ user, status, error, revision, isChangingIdentity, refresh,
    onboard: input => change(signal => client.session.create(input, { signal })),
    switchIdentity: userId => change(signal => client.session.switch(userId, { signal })),
    updateProfile: input => change(async signal => ({ user: await client.users.updateMe(input, { signal }) })),
  }}>{children}</SessionContext.Provider>;
}
export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside SessionProvider');
  return context;
}
