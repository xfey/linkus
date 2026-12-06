import { createHash, randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { ErrorRequestHandler, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { ApiFailure, ApiSuccess, OperationName, Room, User, UserProfileDTO } from '../shared/contracts';
import { checkInSchema, completeRoomSchema, createRoomSchema, createTaskSchema, createSessionSchema, endpoints, feedQuerySchema, LIMITS, pageQuerySchema, sendMessageSchema, switchIdentitySchema, taskQuerySchema, updateProfileSchema } from '../shared/contracts';
import { canonical } from './cursors';
import { DAY, iso } from './db';
import { Discovery } from './discovery';
import { ApiError, fail } from './errors';
import { prepareImage } from './images';
import { Memories } from './memory';
import { Assistant } from './assistant';
import type { AssistantOptions } from './assistant';
import { createMapConfigRouter } from './map';
export { createAMapServiceRouter } from './map';
import { Rooms } from './rooms';
import { createTask } from './tasks';
import { catalog } from './seed/catalog';
import { sameOrigin, Sessions } from './session';
import { getStore } from './store';
import { calculateBadges } from './badges';

const emptySchema = z.object({}).strict();
const digest = (payload: unknown) => createHash('sha256').update(canonical(payload)).digest('hex');
interface StoredResponse { digest: string; status: number; response: string }

/** Fixed Track A composition entry; the host owns /api, static files and JSON parsing. */
export function createApiRouter(options: { assistant?: AssistantOptions } = {}): Router {
  const router = Router(), store = getStore(), sessions = new Sessions(store), discovery = new Discovery(store), rooms = new Rooms(store), memories = new Memories(store);
  const assistant = new Assistant(store, options.assistant);
  const afterReply = (res: Response, action: () => Promise<void>) => res.once('finish', () => {
    setImmediate(() => { void action().catch(() => {}); });
  });
  const me = (res: Response): User => res.locals.user as User | null ?? fail(401, 'UNAUTHENTICATED', '先选个头像，认识一下吧');
  const viewer = (res: Response) => (res.locals.user as User | null)?.id ?? null;
  const param = (req: Request, name: string): string => z.string().min(1).max(128).parse(req.params[name]);
  const envelope = <T>(res: Response, data: T): ApiSuccess<T> => ({ data, meta: { requestId: res.locals.requestId as string } });
  const send = <T>(res: Response, data: T, status = 200) => res.status(status).json(envelope(res, data));

  router.use(createMapConfigRouter());
  router.use((req, res, next) => {
    res.locals.requestId ??= randomUUID();
    res.setHeader('Cache-Control', 'no-store');
    sameOrigin(req);
    store.maybeSweep();
    res.locals.user = sessions.current(req);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !(req.method === 'POST' && req.path === endpoints.createSession.path)) me(res);
    next();
  });
  const route = (name: OperationName, handler: (req: Request, res: Response) => unknown) => {
    const endpoint = endpoints[name];
    router.route(endpoint.path)[endpoint.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete']((req, res) => {
      // Replay/conflict takes precedence over revalidation of an already accepted request.
      if (['createTask', 'createRoom', 'sendMessage', 'checkIn', 'complete'].includes(name)) {
        const previous = lookup(req, me(res).id, req.body);
        if (previous) return res.status(previous.status).json(JSON.parse(previous.response));
      }
      return handler(req, res);
    });
  };
  const keyFor = (req: Request) => {
    const key = req.get('Idempotency-Key');
    if (key !== undefined && !/^[\x21-\x7e]{1,128}$/.test(key)) fail(400, 'VALIDATION_ERROR', '操作标识不正确，请重试');
    return key;
  };
  const lookup = (req: Request, userId: string, payload: unknown) => {
    const key = keyFor(req);
    if (!key) return undefined;
    const result = store.one<StoredResponse>('SELECT digest,status,response FROM idempotency WHERE userId = ? AND method = ? AND path = ? AND key = ?', userId, req.method, req.path, key);
    if (result && result.digest !== digest(payload)) fail(409, 'IDEMPOTENCY_CONFLICT', '这次重试的内容变了，请重新提交');
    return result;
  };
  const write = <T>(req: Request, res: Response, status: number, payload: unknown, operation: () => T, committed?: (data: T) => void) => {
    const userId = me(res).id;
    const result = store.atomic(() => {
      const previous = lookup(req, userId, payload);
      if (previous) return { status: previous.status, body: JSON.parse(previous.response) as ApiSuccess<T>, replay: true };
      const data = operation(), body = envelope(res, data), key = keyFor(req);
      if (key) store.db.prepare('INSERT INTO idempotency VALUES (?,?,?,?,?,?,?)').run(userId, req.method, req.path, key, digest(payload), status, JSON.stringify(body));
      return { status, body, replay: false };
    });
    if (!result.replay) committed?.(result.body.data);
    res.status(result.status).json(result.body);
    return result.replay;
  };

  route('health', (_req, res) => send(res, { status: 'ok', phase: 'demo' }));
  route('catalog', (_req, res) => send(res, catalog));
  route('session', (_req, res) => send(res, { user: res.locals.user as User | null }));
  route('createSession', (req, res) => send(res, sessions.create(req, res, createSessionSchema.parse(req.body)), 201));
  route('identities', (_req, res) => send(res, { items: store.all<{ id: string }>('SELECT id FROM users WHERE demo = 1 ORDER BY joinedAt,id').map(row => store.user(row.id)) }));
  route('switchIdentity', (req, res) => send(res, sessions.switch(req, res, switchIdentitySchema.parse(req.body).userId)));
  route('updateProfile', (req, res) => send(res, sessions.update(me(res).id, updateProfileSchema.parse(req.body))));
  route('profile', (req, res) => {
    const user = store.user(param(req, 'userId'));
    const ticketRooms = store.userTicketRooms(user.id);
    const hostedRoomCount = store.one<{ count: number }>('SELECT count(*) AS count FROM rooms WHERE hostUserId = ?', user.id)!.count;
    return send(res, { user, joinedDays: Math.max(1, Math.floor((Date.now() - Date.parse(user.joinedAt)) / DAY) + 1),
      ticketCount: ticketRooms.length,
      badges: calculateBadges(user.id, ticketRooms.map(room => store.ticket(room.id)), hostedRoomCount) } satisfies UserProfileDTO);
  });
  route('userTickets', (req, res) => send(res, discovery.tickets('user', param(req, 'userId'), pageQuerySchema.parse(req.query), viewer(res))));
  route('tasks', (req, res) => send(res, discovery.tasks(taskQuerySchema.parse(req.query), res.locals.user as User | null)));
  route('createTask', (req, res) => {
    const input = createTaskSchema.parse(req.body);
    return write(req, res, 201, req.body, () => createTask(store, me(res).id, input));
  });
  route('task', (req, res) => send(res, store.task(param(req, 'taskId'))));
  route('taskRooms', (req, res) => send(res, discovery.rooms(param(req, 'taskId'), pageQuerySchema.parse(req.query), viewer(res))));
  route('taskTickets', (req, res) => send(res, discovery.tickets('task', param(req, 'taskId'), pageQuerySchema.parse(req.query), viewer(res))));
  route('myRooms', (_req, res) => {
    const userId = me(res).id;
    const items = store.all<Room>(`SELECT r.* FROM rooms r JOIN room_members m ON m.roomId = r.id
      WHERE m.userId = ? AND m.status IN ('joined','completed') AND r.status != 'closed' ORDER BY r.startTime,r.id`, userId).map(room => store.summary(room, userId));
    return send(res, { items });
  });
  route('createRoom', (req, res) => {
    const input = createRoomSchema.parse(req.body);
    return write(req, res, 201, req.body, () => rooms.create(me(res).id, input));
  });
  route('room', (req, res) => {
    const id = param(req, 'roomId'), userId = me(res).id;
    rooms.access(id, userId);
    return send(res, store.detail(id, userId));
  });
  route('joinRoom', (req, res) => {
    emptySchema.parse(req.body);
    return send(res, store.atomic(() => rooms.join(param(req, 'roomId'), me(res).id)));
  });
  route('leaveRoom', (req, res) => {
    emptySchema.parse(req.body);
    return send(res, store.atomic(() => rooms.leave(param(req, 'roomId'), me(res).id)));
  });
  route('removeMember', (req, res) => send(res, store.atomic(() => rooms.remove(param(req, 'roomId'), me(res).id, param(req, 'userId')))));
  route('feed', (req, res) => send(res, rooms.feed(param(req, 'roomId'), me(res).id, feedQuerySchema.parse(req.query))));
  route('sendMessage', (req, res) => {
    const input = sendMessageSchema.parse(req.body);
    return write(req, res, 201, req.body, () => rooms.message(param(req, 'roomId'), me(res).id, input.content), item => {
      afterReply(res, () => assistant.onMessage(item));
    });
  });
  route('checkIn', (req, res) => {
    const input = checkInSchema.parse(req.body);
    return write(req, res, 201, req.body, () => rooms.checkIn(param(req, 'roomId'), me(res).id, input), result => {
      afterReply(res, () => assistant.onCheckIn(result.checkIn));
    });
  });
  route('complete', (req, res) => {
    const input = completeRoomSchema.parse(req.body), id = param(req, 'roomId'), userId = me(res).id;
    let fresh = false;
    return write(req, res, 200, req.body, () => {
      fresh = !store.member(id, userId)?.completedAt;
      return rooms.complete(id, userId, input);
    }, () => {
      if (fresh) memories.schedule(id);
      if (fresh && input.checkIn) {
        const checkIn = store.checkIns(id, userId).at(-1)!;
        afterReply(res, () => assistant.onCheckIn(checkIn));
      }
    });
  });
  route('ticket', (req, res) => send(res, store.ticket(param(req, 'roomId'))));
  route('polishMemory', (req, res) => {
    emptySchema.parse(req.body);
    const id = param(req, 'roomId');
    if (!rooms.access(id, me(res).id).completedAt) fail(403, 'FORBIDDEN', '完成后就能为共同票根润色了');
    return send(res, memories.schedule(id));
  });

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITS.imageBytes, files: 1, fields: 0, parts: 2 } }).single('image');
  router.post(endpoints.uploadImage.path, upload, async (req, res) => {
    const userId = me(res).id;
    if (!req.file) fail(400, 'VALIDATION_ERROR', '请选择一张图片');
    const payload = { image: createHash('sha256').update(req.file.buffer).digest('hex') };
    const previous = lookup(req, userId, payload);
    if (previous) { res.status(previous.status).json(JSON.parse(previous.response)); return; }
    const image = await prepareImage(store, req.file.buffer);
    try {
      const replay = write(req, res, 201, payload, () => {
        store.db.prepare('INSERT INTO uploads VALUES (?,?,?,?,?,?)').run(image.result.url, userId, image.result.width, image.result.height, image.result.sizeBytes, iso());
        return image.result;
      });
      if (replay) await image.discard();
    } catch (error) { await image.discard(); throw error; }
  });

  const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    let failure: ApiError;
    if (error instanceof ApiError) failure = error;
    else if (error instanceof z.ZodError) {
      const fieldErrors: Record<string, string[]> = {};
      for (const issue of error.issues) (fieldErrors[issue.path.join('.') || 'body'] ??= []).push(issue.message);
      failure = new ApiError(400, 'VALIDATION_ERROR', '这次填写的内容不太对', fieldErrors);
    } else if (error instanceof multer.MulterError) failure = error.code === 'LIMIT_FILE_SIZE'
      ? new ApiError(413, 'UPLOAD_TOO_LARGE', '图片要小于 10MiB') : new ApiError(400, 'VALIDATION_ERROR', '一次请选择一张图片');
    else {
      console.error('API request failed', res.locals.requestId, error instanceof Error ? error.message : 'unknown error');
      failure = new ApiError(500, 'INTERNAL_ERROR', '暂时没能完成，再试一次吧');
    }
    res.status(failure.status).json({ error: { code: failure.code, message: failure.message, ...(failure.fieldErrors ? { fieldErrors: failure.fieldErrors } : {}) },
      meta: { requestId: res.locals.requestId as string } } satisfies ApiFailure);
  };
  router.use(errors);
  return router;
}
