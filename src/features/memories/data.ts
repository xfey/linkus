import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import type { TicketCard, TimelineCheckIn } from '../../../shared/contracts';
import { api } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/query';
import { useSession } from '../../shared/session/SessionProvider';
import { formatDate } from '../../shared/utils/format';

/** Completion navigation can carry the result of api.rooms.complete without another wait. */
export interface TicketLocationState { ticket?: TicketCard }

function newestTicket(first?: TicketCard, second?: TicketCard) {
  if (!first) return second;
  if (!second) return first;
  return Date.parse(second.updatedAt) > Date.parse(first.updatedAt) ? second : first;
}

export function useTicket(roomId: string) {
  const { user, status, isChangingIdentity } = useSession();
  const { state } = useLocation();
  const cache = useQueryClient();
  const key = queryKeys.ticket(user?.id ?? null, roomId);
  const candidate = (state as TicketLocationState | null)?.ticket;
  const initialTicket = candidate?.roomId === roomId && Array.isArray(candidate.timelineCheckIns) ? candidate : undefined;
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const fresh = await api.tickets.get(roomId, { signal });
      return newestTicket(fresh, newestTicket(cache.getQueryData<TicketCard>(key), initialTicket))!;
    },
    initialData: initialTicket,
    initialDataUpdatedAt: 0,
    enabled: Boolean(roomId) && status !== 'loading' && !isChangingIdentity,
    refetchOnMount: 'always',
    // Local memory is already usable. Only pending polish needs a quiet, foreground refresh.
    refetchInterval: query => newestTicket(query.state.data, initialTicket)?.memoryStatus === 'pending' && !query.state.error ? 3_000 : false,
    refetchIntervalInBackground: false,
  });
  return { ...query, data: newestTicket(query.data, initialTicket) };
}

export function useCatalog(enabled = true) {
  return useQuery({ queryKey: queryKeys.catalog, queryFn: ({ signal }) => api.catalog({ signal }), enabled });
}

export function useProfile(profileId: string, enabled = true) {
  const { user, isChangingIdentity } = useSession();
  return useQuery({
    queryKey: queryKeys.profile(user?.id ?? null, profileId),
    queryFn: ({ signal }) => api.users.get(profileId, { signal }),
    enabled: enabled && Boolean(profileId) && !isChangingIdentity,
  });
}

export function useUserTickets(profileId: string) {
  const { user, isChangingIdentity } = useSession();
  return useInfiniteQuery({
    queryKey: queryKeys.userTickets(user?.id ?? null, profileId),
    queryFn: ({ pageParam, signal }) => api.users.tickets(profileId, { cursor: pageParam, limit: 12 }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.nextCursor ?? undefined,
    enabled: Boolean(profileId) && !isChangingIdentity,
  });
}

const clock = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const formatClock = (iso: string) => clock.format(new Date(iso));
export function joinedDays(joinedAt: string) {
  const shanghaiDay = (date: number) => Math.floor((date + 8 * 3_600_000) / 86_400_000);
  return Math.max(1, shanghaiDay(Date.now()) - shanghaiDay(Date.parse(joinedAt)) + 1);
}

export function timelineGroups(ticket: TicketCard) {
  const completedIds = new Set(ticket.completedMembers.filter(member => member.completedAt).map(member => member.user.id));
  const items = ticket.timelineCheckIns.filter(item => completedIds.has(item.userId)).sort((a, b) =>
    Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
  const groups: { key: string; time: string; date: string; station: string | null; items: TimelineCheckIn[] }[] = [];
  for (const item of items) {
    const date = formatDate(item.createdAt);
    const time = formatClock(item.createdAt);
    const station = ticket.task.type === 'route' && item.stepIndex !== null && item.step
      ? `站 ${item.stepIndex + 1} ${item.step.name}` : null;
    const key = `${date}-${time}-${station ?? ''}`;
    const previous = groups.at(-1);
    if (previous?.key === key) previous.items.push(item);
    else groups.push({ key, date, time, station, items: [item] });
  }
  return groups;
}
