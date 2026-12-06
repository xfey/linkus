import type { CatalogDTO, Page, TaskStep, TicketCard, TicketSummaryDTO, User } from '../../../../shared/contracts';

export const catalog: CatalogDTO = {
  interests: [
    { id: 'walk', label: '压马路', subtitle: '城市漫步', icon: 'Footprints' },
    { id: 'photo', label: '随手拍', subtitle: '街头摄影', icon: 'Camera' },
    { id: 'books', label: '翻翻书', subtitle: '独立书屋', icon: 'BookOpen' },
  ],
  avatars: [
    { id: 'a', label: '头像一', url: '/seed/memories-smoke/avatar-a.svg' },
    { id: 'b', label: '头像二', url: '/seed/memories-smoke/avatar-b.svg' },
    { id: 'c', label: '头像三', url: '/seed/memories-smoke/avatar-c.svg' },
  ],
};
export const me: User = { id: 'aman', nickname: '阿满', avatar: catalog.avatars[0]!.url, interestTags: ['walk', 'photo'], joinedAt: '2026-11-25T16:00:00Z' };
export const friend: User = { ...me, id: 'chen', nickname: '小陈', avatar: catalog.avatars[1]!.url, interestTags: ['photo', 'books'] };
// In this room but has never submitted: must not appear on the ticket or timeline.
export const newcomer: User = { ...me, id: 'he', nickname: '小禾', avatar: catalog.avatars[2]!.url, joinedAt: '2026-12-06T00:00:00Z' };
const bridge: TaskStep = { id: 'bridge', name: '外白渡桥北口', coordinate: { lng: 121.49, lat: 31.24 }, prompt: '拍下江面', icebreakerPrompt: '今天的心情像什么天气？' };
const post: TaskStep = { ...bridge, id: 'post', name: '邮政博物馆对面河岸' };
export const photo = '/seed/memories-smoke/river.webp';
export const secondPhoto = '/seed/memories-smoke/bridge.webp';
export const ticket: TicketCard = {
  roomId: 'river-room',
  task: { id: 'river-task', title: '苏州河傍晚追落日 3 站', type: 'route', tags: ['walk', 'photo'], district: '虹口 · 北苏州路', coverImage: photo },
  heroImage: photo,
  aiMemoryTitle: '晚霞落在外白渡桥的第七分钟', memorySource: 'local', memoryStatus: 'pending',
  completedAt: '2026-12-06T10:20:00Z', updatedAt: '2026-12-06T10:20:00Z',
  completedMembers: [{ user: me, completedAt: '2026-12-06T10:20:00Z' }, { user: friend, completedAt: '2026-12-06T10:21:00Z' }],
  // Deliberately unordered: the detail page must use createdAt/id, not API array order.
  timelineCheckIns: [
    { id: 'c', roomId: 'river-room', userId: friend.id, user: friend, stepIndex: 1, step: post, images: [photo, secondPhoto], note: '老房子在水里像一幅油画', createdAt: '2026-12-06T10:18:00Z' },
    { id: 'b', roomId: 'river-room', userId: me.id, user: me, stepIndex: 0, step: bridge, images: [secondPhoto], note: '吹到江风的一瞬间松弛下来了', createdAt: '2026-12-06T09:42:30Z' },
    { id: 'a', roomId: 'river-room', userId: friend.id, user: friend, stepIndex: 0, step: bridge, images: [photo], note: '今天的晚霞像橘子汽水', createdAt: '2026-12-06T09:42:00Z' },
  ],
};
export const readyTicket: TicketCard = { ...ticket, memoryStatus: 'ready', memorySource: 'ai', aiMemoryTitle: '把晚霞和江风，一起收进口袋', updatedAt: '2026-12-06T10:22:00Z' };
const { timelineCheckIns: _timeline, ...summary } = readyTicket;
export const anywhere: TicketSummaryDTO = { ...summary, roomId: 'night-room', task: { ...summary.task, id: 'night-task', title: '拍张身边的城市角落', type: 'anywhere', district: null }, aiMemoryTitle: '路灯亮着，今晚不赶路', completedMembers: [{ user: me, completedAt: ticket.completedAt }] };
export const landmark: TicketSummaryDTO = { ...summary, roomId: 'leaf-room', task: { ...summary.task, id: 'leaf-task', title: '武康路凑齐五种颜色的落叶', type: 'landmark', district: '徐汇' }, aiMemoryTitle: '红砖墙下的五种秋天' };
export function ticketsFor(userId: string, cursor: string | null): Page<TicketSummaryDTO> {
  if (userId === newcomer.id) return { items: [], nextCursor: null, total: 0 };
  if (userId === friend.id) return { items: [summary], nextCursor: null, total: 1 };
  return { items: cursor ? [landmark] : [summary, anywhere], nextCursor: cursor ? null : 'next-page', total: 3 };
}
