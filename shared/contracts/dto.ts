import type { CheckIn, Id, ImageUrl, InterestTag, ISODateTime, Room, RoomFeedItem, RoomMember, Task, TaskType, TicketCard, User } from './domain';

export interface PageQuery { cursor?: string; limit?: number }
export interface Page<T> { items: T[]; nextCursor: string | null; total: number }
export interface TaskFilters {
  types?: TaskType[];
  participation?: 'solo' | 'group';
  duration?: 'under45' | 'under60' | 'over60';
  recruitingOnly?: boolean;
  tags?: InterestTag[];
}
export type TaskListQuery = TaskFilters & PageQuery;
export interface CatalogDTO {
  interests: { id: InterestTag; label: string; subtitle: string; icon: 'Footprints' | 'Camera' | 'Store' | 'BookOpen' | 'Coffee' | 'Leaf' | 'Wind' | 'Moon' }[];
  avatars: { id: Id; label: string; url: ImageUrl }[];
}
export interface HealthDTO { status: 'ok'; phase: 'foundation' | 'demo' }
export interface SessionDTO { user: User | null }
export interface BadgeProgressDTO {
  id: string;
  name: string;
  /** Bundled transparent icon filename; rendered as an alpha mask. */
  icon: string;
  condition: string;
  /** Zero means locked; the early-explorer badge has a single tier. */
  tier: 0 | 1 | 2 | 3;
  current: number;
  targets: number[] | null;
}
export interface UserProfileDTO { user: User; joinedDays: number; ticketCount: number; badges?: BadgeProgressDTO[] }
export interface MemberDTO { member: RoomMember; user: User }
export type RoomFeedItemDTO = Exclude<RoomFeedItem, { kind: 'assistant' }> & { user: User | null }
  | Extract<RoomFeedItem, { kind: 'assistant' }> & { user: null };
export type TicketSummaryDTO = Omit<TicketCard, 'timelineCheckIns'>;
export interface RoomSummaryDTO {
  room: Room;
  task: Pick<Task, 'id' | 'title' | 'type' | 'coverImage' | 'district'>;
  /** Present members only: joined/completed, never left/removed. */
  members: MemberDTO[];
  memberCount: number;
  seatsLeft: number;
  myMembership: RoomMember | null;
  latestFeedItem: RoomFeedItemDTO | null;
}
export interface TaskActivityDTO {
  recruitingRoomCount: number;
  /** Stable featured room: earliest startTime, then room id. */
  nextRoom: Pick<RoomSummaryDTO, 'room' | 'members' | 'seatsLeft'> | null;
  footprintCount: number;
  latestCompletion: { user: User; completedAt: ISODateTime; ticketRoomId: Id } | null;
}
export interface TaskDiscoveryDTO { task: Task; activity: TaskActivityDTO }
export interface TaskListDTO extends Page<TaskDiscoveryDTO> {
  facets: { types: Record<TaskType, number>; tags: Record<InterestTag, number> };
}
export interface RoomDetailDTO {
  room: Room;
  task: Task;
  members: MemberDTO[];
  myMembership: RoomMember | null;
  myCheckIns: CheckIn[];
  ticketRoomId: Id | null;
  permissions: {
    canJoin: boolean;
    canChat: boolean;
    canCheckIn: boolean;
    canComplete: boolean;
    canLeave: boolean;
    removableUserIds: Id[];
  };
}
export interface FeedQuery { after?: string; limit?: number }
/** Initial: latest limit items, ascending. Subsequent: strictly after cursor. */
export interface FeedDTO { items: RoomFeedItemDTO[]; nextAfter: string | null; hasMore: boolean }
export interface CheckInResultDTO { checkIn: CheckIn; feedItem: RoomFeedItemDTO }
export interface CreateTaskResultDTO { task: Task; room: Room }
export interface CompleteResultDTO { ticket: TicketCard; member: RoomMember; feedItem: RoomFeedItemDTO }
export interface UploadedImageDTO { url: ImageUrl; width: number; height: number; mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; sizeBytes: number }
export interface MemoryResultDTO { ticketRoomId: Id; aiMemoryTitle: string; source: 'local' | 'ai'; status: 'ready' | 'pending' }
