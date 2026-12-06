import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import express from 'express';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { ApiFailure, ApiSuccess, CatalogDTO, CreateTaskRequest, CreateTaskResultDTO, CheckInResultDTO, CompleteResultDTO, FeedDTO, MemoryResultDTO, Page, RoomDetailDTO, RoomSummaryDTO, SessionDTO, Task, TaskListDTO, TicketCard, TicketSummaryDTO, UploadedImageDTO, User, UserProfileDTO } from '../shared/contracts';
import { INTEREST_IDS, LIMITS } from '../shared/contracts';
import { createApiRouter } from './index';
import { DAY, insertCheckIn, insertFeed, iso } from './db';
import { closeStores, getStore } from './store';
import type { AssistantOptions } from './assistant';

let root: string;
let origin: string;
let http: Server;
let clientSequence = 0;
const extras: Server[] = [];
let originalEnv: NodeJS.ProcessEnv;
class Client {
  cookie = '';
  async call<T = unknown>(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(`${origin}/api${url}`, { method, headers: { ...(method === 'GET' ? {} : { origin }),
      ...(this.cookie ? { cookie: this.cookie } : {}), ...(body === undefined || body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0]!;
    const json = await response.json() as ApiSuccess<T> & ApiFailure;
    expect(json.meta.requestId).toBeTruthy();
    return { status: response.status, data: json.data, error: json.error, json, setCookie };
  }
  async onboard(name = `测试朋友${++clientSequence}`) {
    const result = await this.call<SessionDTO>('POST', '/session', { nickname: name, avatar: '/seed/avatar_aman.webp', interestTags: ['walk', 'photo'] });
    expect(result.status).toBe(201);
    return result.data.user!;
  }
  async switch(userId: string) {
    const result = await this.call<SessionDTO>('PUT', '/session/identity', { userId });
    expect(result.status).toBe(200);
    return result.data.user!;
  }
  async room(taskId = 'westbund-outdoor', capacity = 4) {
    const result = await this.call<RoomDetailDTO>('POST', '/rooms', { taskId, capacity, startTime: iso(Date.now() + 3_600_000), meetupNote: '桥边见' });
    expect(result.status).toBe(201);
    return result.data;
  }
  async image(buffer: Uint8Array, key?: string, mime = 'image/png') {
    const form = new FormData();
    form.append('image', new Blob([new Uint8Array(buffer)], { type: mime }), '../../arbitrary.jpg');
    return this.call<UploadedImageDTO>('POST', '/uploads/images', form, key ? { 'Idempotency-Key': key } : {});
  }
}
async function serve(assistant?: AssistantOptions) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', createApiRouter({ assistant }));
  app.use('/uploads', express.static(path.join(root, 'uploads')));
  app.use('/seed', express.static(path.resolve('server/assets')));
  http = app.listen(0, '127.0.0.1');
  await once(http, 'listening');
  const address = http.address();
  if (!address || typeof address === 'string') throw new Error('No test listener');
  origin = `http://127.0.0.1:${address.port}`;
}
async function stop(server: Server) {
  if (!server?.listening) return;
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
const png = () => sharp({ create: { width: 32, height: 24, channels: 3, background: '#718c76' } }).png().toBuffer();
const check = (note = '晚霞像橘子汽水', images: string[] = [], stepIndex: number | null = 0) => ({ note, images, stepIndex });
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
async function settled(roomId: string) {
  for (let i = 0; i < 100; i++) {
    if (getStore().memory(roomId).status === 'ready') return;
    await sleep(10);
  }
  throw new Error('Memory did not settle');
}
beforeEach(async () => {
  originalEnv = { ...process.env };
  root = await mkdtemp(path.resolve('server/.test-'));
  process.env.LINKUS_DATA_DIR = root;
  delete process.env.LINKUS_PUBLIC_ORIGIN;
  delete process.env.AI_API_KEY;
  delete process.env.AI_BASE_URL;
  delete process.env.AI_TIMEOUT_MS;
  await serve();
});
afterEach(async () => {
  vi.restoreAllMocks();
  closeStores();
  await stop(http);
  for (const server of extras.splice(0)) await stop(server);
  await rm(root, { recursive: true, force: true });
  process.env = originalEnv;
});

describe('Track A core rules over real HTTP and SQLite', () => {
  it('serves recent GET requests without acquiring a write lock while another connection holds BEGIN IMMEDIATE', async () => {
    const client = new Client(), user = await client.onboard();
    const { room } = await client.room();
    const store = getStore(), writer = new Database(path.join(root, 'linkus.sqlite'));
    store.sweep();
    store.db.pragma('busy_timeout = 0');
    try {
      writer.exec('BEGIN IMMEDIATE');
      const paths = ['/health', '/session', '/tasks', `/users/${user.id}`, `/rooms/${room.id}`, `/rooms/${room.id}/feed`];
      const responses = await Promise.all(paths.map(url => client.call('GET', url)));
      expect(responses.map(response => response.status)).toEqual(paths.map(() => 200));
    } finally {
      if (writer.inTransaction) writer.exec('ROLLBACK');
      writer.close();
      store.db.pragma('busy_timeout = 5000');
    }
  });

  it('handles 15 concurrent onboarding, discovery, shared-room chat and feed clients across 120 requests without errors', async () => {
    const host = new Client(); await host.onboard('并发测试房主');
    const { room } = await host.room('suzhou-postcard');
    const clients = Array.from({ length: 15 }, () => new Client());
    const responses: { status: number; error: ApiFailure['error'] | undefined }[] = [];
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const request = async <T>(client: Client, method: string, url: string, body?: unknown) => {
      const response = await client.call<T>(method, url, body);
      responses.push({ status: response.status, error: response.error });
      expect(response.status).toBe(method === 'POST' && !url.endsWith('/join') ? 201 : 200);
      return response.data;
    };
    const content = (index: number) => `并发朋友 ${index} 已到达`;
    const runs = await Promise.allSettled(clients.map(async (client, index) => {
      const { user } = await request<SessionDTO>(client, 'POST', '/session', {
        nickname: `并发朋友${index}`, avatar: '/seed/avatar_aman.webp', interestTags: ['walk', 'photo'],
      });
      expect((await request<TaskListDTO>(client, 'GET', '/tasks')).total).toBe(9);
      await request<RoomDetailDTO>(client, 'POST', `/rooms/${room.id}/join`, {});
      await request(client, 'POST', `/rooms/${room.id}/messages`, { content: content(index) });
      let cursor: string | null = null;
      for (let poll = 0; poll < 3; poll++) {
        const feed: FeedDTO = await request(client, 'GET', `/rooms/${room.id}/feed${cursor ? `?after=${encodeURIComponent(cursor)}` : ''}`);
        if (poll === 0) expect(feed.items.some(item => item.kind === 'text' && item.userId === user!.id && item.content === content(index))).toBe(true);
        cursor = feed.nextAfter;
      }
    }));
    expect(runs.filter(run => run.status === 'rejected')).toEqual([]);
    await Promise.all(clients.map(async client => {
      const feed = await request<FeedDTO>(client, 'GET', `/rooms/${room.id}/feed`);
      expect(feed.items.filter(item => item.kind === 'text').map(item => item.content).sort())
        .toEqual(clients.map((_, index) => content(index)).sort());
    }));
    expect(getStore().members(room.id)).toHaveLength(16);
    expect(new Set(clients.map(client => client.cookie)).size).toBe(15);
    expect(responses).toHaveLength(120);
    expect(responses.filter(response => response.status >= 500 || response.error)).toEqual([]);
    expect(errors.mock.calls.flat().map(String).join('\n')).not.toMatch(/SQLITE_BUSY|database is locked/i);
    expect(errors).not.toHaveBeenCalled();
  });

  it('grants new users only the early badge and computes seed users’ badges from their own records', async () => {
    const client = new Client();
    const user = await client.onboard();
    const memberships = getStore().all('SELECT * FROM room_members ORDER BY roomId,userId');
    const { data: profile, status } = await client.call<UserProfileDTO>('GET', `/users/${user.id}`);
    expect(status).toBe(200);
    expect(profile.ticketCount).toBe(0);
    expect(profile.badges?.map(({ id, current, tier, targets }) => ({ id, current, tier, targets }))).toEqual([
      { id: 'early-explorer', current: 1, tier: 1, targets: null },
      { id: 'places', current: 0, tier: 0, targets: [1, 3, 8] },
      { id: 'routes', current: 0, tier: 0, targets: [1, 3, 6] },
      { id: 'photo-places', current: 0, tier: 0, targets: [1, 5, 12] },
      { id: 'anywhere', current: 0, tier: 0, targets: [1, 3, 6] },
      { id: 'companions', current: 0, tier: 0, targets: [2, 6, 15] },
      { id: 'creator', current: 0, tier: 0, targets: [1, 3, 6] },
      { id: 'categories', current: 0, tier: 0, targets: [2, 4, 6] },
    ]);
    expect(profile.badges?.every(badge => badge.name && badge.condition && badge.icon.endsWith('.png'))).toBe(true);
    expect(getStore().all('SELECT * FROM room_members ORDER BY roomId,userId')).toEqual(memberships);
    // Public profiles calculate the requested person's records, not the viewer's.
    const demo = (await client.call<UserProfileDTO>('GET', '/users/demo-zhou')).data.badges!;
    expect(demo.find(badge => badge.id === 'places')).toMatchObject({ current: 1, tier: 1 });
    expect(demo.find(badge => badge.id === 'photo-places')).toMatchObject({ current: 2, tier: 1 });
    expect(demo.find(badge => badge.id === 'companions')).toMatchObject({ current: 1, tier: 0 });
    const lin = (await client.call<UserProfileDTO>('GET', '/users/demo-lin')).data;
    expect(lin.ticketCount).toBe(2);
    expect(lin.badges?.map(({ id, current, tier }) => [id, current, tier])).toEqual([
      ['photo-places', 5, 2], ['categories', 4, 2], ['early-explorer', 1, 1], ['places', 2, 1],
      ['anywhere', 1, 1], ['companions', 3, 1], ['creator', 2, 1], ['routes', 0, 0],
    ]);
  });

  it('lights and upgrades route badges on completion, counting rooms but deduplicating tasks and themes', async () => {
    const client = new Client();
    const user = await client.onboard();
    const badges = async () => (await client.call<UserProfileDTO>('GET', `/users/${user.id}`)).data.badges!;
    for (let count = 1; count <= 6; count++) {
      const { room } = await client.room();
      await client.call('POST', `/rooms/${room.id}/check-ins`, { ...check('沿路的记录'), images: [] });
      expect((await badges()).find(badge => badge.id === 'routes')?.current).toBe(count - 1);
      expect((await client.call('POST', `/rooms/${room.id}/complete`, {})).status).toBe(200);
      // Retrying a completion never grants a second route or ticket.
      await client.call('POST', `/rooms/${room.id}/complete`, {});
      const current = await badges();
      expect(current.find(badge => badge.id === 'routes')).toMatchObject({ current: count, tier: count < 3 ? 1 : count < 6 ? 2 : 3 });
      expect(current.find(badge => badge.id === 'places')).toMatchObject({ current: 1, tier: 1 });
      expect(current.find(badge => badge.id === 'categories')).toMatchObject({ current: 3, tier: 1 });
      expect(current.find(badge => badge.id === 'photo-places')?.current).toBe(0); // Text-only tickets contribute no cover image.
      expect(current.find(badge => badge.id === 'companions')?.current).toBe(0); // Excludes the user themself.
      await client.call('POST', `/rooms/${room.id}/leave`, {});
    }
    await stop(http); closeStores(); await serve();
    expect((await badges()).find(badge => badge.id === 'routes')).toMatchObject({ current: 6, tier: 3 });
  });

  it('grants creator progress immediately for hosted rooms and published tasks without granting completion badges', async () => {
    const client = new Client(), other = new Client();
    const user = await client.onboard(), otherUser = await other.onboard('另一位朋友');
    const first = await client.room();
    const profile = async (id = user.id) => (await client.call<UserProfileDTO>('GET', `/users/${id}`)).data.badges!;
    expect((await profile()).filter(badge => badge.tier > 0).map(badge => badge.id)).toEqual(['early-explorer', 'creator']);
    expect((await profile()).find(badge => badge.id === 'creator')).toMatchObject({ current: 1, tier: 1 });
    expect((await client.call<UserProfileDTO>('GET', `/users/${user.id}`)).data.ticketCount).toBe(0);
    await other.call('POST', `/rooms/${first.room.id}/join`, {});
    expect((await profile(otherUser.id)).find(badge => badge.id === 'creator')).toMatchObject({ current: 0, tier: 0 });
    await client.call('POST', `/rooms/${first.room.id}/complete`, { checkIn: check() });
    expect((await profile()).find(badge => badge.id === 'creator')).toMatchObject({ current: 1, tier: 1 });
    expect((await profile(otherUser.id)).find(badge => badge.id === 'creator')).toMatchObject({ current: 0, tier: 0 });
    const input: CreateTaskRequest = { title: '一起看看夜色', description: '拍下窗外的一盏灯。', type: 'anywhere', tags: ['night'], district: null, startTime: iso(Date.now() + 3_600_000), steps: [] };
    const headers = { 'Idempotency-Key': 'badge-published-task' };
    const published = await client.call<CreateTaskResultDTO>('POST', '/tasks', input, headers);
    expect(published.status).toBe(201);
    await client.call('POST', '/tasks', input, headers);
    expect((await profile()).find(badge => badge.id === 'creator')).toMatchObject({ current: 2, tier: 1 });
    await client.call('POST', `/rooms/${published.data.room.id}/complete`, { checkIn: check('窗外的记录', [], null) });
    expect((await profile()).find(badge => badge.id === 'creator')).toMatchObject({ current: 2, tier: 1 });
    const third = await client.room();
    expect((await profile()).find(badge => badge.id === 'creator')).toMatchObject({ current: 3, tier: 2 });
    await client.call('POST', `/rooms/${third.room.id}/complete`, { checkIn: check() });
    expect((await profile()).find(badge => badge.id === 'creator')).toMatchObject({ current: 3, tier: 2 });
  });

  it('publishes a task and its first host room atomically, with durable idempotent replay', async () => {
    const client = new Client();
    const user = await client.onboard();
    const cover = (await client.image(await png())).data.url;
    const input: CreateTaskRequest = {
      title: '  沿河找三种光  ', description: '  一起拍下沿途最喜欢的光。  ', type: 'route',
      tags: ['walk', 'photo', 'walk'], district: null, coverImage: cover, capacity: 3,
      startTime: iso(Date.now() + 3_600_000), steps: [
        { name: ' 桥边 ', coordinate: { lng: 121.488, lat: 31.245 } },
        { name: '河岸', coordinate: { lng: 121.478, lat: 31.246 } },
        { name: '街角', coordinate: { lng: 121.467, lat: 31.243 }, prompt: '找一束窗边的光' },
      ],
    };
    const headers = { 'Idempotency-Key': 'publish-route' };
    const result = await client.call<CreateTaskResultDTO>('POST', '/tasks', input, headers);
    expect(result.status).toBe(201);
    expect(result.data.task).toMatchObject({ title: '沿河找三种光', hook: '一起拍下沿途最喜欢的光。', tags: ['walk', 'photo'], durationMin: 60, capacityRange: [2, 3], coverImage: cover, district: '虹口 / 静安', icebreakerPrompt: '', submissionPrompt: '' });
    expect(result.data.task.steps.map(step => step.coordinate)).toEqual(input.steps.map(step => step.coordinate));
    const detail = (await client.call<RoomDetailDTO>('GET', `/rooms/${result.data.room.id}`)).data;
    expect(detail.task).toEqual(result.data.task);
    expect(detail.room).toMatchObject({ taskId: result.data.task.id, hostUserId: user.id, capacity: 3 });
    expect(detail.members).toHaveLength(1);
    expect(detail.members[0]!.member).toMatchObject({ role: 'host', status: 'joined', userId: user.id });
    expect(getStore().feedRows(detail.room.id)).toMatchObject([{ kind: 'system', event: 'joined', userId: user.id }]);
    const counts = () => ['tasks', 'rooms', 'room_members', 'feed'].map(table => getStore().one<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)!.n);
    const before = counts();
    await stop(http); closeStores(); await serve();
    expect((await client.call('POST', '/tasks', input, headers)).json).toEqual(result.json);
    expect((await client.call('POST', '/tasks', { ...input, title: '改了名字' }, headers)).status).toBe(409);
    expect(counts()).toEqual(before);
    expect((await client.call<TaskListDTO>('GET', '/tasks')).data.items.some(item => item.task.id === result.data.task.id && item.activity.recruitingRoomCount === 1)).toBe(true);
  });

  it('validates publication shapes, time and local image ownership without leaving partial tasks or rooms', async () => {
    const client = new Client();
    const input: CreateTaskRequest = { title: '一起看看夜色', description: '拍下窗外的一盏灯。', type: 'anywhere', tags: ['night'], district: null, startTime: iso(Date.now() + 3_600_000), steps: [] };
    expect((await client.call('POST', '/tasks', input)).status).toBe(401);
    await client.onboard();
    const counts = () => ['tasks', 'rooms', 'room_members', 'feed', 'idempotency'].map(table => getStore().one<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)!.n);
    const before = counts();
    const invalid = [
      { title: ' ' }, { title: '长'.repeat(25) }, { description: '长'.repeat(161) }, { tags: ['night', 'walk', 'photo', 'nature'] },
      { type: 'landmark' }, { type: 'route', steps: [{ name: '河边', coordinate: { lng: 121.48, lat: 31.24 } }] },
      { type: 'landmark', steps: [{ name: '河边', coordinate: { lng: 181, lat: 31.24 } }] },
      { capacity: 2.5 }, { startTime: 'tomorrow' }, { startTime: iso(Date.now() - 1000) },
      { district: '徐汇' }, { coverImage: 'https://example.com/cover.webp' }, { coverImage: '/seed/missing.webp' }, { hostUserId: 'demo-chen' },
    ];
    for (const patch of invalid) expect((await client.call('POST', '/tasks', { ...input, ...patch }, { 'Idempotency-Key': 'invalid-publication' })).status).toBe(400);
    const other = new Client(); await other.onboard('另一位朋友');
    const image = (await other.image(await png())).data.url;
    expect((await client.call('POST', '/tasks', { ...input, coverImage: image })).status).toBe(403);
    expect(counts()).toEqual(before);
    const anywhere = (await client.call<CreateTaskResultDTO>('POST', '/tasks', input)).data;
    expect(anywhere.task).toMatchObject({ type: 'anywhere', steps: [], district: null, durationMin: 30, coverImage: '/seed/night_city.webp' });
    const landmark = (await client.call<CreateTaskResultDTO>('POST', '/tasks', { ...input, type: 'landmark', steps: [{ name: '武康路', coordinate: { lng: 121.435, lat: 31.211 } }] })).data;
    expect(landmark.task).toMatchObject({ type: 'landmark', district: '徐汇', durationMin: 45, capacityRange: [2, 6], coverImage: '/seed/wukang_perspectives.webp' });
  });

  it('cold-starts a coherent local Shanghai community once and keeps WAL data through restart', async () => {
    const client = new Client();
    expect((await client.call('GET', '/health')).data).toEqual({ status: 'ok', phase: 'demo' });
    expect((await client.call('GET', '/session')).data).toEqual({ user: null });
    const catalog = (await client.call<CatalogDTO>('GET', '/catalog')).data;
    expect(catalog.interests.map(tag => tag.id)).toEqual([...INTEREST_IDS]);
    const users = (await client.call<{ items: User[] }>('GET', '/demo-identities')).data.items;
    expect(users).toHaveLength(5);
    const tasks = (await client.call<TaskListDTO>('GET', '/tasks')).data;
    expect(tasks.total).toBe(9);
    expect(tasks.items.slice(0, 4).map(item => item.task.id)).toEqual(['wukang-leaves', 'sinan-clue', 'new-year-eve', 'anfu-gems']);
    expect(tasks.facets.types).toEqual({ landmark: 3, route: 2, anywhere: 4 });
    expect(tasks.items.map(item => item.task.id).sort()).toEqual(['anfu-gems', 'city-wish', 'new-year-eve', 'sinan-clue', 'suzhou-postcard', 'weekly-book', 'westbund-outdoor', 'wukang-leaves', 'wukang-perspectives']);
    expect(tasks.items.reduce((n, item) => n + item.activity.recruitingRoomCount, 0)).toBe(5);
    expect(tasks.items.reduce((n, item) => n + item.activity.footprintCount, 0)).toBe(2);
    expect(tasks.items.some(item => item.activity.recruitingRoomCount === 2)).toBe(true);
    for (const { task } of tasks.items) {
      expect(task.hook.length).toBeLessThanOrEqual(18);
      expect((await client.call<Task>('GET', `/tasks/${task.id}`)).data).toEqual(task);
      for (const step of task.steps) {
        expect(step.coordinate.lng).toBeGreaterThan(121.4);
        expect(step.coordinate.lng).toBeLessThan(121.5);
        expect(step.coordinate.lat).toBeGreaterThan(31.1);
        expect(step.coordinate.lat).toBeLessThan(31.3);
      }
      const tickets = (await client.call<Page<TicketSummaryDTO>>('GET', `/tasks/${task.id}/tickets`)).data;
      for (const ticket of tickets.items) {
        const full = (await client.call<TicketCard>('GET', `/tickets/${ticket.roomId}`)).data;
        expect(full.aiMemoryTitle).toBe('');
        expect(full.completedMembers.length).toBeGreaterThanOrEqual(2);
        expect(full.timelineCheckIns.length).toBeGreaterThanOrEqual(2);
        expect(full.timelineCheckIns.every(item => full.completedMembers.some(member => member.user.id === item.userId))).toBe(true);
        if (task.type === 'route') expect(new Set(full.timelineCheckIns.map(item => item.stepIndex)).size).toBe(3);
      }
    }
    const store = getStore();
    expect(store.room('room-new-year-eve').startTime).toMatch(/-12-31T15:00:00\.000Z$/);
    expect(Date.parse(store.room('room-new-year-eve').startTime)).toBeGreaterThan(Date.now());
    expect(store.ticket('memory-sunset-1').timelineCheckIns).toHaveLength(3);
    expect(store.ticket('memory-sinan').completedMembers).toHaveLength(2);
    expect(store.task('suzhou-postcard')).toMatchObject({ type: 'anywhere', district: null, steps: [] });
    expect(store.task('sinan-clue')).toMatchObject({ title: '身边的隐藏角落', district: '徐汇 · 漕河泾开发区', coverImage: '/seed/caohejing_corner.webp',
      steps: [{ id: 'caohejing-park', name: '漕河泾开发区', coordinate: { lng: 121.4005, lat: 31.1695 }, prompt: '', icebreakerPrompt: '' }] });
    for (const [roomId, members, photos, stepIndex] of [
      ['memory-sunset-1', ['demo-chen', 'demo-lin', 'demo-aman'], ['real_park_walkway', 'real_park_chair', 'real_caohejing_train'], null],
      ['memory-sinan', ['demo-lin', 'demo-zhou'], ['real_caohejing_train', 'real_train_window'], 0],
    ] as const) {
      const ticket = store.ticket(roomId);
      expect(ticket.completedMembers.map(member => member.user.id)).toEqual(members);
      expect(ticket.heroImage).toBe(`/seed/${photos[0]}.webp`);
      expect(ticket.timelineCheckIns.map(item => ({ images: item.images, note: item.note, stepIndex: item.stepIndex })))
        .toEqual(photos.map(photo => ({ images: [`/seed/${photo}.webp`], note: '', stepIndex })));
    }
    expect(store.db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(store.db.pragma('foreign_key_check')).toEqual([]);
    const urls = new Set<string>(['/seed/night_city.webp', ...catalog.avatars.map(item => item.url), ...tasks.items.map(item => item.task.coverImage), ...store.all<{ images: string }>('SELECT images FROM check_ins').flatMap(row => JSON.parse(row.images) as string[])]);
    for (const url of urls) {
      expect(url).toMatch(/^\/seed\/[^/]+\.webp$/);
      const response = await fetch(`${origin}${url}`);
      expect(response.status).toBe(200);
      const metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
      expect(metadata.format).toBe('webp');
      if (url.startsWith('/seed/real_')) {
        expect([metadata.width, metadata.height]).toEqual([960, 1280]);
        expect(metadata.orientation).toBeUndefined(); expect(metadata.exif).toBeUndefined();
      }
      if (url.startsWith('/seed/avatar_')) expect([metadata.width, metadata.height]).toEqual([320, 320]);
      if (['wukang_perspectives', 'caohejing_corner', 'five_leaves', 'suzhou_postcard', 'westbund_outdoor', 'anfu_shops', 'new_year_eve', 'city_wish', 'night_city', 'reading_desk'].some(name => url === `/seed/${name}.webp`)) expect([metadata.width, metadata.height]).toEqual([960, 720]);
    }
    await client.onboard();
    await client.switch('demo-chen');
    const feed = (await client.call<FeedDTO>('GET', '/rooms/room-suzhou-now/feed')).data;
    expect(feed.items.some(item => item.kind === 'text')).toBe(false);
    expect(feed.items.every(item => item.stepIndex === null)).toBe(true);
    expect(feed.items.some(item => item.kind === 'checkin_card' && item.images.length)).toBe(true);
    await stop(http); closeStores(); await serve();
    expect((await client.call<TaskListDTO>('GET', '/tasks')).data.total).toBe(9);
    expect(getStore().one<{ n: number }>('SELECT count(*) AS n FROM rooms')!.n).toBe(7);
    expect((await client.call<SessionDTO>('GET', '/session')).data.user?.id).toBe('demo-chen');
  });

  it.each(['fresh', 'upgraded'])('seeds one AI hint per active example room in a %s database, without repeating on restart', async mode => {
    const client = new Client(); await client.onboard('林夕');
    const store = getStore();
    if (mode === 'upgraded') {
      store.db.prepare("DELETE FROM metadata WHERE key = 'seed:active-ai-hint:v7'").run();
      store.db.prepare("DELETE FROM feed WHERE kind = 'assistant'").run();
      // An existing user's later message must survive and remain before the hint,
      // even if the server clock has moved back since that message was written.
      insertFeed(store.db, { id: 'real-later-message', roomId: 'room-suzhou-now', kind: 'text', userId: 'demo-lin',
        content: '我来补一张细节。', images: [], stepIndex: null, createdAt: iso(Date.now() + 60_000) });
    }
    const originalFeed = store.all("SELECT * FROM feed WHERE kind != 'assistant' ORDER BY id");
    const participation = () => ['users', 'rooms', 'room_members', 'check_ins', 'ticket_memories', 'uploads', 'idempotency']
      .map(table => getStore().all(`SELECT * FROM ${table} ORDER BY rowid`));
    const originalParticipation = participation();
    let seeded: unknown;
    for (let restart = 0; restart < 3; restart++) {
      if (mode === 'upgraded' || restart > 0) { await stop(http); closeStores(); await serve(); }
      const current = getStore();
      for (const [roomId, content] of [
        ['room-suzhou-now', '已有第一格，剩下两张可以补中景和细节。'],
        ['room-wish-now', '认领心愿后拍张现场回执照发群里。'],
      ] as const) {
        expect(current.room(roomId).status).toBe('active');
        const response = await client.call<FeedDTO>('GET', `/rooms/${roomId}/feed`);
        expect(response.status).toBe(200);
        const items = response.data.items, hints = items.filter(item => item.kind === 'assistant');
        expect(hints).toHaveLength(1);
        expect(hints[0]).toMatchObject({ content, userId: null, user: null, images: [], stepIndex: null });
        expect(items.at(-1)).toEqual(hints[0]);
        expect(Date.parse(hints[0]!.createdAt)).toBeGreaterThan(Date.parse(items.at(-2)!.createdAt));
        expect(items.some(item => item.kind === 'checkin_card')).toBe(true);
      }
      expect(current.room('room-wukang-afternoon').status).toBe('recruiting');
      expect(current.all("SELECT roomId FROM feed WHERE kind = 'assistant' ORDER BY roomId"))
        .toEqual([{ roomId: 'room-suzhou-now' }, { roomId: 'room-wish-now' }]);
      expect(current.all("SELECT * FROM feed WHERE kind != 'assistant' ORDER BY id")).toEqual(originalFeed);
      expect(participation()).toEqual(originalParticipation);
      const state = [current.all('SELECT * FROM feed ORDER BY id'), current.one("SELECT value FROM metadata WHERE key = 'seed:active-ai-hint:v7'")];
      expect(state[1]).toBeDefined();
      if (restart === 0) seeded = state; else expect(state).toEqual(seeded);
    }
  });

  it.each(['closed', 'recruiting', 'overdue', 'no check-ins', 'missing', 'already assisted'])('skips a %s example room during the AI hint upgrade', async scenario => {
    const store = getStore(), roomId = 'room-suzhou-now';
    store.db.prepare("DELETE FROM metadata WHERE key = 'seed:active-ai-hint:v7'").run();
    store.db.prepare("DELETE FROM feed WHERE kind = 'assistant'").run();
    if (scenario === 'closed') store.db.prepare("UPDATE rooms SET status = 'closed' WHERE id = ?").run(roomId);
    if (scenario === 'recruiting') store.db.prepare("UPDATE rooms SET status = 'recruiting', startTime = ? WHERE id = ?").run(iso(Date.now() + DAY), roomId);
    if (scenario === 'overdue') store.db.prepare('UPDATE rooms SET firstCompletedAt = ?, autoCloseAt = ? WHERE id = ?')
      .run(iso(Date.now() - 2 * DAY), iso(Date.now() - DAY), roomId);
    if (scenario === 'no check-ins' || scenario === 'missing') {
      store.db.prepare('DELETE FROM feed WHERE roomId = ?').run(roomId);
      store.db.prepare('DELETE FROM check_ins WHERE roomId = ?').run(roomId);
      if (scenario === 'missing') {
        store.db.prepare('DELETE FROM room_members WHERE roomId = ?').run(roomId);
        store.db.prepare('DELETE FROM rooms WHERE id = ?').run(roomId);
      }
    }
    if (scenario === 'already assisted') insertFeed(store.db, { id: 'existing-assistant', roomId, kind: 'assistant', userId: null,
      content: '试试把近处树叶放进画面。', images: [], stepIndex: null, createdAt: iso() });
    const previous = store.feedRows(roomId);
    for (let restart = 0; restart < 2; restart++) {
      await stop(http); closeStores(); await serve();
      const current = getStore();
      // The normal startup sweep may add an archive notice for an overdue room.
      expect(current.feedRows(roomId).filter(item => item.kind !== 'system' || item.event !== 'closed')).toEqual(previous);
      expect(current.feedRows('room-wish-now').filter(item => item.kind === 'assistant')).toHaveLength(1);
      expect(current.feedRows('room-wukang-afternoon').some(item => item.kind === 'assistant')).toBe(false);
      expect(current.db.pragma('foreign_key_check')).toEqual([]);
    }
  });

  it('upgrades the former six-task catalog once without discarding published tasks or participant records', async () => {
    const client = new Client(); const user = await client.onboard('留下旧记录的人');
    const image = (await client.image(await png())).data;
    const published = (await client.call<CreateTaskResultDTO>('POST', '/tasks', {
      title: '自己的新玩法', description: '把喜欢的光留住。', type: 'landmark', tags: ['photo'], district: null,
      capacity: 3, startTime: iso(Date.now() + DAY), coverImage: image.url,
      steps: [{ name: '自己的机位', coordinate: { lng: 121.44, lat: 31.21 } }],
    })).data;
    const { room } = await client.room('westbund-outdoor', 2);
    await client.call('POST', `/rooms/${room.id}/check-ins`, check('旧长椅旁拍下的江面', [image.url], 1));
    const store = getStore();
    const originalCheck = store.checkIns(room.id)[0]!;
    const originalMember = store.member(room.id, user.id);
    const roomCount = store.one<{ n: number }>('SELECT count(*) AS n FROM rooms')!.n;
    // Restore the old task IDs and single West Bund bench in this persisted database.
    store.atomic(() => {
      store.db.prepare("DELETE FROM metadata WHERE key IN ('seed:curated-nine:v2','seed:concise-copy:v3','seed:two-histories:v4')").run();
      for (const table of ['feed', 'ticket_memories', 'check_ins', 'room_members']) store.db.prepare(`DELETE FROM ${table} WHERE roomId = 'memory-sinan'`).run();
      store.db.prepare("DELETE FROM rooms WHERE id = 'memory-sinan'").run();
      store.db.prepare("INSERT INTO rooms VALUES ('memory-book','weekly-book','demo-zhou',?,6,'','closed',?,?)").run(iso(Date.now() - 3 * DAY), iso(Date.now() - 2 * DAY), iso(Date.now() - DAY));
      for (const [previous, current] of Object.entries({ 'suzhou-sunset': 'suzhou-postcard', 'anfu-details': 'anfu-gems', 'westbund-breeze': 'westbund-outdoor', 'midnight-corner': 'new-year-eve' })) {
        const task = store.task(current);
        const legacy = previous === 'westbund-breeze' ? { ...task, id: previous, type: 'landmark', steps: [task.steps[1]], capacityRange: [2, 2] } : { ...task, id: previous };
        store.db.prepare('INSERT INTO tasks VALUES (?,?)').run(previous, JSON.stringify(legacy));
        store.db.prepare('UPDATE rooms SET taskId = ? WHERE taskId = ?').run(previous, current);
        store.db.prepare('DELETE FROM tasks WHERE id = ?').run(current);
      }
      for (const table of ['check_ins', 'feed']) store.db.prepare(`UPDATE ${table} SET stepIndex = 0 WHERE stepIndex IS NOT NULL AND roomId IN (SELECT id FROM rooms WHERE taskId = 'westbund-breeze')`).run();
      store.db.prepare("UPDATE rooms SET taskId = 'wukang-leaves' WHERE taskId = 'wukang-perspectives'").run();
      store.db.prepare("UPDATE rooms SET taskId = 'midnight-corner' WHERE taskId = 'city-wish'").run();
      store.db.prepare("DELETE FROM tasks WHERE id IN ('wukang-perspectives','sinan-clue','city-wish')").run();
    });
    for (let restart = 0; restart < 2; restart++) {
      await stop(http); closeStores(); await serve();
      expect((await client.call<TaskListDTO>('GET', '/tasks')).data.total).toBe(10);
      expect((await client.call<Task>('GET', `/tasks/${published.task.id}`)).data).toEqual(published.task);
      const restored = (await client.call<RoomDetailDTO>('GET', `/rooms/${room.id}`)).data;
      expect(restored.task).toMatchObject({ id: 'westbund-outdoor', type: 'route' });
      expect(restored.myCheckIns).toEqual([{ ...originalCheck, stepIndex: 1 }]);
      expect(restored.myMembership).toEqual(originalMember);
      expect(getStore().feedRows(room.id).find(item => item.kind === 'checkin_card')).toMatchObject({ stepIndex: 1, content: originalCheck.note, images: [image.url] });
      expect(getStore().one<{ n: number }>('SELECT count(*) AS n FROM rooms')!.n).toBe(roomCount);
      expect(getStore().one("SELECT 1 FROM rooms WHERE id = 'memory-book'")).toBeUndefined();
      expect(getStore().ticket('memory-sinan').timelineCheckIns).toHaveLength(2);
      expect(getStore().db.pragma('foreign_key_check')).toEqual([]);
      expect((await fetch(`${origin}${image.url}`)).status).toBe(200);
    }
  });

  it('migrates visual clarity once while preserving real participation, uploads and replay records', async () => {
    const client = new Client(); await client.onboard();
    const photo = (await client.image(await png(), 'visual-photo')).data.url;
    const published = (await client.call<CreateTaskResultDTO>('POST', '/tasks', {
      title: '我自己的玩法', description: '自己写的说明', type: 'anywhere', tags: ['photo'], district: null,
      capacity: 3, startTime: iso(Date.now() + DAY), steps: [],
    }, { 'Idempotency-Key': 'visual-task' })).data;
    const completed = (await client.call<CompleteResultDTO>('POST', `/rooms/${published.room.id}/complete`, {
      checkIn: check('用户自己的记录', [photo], null),
    }, { 'Idempotency-Key': 'visual-complete' })).data;
    expect(completed.ticket.aiMemoryTitle).toBe('');
    const store = getStore();
    const expectedTitles = {
      'wukang-perspectives': '武康大楼换机位', 'sinan-clue': '身边的隐藏角落', 'wukang-leaves': '凑齐五色落叶',
      'suzhou-postcard': '三张照片组成明信片', 'anfu-gems': '安利一家宝藏小店', 'westbund-outdoor': '西岸轻户外漫步',
      'new-year-eve': '跨年 · 天涯共此时', 'city-wish': '完成一个上海心愿', 'weekly-book': '挑一本这周的书',
    };
    store.db.prepare("DELETE FROM metadata WHERE key = 'seed:visual-clarity:v5'").run();
    for (const id of Object.keys(expectedTitles)) store.db.prepare("UPDATE tasks SET data = json_set(data, '$.title', '旧版长标题') WHERE id = ?").run(id);
    store.db.prepare("UPDATE ticket_memories SET title = '旧版种子抒情句' WHERE roomId IN ('memory-sunset-1','memory-sinan')").run();
    const seededAt = store.one<{ value: string }>("SELECT value FROM metadata WHERE key = 'seed:v1'")!.value;
    const canned = '收到！已经开始期待今天的小发现了。';
    for (const [id, createdAt] of [['old-seeded-reply', iso(Date.parse(seededAt) - 60_000)], ['real-later-reply', iso()]] as const) {
      insertFeed(store.db, { id, kind: 'text', roomId: 'room-suzhou-now', userId: 'demo-chen', content: canned, images: [], stepIndex: null, createdAt });
    }
    const snapshot = () => ['users', 'rooms', 'room_members', 'check_ins', 'uploads', 'idempotency'].map(table => getStore().all(`SELECT * FROM ${table} ORDER BY rowid`));
    const before = snapshot();
    let migrated: unknown;
    for (let restart = 0; restart < 2; restart++) {
      await stop(http); closeStores(); await serve();
      const current = getStore();
      for (const [id, title] of Object.entries(expectedTitles)) expect(current.task(id).title).toBe(title);
      for (const id of ['memory-sunset-1', 'memory-sinan']) expect(current.ticket(id).aiMemoryTitle).toBe('');
      expect(snapshot()).toEqual(before);
      expect(current.task(published.task.id)).toEqual(published.task);
      expect(current.ticket(published.room.id)).toEqual(completed.ticket);
      expect(current.one("SELECT 1 FROM feed WHERE id = 'old-seeded-reply'")).toBeUndefined();
      expect(current.one("SELECT content FROM feed WHERE id = 'real-later-reply'")).toEqual({ content: canned });
      expect((await fetch(`${origin}${photo}`)).status).toBe(200);
      const memories = current.all('SELECT * FROM ticket_memories ORDER BY roomId');
      if (restart === 0) migrated = memories; else expect(memories).toEqual(migrated);
      expect(current.db.pragma('foreign_key_check')).toEqual([]);
    }
  });

  it('upgrades v5 histories to real photos once without deleting real or later demo activity', async () => {
    const client = new Client(); const user = await client.onboard();
    const photo = (await client.image(await png(), 'real-photo')).data.url;
    const published = (await client.call<CreateTaskResultDTO>('POST', '/tasks', {
      title: '自己的玩法', description: '自己写的说明', type: 'anywhere', tags: ['photo'], district: null,
      capacity: 3, startTime: iso(Date.now() + DAY), steps: [],
    }, { 'Idempotency-Key': 'real-task' })).data;
    await client.call('POST', '/rooms/room-suzhou-now/join', {});
    const ownCheck = (await client.call<CheckInResultDTO>('POST', '/rooms/room-suzhou-now/check-ins', check('我的照片', [photo], null))).data.checkIn;
    const store = getStore();
    const seededAt = store.one<{ value: string }>("SELECT value FROM metadata WHERE key = 'seed:v1'")!.value;
    store.db.prepare("DELETE FROM metadata WHERE key = 'seed:real-tickets:v6'").run();
    for (const id of ['suzhou-postcard', 'sinan-clue']) {
      const task = store.task(id);
      store.db.prepare('UPDATE tasks SET data = ? WHERE id = ?').run(JSON.stringify({ ...task,
        type: id === 'suzhou-postcard' ? 'route' : 'landmark', title: '旧任务标题', district: '旧地点', coverImage: '/seed/sinan_clue.webp',
        steps: [{ id: 'old', name: '旧地点', coordinate: { lng: 121.48, lat: 31.24 }, prompt: '旧提示', icebreakerPrompt: '旧提示' }],
      }), id);
    }
    for (const [roomId, names] of [
      ['memory-sunset-1', ['suzhou_postcard', 'westbund_outdoor', 'night_city']],
      ['memory-sinan', ['sinan_clue', 'wukang_perspectives']],
      ['room-suzhou-now', ['suzhou_postcard']],
    ] as const) {
      store.checkIns(roomId).filter(item => item.userId.startsWith('demo-')).forEach((item, index) => {
        const images = JSON.stringify([`/seed/${names[index]}.webp`]), step = roomId === 'memory-sunset-1' ? index : 0;
        store.db.prepare("UPDATE check_ins SET images = ?, note = '旧种子文案', stepIndex = ? WHERE id = ?").run(images, step, item.id);
        store.db.prepare("UPDATE feed SET images = ?, content = '旧种子文案', stepIndex = ? WHERE checkInId = ?").run(images, step, item.id);
      });
    }
    const historical = store.room('memory-sinan'), start = Date.parse(historical.startTime);
    const joinedAt = iso(start - 28 * 60_000), completedAt = iso(Date.parse(historical.firstCompletedAt!) + 2 * 60_000);
    store.db.prepare("INSERT INTO room_members VALUES ('memory-sinan','demo-lu','member','completed',?,?)").run(joinedAt, completedAt);
    const oldCheck = { id: 'old-lu-check', roomId: 'memory-sinan', userId: 'demo-lu', stepIndex: 0, images: ['/seed/city_wish.webp'], note: '旧种子文案', createdAt: iso(start + 46 * 60_000) };
    insertCheckIn(store.db, oldCheck);
    insertFeed(store.db, { ...oldCheck, id: 'old-lu-photo', kind: 'checkin_card', checkInId: oldCheck.id, content: oldCheck.note });
    insertFeed(store.db, { ...oldCheck, id: 'old-lu-joined', kind: 'system', event: 'joined', content: '陆陆 加入了小队', images: [], createdAt: joinedAt });
    insertFeed(store.db, { ...oldCheck, id: 'old-lu-done', kind: 'complete_notice', ticketRoomId: historical.id, content: '', images: [], createdAt: completedAt });
    // A genuine completion already present in the same historical room must survive.
    store.db.prepare("INSERT INTO room_members VALUES ('memory-sinan',?,'member','completed',?,?)").run(user.id, iso(), iso());
    const realHistory = { ...oldCheck, id: 'real-history-check', userId: user.id, images: [photo], note: '用户自己的记录', createdAt: iso() };
    insertCheckIn(store.db, realHistory);
    insertFeed(store.db, { ...realHistory, id: 'real-history-feed', kind: 'checkin_card', checkInId: realHistory.id, content: realHistory.note });
    for (const [id, createdAt] of [['old-bridge', iso(Date.parse(seededAt) - 60_000)], ['later-bridge', iso(Date.parse(seededAt) + 60_000)]] as const) {
      insertFeed(store.db, { id, roomId: 'room-suzhou-now', userId: 'demo-chen', kind: 'text', content: '我到桥边啦。', images: [], stepIndex: null, createdAt });
    }
    const realRows = () => {
      const db = getStore();
      return ['room_members', 'check_ins', 'feed'].map(table => db.all(`SELECT * FROM ${table} WHERE userId = ? ORDER BY rowid`, user.id))
        .concat(['users', 'rooms', 'uploads', 'idempotency'].map(table => db.all(`SELECT * FROM ${table} ORDER BY rowid`)));
    };
    const before = realRows(); let after: unknown;
    for (let restart = 0; restart < 2; restart++) {
      await stop(http); closeStores(); await serve();
      const current = getStore();
      expect(realRows()).toEqual(before);
      expect(current.task(published.task.id)).toEqual(published.task);
      expect(current.checkIns('room-suzhou-now', user.id)).toEqual([ownCheck]);
      expect(current.task('suzhou-postcard')).toMatchObject({ title: '三张照片组成明信片', type: 'anywhere', district: null, steps: [] });
      expect(current.task('sinan-clue')).toMatchObject({ title: '身边的隐藏角落', district: '徐汇 · 漕河泾开发区', coverImage: '/seed/caohejing_corner.webp' });
      const postcard = current.ticket('memory-sunset-1'), corner = current.ticket('memory-sinan');
      expect(postcard.timelineCheckIns.map(item => item.images[0])).toEqual(['/seed/real_park_walkway.webp', '/seed/real_park_chair.webp', '/seed/real_caohejing_train.webp']);
      expect(postcard.timelineCheckIns.every(item => item.stepIndex === null && item.note === '')).toBe(true);
      expect(corner.completedMembers.map(member => member.user.id)).toEqual(['demo-lin', 'demo-zhou', user.id]);
      expect(corner.timelineCheckIns.slice(0, 2).map(item => [item.images[0], item.note, item.stepIndex]))
        .toEqual([['/seed/real_caohejing_train.webp', '', 0], ['/seed/real_train_window.webp', '', 0]]);
      expect(corner.heroImage).toBe('/seed/real_caohejing_train.webp');
      expect(current.checkIns('room-suzhou-now', 'demo-chen')[0]).toMatchObject({ stepIndex: null, note: '' });
      expect(current.one("SELECT 1 FROM feed WHERE id = 'old-bridge'")).toBeUndefined();
      expect(current.one("SELECT content FROM feed WHERE id = 'later-bridge'")).toEqual({ content: '我到桥边啦。' });
      expect((await fetch(`${origin}${photo}`)).status).toBe(200);
      expect(current.db.pragma('foreign_key_check')).toEqual([]);
      const snapshot = ['tasks', 'rooms', 'room_members', 'check_ins', 'feed', 'ticket_memories', 'metadata'].map(table => current.all(`SELECT * FROM ${table} ORDER BY rowid`));
      if (restart === 0) after = snapshot; else expect(snapshot).toEqual(after);
    }
  });

  it('shows only personal completions while preserving all original seed histories', async () => {
    const a = new Client(), b = new Client(), anonymous = new Client();
    const first = await a.onboard(), second = await b.onboard();
    const before = getStore().all('SELECT * FROM room_members ORDER BY roomId,userId');
    const expected = ['memory-sinan', 'memory-sunset-1'];
    for (const [client, user] of [[a, first], [b, second], [anonymous, first]] as const) {
      expect((await client.call<UserProfileDTO>('GET', `/users/${user.id}`)).data.ticketCount).toBe(0);
      const wall = (await client.call<Page<TicketSummaryDTO>>('GET', `/users/${user.id}/tickets`)).data;
      expect(wall.total).toBe(0); expect(wall.items).toEqual([]);
    }
    expect(getStore().all('SELECT * FROM room_members ORDER BY roomId,userId')).toEqual(before);
    expect((await a.call<UserProfileDTO>('GET', '/users/demo-zhou')).data.ticketCount).toBe(1);
    const { room } = await a.room();
    await a.call('POST', `/rooms/${room.id}/complete`, { checkIn: check() });
    const latest = (await a.room()).room;
    await a.call('POST', `/rooms/${latest.id}/complete`, { checkIn: check() });
    const items: string[] = []; let cursor: string | null = null;
    do {
      const result: Page<TicketSummaryDTO> = (await a.call<Page<TicketSummaryDTO>>('GET', `/users/${first.id}/tickets?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).data;
      expect(result.total).toBe(2); items.push(...result.items.map(item => item.roomId)); cursor = result.nextCursor;
    } while (cursor);
    expect(items).toEqual([latest.id, room.id]);
    expect((await a.call<UserProfileDTO>('GET', `/users/${first.id}`)).data.ticketCount).toBe(2);
    expect((await a.call<Page<TicketSummaryDTO>>('GET', '/users/demo-lin/tickets')).data.items.map(item => item.roomId)).toEqual(expected);
    await stop(http); closeStores(); await serve();
    expect((await b.call<SessionDTO>('GET', '/session')).data.user?.id).toBe(second.id);
    expect((await b.call<UserProfileDTO>('GET', `/users/${second.id}`)).data.ticketCount).toBe(0);
    for (const id of ['sinan-clue', 'suzhou-postcard']) expect((await b.call<Page<TicketSummaryDTO>>('GET', `/tasks/${id}/tickets`)).data.total).toBe(1);
    expect(getStore().all('SELECT * FROM room_members WHERE userId = ?', second.id)).toHaveLength(0);
    expect((await b.call<Page<TicketSummaryDTO>>('GET', `/users/${second.id}/tickets`)).data.items).toEqual([]);
    expect(getStore().all("SELECT * FROM room_members WHERE userId LIKE 'demo-%' ORDER BY roomId,userId")).toEqual(before);
  });

  it('matches normalized demo nicknames, keeping their avatars and completed photos', async () => {
    const client = new Client();
    const snapshot = () => ['rooms', 'room_members', 'check_ins', 'ticket_memories'].map(table => getStore().all(`SELECT * FROM ${table} ORDER BY rowid`));
    const before = snapshot();
    for (const [nickname, id, tickets] of [['阿满', 'demo-aman', 1], ['小陈', 'demo-chen', 1], ['林夕', 'demo-lin', 2], ['小舟', 'demo-zhou', 1], ['陆陆', 'demo-lu', 0]] as const) {
      const avatar = getStore().user(id).avatar;
      const result = await client.call<SessionDTO>('POST', '/session', { nickname: ` ${nickname} `, avatar: '/seed/avatar_aman.webp', interestTags: ['photo'] });
      expect(result.status).toBe(201);
      expect(result.data.user).toMatchObject({ id, nickname, avatar, interestTags: ['photo'] });
      expect((await client.call<UserProfileDTO>('GET', `/users/${id}`)).data.ticketCount).toBe(tickets);
    }
    const lin = (await client.call<Page<TicketSummaryDTO>>('GET', '/users/demo-lin/tickets')).data;
    expect(lin.items.map(item => item.task.title)).toEqual(['身边的隐藏角落', '三张照片组成明信片']);
    expect(lin.items.map(item => item.heroImage)).toEqual(['/seed/real_caohejing_train.webp', '/seed/real_park_walkway.webp']);
    expect(snapshot()).toEqual(before);
  });

  it('reuses a real nickname across sessions and rejects conflicting profile changes', async () => {
    const a = new Client(), b = new Client();
    const first = await a.onboard('同一个朋友');
    const { room } = await a.room(); await a.call('POST', `/rooms/${room.id}/complete`, { checkIn: check() });
    await stop(http); closeStores(); await serve();
    const again = await b.call<SessionDTO>('POST', '/session', { nickname: ' 同一个朋友 ', avatar: '/seed/avatar_lin.webp', interestTags: [...INTEREST_IDS] });
    expect(again.status).toBe(201);
    expect(again.data.user).toMatchObject({ id: first.id, avatar: '/seed/avatar_lin.webp', interestTags: [...INTEREST_IDS], joinedAt: first.joinedAt });
    expect(getStore().all('SELECT id FROM users WHERE nickname = ?', first.nickname)).toHaveLength(1);
    expect((await b.call<Page<TicketSummaryDTO>>('GET', `/users/${first.id}/tickets`)).data.items.map(item => item.roomId)).toEqual([room.id]);
    const other = await new Client().onboard('另一位朋友');
    for (const nickname of ['林夕', other.nickname]) {
      const result = await b.call('PATCH', '/me', { nickname, interestTags: ['books'] });
      expect(result.status).toBe(409); expect(result.error).toMatchObject({ code: 'CONFLICT', message: '这个昵称已经被用过了，换一个吧' });
    }
    expect(getStore().user(first.id).interestTags).toEqual([...INTEREST_IDS]);
    expect((await b.call<User>('PATCH', '/me', { nickname: first.nickname })).status).toBe(200);
  });

  it('accepts one or eight profile interests but rejects empty selections', async () => {
    const client = new Client();
    const input = { nickname: '兴趣边界', avatar: '/seed/avatar_aman.webp' };
    expect((await client.call('POST', '/session', { ...input, interestTags: [] })).status).toBe(400);
    for (const interestTags of [['photo'], [...INTEREST_IDS]]) {
      const session = await client.call<SessionDTO>('POST', '/session', { ...input, interestTags });
      expect(session.status).toBe(201); expect(session.data.user?.interestTags).toEqual(interestTags);
      expect((await client.call<User>('PATCH', '/me', { interestTags })).data.interestTags).toEqual(interestTags);
    }
    expect((await client.call('PATCH', '/me', { interestTags: [] })).status).toBe(400);
  });

  it('keeps new profile walls empty and exposes only durable personal completions, without changing memberships', async () => {
    const a = new Client(), b = new Client(), anonymous = new Client();
    const first = await a.onboard(), second = await b.onboard();
    const before = getStore().all('SELECT * FROM room_members ORDER BY roomId,userId');
    for (const [client, user] of [[a, first], [b, second], [anonymous, first]] as const) {
      expect((await client.call<UserProfileDTO>('GET', `/users/${user.id}`)).data.ticketCount).toBe(0);
      const wall = (await client.call<Page<TicketSummaryDTO>>('GET', `/users/${user.id}/tickets`)).data;
      expect(wall).toMatchObject({ total: 0, items: [], nextCursor: null });
    }
    expect(getStore().all('SELECT * FROM room_members ORDER BY roomId,userId')).toEqual(before);
    for (const [id, count] of [['demo-lin', 2], ['demo-aman', 1], ['demo-chen', 1], ['demo-zhou', 1]] as const) {
      expect((await a.call<UserProfileDTO>('GET', `/users/${id}`)).data.ticketCount).toBe(count);
    }
    const { room } = await a.room();
    await a.call('POST', `/rooms/${room.id}/complete`, { checkIn: check() });
    expect((await a.call<Page<TicketSummaryDTO>>('GET', `/users/${first.id}/tickets`)).data.items.map(item => item.roomId)).toEqual([room.id]);
    expect((await a.call<UserProfileDTO>('GET', `/users/${first.id}`)).data.ticketCount).toBe(1);
    // Pagination, member identities and demo flags do not grant anybody else's history.
    const expected = ['memory-sinan', 'memory-sunset-1'];
    getStore().db.prepare("UPDATE users SET demo = 0 WHERE id = 'demo-lin'").run();
    const items: TicketSummaryDTO[] = []; let cursor: string | null = null;
    do {
      const result: Page<TicketSummaryDTO> = (await a.call<Page<TicketSummaryDTO>>('GET', `/users/demo-lin/tickets?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).data;
      expect(result.total).toBe(2); items.push(...result.items); cursor = result.nextCursor;
    } while (cursor);
    expect(items.map(item => item.roomId)).toEqual(expected);
    expect(items.map(item => item.completedMembers.map(member => member.user.id)))
      .toEqual([['demo-lin', 'demo-zhou'], ['demo-chen', 'demo-lin', 'demo-aman']]);
    await stop(http); closeStores(); await serve();
    expect((await b.call<SessionDTO>('GET', '/session')).data.user?.id).toBe(second.id);
    expect((await b.call<UserProfileDTO>('GET', `/users/${second.id}`)).data.ticketCount).toBe(0);
    for (const id of ['sinan-clue', 'suzhou-postcard']) expect((await b.call<Page<TicketSummaryDTO>>('GET', `/tasks/${id}/tickets`)).data.total).toBe(1);
    expect(getStore().all('SELECT * FROM room_members WHERE userId = ?', second.id)).toHaveLength(0);
    getStore().db.prepare("DELETE FROM ticket_memories WHERE roomId = 'memory-sinan'").run();
    expect((await b.call<UserProfileDTO>('GET', '/users/demo-lin')).data.ticketCount).toBe(1);
    for (const table of ['feed', 'check_ins', 'room_members']) getStore().db.prepare(`DELETE FROM ${table} WHERE roomId = 'memory-sinan'`).run();
    getStore().db.prepare("DELETE FROM rooms WHERE id = 'memory-sinan'").run();
    expect((await b.call<Page<TicketSummaryDTO>>('GET', '/users/demo-lin/tickets')).data.items.map(item => item.roomId)).toEqual(['memory-sunset-1']);
  });

  it('enforces same-origin cookie sessions, catalog profiles and explicit demo identity switches', async () => {
    const client = new Client();
    expect((await client.call('GET', '/me/rooms')).status).toBe(401);
    expect((await client.call('PUT', '/session/identity', { userId: 'demo-aman' })).status).toBe(401);
    expect((await client.call('POST', '/session', { nickname: '坏来源' }, { origin: 'https://elsewhere.test' })).status).toBe(403);
    const foreignSite = await client.call('POST', '/session', {}, { 'sec-fetch-site': 'same-site' });
    expect(foreignSite.status).toBe(403);
    const result = await client.call<SessionDTO>('POST', '/session', { nickname: '  新朋友  ', avatar: '/seed/avatar_lin.webp', interestTags: ['nature', 'books'] });
    expect(result.status).toBe(201);
    expect(result.data.user?.nickname).toBe('新朋友');
    expect(result.setCookie).toContain('HttpOnly'); expect(result.setCookie).toContain('SameSite=Lax'); expect(result.setCookie).toContain('Path=/');
    const forwarded = await new Client().call('POST', '/session', { nickname: '反代用户', avatar: '/seed/avatar_aman.webp', interestTags: ['walk', 'photo'] }, { origin: origin.replace('http:', 'https:'), 'x-forwarded-proto': 'https' });
    expect(forwarded.status).toBe(201); expect(forwarded.setCookie).toContain('Secure');
    const oldCookie = client.cookie, originalId = result.data.user!.id;
    expect((await client.call('PATCH', '/me', { avatar: '/seed/five_leaves.webp' })).status).toBe(400);
    expect((await client.call('PATCH', '/me', { userId: 'demo-chen', nickname: 'x' })).status).toBe(400);
    expect((await client.call('PATCH', '/me', { interestTags: ['photo', 'photo'] })).status).toBe(400);
    expect((await client.call<User>('PATCH', '/me', { nickname: '慢慢走' })).data.nickname).toBe('慢慢走');
    const profile = (await client.call<UserProfileDTO>('GET', `/users/${originalId}`)).data;
    expect(profile).toMatchObject({ joinedDays: 1, ticketCount: 0 });
    await client.switch('demo-aman');
    expect(client.cookie).not.toBe(oldCookie);
    expect((await client.call<SessionDTO>('GET', '/session', undefined, { cookie: oldCookie })).data.user).toBeNull();
    expect((await client.call('PUT', '/session/identity', { userId: originalId })).status).toBe(403);
    expect((await client.call<Page<TicketSummaryDTO>>('GET', '/users/demo-aman/tickets')).data.total).toBe(1);
    expect((await client.call('GET', '/rooms/room-new-year-eve')).status).toBe(403);
  });

  it('applies AND/OR filters, self-excluding facets, frozen recommendation weights and bound cursors', async () => {
    const client = new Client(); await client.onboard();
    await client.switch('demo-aman');
    const all = (await client.call<TaskListDTO>('GET', '/tasks')).data;
    const mine = (await client.call<Page<TicketSummaryDTO>>('GET', '/users/demo-aman/tickets')).data.items;
    const score = (task: Task) => task.tags.reduce((total, tag) => total + (['walk', 'photo', 'books'].includes(tag) ? 3 : 0) + Math.min(5, mine.filter(ticket => ticket.task.tags.includes(tag)).length), 0);
    const featured = ['wukang-leaves', 'sinan-clue', 'new-year-eve', 'anfu-gems'];
    expect(all.items.slice(0, 4).map(item => item.task.id)).toEqual(featured);
    const remaining = all.items.slice(4);
    expect(remaining.map(item => item.task.id)).toEqual([...remaining].sort((a, b) => score(b.task) - score(a.task) || Number(b.activity.recruitingRoomCount > 0) - Number(a.activity.recruitingRoomCount > 0) || a.task.id.localeCompare(b.task.id)).map(item => item.task.id));
    const filtered = (await client.call<TaskListDTO>('GET', '/tasks?types=route,landmark&tags=books,nature&participation=group')).data;
    expect(filtered.items.every(({ task }) => task.type !== 'anywhere' && task.tags.some(tag => ['books', 'nature'].includes(tag)))).toBe(true);
    expect(filtered.items.map(item => item.task.id)).toEqual(all.items.filter(({ task }) => task.type !== 'anywhere' && task.tags.some(tag => ['books', 'nature'].includes(tag))).map(item => item.task.id));
    for (const type of ['route', 'landmark', 'anywhere'] as const) expect(filtered.facets.types[type]).toBe(all.items.filter(({ task }) => task.type === type && task.tags.some(tag => ['books', 'nature'].includes(tag))).length);
    for (const tag of INTEREST_IDS) expect(filtered.facets.tags[tag]).toBe(all.items.filter(({ task }) => task.type !== 'anywhere' && task.tags.includes(tag)).length);
    expect((await client.call<TaskListDTO>('GET', '/tasks?participation=solo')).data.total).toBe(0);
    expect((await client.call('GET', '/tasks?recruitingOnly=1')).status).toBe(400);
    expect((await client.call('GET', '/tasks?tags=nope')).status).toBe(400);
    const first = (await client.call<TaskListDTO>('GET', '/tasks?limit=2')).data;
    const second = (await client.call<TaskListDTO>('GET', `/tasks?limit=2&cursor=${first.nextCursor}`)).data;
    expect([...first.items, ...second.items].map(item => item.task.id)).toEqual(all.items.slice(0, 4).map(item => item.task.id));
    expect((await client.call('GET', `/tasks?types=route&cursor=${first.nextCursor}`)).status).toBe(400);
    for (const [duration, max] of [['under45', 45], ['under60', 60], ['over60', null]] as const) {
      const eligible = all.items.filter(({ task }) => max === null ? task.durationMin > 60 : task.durationMin <= max);
      const page = (await client.call<TaskListDTO>('GET', `/tasks?duration=${duration}`)).data;
      expect(page.items.map(item => item.task.id)).toEqual(eligible.map(item => item.task.id));
      for (const type of ['route', 'landmark', 'anywhere'] as const) expect(page.facets.types[type]).toBe(eligible.filter(item => item.task.type === type).length);
      for (const tag of INTEREST_IDS) expect(page.facets.tags[tag]).toBe(eligible.filter(item => item.task.tags.includes(tag)).length);
      const firstDuration = (await client.call<TaskListDTO>('GET', `/tasks?duration=${duration}&limit=1`)).data;
      const nextDuration = (await client.call<TaskListDTO>('GET', `/tasks?duration=${duration}&limit=1&cursor=${firstDuration.nextCursor}`)).data;
      expect(nextDuration.items[0]?.task.id).toBe(eligible[1]?.task.id);
      expect((await client.call('GET', `/tasks?cursor=${firstDuration.nextCursor}`)).status).toBe(400);
    }
    expect((await client.call('GET', '/tasks?duration=under30')).status).toBe(400);
    const combined = (await client.call<TaskListDTO>('GET', '/tasks?duration=under60&types=landmark&tags=photo&recruitingOnly=true')).data;
    expect(combined.items.map(item => item.task.id)).toEqual(['wukang-perspectives']);
    await client.switch('demo-chen');
    expect((await client.call('GET', `/tasks?cursor=${first.nextCursor}`)).status).toBe(400);
    expect((await client.call('GET', '/tasks?cursor=bad')).status).toBe(400);
    const roomPage = (await client.call<Page<RoomSummaryDTO>>('GET', '/tasks/wukang-perspectives/rooms?limit=1')).data;
    const roomNext = (await client.call<Page<RoomSummaryDTO>>('GET', `/tasks/wukang-perspectives/rooms?limit=1&cursor=${roomPage.nextCursor}`)).data;
    expect(roomPage.total).toBe(2); expect(roomNext.items[0]?.room.id).not.toBe(roomPage.items[0]?.room.id);
    const ticketPage = (await client.call<Page<TicketSummaryDTO>>('GET', '/users/demo-lin/tickets?limit=1')).data;
    expect((await client.call<Page<TicketSummaryDTO>>('GET', `/users/demo-lin/tickets?limit=1&cursor=${ticketPage.nextCursor}`)).data.items[0]?.roomId).not.toBe(ticketPage.items[0]?.roomId);
    // Give the same user >20 personal completions: only the newest 20 contribute, each tag at most five.
    const store = getStore();
    store.atomic(() => {
      for (let i = 0; i < 26; i++) {
        const id = `history-${i}`, time = iso(Date.now() - i * 1000);
        store.db.prepare("INSERT INTO rooms VALUES (?,?,'demo-chen',?,6,'','closed',?,?)").run(id, i < 20 ? 'weekly-book' : 'suzhou-postcard', time, time, iso(Date.parse(time) + DAY));
        store.db.prepare("INSERT INTO room_members VALUES (?,'demo-chen','host','completed',?,?)").run(id, time, time);
      }
    });
    const ranked = (await client.call<TaskListDTO>('GET', '/tasks')).data.items;
    const cappedScore = (task: Task) => task.tags.reduce((n, tag) => n + (['photo', 'coffee', 'walk'].includes(tag) ? 3 : 0) + (['books', 'night'].includes(tag) ? 5 : 0), 0);
    expect(ranked.slice(0, 4).map(item => item.task.id)).toEqual(featured);
    const rankedRemaining = ranked.slice(4);
    expect(rankedRemaining.map(item => item.task.id)).toEqual([...rankedRemaining].sort((a, b) => cappedScore(b.task) - cappedScore(a.task) || Number(b.activity.recruitingRoomCount > 0) - Number(a.activity.recruitingRoomCount > 0) || a.task.id.localeCompare(b.task.id)).map(item => item.task.id));
  });

  it('keeps featured tasks ahead of published tasks while interests reorder the remainder across pages', async () => {
    const client = new Client(); await client.onboard();
    const published = await client.call<CreateTaskResultDTO>('POST', '/tasks', {
      title: '一起交换书单', description: '分享最近读到的一本书', type: 'anywhere', tags: ['books', 'night', 'coffee'],
      district: null, steps: [], startTime: iso(Date.now() + 3_600_000),
    });
    expect(published.status).toBe(201);
    for (const [interest, leading] of [['books', published.data.task.id], ['nature', 'westbund-outdoor']] as const) {
      expect((await client.call('PATCH', '/me', { interestTags: [interest] })).status).toBe(200);
      const all = (await client.call<TaskListDTO>('GET', '/tasks')).data;
      expect(all.items.slice(0, 4).map(item => item.task.id)).toEqual(['wukang-leaves', 'sinan-clue', 'new-year-eve', 'anfu-gems']);
      expect(all.items[4]?.task.id).toBe(leading);
      expect(all.total).toBe(10);
      const ids: string[] = []; let cursor: string | null = null;
      do {
        const page: TaskListDTO = (await client.call<TaskListDTO>('GET', `/tasks?limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).data;
        ids.push(...page.items.map(item => item.task.id)); cursor = page.nextCursor;
      } while (cursor);
      expect(ids).toEqual(all.items.map(item => item.task.id));
    }
  });

  it('allows joining beyond legacy capacity and retains host transfer, removals and closure boundaries', async () => {
    const host = new Client(), second = new Client(), third = new Client();
    const h = await host.onboard('房主'), s = await second.onboard('第二位'), t = await third.onboard('第三位');
    const defaultRoom = (await host.call<RoomDetailDTO>('POST', '/rooms', { taskId: 'westbund-outdoor', startTime: iso(Date.now() + DAY) })).data;
    expect(defaultRoom.room.capacity).toBe(6);
    await host.call('POST', `/rooms/${defaultRoom.room.id}/leave`, {});
    expect((await host.call('POST', '/rooms', { taskId: 'suzhou-postcard', capacity: 4, startTime: iso(Date.now() - 1) })).status).toBe(400);
    const { room } = await host.room('westbund-outdoor', 2);
    const results = await Promise.all([second.call<RoomDetailDTO>('POST', `/rooms/${room.id}/join`, {}), third.call<RoomDetailDTO>('POST', `/rooms/${room.id}/join`, {})]);
    expect(results.map(r => r.status)).toEqual([200, 200]);
    const extra = [];
    for (let index = 0; index < 5; index++) {
      const client = new Client(); const extraUser = await client.onboard();
      expect(getStore().detail(room.id, extraUser.id).permissions.canJoin).toBe(true);
      expect((await client.call('POST', `/rooms/${room.id}/join`, {})).status).toBe(200); extra.push(client);
    }
    expect(getStore().members(room.id)).toHaveLength(8);
    expect((await host.call<TaskListDTO>('GET', '/tasks?recruitingOnly=true')).data.items.find(item => item.task.id === 'westbund-outdoor')?.activity.recruitingRoomCount).toBe(1);
    for (const client of extra) await client.call('POST', `/rooms/${room.id}/leave`, {});
    const winner = results[0]!.status === 200 ? second : third, loser = winner === second ? third : second;
    const winnerId = winner === second ? s.id : t.id;
    expect((await winner.call('POST', `/rooms/${room.id}/join`, {})).status).toBe(200);
    expect((await winner.call('DELETE', `/rooms/${room.id}/members/${h.id}`)).status).toBe(403);
    expect((await host.call('DELETE', `/rooms/${room.id}/members/${winnerId}`)).status).toBe(200);
    expect((await host.call('DELETE', `/rooms/${room.id}/members/${winnerId}`)).status).toBe(200);
    expect((await winner.call('POST', `/rooms/${room.id}/join`, {})).error.code).toBe('MEMBER_REMOVED');
    await loser.call('POST', `/rooms/${room.id}/join`, {});
    const transfer = await host.call<RoomDetailDTO>('POST', `/rooms/${room.id}/leave`, {});
    expect(transfer.data.room.hostUserId).toBe(winner === second ? t.id : s.id);
    expect((await host.call('POST', `/rooms/${room.id}/leave`, {})).status).toBe(200);
    const closed = (await loser.call<RoomDetailDTO>('POST', `/rooms/${room.id}/leave`, {})).data;
    expect(closed.room).toMatchObject({ status: 'closed', hostUserId: null });
    expect(closed.members).toHaveLength(0);
    expect((await host.call<{ items: RoomSummaryDTO[] }>('GET', '/me/rooms')).data.items).toHaveLength(0);
    expect((await host.call('POST', `/rooms/${room.id}/join`, {})).error.code).toBe('ROOM_CLOSED');
    const feed = (await host.call<FeedDTO>('GET', `/rooms/${room.id}/feed`)).data.items;
    expect(feed.filter(item => item.kind === 'system' && item.event === 'host_changed')).toHaveLength(1);
    expect(feed.filter(item => item.kind === 'system' && item.event === 'removed')).toHaveLength(1);
  });

  it('starts one fixed 24h clock and archives by request, startup recovery and an unref minute scanner', async () => {
    const a = new Client(), b = new Client(); await a.onboard(); await b.onboard();
    const { room } = await a.room(); await b.call('POST', `/rooms/${room.id}/join`, {});
    await a.call('POST', `/rooms/${room.id}/complete`, { checkIn: check() });
    const first = getStore().room(room.id);
    expect(Date.parse(first.autoCloseAt!) - Date.parse(first.firstCompletedAt!)).toBe(DAY);
    await b.call('POST', `/rooms/${room.id}/complete`, { checkIn: check('后到的晚霞') });
    expect(getStore().room(room.id).autoCloseAt).toBe(first.autoCloseAt);
    getStore().db.prepare('UPDATE rooms SET autoCloseAt = ? WHERE id = ?').run(iso(Date.now() - 1), room.id);
    // Read-side lifecycle scans may lag by up to 10 seconds; writes still enforce expiry immediately.
    expect((await a.call<RoomDetailDTO>('GET', `/rooms/${room.id}`)).data.room.status).not.toBe('closed');
    expect((await a.call('POST', `/rooms/${room.id}/messages`, { content: '迟到的消息' })).error.code).toBe('ROOM_CLOSED');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 10_000);
    const closed = await a.call<RoomDetailDTO>('GET', `/rooms/${room.id}`);
    clock.mockRestore();
    expect(closed.data.room.status).toBe('closed');
    expect((await a.call('POST', `/rooms/${room.id}/check-ins`, check())).error.code).toBe('ROOM_CLOSED');
    expect((await a.call('GET', `/tickets/${room.id}`)).status).toBe(200);
    const other = (await a.room()).room.id;
    await a.call('POST', `/rooms/${other}/complete`, { checkIn: check() });
    getStore().db.prepare('UPDATE rooms SET autoCloseAt = ? WHERE id = ?').run(iso(Date.now() - 1), other);
    await stop(http); closeStores(); await serve();
    expect(getStore().room(other).status).toBe('closed');
    expect(getStore().timer.hasRef()).toBe(false);
    // Invoke the exact registered interval callback without waiting a minute or mocking HTTP timers.
    const interval = getStore().timer as unknown as { _onTimeout: () => void; _idleTimeout: number };
    expect(interval._idleTimeout).toBe(60_000);
    const latest = (await a.room()).room.id;
    await a.call('POST', `/rooms/${latest}/complete`, { checkIn: check() });
    getStore().db.prepare('UPDATE rooms SET autoCloseAt = ? WHERE id = ?').run(iso(Date.now() - 1), latest);
    interval._onTimeout();
    expect(getStore().room(latest).status).toBe('closed');
    const feed = (await a.call<FeedDTO>('GET', `/rooms/${other}/feed`)).data.items;
    expect(feed.filter(item => item.kind === 'system' && item.event === 'closed')).toHaveLength(1);
  });

  it('streams text and check-in cards with unique stable cursors, including equal timestamps', async () => {
    const a = new Client(), stranger = new Client(); await a.onboard(); await stranger.onboard();
    const { room } = await a.room();
    const initial = (await a.call<FeedDTO>('GET', `/rooms/${room.id}/feed`)).data;
    expect((await stranger.call('GET', `/rooms/${room.id}/feed`)).status).toBe(403);
    const first = await a.call('POST', `/rooms/${room.id}/messages`, { content: '  米色外套，桥边见  ' });
    expect(first.status).toBe(201);
    const uploaded = await a.image(await png()); expect(uploaded.status).toBe(201);
    const card = await a.call<CheckInResultDTO>('POST', `/rooms/${room.id}/check-ins`, check('风里都是晚霞', [uploaded.data.url], 2));
    expect(card.data.feedItem).toMatchObject({ kind: 'checkin_card', checkInId: card.data.checkIn.id, stepIndex: 2, images: [uploaded.data.url] });
    expect((await a.call('POST', `/rooms/${room.id}/check-ins`, check('错的站点', [], 3))).status).toBe(400);
    // Force the last two messages to share a timestamp; their durable unique IDs break the tie.
    getStore().db.prepare("UPDATE feed SET createdAt = ? WHERE roomId = ? AND kind != 'system'").run(iso(Date.now() + 10), room.id);
    const next = (await a.call<FeedDTO>('GET', `/rooms/${room.id}/feed?after=${initial.nextAfter}&limit=1`)).data;
    expect(next.items).toHaveLength(1); expect(next.hasMore).toBe(true);
    const last = (await a.call<FeedDTO>('GET', `/rooms/${room.id}/feed?after=${next.nextAfter}&limit=1`)).data;
    expect(last.items[0]?.kind).toBe('checkin_card'); expect(last.hasMore).toBe(false);
    const idle = (await a.call<FeedDTO>('GET', `/rooms/${room.id}/feed?after=${last.nextAfter}`)).data;
    expect(idle).toEqual({ items: [], nextAfter: last.nextAfter, hasMore: false });
    await a.call('POST', `/rooms/${room.id}/messages`, { content: '同一毫秒也不能漏掉' });
    expect((await a.call<FeedDTO>('GET', `/rooms/${room.id}/feed?after=${last.nextAfter}`)).data.items).toHaveLength(1);
    const latest = (await a.call<FeedDTO>('GET', `/rooms/${room.id}/feed?limit=2`)).data;
    expect(latest.items).toHaveLength(2); expect(latest.hasMore).toBe(false);
    const other = (await a.room()).room.id;
    expect((await a.call('GET', `/rooms/${other}/feed?after=${last.nextAfter}`)).status).toBe(400);
  });

  it('settles atomically without teammate placeholders, retains departed completions and rolls failures back', async () => {
    const a = new Client(), b = new Client(); const firstUser = await a.onboard(); const otherUser = await b.onboard();
    const { room } = await a.room(); await b.call('POST', `/rooms/${room.id}/join`, {});
    expect((await a.call('POST', `/rooms/${room.id}/complete`, {})).error.code).toBe('EMPTY_COMPLETION');
    const photo = (await b.image(await png())).data.url;
    await b.call('POST', `/rooms/${room.id}/check-ins`, check('还没完成的人', [photo]));
    expect((await a.call('POST', `/rooms/${room.id}/complete`, { checkIn: check('不属于我的图', [photo]) })).status).toBe(403);
    expect(getStore().checkIns(room.id, firstUser.id)).toHaveLength(0);
    const store = getStore();
    store.db.exec("CREATE TRIGGER fail_complete BEFORE INSERT ON feed WHEN NEW.kind = 'complete_notice' BEGIN SELECT RAISE(ABORT, 'test rollback'); END");
    expect((await a.call('POST', `/rooms/${room.id}/complete`, { checkIn: check() })).status).toBe(500);
    store.db.exec('DROP TRIGGER fail_complete');
    expect(store.checkIns(room.id, firstUser.id)).toHaveLength(0);
    expect(store.room(room.id).firstCompletedAt).toBeNull();
    const done = await a.call<CompleteResultDTO>('POST', `/rooms/${room.id}/complete`, { checkIn: check() });
    expect(done.status).toBe(200);
    expect(done.data.ticket.completedMembers.map(member => member.user.id)).toEqual([firstUser.id]);
    expect(done.data.ticket.timelineCheckIns).toHaveLength(1);
    expect(done.data.ticket.heroImage).toBe(done.data.ticket.task.coverImage);
    expect(done.data.ticket).toMatchObject({ aiMemoryTitle: '', memorySource: 'local', memoryStatus: 'ready' });
    expect((await a.call('POST', `/rooms/${room.id}/check-ins`, check())).error.code).toBe('ALREADY_COMPLETED');
    expect((await a.call('POST', `/rooms/${room.id}/messages`, { content: '已经收好啦' })).status).toBe(201);
    await a.call('POST', `/rooms/${room.id}/leave`, {});
    expect((await b.call('DELETE', `/rooms/${room.id}/members/${firstUser.id}`)).status).toBe(403);
    const reunited = await a.call<RoomDetailDTO>('POST', `/rooms/${room.id}/join`, {});
    expect(reunited.data.myMembership?.status).toBe('completed');
    expect((await a.call<CompleteResultDTO>('POST', `/rooms/${room.id}/complete`, { checkIn: check('不会再写一次') })).data.feedItem.id).toBe(done.data.feedItem.id);
    await a.call('POST', `/rooms/${room.id}/leave`, {});
    const joined = await b.call<CompleteResultDTO>('POST', `/rooms/${room.id}/complete`, {});
    expect(joined.data.ticket.completedMembers.map(member => member.user.id)).toContain(firstUser.id);
    expect(joined.data.ticket.timelineCheckIns).toHaveLength(2);
    expect(joined.data.ticket.heroImage).toBe(photo);
    expect(joined.data.ticket.completedMembers.map(member => member.user.id)).toContain(otherUser.id);
    const publicTicket = await new Client().call<TicketCard>('GET', `/tickets/${room.id}`);
    expect(publicTicket.status).toBe(200);
    expect((await a.call<UserProfileDTO>('GET', `/users/${firstUser.id}`)).data.ticketCount).toBe(1);
    expect((await a.call<Page<TicketSummaryDTO>>('GET', '/tasks/westbund-outdoor/tickets')).data.items.some(item => item.roomId === room.id)).toBe(true);
    expect(getStore().all("SELECT id FROM feed WHERE roomId = ? AND userId = ? AND kind = 'complete_notice'", room.id, firstUser.id)).toHaveLength(1);
    expect((await a.call<MemoryResultDTO>('POST', `/tickets/${room.id}/memory`, {})).data.status).toBe('ready');
    const anywhere = (await a.room('weekly-book', 2)).room.id;
    expect((await a.call('POST', `/rooms/${anywhere}/complete`, { checkIn: check('一本书', [], 0) })).status).toBe(400);
    expect((await a.call('POST', `/rooms/${anywhere}/complete`, { checkIn: check('今晚读到一句喜欢的话', [], null) })).status).toBe(200);
  });

  it('persists original idempotent responses, conflicts on changed payloads and scopes keys by user/path', async () => {
    const a = new Client(); await a.onboard();
    const payload = { taskId: 'wukang-leaves', capacity: 4, startTime: iso(Date.now() + DAY) }, headers = { 'Idempotency-Key': 'stable-request' };
    const created = await a.call<RoomDetailDTO>('POST', '/rooms', payload, headers), id = created.data.room.id;
    expect((await a.call('POST', '/rooms', { ...payload, capacity: 3 }, headers)).error.code).toBe('IDEMPOTENCY_CONFLICT');
    expect((await a.call('POST', '/rooms', { ...payload, capacity: 100 }, headers)).error.code).toBe('IDEMPOTENCY_CONFLICT');
    const message = await a.call('POST', `/rooms/${id}/messages`, { content: '嗨' }, headers);
    expect((await a.call('POST', `/rooms/${id}/messages`, { content: '嗨' }, headers)).json).toEqual(message.json);
    const checkin = await a.call('POST', `/rooms/${id}/check-ins`, check(), headers);
    expect((await a.call('POST', `/rooms/${id}/check-ins`, check(), headers)).json).toEqual(checkin.json);
    const complete = await a.call('POST', `/rooms/${id}/complete`, {}, headers);
    expect((await a.call('POST', `/rooms/${id}/complete`, {}, headers)).json).toEqual(complete.json);
    expect((await a.call('POST', `/rooms/${id}/complete`, { checkIn: check('新内容') }, headers)).error.code).toBe('IDEMPOTENCY_CONFLICT');
    await stop(http); closeStores(); await serve();
    expect((await a.call('POST', '/rooms', payload, headers)).json).toEqual(created.json);
    const b = new Client(); await b.onboard();
    expect((await b.call<RoomDetailDTO>('POST', '/rooms', payload, headers)).data.room.id).not.toBe(id);
    expect(getStore().all('SELECT * FROM idempotency').length).toBe(5);
  });

  it('decodes real image bytes, rotates/scales/strips metadata, enforces ownership, and rejects invalid or oversized uploads', async () => {
    const a = new Client(), b = new Client(); await a.onboard(); await b.onboard();
    const input = await sharp({ create: { width: 2500, height: 1000, channels: 3, background: '#baad95' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const uploaded = await a.image(input, 'photo-once', 'application/octet-stream');
    expect(uploaded.status).toBe(201);
    expect(uploaded.data).toMatchObject({ width: 768, height: 1920, mimeType: 'image/webp' });
    expect(uploaded.data.url).toMatch(/^\/uploads\/[0-9a-f-]+\.webp$/);
    const file = await readFile(path.join(root, uploaded.data.url));
    const metadata = await sharp(file).metadata();
    expect(metadata.format).toBe('webp'); expect(metadata.exif).toBeUndefined(); expect(metadata.orientation).toBeUndefined();
    const duplicate = await a.image(input, 'photo-once');
    expect(duplicate.json).toEqual(uploaded.json);
    expect((await a.image(await png(), 'photo-once')).error.code).toBe('IDEMPOTENCY_CONFLICT');
    expect((await readdir(path.join(root, 'uploads'))).length).toBe(1);
    const { room } = await b.room();
    expect((await b.call('POST', `/rooms/${room.id}/check-ins`, check('借的图片', [uploaded.data.url]))).status).toBe(403);
    expect((await b.call('POST', `/rooms/${room.id}/check-ins`, check('假图片', ['/uploads/missing.webp']))).status).toBe(400);
    expect((await b.call('POST', `/rooms/${room.id}/check-ins`, check('路径', ['/seed/../private.webp']))).status).toBe(400);
    expect((await a.image(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'))).status).toBe(415);
    expect((await a.image(Buffer.from('not a real jpg'), undefined, 'image/jpeg')).status).toBe(415);
    const gif = await sharp(await png()).gif().toBuffer();
    expect((await a.image(gif, undefined, 'image/png')).status).toBe(415);
    expect((await a.image(Buffer.alloc(LIMITS.imageBytes + 1))).status).toBe(413);
    const huge = await sharp({ create: { width: 6500, height: 6500, channels: 3, background: '#fff' } }).png().toBuffer();
    expect((await a.image(huge)).status).toBe(415);
    const ownedRoom = (await a.room()).room.id;
    expect((await a.call('POST', `/rooms/${ownedRoom}/complete`, { checkIn: check('', [uploaded.data.url]) })).status).toBe(200);
    const webp = await sharp(await png()).webp().toBuffer();
    expect((await a.image(webp)).status).toBe(201);
  });

  it('returns human messages before execution assistance and never retriggers an idempotent replay or join', async () => {
    let release!: (response: Response) => void, requests = 0;
    await stop(http); closeStores(); await serve({ config: { endpoint: 'https://model.test/v1/chat/completions', key: 'mock', model: 'deepseek-chat' },
      fetcher: () => { requests++; return new Promise(resolve => { release = resolve; }); } });
    const client = new Client(), friend = new Client(); await client.onboard(); await friend.onboard();
    const { room } = await client.room();
    expect(requests).toBe(0);
    getStore().db.prepare("UPDATE rooms SET startTime = ?, status = 'active' WHERE id = ?").run(iso(Date.now() - 60_000), room.id);
    await friend.call('POST', `/rooms/${room.id}/join`, {}); expect(requests).toBe(0);
    const body = { content: '先从哪里开始拍' }, headers = { 'Idempotency-Key': 'assistant-first-message' };
    const result = await client.call('POST', `/rooms/${room.id}/messages`, body, headers);
    expect(result.status).toBe(201); // Provider request is still unresolved.
    for (let i = 0; i < 50 && requests === 0; i++) await sleep(2);
    expect(requests).toBe(1);
    expect((await client.call('POST', `/rooms/${room.id}/messages`, body, headers)).json).toEqual(result.json);
    await client.call('POST', `/rooms/${room.id}/messages`, { content: '我先看看' }); expect(requests).toBe(1);
    const memberCount = getStore().members(room.id).length;
    release(new Response(JSON.stringify({ choices: [{ message: { content: '先拍一张远景再补一张近景' } }] })));
    for (let i = 0; i < 50 && !getStore().feedRows(room.id).some(item => item.kind === 'assistant'); i++) await sleep(2);
    const feed = (await client.call<FeedDTO>('GET', `/rooms/${room.id}/feed`)).data;
    expect(feed.items.filter(item => item.kind === 'assistant')).toMatchObject([{ userId: null, user: null, content: '先拍一张远景再补一张近景' }]);
    expect(getStore().members(room.id)).toHaveLength(memberCount);
  });

  it('returns local tickets immediately while AI times out/fails, accepts plain text, and rejects stale revisions', async () => {
    let mode: 'hang' | 'bad' | 'good' | 'race' | 'failure' = 'hang';
    const pending: import('node:http').ServerResponse[] = [];
    const ai = createServer((req, res) => {
      req.resume();
      if (mode === 'hang') return;
      if (mode === 'race') { pending.push(res); return; }
      if (mode === 'failure') { res.writeHead(503).end(); return; }
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: mode === 'bad' ? '<script>bad</script>' : '晚霞轻轻落进我们的口袋' } }] }));
    });
    extras.push(ai); ai.listen(0, '127.0.0.1'); await once(ai, 'listening');
    const address = ai.address(); if (!address || typeof address === 'string') throw new Error();
    process.env.AI_BASE_URL = `http://127.0.0.1:${address.port}/v1`;
    process.env.AI_API_KEY = 'test-key'; process.env.AI_TIMEOUT_MS = '120';
    const a = new Client(), b = new Client(); await a.onboard(); await b.onboard();
    const { room } = await a.room(); await b.call('POST', `/rooms/${room.id}/join`, {});
    const done = await a.call<CompleteResultDTO>('POST', `/rooms/${room.id}/complete`, { checkIn: check() });
    expect(done.data.ticket).toMatchObject({ aiMemoryTitle: '', memorySource: 'local', memoryStatus: 'ready' });
    expect(getStore().memory(room.id).status).toBe('pending');
    await settled(room.id);
    expect(getStore().memory(room.id).source).toBe('local');
    for (const nextMode of ['bad', 'failure'] as const) {
      mode = nextMode;
      await a.call('POST', `/tickets/${room.id}/memory`, {}); await settled(room.id);
      expect(getStore().memory(room.id).title).toBe(done.data.ticket.aiMemoryTitle);
    }
    mode = 'good'; await a.call('POST', `/tickets/${room.id}/memory`, {}); await settled(room.id);
    expect(getStore().memory(room.id)).toMatchObject({ source: 'ai', title: '晚霞轻轻落进我们的口袋' });
    mode = 'race'; process.env.AI_TIMEOUT_MS = '1000';
    await a.call('POST', `/tickets/${room.id}/memory`, {});
    for (let i = 0; i < 50 && pending.length === 0; i++) await sleep(5);
    const stale = pending[0]; expect(stale).toBeTruthy();
    mode = 'bad'; await b.call('POST', `/rooms/${room.id}/complete`, { checkIn: check('还有后来赶到的晚风') });
    stale!.end(JSON.stringify({ choices: [{ message: { content: '这句属于旧的票根成果' } }] }));
    await settled(room.id);
    const final = (await a.call<TicketCard>('GET', `/tickets/${room.id}`)).data;
    expect(final.completedMembers).toHaveLength(2); expect(final.memorySource).toBe('local');
    expect(final.aiMemoryTitle).not.toBe('这句属于旧的票根成果');
  });
});
