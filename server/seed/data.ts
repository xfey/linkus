import type Database from 'better-sqlite3';
import type { CheckIn, InterestTag, RoomFeedItem, User } from '../../shared/contracts';
import { DAY, eventId, insertCheckIn, insertFeed, iso } from '../db';
import { catalog, tasks } from './catalog';


const people: { id: string; nickname: string; days: number; tags: InterestTag[] }[] = [
  { id: 'aman', nickname: '阿满', days: 28, tags: ['walk', 'photo', 'books'] },
  { id: 'chen', nickname: '小陈', days: 21, tags: ['photo', 'coffee', 'walk'] },
  { id: 'lin', nickname: '林夕', days: 12, tags: ['nature', 'shops', 'photo'] },
  { id: 'zhou', nickname: '小舟', days: 8, tags: ['books', 'breeze', 'walk'] },
  { id: 'lu', nickname: '陆陆', days: 4, tags: ['night', 'books', 'breeze'] },
];
const notes: Record<string, [string, string][]> = {
  'wukang-perspectives': [
    ['wukang_perspectives', '往树荫里退两步，楼角刚好从叶子中间露出来。我的秘密机位在这里。'],
    ['autumn_wall', '跟着新朋友换到街对面，才发现这栋楼还有这么温柔的一面。'],
  ],
  'sinan-clue': [
    ['real_caohejing_train', ''],
    ['real_train_window', ''],
  ],
  'wukang-leaves': [
    ['five_leaves', '最难找的紫红色，竟然藏在邮筒边。'],
    ['autumn_wall', '红砖墙下排开五片叶子，今天的秋天很完整。'],
  ],
  'suzhou-postcard': [
    ['real_park_walkway', ''],
    ['real_park_chair', ''],
    ['real_caohejing_train', ''],
  ],
  'anfu-gems': [
    ['anfu_shops', '我的私藏小店门口有把小椅子，走累了总想在这里坐一会儿。'],
    ['reading_desk', '队友带路才发现这家小书店，挑本薄散文，地铁上刚好读一篇。'],
    ['autumn_wall', '今天最被种草的就是这扇小窗，下次来，想试试你推荐的那杯。'],
  ],
  'westbund-outdoor': [
    ['westbund_outdoor', '第一站抬头晒了会儿太阳，肩膀已经没那么紧了。'],
    ['river_reflect', '江边歇了五分钟，待办清单被风轻轻翻了过去。'],
    ['bridge_rail', '走到塔吊下面才发现，今天已经把一整段江风装进口袋。'],
  ],
  'city-wish': [
    ['city_wish', '替你去看过了，那家小店还亮着灯，门口的梧桐也还在。'],
    ['anfu_shops', '帮你尝到那款点心啦，外皮很酥。等你回上海，我们再来一次。'],
  ],
  'weekly-book': [
    ['reading_desk', '《散步去》：想学着把寻常日子过得松一点。'],
    ['reading_desk', '这一页折了个角，等下次坐地铁再读。'],
  ],
};

