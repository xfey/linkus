import type { Task, TicketCard, User } from './domain';
import type { CatalogDTO, CreateTaskResultDTO, CheckInResultDTO, CompleteResultDTO, FeedDTO, HealthDTO, MemoryResultDTO, Page, RoomDetailDTO, RoomFeedItemDTO, RoomSummaryDTO, SessionDTO, TaskListDTO, TicketSummaryDTO, UploadedImageDTO, UserProfileDTO } from './dto';
import type { CheckInRequest, CompleteRoomRequest, CreateRoomRequest, CreateTaskRequest, CreateSessionRequest, SendMessageRequest, SwitchIdentityRequest, UpdateProfileRequest } from './requests';

export const CONTRACT_VERSION = 1;
export const ERROR_CODES = ['VALIDATION_ERROR', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'ROOM_FULL', 'ROOM_CLOSED', 'MEMBER_REMOVED', 'ALREADY_COMPLETED', 'EMPTY_COMPLETION', 'IDEMPOTENCY_CONFLICT', 'UPLOAD_TOO_LARGE', 'UNSUPPORTED_IMAGE', 'INTERNAL_ERROR', 'NOT_IMPLEMENTED'] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export interface ApiMeta { requestId: string }
export interface ApiSuccess<T> { data: T; meta: ApiMeta }
export interface ApiFailure { error: { code: ErrorCode; message: string; fieldErrors?: Record<string, string[]> }; meta: ApiMeta }
type Operation<Body, Response> = { body: Body; response: Response };
type Empty = Record<string, never>;
export interface ApiContract {
  health: Operation<never, HealthDTO>;
  catalog: Operation<never, CatalogDTO>;
  session: Operation<never, SessionDTO>;
  createSession: Operation<CreateSessionRequest, SessionDTO>;
  identities: Operation<never, { items: User[] }>;
  switchIdentity: Operation<SwitchIdentityRequest, SessionDTO>;
  updateProfile: Operation<UpdateProfileRequest, User>;
  profile: Operation<never, UserProfileDTO>;
  userTickets: Operation<never, Page<TicketSummaryDTO>>;
  tasks: Operation<never, TaskListDTO>;
  createTask: Operation<CreateTaskRequest, CreateTaskResultDTO>;
  task: Operation<never, Task>;
  taskRooms: Operation<never, Page<RoomSummaryDTO>>;
  taskTickets: Operation<never, Page<TicketSummaryDTO>>;
  createRoom: Operation<CreateRoomRequest, RoomDetailDTO>;
  myRooms: Operation<never, { items: RoomSummaryDTO[] }>;
  room: Operation<never, RoomDetailDTO>;
  joinRoom: Operation<Empty, RoomDetailDTO>;
  leaveRoom: Operation<Empty, RoomDetailDTO>;
  removeMember: Operation<never, RoomDetailDTO>;
  feed: Operation<never, FeedDTO>;
  sendMessage: Operation<SendMessageRequest, RoomFeedItemDTO>;
  checkIn: Operation<CheckInRequest, CheckInResultDTO>;
  complete: Operation<CompleteRoomRequest, CompleteResultDTO>;
  uploadImage: Operation<FormData, UploadedImageDTO>;
  ticket: Operation<never, TicketCard>;
  polishMemory: Operation<Empty, MemoryResultDTO>;
}
export type OperationName = keyof ApiContract;
export const endpoints = {
  health: { method: 'GET', path: '/health' },
  catalog: { method: 'GET', path: '/catalog' },
  session: { method: 'GET', path: '/session' },
  createSession: { method: 'POST', path: '/session' },
  identities: { method: 'GET', path: '/demo-identities' },
  switchIdentity: { method: 'PUT', path: '/session/identity' },
  updateProfile: { method: 'PATCH', path: '/me' },
  profile: { method: 'GET', path: '/users/:userId' },
  userTickets: { method: 'GET', path: '/users/:userId/tickets' },
  tasks: { method: 'GET', path: '/tasks' },
  createTask: { method: 'POST', path: '/tasks' },
  task: { method: 'GET', path: '/tasks/:taskId' },
  taskRooms: { method: 'GET', path: '/tasks/:taskId/rooms' },
  taskTickets: { method: 'GET', path: '/tasks/:taskId/tickets' },
  createRoom: { method: 'POST', path: '/rooms' },
  myRooms: { method: 'GET', path: '/me/rooms' },
  room: { method: 'GET', path: '/rooms/:roomId' },
  joinRoom: { method: 'POST', path: '/rooms/:roomId/join' },
  leaveRoom: { method: 'POST', path: '/rooms/:roomId/leave' },
  removeMember: { method: 'DELETE', path: '/rooms/:roomId/members/:userId' },
  feed: { method: 'GET', path: '/rooms/:roomId/feed' },
  sendMessage: { method: 'POST', path: '/rooms/:roomId/messages' },
  checkIn: { method: 'POST', path: '/rooms/:roomId/check-ins' },
  complete: { method: 'POST', path: '/rooms/:roomId/complete' },
  uploadImage: { method: 'POST', path: '/uploads/images' },
  ticket: { method: 'GET', path: '/tickets/:roomId' },
  polishMemory: { method: 'POST', path: '/tickets/:roomId/memory' },
} as const satisfies Record<OperationName, { method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string }>;

/** Same route source is used by the HTTP client and Track A's Express router. */
export function endpointPath(name: OperationName, params: Record<string, string> = {}): string {
  return endpoints[name].path.replace(/:([A-Za-z]+)/g, (_, key: string) => {
    const value = params[key];
    if (!value) throw new Error(`Missing route parameter: ${key}`);
    return encodeURIComponent(value);
  });
}
