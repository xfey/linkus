import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import type { CreateSessionRequest, UpdateProfileRequest, User } from '../shared/contracts';
import { DAY, iso } from './db';
import { fail } from './errors';
import { catalog } from './seed/catalog';
import type { Store } from './store';

const COOKIE = 'linkus_session';
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
function token(req: Request) {
  const raw = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  return raw && /^[a-f0-9]{64}$/.test(raw) ? raw : null;
}
export function sameOrigin(req: Request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  const site = req.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') fail(403, 'FORBIDDEN', '请在当前页面里操作');
  const expected = process.env.LINKUS_PUBLIC_ORIGIN ?? `${req.protocol}://${req.get('host')}`;
  const origin = req.get('origin');
  const referer = req.get('referer');
  try {
    if (origin ? new URL(origin).origin !== new URL(expected).origin : referer ? new URL(referer).origin !== new URL(expected).origin : site !== 'same-origin') {
      fail(403, 'FORBIDDEN', '请在当前页面里操作');
    }
  } catch { fail(403, 'FORBIDDEN', '请在当前页面里操作'); }
}
export class Sessions {
  constructor(private store: Store) {}
  current(req: Request): User | null {
    const cookie = token(req);
    if (!cookie) return null;
    const row = this.store.one<{ userId: string }>('SELECT userId FROM sessions WHERE tokenHash = ? AND expiresAt > ?', hash(cookie), iso());
    return row ? this.store.user(row.userId) : null;
  }
  private set(req: Request, res: Response, userId: string) {
    const old = token(req);
    if (old) this.store.db.prepare('DELETE FROM sessions WHERE tokenHash = ?').run(hash(old));
    const secret = randomBytes(32).toString('hex');
    this.store.db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(hash(secret), userId, iso(), iso(Date.now() + 30 * DAY));
    res.cookie(COOKIE, secret, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 30 * DAY,
      secure: req.secure || process.env.LINKUS_PUBLIC_ORIGIN?.startsWith('https://') === true });
    return { user: this.store.user(userId) };
  }
  private avatar(value: string) {
    if (!catalog.avatars.some(item => item.url === value) || !existsSync(path.resolve('server/assets', value.slice('/seed/'.length)))) {
      fail(400, 'VALIDATION_ERROR', '请选择列表里的头像');
    }
  }
  create(req: Request, res: Response, input: CreateSessionRequest) {
    this.avatar(input.avatar);
    return this.store.atomic(() => {
      const nickname = input.nickname.trim();
      const existing = this.store.one<{ id: string; demo: number }>('SELECT id,demo FROM users WHERE nickname = ? ORDER BY demo DESC, joinedAt ASC LIMIT 1', nickname);
      const id = existing?.id ?? `user_${randomUUID()}`;
      if (existing) {
        this.store.db.prepare('UPDATE users SET interestTags = ?, avatar = CASE WHEN demo = 0 THEN ? ELSE avatar END WHERE id = ?')
          .run(JSON.stringify(input.interestTags), input.avatar, id);
      } else {
        this.store.db.prepare('INSERT INTO users VALUES (?,?,?,?,?,0)').run(id, nickname, input.avatar, JSON.stringify(input.interestTags), iso());
      }
      return this.set(req, res, id);
    });
  }
  switch(req: Request, res: Response, userId: string) {
    if (!this.store.one('SELECT 1 FROM users WHERE id = ? AND demo = 1', userId)) fail(403, 'FORBIDDEN', '请选择列表里的体验身份');
    return this.store.atomic(() => this.set(req, res, userId));
  }
  update(userId: string, input: UpdateProfileRequest) {
    if (input.avatar) this.avatar(input.avatar);
    return this.store.atomic(() => {
      const user = { ...this.store.user(userId), ...input };
      if (input.nickname !== undefined && this.store.one('SELECT 1 FROM users WHERE nickname = ? AND id != ?', user.nickname, userId)) {
        fail(409, 'CONFLICT', '这个昵称已经被用过了，换一个吧');
      }
      this.store.db.prepare('UPDATE users SET nickname = ?, avatar = ?, interestTags = ? WHERE id = ?').run(user.nickname, user.avatar, JSON.stringify(user.interestTags), userId);
      return this.store.user(userId);
    });
  }
}
