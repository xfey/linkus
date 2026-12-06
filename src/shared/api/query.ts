import { QueryClient } from '@tanstack/react-query';
import type { TaskListQuery } from '../../../shared/contracts';
import { ApiError } from './client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      retry: (count, error) => count < 1 && error instanceof ApiError && (error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT'),
    },
    mutations: { retry: false },
  },
});
/** All identity-sensitive caches share this prefix, including public aggregates. */
export const queryKeys = {
  scope: (userId: string | null) => ['identity', userId] as const,
  catalog: ['catalog'] as const,
  tasks: (userId: string | null, filters: TaskListQuery = {}) => ['identity', userId, 'tasks', filters] as const,
  task: (userId: string | null, taskId: string) => ['identity', userId, 'task', taskId] as const,
  taskRooms: (userId: string | null, taskId: string) => ['identity', userId, 'task-rooms', taskId] as const,
  taskTickets: (userId: string | null, taskId: string) => ['identity', userId, 'task-tickets', taskId] as const,
  myRooms: (userId: string | null) => ['identity', userId, 'my-rooms'] as const,
  room: (userId: string | null, roomId: string) => ['identity', userId, 'room', roomId] as const,
  feed: (userId: string | null, roomId: string) => ['identity', userId, 'feed', roomId] as const,
  ticket: (userId: string | null, roomId: string) => ['identity', userId, 'ticket', roomId] as const,
  profile: (userId: string | null, profileId: string) => ['identity', userId, 'profile', profileId] as const,
  userTickets: (userId: string | null, profileId: string) => ['identity', userId, 'user-tickets', profileId] as const,
};
