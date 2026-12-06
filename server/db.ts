import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { CheckIn, RoomFeedItem } from '../shared/contracts';

export const DAY = 86_400_000;
export const iso = (time = Date.now()) => new Date(time).toISOString();
export const present = (status: string | undefined) => status === 'joined' || status === 'completed';

export function openDatabase(dataDir: string) {
  mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
  const db = new Database(path.join(dataDir, 'linkus.sqlite'));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
      INSERT OR IGNORE INTO counters VALUES ('event', 0);
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, nickname TEXT NOT NULL, avatar TEXT NOT NULL,
        interestTags TEXT NOT NULL CHECK(json_valid(interestTags)), joinedAt TEXT NOT NULL,
        demo INTEGER NOT NULL DEFAULT 0 CHECK(demo IN (0,1))
      );
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data))
      );
      CREATE INDEX IF NOT EXISTS tasks_type ON tasks(json_extract(data, '$.type'));
      CREATE TABLE IF NOT EXISTS sessions (
        tokenHash TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id),
        createdAt TEXT NOT NULL, expiresAt TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expiresAt);
      CREATE INDEX IF NOT EXISTS sessions_user ON sessions(userId);
      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY, taskId TEXT NOT NULL REFERENCES tasks(id),
        hostUserId TEXT REFERENCES users(id), startTime TEXT NOT NULL,
        capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 6), meetupNote TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('recruiting','active','closed')),
        firstCompletedAt TEXT, autoCloseAt TEXT,
        CHECK((firstCompletedAt IS NULL) = (autoCloseAt IS NULL)),
        CHECK(hostUserId IS NOT NULL OR status = 'closed')
      );
      CREATE INDEX IF NOT EXISTS rooms_task_start ON rooms(taskId, status, startTime, id);
      CREATE INDEX IF NOT EXISTS rooms_expiry ON rooms(autoCloseAt) WHERE status != 'closed';
      CREATE TABLE IF NOT EXISTS room_members (
        roomId TEXT NOT NULL REFERENCES rooms(id), userId TEXT NOT NULL REFERENCES users(id),
        role TEXT NOT NULL CHECK(role IN ('host','member')),
        status TEXT NOT NULL CHECK(status IN ('joined','completed','left','removed')),
        joinedAt TEXT NOT NULL, completedAt TEXT,
        PRIMARY KEY(roomId,userId),
        CHECK(status != 'completed' OR completedAt IS NOT NULL),
        CHECK(status != 'removed' OR completedAt IS NULL)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS one_present_host ON room_members(roomId)
        WHERE role = 'host' AND status IN ('joined','completed');
      CREATE INDEX IF NOT EXISTS members_user ON room_members(userId, status, roomId);
      CREATE INDEX IF NOT EXISTS members_history ON room_members(userId, completedAt DESC, roomId DESC)
        WHERE completedAt IS NOT NULL;
      CREATE TABLE IF NOT EXISTS check_ins (
        id TEXT PRIMARY KEY, roomId TEXT NOT NULL, userId TEXT NOT NULL,
        stepIndex INTEGER, images TEXT NOT NULL CHECK(json_valid(images)), note TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        FOREIGN KEY(roomId,userId) REFERENCES room_members(roomId,userId)
      );
      CREATE INDEX IF NOT EXISTS check_ins_timeline ON check_ins(roomId, createdAt, id);
      CREATE INDEX IF NOT EXISTS check_ins_member ON check_ins(roomId, userId);
      CREATE TABLE IF NOT EXISTS feed (
        id TEXT PRIMARY KEY, roomId TEXT NOT NULL REFERENCES rooms(id), userId TEXT REFERENCES users(id),
        kind TEXT NOT NULL CHECK(kind IN ('system','text','checkin_card','complete_notice','assistant')),
        content TEXT NOT NULL, images TEXT NOT NULL CHECK(json_valid(images)), stepIndex INTEGER,
        createdAt TEXT NOT NULL, event TEXT CHECK(event IN ('joined','left','removed','host_changed','closed')),
        checkInId TEXT REFERENCES check_ins(id), ticketRoomId TEXT REFERENCES rooms(id),
        CHECK(kind != 'system' OR event IS NOT NULL),
        CHECK(kind IN ('system','assistant') OR userId IS NOT NULL),
        CHECK(kind != 'assistant' OR userId IS NULL),
        CHECK(kind != 'checkin_card' OR checkInId IS NOT NULL),
        CHECK(kind != 'complete_notice' OR ticketRoomId IS NOT NULL)
      );
      CREATE INDEX IF NOT EXISTS feed_cursor ON feed(roomId, createdAt, id);
      CREATE UNIQUE INDEX IF NOT EXISTS one_completion_notice ON feed(roomId,userId) WHERE kind = 'complete_notice';
      CREATE UNIQUE INDEX IF NOT EXISTS one_checkin_notice ON feed(checkInId) WHERE kind = 'checkin_card';
      CREATE TABLE IF NOT EXISTS ticket_memories (
        roomId TEXT PRIMARY KEY REFERENCES rooms(id), title TEXT NOT NULL,
        source TEXT NOT NULL CHECK(source IN ('local','ai')),
        status TEXT NOT NULL CHECK(status IN ('ready','pending')),
        revision INTEGER NOT NULL, updatedAt TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS uploads (
        url TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id),
        width INTEGER NOT NULL, height INTEGER NOT NULL, sizeBytes INTEGER NOT NULL, createdAt TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS uploads_user ON uploads(userId);
      CREATE TABLE IF NOT EXISTS idempotency (
        userId TEXT NOT NULL REFERENCES users(id), method TEXT NOT NULL, path TEXT NOT NULL,
        key TEXT NOT NULL, digest TEXT NOT NULL, status INTEGER NOT NULL, response TEXT NOT NULL,
        PRIMARY KEY(userId,method,path,key)
      );
      CREATE TABLE IF NOT EXISTS assistant_events (
        roomId TEXT NOT NULL REFERENCES rooms(id), triggerKey TEXT NOT NULL, createdAt TEXT NOT NULL,
        PRIMARY KEY(roomId,triggerKey)
      );
      CREATE INDEX IF NOT EXISTS assistant_events_time ON assistant_events(roomId,createdAt DESC);
    `);
    db.prepare('INSERT OR IGNORE INTO metadata VALUES (?,?)').run('cursorSecret', randomBytes(32).toString('hex'));
  }).immediate();
  try {
    // Rebuild only feed, preserving every column and index. FK mode must change
    // outside the transaction; a failed copy/check rolls the entire rebuild back.
    const schema = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'feed'").get() as { sql: string };
    if (!schema.sql.includes("'assistant'")) {
      db.pragma('foreign_keys = OFF');
      try {
        db.transaction(() => {
          const updated = schema.sql.replace(/CREATE TABLE\s+"?feed"?/i, 'CREATE TABLE feed_v2')
            .replace("'system','text','checkin_card','complete_notice'", "'system','text','checkin_card','complete_notice','assistant'")
            .replace("CHECK(kind = 'system' OR userId IS NOT NULL)", "CHECK(kind IN ('system','assistant') OR userId IS NOT NULL), CHECK(kind != 'assistant' OR userId IS NULL)");
          db.exec(updated);
          db.exec(`INSERT INTO feed_v2 (id,roomId,userId,kind,content,images,stepIndex,createdAt,event,checkInId,ticketRoomId)
            SELECT id,roomId,userId,kind,content,images,stepIndex,createdAt,event,checkInId,ticketRoomId FROM feed;
            DROP TABLE feed;
            ALTER TABLE feed_v2 RENAME TO feed;
            CREATE INDEX feed_cursor ON feed(roomId,createdAt,id);
            CREATE UNIQUE INDEX one_completion_notice ON feed(roomId,userId) WHERE kind = 'complete_notice';
            CREATE UNIQUE INDEX one_checkin_notice ON feed(checkInId) WHERE kind = 'checkin_card';`);
          if ((db.pragma('foreign_key_check') as unknown[]).length) throw new Error('Database migration failed foreign key validation');
          db.pragma('user_version = 2');
        }).immediate();
      } finally { db.pragma('foreign_keys = ON'); }
    } else if (Number(db.pragma('user_version', { simple: true })) < 2) db.pragma('user_version = 2');
  } catch (error) { db.close(); throw error; }
  return db;
}

/** Monotonic IDs also order events sharing a millisecond, across process restarts. */
export function eventId(db: Database.Database, prefix: string) {
  const row = db.prepare("UPDATE counters SET value = value + 1 WHERE name = 'event' RETURNING value").get() as { value: number };
  return `${prefix}_${row.value.toString(16).padStart(16, '0')}`;
}
export function insertFeed(db: Database.Database, item: RoomFeedItem) {
  db.prepare(`INSERT INTO feed (id,roomId,userId,kind,content,images,stepIndex,createdAt,event,checkInId,ticketRoomId)
    VALUES (@id,@roomId,@userId,@kind,@content,@images,@stepIndex,@createdAt,@event,@checkInId,@ticketRoomId)`)
    .run({ ...item, images: JSON.stringify(item.images), event: item.kind === 'system' ? item.event : null,
      checkInId: item.kind === 'checkin_card' ? item.checkInId : null,
      ticketRoomId: item.kind === 'complete_notice' ? item.ticketRoomId : null });
}
export function insertCheckIn(db: Database.Database, item: CheckIn) {
  db.prepare(`INSERT INTO check_ins VALUES (@id,@roomId,@userId,@stepIndex,@images,@note,@createdAt)`)
    .run({ ...item, images: JSON.stringify(item.images) });
}
