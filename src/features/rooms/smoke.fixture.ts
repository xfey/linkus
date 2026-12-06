import type { Page, Route } from '@playwright/test';
import type { ApiContract, CheckIn, CheckInRequest, CompleteRoomRequest, OperationName, RoomDetailDTO, RoomFeedItemDTO, RoomSummaryDTO, Task, TicketCard, User } from '../../../shared/contracts';

const date = '2026-12-06T09:30:00.000Z';
const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5d8AAAAASUVORK5CYII=';
export const photoFile = { name: 'river.png', mimeType: 'image/png', buffer: Buffer.from(pixel, 'base64') };
const me: User = { id: 'me', nickname: '阿满', avatar: '/seed/me.png', interestTags: ['walk', 'photo'], joinedAt: date };
const friend: User = { ...me, id: 'friend', nickname: '小陈', avatar: '/seed/friend.png' };
const finishedFriend: User = { ...me, id: 'finished', nickname: '林夕', avatar: '/seed/finished.png' };
const routeTask: Task = {
  id: 'river', title: '苏州河傍晚追落日 3 站', hook: '沿着苏州河，接住今天的晚霞', type: 'route', tags: ['walk', 'photo'], district: '虹口', durationMin: 75, capacityRange: [2, 4], coverImage: '/seed/river.png', suggestedStartLabel: null, submissionPrompt: '拍一张，或顺手记一句', icebreakerPrompt: '今天的心情像什么天气？',
  steps: [
    { id: 'bridge', name: '外白渡桥北口', coordinate: { lng: 121.4849, lat: 31.2419 }, prompt: '拍下江面和此刻的天际线', icebreakerPrompt: '今天的心情像什么天气？' },
    { id: 'post', name: '邮政博物馆对面河岸', coordinate: { lng: 121.4795, lat: 31.2436 }, prompt: '让河面倒影与老房子同框', icebreakerPrompt: '你在上海最喜欢偷偷去的角落是哪？' },
    { id: 'garden', name: '樱花谷河畔', coordinate: { lng: 121.4745, lat: 31.2446 }, prompt: '等路灯亮起来，拍一张河面', icebreakerPrompt: '今天路上最开心的小事是什么？' },
  ],
};
const anywhereTask: Task = { ...routeTask, id: 'night', title: '拍张今晚的城市角落', type: 'anywhere', steps: [], district: null, hook: '拍张今晚最合心境的城市角落' };
const landmarkTask: Task = { ...routeTask, id: 'leaves', title: '武康路凑齐五种落叶', type: 'landmark', steps: [{ id: 'wukang', name: '武康路', coordinate: { lng: 121.432, lat: 31.207 }, prompt: '低头找找秋天留下的颜色', icebreakerPrompt: '你最喜欢哪个季节？' }] };
function makeRoom(id: string, task: Task): RoomDetailDTO {
  const member = { roomId: id, userId: me.id, role: 'host' as const, status: 'joined' as const, joinedAt: date, completedAt: null };
  return { room: { id, taskId: task.id, hostUserId: me.id, startTime: date, capacity: 4, meetupNote: '在桥北口见，慢慢走就好', status: 'active', firstCompletedAt: null, autoCloseAt: null }, task,
    members: [{ user: me, member }, { user: friend, member: { ...member, userId: friend.id, role: 'member' } }], myMembership: member, myCheckIns: [], ticketRoomId: null,
    permissions: { canJoin: false, canChat: true, canCheckIn: true, canComplete: true, canLeave: true, removableUserIds: [friend.id] } };
}
export async function installRoomsFixture(page: Page) {
  const rooms = new Map(['route', 'anywhere', 'landmark'].map((id, index) => [id, makeRoom(id, [routeTask, anywhereTask, landmarkTask][index]!)]));
  const feeds = new Map<string, RoomFeedItemDTO[]>();
  const requests: { path: string; body: unknown; key: string | undefined }[] = [];
  let sequence = 0;
  let images = 0;
  const baseItem = (roomId: string) => ({ id: `feed-${String(++sequence).padStart(3, '0')}`, roomId, userId: friend.id, user: friend, content: '在桥边等你们', images: [], stepIndex: null, createdAt: new Date(Date.parse(date) + sequence * 1000).toISOString() });
  for (const [id] of rooms) feeds.set(id, [
    { ...baseItem(id), kind: 'system', event: 'joined', userId: null, user: null, content: '小陈加入了房间' },
    { ...baseItem(id), kind: 'text', content: '我到桥北口了，穿米白色外套' },
    { ...baseItem(id), kind: 'checkin_card', checkInId: `check-${id}`, images: ['/seed/river.png'], stepIndex: id === 'anywhere' ? null : 0, content: '晚霞像一杯橘子汽水' },
    { ...baseItem(id), kind: 'complete_notice', ticketRoomId: id, userId: finishedFriend.id, user: finishedFriend, content: '林夕留下了一张票根' },
    ...Array.from({ length: 5 }, (_, i): RoomFeedItemDTO => ({ ...baseItem(id), kind: 'text', content: `慢慢走，前面还有一段好风景 ${i + 1}` })),
  ]);
  const summarize = (detail: RoomDetailDTO): RoomSummaryDTO => ({ ...detail, memberCount: detail.members.length, seatsLeft: detail.room.capacity - detail.members.length, latestFeedItem: feeds.get(detail.room.id)?.at(-1) ?? null });
  const ticket = (detail: RoomDetailDTO): TicketCard => ({ roomId: detail.room.id, task: detail.task, heroImage: detail.myCheckIns[0]?.images[0] ?? detail.task.coverImage, aiMemoryTitle: '风刚好，留下这一刻', memorySource: 'local', memoryStatus: 'ready', completedAt: date, updatedAt: date, completedMembers: [{ user: me, completedAt: date }], timelineCheckIns: detail.myCheckIns.map(checkIn => ({ ...checkIn, user: me, step: checkIn.stepIndex === null ? null : detail.task.steps[checkIn.stepIndex] ?? null })) });
  const fulfill = <K extends OperationName>(route: Route, data: ApiContract[K]['response'], status = 200) => route.fulfill({ status, json: { data, meta: { requestId: `fixture-${sequence}` } } });
  const saveCheckIn = (detail: RoomDetailDTO, body: CheckInRequest) => {
    const checkIn: CheckIn = { ...body, id: `check-${++sequence}`, roomId: detail.room.id, userId: me.id, createdAt: date };
    detail.myCheckIns.push(checkIn);
    const feedItem: RoomFeedItemDTO = { ...baseItem(detail.room.id), kind: 'checkin_card', checkInId: checkIn.id, user: me, userId: me.id, content: body.note, images: body.images, stepIndex: body.stepIndex };
    feeds.get(detail.room.id)!.push(feedItem);
    return { checkIn, feedItem };
  };
  await page.route('**/seed/*.png', route => route.fulfill({ contentType: 'image/png', body: photoFile.buffer }));
  await page.route('**/uploads/*.webp', route => route.fulfill({ contentType: 'image/png', body: photoFile.buffer }));
  await page.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    // Vite also serves /src/shared/api/*.ts; only intercept actual API URLs.
    if (!path.startsWith('/api/')) return route.fallback();
    if (request.method() !== 'GET') requests.push({ path, body: path.includes('/uploads/') ? 'multipart' : request.postDataJSON(), key: request.headers()['idempotency-key'] });
    if (path === '/api/session') return fulfill<'session'>(route, { user: me });
    if (path === '/api/me/rooms') return fulfill<'myRooms'>(route, { items: [...rooms.values()].filter(room => room.myMembership?.status !== 'left').map(summarize) });
    if (path === '/api/uploads/images') return fulfill<'uploadImage'>(route, { url: `/uploads/fixture-${++images}.webp`, width: 1, height: 1, mimeType: 'image/webp', sizeBytes: photoFile.buffer.length }, 201);
    const match = path.match(/^\/api\/rooms\/([^/]+)(?:\/(.*))?$/);
    const detail = match ? rooms.get(match[1]!) : undefined;
    const action = match?.[2];
    if (detail) {
      if (!action) return fulfill<'room'>(route, detail);
      if (action === 'feed') {
        requests.push({ path: `${path}${url.search}`, body: null, key: undefined });
        const items = feeds.get(detail.room.id)!;
        const after = url.searchParams.get('after');
        return fulfill<'feed'>(route, { items: after ? items.slice(items.findIndex(item => item.id === after) + 1) : items, nextAfter: items.at(-1)?.id ?? after, hasMore: false });
      }
      if (action === 'messages') {
        const body = request.postDataJSON() as ApiContract['sendMessage']['body'];
        const item: RoomFeedItemDTO = { ...baseItem(detail.room.id), kind: 'text', userId: me.id, user: me, content: body.content };
        feeds.get(detail.room.id)!.push(item);
        return fulfill<'sendMessage'>(route, item, 201);
      }
      if (action === 'check-ins') return fulfill<'checkIn'>(route, saveCheckIn(detail, request.postDataJSON() as CheckInRequest), 201);
      if (action === 'complete') {
        const body = request.postDataJSON() as CompleteRoomRequest;
        if (body.checkIn) saveCheckIn(detail, body.checkIn);
        detail.myMembership = { ...detail.myMembership!, status: 'completed', completedAt: date };
        detail.members[0]!.member = detail.myMembership;
        detail.permissions.canComplete = detail.permissions.canCheckIn = false;
        detail.ticketRoomId = detail.room.id;
        const feedItem: RoomFeedItemDTO = { ...baseItem(detail.room.id), kind: 'complete_notice', ticketRoomId: detail.room.id, userId: me.id, user: me, content: '阿满留下了一张票根' };
        feeds.get(detail.room.id)!.push(feedItem);
        return fulfill<'complete'>(route, { ticket: ticket(detail), member: detail.myMembership, feedItem });
      }
      if (action === 'leave') {
        detail.myMembership = { ...detail.myMembership!, status: 'left' };
        detail.members = detail.members.filter(item => item.user.id !== me.id);
        detail.permissions.canChat = detail.permissions.canCheckIn = detail.permissions.canComplete = detail.permissions.canLeave = false;
        return fulfill<'leaveRoom'>(route, detail);
      }
      if (action?.startsWith('members/')) {
        detail.members = detail.members.filter(item => item.user.id !== action.slice('members/'.length));
        detail.permissions.removableUserIds = [];
        return fulfill<'removeMember'>(route, detail);
      }
    }
    if (path.startsWith('/api/tickets/')) return fulfill<'ticket'>(route, ticket(rooms.get(path.split('/')[3]!)!));
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: '没有找到这条小路' }, meta: { requestId: 'fixture-missing' } } });
  });
  return { rooms, requests };
}