/** Versioned seeds preserve user data and dates across restarts and catalog upgrades. */
export function seedDatabase(db: Database.Database, now = Date.now()) {
  const users = people.map(person => ({ id: `demo-${person.id}`, nickname: person.nickname,
    avatar: catalog.avatars.find(avatar => avatar.id === person.id)!.url,
    interestTags: person.tags, joinedAt: iso(now - (person.days - 1) * DAY - 3_600_000) } satisfies User));
  const feed = (roomId: string, userId: string | null, time: number, data: Partial<RoomFeedItem>) => {
    const item = { id: eventId(db, 'feed'), roomId, userId, content: '', images: [], stepIndex: null, createdAt: iso(time), ...data } as RoomFeedItem;
    insertFeed(db, item);
  };
  const checkIn = (roomId: string, userId: string, taskId: string, node: number, time: number) => {
    const task = tasks.find(task => task.id === taskId)!;
    const [photo, note] = notes[taskId]![node % notes[taskId]!.length]!;
    const item: CheckIn = { id: eventId(db, 'checkin'), roomId, userId,
      stepIndex: task.type === 'anywhere' ? null : task.type === 'landmark' ? 0 : node % task.steps.length,
      images: [`/seed/${photo}.webp`], note, createdAt: iso(time) };
    insertCheckIn(db, item);
    feed(roomId, userId, time, { kind: 'checkin_card', checkInId: item.id, content: note, images: item.images, stepIndex: item.stepIndex });
  };
  const createRoom = (id: string, taskId: string, memberIds: string[], start: number, capacity: number, closed: boolean, note: string) => {
    const first = closed ? start + 70 * 60_000 : null;
    db.prepare('INSERT INTO rooms VALUES (?,?,?,?,?,?,?,?,?)').run(id, taskId, `demo-${memberIds[0]}`, iso(start), capacity, note,
      closed ? 'closed' : start <= now ? 'active' : 'recruiting', first === null ? null : iso(first), first === null ? null : iso(first + DAY));
    memberIds.forEach((user, index) => {
      const userId = `demo-${user}`;
      db.prepare('INSERT INTO room_members VALUES (?,?,?,?,?,?)').run(id, userId, index === 0 ? 'host' : 'member',
        closed ? 'completed' : 'joined', iso(start - (30 - index) * 60_000), first === null ? null : iso(first + index * 60_000));
      feed(id, userId, start - (30 - index) * 60_000, { kind: 'system', event: 'joined', content: `${users.find(u => u.id === userId)!.nickname} 加入了小队` });
    });
    return first;
  };
  const seedHistory = () => {
    const history: [string, string, number, string[], string][] = [
      ['memory-sunset-1', 'suzhou-postcard', 9, ['chen', 'lin', 'aman'], ''],
      ['memory-sinan', 'sinan-clue', 3, ['lin', 'zhou'], ''],
    ];
    for (const [id, taskId, days, members, title] of history) {
      if (db.prepare('SELECT 1 FROM rooms WHERE id = ?').get(id)) continue;
      const start = now - days * DAY - 3_600_000;
      const first = createRoom(id, taskId, members, start, tasks.find(task => task.id === taskId)!.capacityRange[1], true, '')!;
      members.forEach((user, index) => {
        checkIn(id, `demo-${user}`, taskId, index, start + (12 + index * 17) * 60_000);
        feed(id, `demo-${user}`, first + index * 60_000, { kind: 'complete_notice', ticketRoomId: id, content: '完成了这次小任务，留下一张共同票根' });
      });
      db.prepare('INSERT INTO ticket_memories VALUES (?,?,?,?,?,?)').run(id, title, 'local', 'ready', members.length, iso(first + (members.length - 1) * 60_000));
      feed(id, null, first + DAY, { kind: 'system', event: 'closed', content: '这次小队已归档，回忆留在票根里' });
    }
  };
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM metadata WHERE key = 'seed:v1'").get()) return;
    for (const user of users) db.prepare('INSERT INTO users VALUES (@id,@nickname,@avatar,@interestTags,@joinedAt,1)')
      .run({ ...user, interestTags: JSON.stringify(user.interestTags) });
    for (const task of tasks) db.prepare('INSERT INTO tasks VALUES (?,?)').run(task.id, JSON.stringify(task));

    seedHistory();
    const shanghaiYear = new Date(now + 8 * 3_600_000).getUTCFullYear();
    const thisNewYear = Date.UTC(shanghaiYear, 11, 31, 15); // Shanghai 12/31 23:00.
    const nextNewYear = thisNewYear >= now ? thisNewYear : Date.UTC(shanghaiYear + 1, 11, 31, 15);
    const openRooms: [string, string, string[], number, number][] = [
      ['room-wukang-afternoon', 'wukang-perspectives', ['aman', 'lin'], 90, 4],
      ['room-wukang-tomorrow', 'wukang-perspectives', ['zhou'], 1440, 4],
      ['room-suzhou-now', 'suzhou-postcard', ['chen', 'aman', 'lin'], -35, 4],
      ['room-wish-now', 'city-wish', ['lin', 'zhou', 'chen'], -20, 4],
      ['room-new-year-eve', 'new-year-eve', ['lu', 'zhou'], (nextNewYear - now) / 60_000, 6],
    ];
    for (const [id, taskId, members, minutes, capacity] of openRooms) {
      const start = now + minutes * 60_000;
      createRoom(id, taskId, members, start, capacity, false, '');
      // Warm-up conversations are always in the past, even when the room starts tomorrow.
      db.prepare('UPDATE room_members SET joinedAt = ? WHERE roomId = ?').run(iso(now - 50 * 60_000), id);
      db.prepare('UPDATE feed SET createdAt = ? WHERE roomId = ?').run(iso(now - 50 * 60_000), id);
      const warmup = taskId === 'city-wish' ? '今天正好路过那家老店。' : '';
      if (warmup) feed(id, `demo-${members[0]}`, now - 40 * 60_000, { kind: 'text', content: warmup });
      if (minutes < 0) {
        checkIn(id, `demo-${members[0]}`, taskId, 0, now - 8 * 60_000);
        if (taskId === 'city-wish') feed(id, `demo-${members[1]}`, now - 5 * 60_000, { kind: 'text', content: '我也去看看那家小书店。' });
      }
    }
    db.prepare("INSERT INTO metadata VALUES ('seed:v1',?)").run(iso(now));
  }).immediate();
  // Upgrade only the known seed image, retaining user-created records and dates.
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM metadata WHERE key = 'seed:distinct-sunset-covers'").get()) return;
    const images = JSON.stringify(['/seed/suzhou_golden.webp']);
    db.prepare("UPDATE check_ins SET images = ? WHERE roomId = 'memory-sunset-2' AND stepIndex = 0 AND images = ?")
      .run(images, JSON.stringify(['/seed/suzhou_skyline.webp']));
    db.prepare("UPDATE feed SET images = ? WHERE roomId = 'memory-sunset-2' AND kind = 'checkin_card' AND checkInId IN (SELECT id FROM check_ins WHERE roomId = 'memory-sunset-2' AND stepIndex = 0 AND images = ?)").run(images, images);
    db.prepare("INSERT INTO metadata VALUES ('seed:distinct-sunset-covers',?)").run(iso(now));
  }).immediate();
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM metadata WHERE key = 'seed:curated-nine:v2'").get()) return;
    for (const task of tasks) db.prepare('INSERT INTO tasks VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data').run(task.id, JSON.stringify(task));
    // The old West Bund landmark is the middle bench stop of the new route.
    db.prepare("UPDATE check_ins SET stepIndex = 1 WHERE stepIndex = 0 AND roomId IN (SELECT id FROM rooms WHERE taskId = 'westbund-breeze')").run();
    db.prepare("UPDATE feed SET stepIndex = 1 WHERE stepIndex = 0 AND roomId IN (SELECT id FROM rooms WHERE taskId = 'westbund-breeze')").run();
    for (const [previous, current] of Object.entries({ 'suzhou-sunset': 'suzhou-postcard', 'anfu-details': 'anfu-gems', 'westbund-breeze': 'westbund-outdoor', 'midnight-corner': 'new-year-eve' })) {
      db.prepare('UPDATE rooms SET taskId = ? WHERE taskId = ?').run(current, previous);
      db.prepare('DELETE FROM tasks WHERE id = ?').run(previous);
    }
    // Existing rooms, memberships, check-ins and immutable idempotent responses survive.
    db.prepare("INSERT INTO metadata VALUES ('seed:curated-nine:v2',?)").run(iso(now));
  }).immediate();
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM metadata WHERE key = 'seed:concise-copy:v3'").get()) return;
    for (const task of tasks) db.prepare('UPDATE tasks SET data = ? WHERE id = ?').run(JSON.stringify(task), task.id);
    db.prepare("INSERT INTO metadata VALUES ('seed:concise-copy:v3',?)").run(iso(now));
  }).immediate();
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM metadata WHERE key = 'seed:two-histories:v4'").get()) return;
    const formerMeetups = [
      ['room-wukang-afternoon', '武康大楼街角碰头，我背米色帆布包，拍完一起换机位。'],
      ['room-wukang-tomorrow', '每人带一个秘密机位，慢慢走，不赶路。'],
      ['room-suzhou-now', '外白渡桥北口栏杆旁，手里拿杯咖啡。'],
      ['room-wish-now', '在这里认领一个心愿，路过时替远方朋友去看看。'],
      ['room-new-year-eve', '12 月 31 日晚 11 点见，带一句想留给新年的话来。'],
    ];
    for (const [id, note] of formerMeetups) db.prepare("UPDATE rooms SET meetupNote = '' WHERE id = ? AND meetupNote = ?").run(id, note);
    // Only retire named, closed seed rooms; never remove user-created participation.
    const retired = ['memory-leaves-1', 'memory-leaves-2', 'memory-sunset-2', 'memory-anfu', 'memory-westbund', 'memory-night', 'memory-wish', 'memory-book', 'memory-perspectives'];
    for (const roomId of retired) {
      if (!db.prepare("SELECT 1 FROM rooms WHERE id = ? AND status = 'closed'").get(roomId)) continue;
      const members = db.prepare('SELECT userId FROM room_members WHERE roomId = ?').all(roomId) as { userId: string }[];
      if (members.some(member => !users.some(user => user.id === member.userId))) continue;
      db.prepare('DELETE FROM feed WHERE roomId = ? OR ticketRoomId = ?').run(roomId, roomId);
      for (const table of ['ticket_memories', 'check_ins', 'room_members']) db.prepare(`DELETE FROM ${table} WHERE roomId = ?`).run(roomId);
      db.prepare('DELETE FROM rooms WHERE id = ?').run(roomId);
    }
    // Keep one seeded photo per station in the original Suzhou ticket, preserving its date.
    const rows = db.prepare("SELECT id, userId, stepIndex FROM check_ins WHERE roomId = 'memory-sunset-1' ORDER BY createdAt,id").all() as { id: string; userId: string; stepIndex: number }[];
    if (rows.every(row => ['demo-chen', 'demo-lin', 'demo-aman'].includes(row.userId))) {
      const keep = ['demo-chen', 'demo-lin', 'demo-aman'].map((userId, index) => rows.find(row => row.userId === userId && row.stepIndex === index)?.id);
      if (keep.every(Boolean)) for (const row of rows) if (!keep.includes(row.id)) {
        db.prepare('DELETE FROM feed WHERE checkInId = ?').run(row.id);
        db.prepare('DELETE FROM check_ins WHERE id = ?').run(row.id);
      }
    }
    // Replace only legacy seed placeholders with clear illustrations until dedicated photos arrive.
    for (const [index, previous] of [['0', 'suzhou_skyline'], ['1', 'river_reflect'], ['2', 'suzhou_golden']] as const) {
      const [image, note] = notes['suzhou-postcard']![Number(index)]!;
      const replacements = db.prepare("SELECT id FROM check_ins WHERE roomId = 'memory-sunset-1' AND stepIndex = ? AND userId IN ('demo-chen','demo-lin','demo-aman') AND images = ?")
        .all(Number(index), JSON.stringify([`/seed/${previous}.webp`])) as { id: string }[];
      for (const { id } of replacements) {
        const images = JSON.stringify([`/seed/${image}.webp`]);
        db.prepare('UPDATE check_ins SET images = ?, note = ? WHERE id = ?').run(images, note, id);
        db.prepare("UPDATE feed SET images = ?, content = ? WHERE checkInId = ? AND kind = 'checkin_card'").run(images, note, id);
      }
    }
    seedHistory();
    db.prepare("INSERT INTO metadata VALUES ('seed:two-histories:v4',?)").run(iso(now));
  }).immediate();
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM metadata WHERE key = 'seed:visual-clarity:v5'").get()) return;
    // Update only curated titles; retain all task details and user-created tasks.
    for (const task of tasks) db.prepare("UPDATE tasks SET data = json_set(data, '$.title', ?) WHERE id = ?").run(task.title, task.id);
    db.prepare(`UPDATE ticket_memories SET title = '', source = 'local', status = 'ready', revision = revision + 1
      WHERE roomId IN ('memory-sunset-1','memory-sinan') AND title != ''`).run();
    // Match only original seed messages, dated before initial seeding. Real messages,
    // even those sent later using a seeded identity, remain untouched.
    const formerMessages = [
      '收到！已经开始期待今天的小发现了。',
      '我到桥边啦，盲抽到胶片暖橘，你们抽到什么？',
      '我认领了替朋友看看那家老店，今天正好路过。你们想托我带回什么画面？',
      '先约好跨年那晚见！我可能在窗边，你们会在哪里迎接新年？',
      '先在这里碰个头，慢慢来，不用赶。',
      '暖橘这格好好看，我带着水面倒影这签，下一站一起走！',
      '看到老店还在，好安心。我也去替你探探那家小书店。',
    ];
    const removeSeedMessage = db.prepare(`DELETE FROM feed WHERE kind = 'text' AND content = ?
      AND roomId IN ('room-wukang-afternoon','room-wukang-tomorrow','room-suzhou-now','room-wish-now','room-new-year-eve')
      AND userId IN ('demo-aman','demo-chen','demo-lin','demo-zhou','demo-lu')
      AND createdAt < (SELECT value FROM metadata WHERE key = 'seed:v1')`);
    for (const content of formerMessages) removeSeedMessage.run(content);
    db.prepare("INSERT INTO metadata VALUES ('seed:visual-clarity:v5',?)").run(iso(now));
  }).immediate();
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM metadata WHERE key = 'seed:real-tickets:v6'").get()) return;
    for (const task of tasks.filter(task => ['suzhou-postcard', 'sinan-clue'].includes(task.id))) {
      db.prepare('UPDATE tasks SET data = ? WHERE id = ?').run(JSON.stringify(task), task.id);
    }
    // Match only original demo photos in these named seed rooms. Later check-ins,
    // uploads and every real user's participation remain untouched.
    const replacePhoto = (roomId: string, userId: string, before: string, previous: string[], photo: string, stepIndex: number | null) => {
      const rows = db.prepare(`SELECT id, images FROM check_ins WHERE roomId = ? AND userId = ? AND createdAt < ?
        AND EXISTS (SELECT 1 FROM users WHERE id = ? AND demo = 1)`)
        .all(roomId, userId, before, userId) as { id: string; images: string }[];
      for (const row of rows) {
        if (![...previous, photo].some(name => row.images === JSON.stringify([`/seed/${name}.webp`]))) continue;
        const images = JSON.stringify([`/seed/${photo}.webp`]);
        db.prepare("UPDATE check_ins SET images = ?, note = '', stepIndex = ? WHERE id = ?").run(images, stepIndex, row.id);
        db.prepare("UPDATE feed SET images = ?, content = '', stepIndex = ? WHERE checkInId = ? AND kind = 'checkin_card'")
          .run(images, stepIndex, row.id);
      }
    };
    for (const [roomId, taskId, members, formerImages] of [
      ['memory-sunset-1', 'suzhou-postcard', ['chen', 'lin', 'aman'], ['suzhou_postcard', 'westbund_outdoor', 'night_city']],
      ['memory-sinan', 'sinan-clue', ['lin', 'zhou'], ['sinan_clue', 'wukang_perspectives']],
    ] as const) {
      const room = db.prepare('SELECT firstCompletedAt FROM rooms WHERE id = ? AND taskId = ? AND firstCompletedAt IS NOT NULL')
        .get(roomId, taskId) as { firstCompletedAt: string } | undefined;
      if (!room) continue;
      members.forEach((member, index) => {
        const legacy = taskId === 'suzhou-postcard' ? ['suzhou_skyline', 'river_reflect', 'suzhou_golden'][index]! : 'autumn_wall';
        replacePhoto(roomId, `demo-${member}`, room.firstCompletedAt, [formerImages[index]!, legacy], notes[taskId]![index]![0], taskId === 'suzhou-postcard' ? null : 0);
      });
      db.prepare("UPDATE ticket_memories SET title = '', source = 'local', status = 'ready', revision = revision + 1, updatedAt = max(updatedAt, ?) WHERE roomId = ?")
        .run(iso(now), roomId);
    }
    // Retire only the original third seeded participant, and only if no later or
    // user-authored activity exists under that identity in this historical room.
    const formerMember = db.prepare(`SELECT m.joinedAt, m.completedAt FROM room_members m JOIN rooms r ON r.id = m.roomId
      JOIN users u ON u.id = m.userId WHERE m.roomId = 'memory-sinan' AND r.taskId = 'sinan-clue'
      AND m.userId = 'demo-lu' AND u.demo = 1 AND m.role = 'member' AND m.status = 'completed'
      AND m.completedAt = strftime('%Y-%m-%dT%H:%M:%fZ', r.firstCompletedAt, '+2 minutes')`)
      .get() as { joinedAt: string; completedAt: string } | undefined;
    if (formerMember) {
      const checks = db.prepare("SELECT id, images, createdAt FROM check_ins WHERE roomId = 'memory-sinan' AND userId = 'demo-lu'")
        .all() as { id: string; images: string; createdAt: string }[];
      const messages = db.prepare("SELECT id, kind, event, checkInId, createdAt FROM feed WHERE roomId = 'memory-sinan' AND userId = 'demo-lu'")
        .all() as { id: string; kind: string; event: string | null; checkInId: string | null; createdAt: string }[];
      if (checks.length === 1 && checks[0]!.images === JSON.stringify(['/seed/city_wish.webp']) && checks[0]!.createdAt < formerMember.completedAt
        && messages.every(message => (message.kind === 'checkin_card' && message.checkInId === checks[0]!.id && message.createdAt === checks[0]!.createdAt)
          || (message.kind === 'system' && message.event === 'joined' && message.createdAt === formerMember.joinedAt)
          || (message.kind === 'complete_notice' && message.createdAt === formerMember.completedAt))) {
        for (const message of messages) db.prepare('DELETE FROM feed WHERE id = ?').run(message.id);
        db.prepare('DELETE FROM check_ins WHERE id = ?').run(checks[0]!.id);
        db.prepare("DELETE FROM room_members WHERE roomId = 'memory-sinan' AND userId = 'demo-lu'").run();
      }
    }
    const seededAt = (db.prepare("SELECT value FROM metadata WHERE key = 'seed:v1'").get() as { value: string }).value;
    replacePhoto('room-suzhou-now', 'demo-chen', seededAt, ['suzhou_postcard', 'suzhou_skyline'], 'real_park_walkway', null);
    for (const content of ['我到桥边啦。', '下一站一起走！', '我到桥边啦，盲抽到胶片暖橘，你们抽到什么？', '暖橘这格好好看，我带着水面倒影这签，下一站一起走！']) {
      db.prepare(`DELETE FROM feed WHERE roomId = 'room-suzhou-now' AND kind = 'text' AND content = ?
        AND userId IN ('demo-chen','demo-aman','demo-lin') AND createdAt < ?`).run(content, seededAt);
    }
    db.prepare("INSERT INTO metadata VALUES ('seed:real-tickets:v6',?)").run(iso(now));
  }).immediate();
  // Shared by fresh initialization and upgrades; only append to active seed rooms.
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM metadata WHERE key = 'seed:active-ai-hint:v7'").get()) return;
    for (const [roomId, content] of [
      ['room-suzhou-now', '已有第一格，剩下两张可以补中景和细节。'],
      ['room-wish-now', '认领心愿后拍张现场回执照发群里。'],
    ] as const) {
      // Seeding runs before the lifecycle sweep, so also skip overdue rooms.
      if (!db.prepare(`SELECT 1 FROM rooms WHERE id = ? AND status = 'active'
        AND (autoCloseAt IS NULL OR autoCloseAt > ?)
        AND EXISTS (SELECT 1 FROM check_ins WHERE roomId = rooms.id)
        AND NOT EXISTS (SELECT 1 FROM feed WHERE roomId = rooms.id AND kind = 'assistant')`)
        .get(roomId, iso(now))) continue;
      const latest = db.prepare('SELECT createdAt FROM feed WHERE roomId = ? ORDER BY createdAt DESC,id DESC LIMIT 1')
        .get(roomId) as { createdAt: string } | undefined;
      feed(roomId, null, latest ? Date.parse(latest.createdAt) + 1 : now, { kind: 'assistant', content });
    }
    db.prepare("INSERT INTO metadata VALUES ('seed:active-ai-hint:v7',?)").run(iso(now));
  }).immediate();
}
