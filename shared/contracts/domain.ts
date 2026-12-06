/** Contract v1. Dates are UTC ISO 8601; the UI formats Asia/Shanghai. */
export type Id = string;
export type ISODateTime = string;
export type ImageUrl = string;
export const INTEREST_IDS = ['walk', 'photo', 'shops', 'books', 'coffee', 'nature', 'breeze', 'night'] as const;
export type InterestTag = (typeof INTEREST_IDS)[number];
export type TaskType = 'route' | 'landmark' | 'anywhere';

export interface User {
  id: Id;
  nickname: string;
  avatar: ImageUrl;
  interestTags: InterestTag[];
  joinedAt: ISODateTime;
}

/** WGS84 longitude/latitude, not a provider-specific coordinate system. */
export interface GeoPoint { lng: number; lat: number }
export interface TaskStep {
  id: Id;
  name: string;
  coordinate: GeoPoint;
  prompt: string;
  icebreakerPrompt: string;
}
interface TaskBase {
  id: Id;
  title: string;
  hook: string;
  tags: InterestTag[];
  district: string | null;
  durationMin: number;
  capacityRange: [min: number, max: number];
  coverImage: ImageUrl;
  suggestedStartLabel: string | null;
  icebreakerPrompt: string;
  submissionPrompt: string;
}
export type Task = TaskBase & (
  | { type: 'route'; steps: [TaskStep, TaskStep, ...TaskStep[]] }
  | { type: 'landmark'; steps: [TaskStep] }
  | { type: 'anywhere'; steps: [] }
);

export interface Room {
  id: Id;
  taskId: Id;
  /** Null only when the last present member has left and the room is closed. */
  hostUserId: Id | null;
  startTime: ISODateTime;
  /** Legacy storage value (1–6), retained for existing SQLite files; never limits joining. */
  capacity: number;
  meetupNote: string;
  status: 'recruiting' | 'active' | 'closed';
  /** Server lifecycle fields. Never display an end time or countdown. */
  firstCompletedAt: ISODateTime | null;
  autoCloseAt: ISODateTime | null;
}
export interface RoomMember {
  roomId: Id;
  userId: Id;
  role: 'host' | 'member';
  status: 'joined' | 'completed' | 'left' | 'removed';
  joinedAt: ISODateTime;
  /** Durable completion evidence, retained after leaving. */
  completedAt: ISODateTime | null;
}
interface FeedBase {
  id: Id;
  roomId: Id;
  userId: Id | null;
  content: string;
  images: ImageUrl[];
  stepIndex: number | null;
  createdAt: ISODateTime;
}
export type RoomFeedItem = FeedBase & (
  | { kind: 'system'; event: 'joined' | 'left' | 'removed' | 'host_changed' | 'closed' }
  | { kind: 'text'; userId: Id }
  | { kind: 'assistant'; userId: null }
  | { kind: 'checkin_card'; userId: Id; checkInId: Id }
  | { kind: 'complete_notice'; userId: Id; ticketRoomId: Id }
);
export interface CheckIn {
  id: Id;
  roomId: Id;
  userId: Id;
  /** Zero-based for route/landmark; null for anywhere. */
  stepIndex: number | null;
  images: ImageUrl[];
  note: string;
  createdAt: ISODateTime;
}
export interface CompletedMember {
  user: User;
  completedAt: ISODateTime;
}
export interface TimelineCheckIn extends CheckIn { user: User; step: TaskStep | null }
export type TicketTask = Pick<Task, 'id' | 'title' | 'type' | 'tags' | 'district' | 'coverImage'>;
/** One ticket per room; only people with completedAt contribute to this aggregate. */
export interface TicketCard {
  roomId: Id;
  task: TicketTask;
  /** First completed participant's photo, otherwise the curated task cover. */
  heroImage: ImageUrl;
  /** Empty until an optional external model supplies a subtitle. */
  aiMemoryTitle: string;
  memorySource: 'local' | 'ai';
  memoryStatus: 'ready' | 'pending';
  completedAt: ISODateTime;
  updatedAt: ISODateTime;
  completedMembers: CompletedMember[];
  timelineCheckIns: TimelineCheckIn[];
}
