import { endpointPath, endpoints, ERROR_CODES } from '../../../shared/contracts/api';
import type { ApiContract, ApiFailure, ApiSuccess, ErrorCode, OperationName } from '../../../shared/contracts/api';
import type { FeedQuery, PageQuery, TaskListQuery } from '../../../shared/contracts/dto';
import type { CheckInRequest, CompleteRoomRequest, CreateRoomRequest, CreateTaskRequest, CreateSessionRequest, SendMessageRequest, UpdateProfileRequest } from '../../../shared/contracts/requests';

export class ApiError extends Error {
  constructor(
    public readonly code: ErrorCode | 'NETWORK_ERROR' | 'TIMEOUT' | 'INVALID_RESPONSE',
    message: string,
    public readonly status = 0,
    public readonly requestId?: string,
    public readonly fieldErrors?: Record<string, string[]>,
  ) { super(message); this.name = 'ApiError'; }
}
export interface RequestOptions {
  signal?: AbortSignal;
  /** Reuse for a user-initiated retry of the same write. Never retry writes blindly. */
  idempotencyKey?: string;
}
export interface ClientOptions { baseUrl?: string; fetcher?: typeof fetch; timeoutMs?: number }
export function serializeQuery(query: object = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || (Array.isArray(value) && !value.length)) continue;
    params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  return params.size ? `?${params.toString()}` : '';
}

export function createApiClient({ baseUrl = '/api', fetcher = fetch, timeoutMs = 12_000 }: ClientOptions = {}) {
  async function request<K extends OperationName>(name: K, args: {
    params?: Record<string, string>;
    query?: object;
    body?: ApiContract[K]['body'];
    options?: RequestOptions;
  } = {}): Promise<ApiContract[K]['response']> {
    const controller = new AbortController();
    const external = args.options?.signal;
    const abort = () => controller.abort(external?.reason);
    if (external?.aborted) abort();
    else external?.addEventListener('abort', abort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, name === 'uploadImage' ? 30_000 : timeoutMs);
    const { method } = endpoints[name];
    const isForm = args.body instanceof FormData;
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (args.body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') headers['Idempotency-Key'] = args.options?.idempotencyKey ?? mutationKey();
    try {
      const response = await fetcher(`${baseUrl}${endpointPath(name, args.params)}${serializeQuery(args.query)}`, {
        method, headers, credentials: 'same-origin', signal: controller.signal,
        body: args.body === undefined ? undefined : isForm ? args.body as FormData : JSON.stringify(args.body),
      });
      let payload: ApiSuccess<ApiContract[K]['response']> | ApiFailure;
      try { payload = await response.json(); }
      catch { throw new ApiError('INVALID_RESPONSE', '暂时没能读到结果，再试一次吧', response.status); }
      if (!payload || typeof payload !== 'object') throw new ApiError('INVALID_RESPONSE', '暂时没能读到结果', response.status);
      if (!response.ok) {
        if ('error' in payload && payload.error && ERROR_CODES.includes(payload.error.code) && typeof payload.error.message === 'string' && typeof payload.meta?.requestId === 'string') {
          throw new ApiError(payload.error.code, payload.error.message, response.status, payload.meta?.requestId, payload.error.fieldErrors);
        }
        throw new ApiError('INVALID_RESPONSE', '暂时没能读到结果', response.status);
      }
      if (!('data' in payload) || typeof payload.meta?.requestId !== 'string') throw new ApiError('INVALID_RESPONSE', '暂时没能读到结果', response.status);
      return payload.data;
    } catch (error) {
      if (external?.aborted) throw new DOMException('Request aborted', 'AbortError');
      if (timedOut) throw new ApiError('TIMEOUT', '网络有点慢，再试一次吧');
      if (error instanceof ApiError) throw error;
      throw new ApiError('NETWORK_ERROR', '暂时连不上，稍后再试吧');
    } finally {
      clearTimeout(timer);
      external?.removeEventListener('abort', abort);
    }
  }
  return {
    health: (options?: RequestOptions) => request('health', { options }),
    catalog: (options?: RequestOptions) => request('catalog', { options }),
    session: {
      get: (options?: RequestOptions) => request('session', { options }),
      create: (body: CreateSessionRequest, options?: RequestOptions) => request('createSession', { body, options }),
      identities: (options?: RequestOptions) => request('identities', { options }),
      switch: (userId: string, options?: RequestOptions) => request('switchIdentity', { body: { userId }, options }),
    },
    users: {
      updateMe: (body: UpdateProfileRequest, options?: RequestOptions) => request('updateProfile', { body, options }),
      get: (userId: string, options?: RequestOptions) => request('profile', { params: { userId }, options }),
      tickets: (userId: string, query?: PageQuery, options?: RequestOptions) => request('userTickets', { params: { userId }, query, options }),
    },
    tasks: {
      create: (body: CreateTaskRequest, options?: RequestOptions) => request('createTask', { body, options }),
      list: (query?: TaskListQuery, options?: RequestOptions) => request('tasks', { query, options }),
      get: (taskId: string, options?: RequestOptions) => request('task', { params: { taskId }, options }),
      rooms: (taskId: string, query?: PageQuery, options?: RequestOptions) => request('taskRooms', { params: { taskId }, query, options }),
      tickets: (taskId: string, query?: PageQuery, options?: RequestOptions) => request('taskTickets', { params: { taskId }, query, options }),
    },
    rooms: {
      create: (body: CreateRoomRequest, options?: RequestOptions) => request('createRoom', { body, options }),
      mine: (options?: RequestOptions) => request('myRooms', { options }),
      get: (roomId: string, options?: RequestOptions) => request('room', { params: { roomId }, options }),
      join: (roomId: string, options?: RequestOptions) => request('joinRoom', { params: { roomId }, body: {}, options }),
      leave: (roomId: string, options?: RequestOptions) => request('leaveRoom', { params: { roomId }, body: {}, options }),
      removeMember: (roomId: string, userId: string, options?: RequestOptions) => request('removeMember', { params: { roomId, userId }, options }),
      feed: (roomId: string, query?: FeedQuery, options?: RequestOptions) => request('feed', { params: { roomId }, query, options }),
      sendMessage: (roomId: string, body: SendMessageRequest, options?: RequestOptions) => request('sendMessage', { params: { roomId }, body, options }),
      checkIn: (roomId: string, body: CheckInRequest, options?: RequestOptions) => request('checkIn', { params: { roomId }, body, options }),
      complete: (roomId: string, body: CompleteRoomRequest = {}, options?: RequestOptions) => request('complete', { params: { roomId }, body, options }),
    },
    images: {
      upload: (file: File, options?: RequestOptions) => {
        const form = new FormData();
        form.set('image', file);
        return request('uploadImage', { body: form, options });
      },
    },
    tickets: {
      get: (roomId: string, options?: RequestOptions) => request('ticket', { params: { roomId }, options }),
      polishMemory: (roomId: string, options?: RequestOptions) => request('polishMemory', { params: { roomId }, body: {}, options }),
    },
  };
}
/** crypto.randomUUID is unavailable on some WeChat/LAN HTTP origins. */
export function mutationKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, '0')).join('');
}
export type ApiClient = ReturnType<typeof createApiClient>;
export const api = createApiClient();
