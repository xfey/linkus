import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { FeedDTO, RoomDetailDTO, RoomFeedItemDTO } from '../../../shared/contracts';
import { api, ApiError, mutationKey } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/query';
import { useSession } from '../../shared/session/SessionProvider';

export function feedGrouping(item: RoomFeedItemDTO, previous?: RoomFeedItemDTO) {
  const separated = !previous || Date.parse(item.createdAt) - Date.parse(previous.createdAt) >= 5 * 60_000;
  return { showTime: separated, grouped: !separated && item.kind === 'text' && previous?.kind === 'text' && item.userId === previous.userId };
}

export function useForeground() {
  const read = () => document.visibilityState === 'visible' && navigator.onLine;
  const [foreground, setForeground] = useState(read);
  useEffect(() => {
    const update = () => setForeground(read());
    document.addEventListener('visibilitychange', update);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return foreground;
}

export function useRoom(roomId: string) {
  const { user, status, isChangingIdentity } = useSession();
  const foreground = useForeground();
  const query = useQuery({
    queryKey: queryKeys.room(user?.id ?? null, roomId),
    queryFn: ({ signal }) => api.rooms.get(roomId, { signal }),
    enabled: Boolean(roomId) && status === 'ready' && !isChangingIdentity,
    refetchInterval: foreground ? 15_000 : false,
  });
  useSessionRecovery(query.error);
  return query;
}

export function mergeFeed(previous: readonly RoomFeedItemDTO[], incoming: readonly RoomFeedItemDTO[]) {
  return [...new Map([...previous, ...incoming].map(item => [item.id, item])).values()]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function useRoomFeed(roomId: string, room: RoomDetailDTO | undefined) {
  const cache = useQueryClient();
  const { user, status, isChangingIdentity } = useSession();
  const scope = user?.id ?? null;
  const foreground = useForeground();
  const key = queryKeys.feed(scope, roomId);
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }): Promise<FeedDTO> => {
      let after = cache.getQueryData<FeedDTO>(key)?.nextAfter ?? null;
      const incoming: RoomFeedItemDTO[] = [];
      let more = true;
      while (more) {
        const page = await api.rooms.feed(roomId, { after: after ?? undefined, limit: 50 }, { signal });
        incoming.push(...page.items);
        more = page.hasMore && page.nextAfter !== after && page.nextAfter !== null;
        after = page.nextAfter;
      }
      // A send can finish while polling is in flight; merge with the latest cache.
      const previous = cache.getQueryData<FeedDTO>(key);
      if (previous && incoming.some(item => item.kind !== 'text')) {
        void cache.invalidateQueries({ queryKey: queryKeys.room(scope, roomId) });
        void cache.invalidateQueries({ queryKey: queryKeys.myRooms(scope) });
      }
      return { items: mergeFeed(previous?.items ?? [], incoming), nextAfter: after, hasMore: false };
    },
    enabled: Boolean(room) && status === 'ready' && !isChangingIdentity && foreground,
    staleTime: 0,
    refetchInterval: foreground && room?.room.status !== 'closed' ? 3_000 : false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  });
  useSessionRecovery(query.error);
  return query;
}

export function useSessionRecovery(error: unknown) {
  const { refresh } = useSession();
  useEffect(() => { if (error instanceof ApiError && error.status === 401) void refresh(); }, [error, refresh]);
}

export function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'NOT_IMPLEMENTED') return '小队暂时连不上，过会儿再来吧';
    if (error.code === 'MEMBER_REMOVED') return '你已离开这个小队，可以去发现页看看';
    if (error.code === 'ROOM_CLOSED') return '房间已归档，留下的记录还在';
    return Object.values(error.fieldErrors ?? {}).flat()[0] ?? error.message;
  }
  return error instanceof Error ? error.message : '暂时没能保存，再试一次吧';
}

/** One write at a time; retain the same key for a manual retry of unchanged input. */
export function useRoomAction(roomId: string) {
  const cache = useQueryClient();
  const session = useSession();
  const scope = session.user?.id ?? null;
  const alive = useRef(true);
  const pending = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const attempts = useRef(new Map<string, string>());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; controller.current?.abort(); };
  }, []);
  const run = async <T,>(name: string, payload: unknown, operation: (options: { signal: AbortSignal; idempotencyKey: string }) => Promise<T>, success: (data: T, scope: string | null) => void) => {
    if (pending.current || session.isChangingIdentity) return;
    pending.current = true;
    setBusy(name);
    setError(null);
    const signature = JSON.stringify([name, payload]);
    const key = attempts.current.get(signature) ?? mutationKey();
    attempts.current.set(signature, key);
    const abort = new AbortController();
    controller.current = abort;
    try {
      const result = await operation({ signal: abort.signal, idempotencyKey: key });
      if (!alive.current) return;
      attempts.current.delete(signature);
      success(result, scope);
    } catch (failure) {
      if (!alive.current || abort.signal.aborted) return;
      setError(errorMessage(failure));
      if (failure instanceof ApiError && failure.status === 401) void session.refresh();
      if (failure instanceof ApiError && [403, 409].includes(failure.status)) {
        void cache.invalidateQueries({ queryKey: queryKeys.room(scope, roomId) });
        void cache.invalidateQueries({ queryKey: queryKeys.myRooms(scope) });
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(null);
    }
  };
  const clearError = useCallback(() => setError(null), []);
  return { run, busy, error, clearError };
}
