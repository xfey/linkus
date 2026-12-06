import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/query';
import { useSession } from '../../shared/session/SessionProvider';

export function useCatalog() {
  return useQuery({ queryKey: queryKeys.catalog, queryFn: ({ signal }) => api.catalog({ signal }), staleTime: 300_000 });
}

export function useRefreshSessionOnError(error: unknown) {
  const { refresh } = useSession();
  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) void refresh();
  }, [error, refresh]);
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'ROOM_FULL': return '刚刚满员了，换一间试试';
      case 'ROOM_CLOSED': return '这间已经结束了，换一间试试';
      case 'MEMBER_REMOVED': return '暂时不能加入这间，换个小队吧';
      case 'UNAUTHENTICATED': return '先选个昵称，再来碰头吧';
      case 'NOT_FOUND': return '暂时找不到了，回去看看别的小事吧';
      case 'VALIDATION_ERROR': return Object.values(error.fieldErrors ?? {}).flat()[0] ?? '再检查一下填写的内容吧';
      case 'NETWORK_ERROR': return '暂时连不上，稍后再试吧';
      case 'TIMEOUT': return '网络有点慢，再试一次吧';
      case 'INTERNAL_ERROR': return '这次没能完成，再试一次吧';
    }
  }
  return '暂时没能载入，再试一次吧';
}

export function relativeCompletion(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes}分钟前`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}小时前`;
  return `${Math.floor(minutes / 1440)}天前`;
}

/** datetime-local is always a Shanghai wall clock, including on overseas devices. */
export function nextShanghaiStart(now = Date.now()): string {
  const nextHalfHour = Math.ceil((now + 30 * 60_000) / (30 * 60_000)) * 30 * 60_000;
  return new Date(nextHalfHour + 8 * 60 * 60_000).toISOString().slice(0, 16);
}
