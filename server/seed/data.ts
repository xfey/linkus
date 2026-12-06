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
    ['sinan_clue', '暗号：顺着墙上的树影走，找那扇被藤蔓藏住的小窗。'],
    ['autumn_wall', '揭晓啦，原来大家都路过了这块不起眼的红砖转角。'],
  ],
  'wukang-leaves': [
    ['five_leaves', '最难找的紫红色，竟然藏在邮筒边。'],
    ['autumn_wall', '红砖墙下排开五片叶子，今天的秋天很完整。'],
  ],
  'suzhou-postcard': [
    ['suzhou_skyline', '我抽到胶片暖橘，把今天的晚霞收进第一格明信片。'],
    ['river_reflect', '水面倒影这一签没白抽，老房子像一幅会动的油画。'],
    ['suzhou_golden', '光影剪影这格拍好了，三张拼起来，才发现我们看的是同一片晚霞。'],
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
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM metadata WHERE key = 'seed:v1'").get()) return;
    const users = people.map(person => ({ id: `demo-${person.id}`, nickname: person.nickname,
      avatar: catalog.avatars.find(avatar => avatar.id === person.id)!.url,
      interestTags: person.tags, joinedAt: iso(now - (person.days - 1) * DAY - 3_600_000) } satisfies User));
    for (const user of users) db.prepare('INSERT INTO users VALUES (@id,@nickname,@avatar,@interestTags,@joinedAt,1)')
      .run({ ...user, interestTags: JSON.stringify(user.interestTags) });
    for (const task of tasks) db.prepare('INSERT INTO tasks VALUES (?,?)').run(task.id, JSON.stringify(task));

    const feed = (roomId: string, userId: string | null, time: number, data: Partial<RoomFeedItem>) => {
      const item = { id: eventId(db, 'feed'), roomId, userId, content: '', images: [], stepIndex: null, createdAt: iso(time), ...data } as RoomFeedItem;
      insertFeed(db, item);
    };
    const checkIn = (roomId: string, userId: string, taskId: string, node: number, time: number) => {
      const task = tasks.find(task => task.id === taskId)!;
      const [photo, note] = notes[taskId]![roomId === 'memory-sunset-2' && node === 0 ? 2 : node % notes[taskId]!.length]!;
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

    const history: [string, string, number, string[], string][] = [
      ['memory-leaves-1', 'wukang-leaves', 10, ['aman', 'chen'], '红砖墙下的五种秋天'],
      ['memory-sunset-1', 'suzhou-postcard', 9, ['chen', 'lin', 'aman'], '抽到暖橘色，把晚霞寄给你'],
      ['memory-anfu', 'anfu-gems', 7, ['lin', 'zhou'], '你带路的那家店，我已经偷偷记下'],
      ['memory-westbund', 'westbund-outdoor', 6, ['chen', 'zhou'], '沿江走三站，把心事交给江风'],
      ['memory-wish', 'city-wish', 3, ['lin', 'lu'], '替远方的你，走过这条上海小街'],
      ['memory-book', 'weekly-book', 2, ['zhou', 'lu'], '隔着城市，交换一个折角'],
      ['memory-perspectives', 'wukang-perspectives', 5, ['aman', 'lin'], '换个机位，认识你眼里的武康大楼'],
      ['memory-sunset-2', 'suzhou-postcard', 2, ['chen', 'aman', 'lu'], '最后一格，是你镜头里的那道光'],
    ];
    for (const [id, taskId, days, members, title] of history) {
      const start = now - days * DAY - 3_600_000;
      const first = createRoom(id, taskId, members, start, tasks.find(task => task.id === taskId)!.capacityRange[1], true, '那天，和新朋友慢慢走了一段。')!;
      members.forEach((user, index) => {
        const nodeCount = tasks.find(task => task.id === taskId)!.type === 'route' ? 3 : 1;
        for (let node = 0; node < nodeCount; node++) checkIn(id, `demo-${user}`, taskId, nodeCount === 1 ? index : node, start + (12 + node * 17 + index * 2) * 60_000);
        feed(id, `demo-${user}`, first + index * 60_000, { kind: 'complete_notice', ticketRoomId: id, content: '完成了这次小任务，留下一张共同票根' });
      });
      db.prepare('INSERT INTO ticket_memories VALUES (?,?,?,?,?,?)').run(id, title, 'local', 'ready', members.length, iso(first + (members.length - 1) * 60_000));
      feed(id, null, first + DAY, { kind: 'system', event: 'closed', content: '这次小队已归档，回忆留在票根里' });
    }
    const shanghaiYear = new Date(now + 8 * 3_600_000).getUTCFullYear();
    const thisNewYear = Date.UTC(shanghaiYear, 11, 31, 15); // Shanghai 12/31 23:00.
    const nextNewYear = thisNewYear >= now ? thisNewYear : Date.UTC(shanghaiYear + 1, 11, 31, 15);
    const openRooms: [string, string, string[], number, number, string][] = [
      ['room-wukang-afternoon', 'wukang-perspectives', ['aman', 'lin'], 90, 4, '武康大楼街角碰头，我背米色帆布包，拍完一起换机位。'],
      ['room-wukang-tomorrow', 'wukang-perspectives', ['zhou'], 1440, 4, '每人带一个秘密机位，慢慢走，不赶路。'],
      ['room-suzhou-now', 'suzhou-postcard', ['chen', 'aman', 'lin'], -35, 4, '外白渡桥北口栏杆旁，手里拿杯咖啡。'],
      ['room-wish-now', 'city-wish', ['lin', 'zhou', 'chen'], -20, 4, '在这里认领一个心愿，路过时替远方朋友去看看。'],
      ['room-new-year-eve', 'new-year-eve', ['lu', 'zhou'], (nextNewYear - now) / 60_000, 6, '12 月 31 日晚 11 点见，带一句想留给新年的话来。'],
    ];
    for (const [id, taskId, members, minutes, capacity, note] of openRooms) {
      const start = now + minutes * 60_000;
      createRoom(id, taskId, members, start, capacity, false, note);
      // Warm-up conversations are always in the past, even when the room starts tomorrow.
      db.prepare('UPDATE room_members SET joinedAt = ? WHERE roomId = ?').run(iso(now - 50 * 60_000), id);
      db.prepare('UPDATE feed SET createdAt = ? WHERE roomId = ?').run(iso(now - 50 * 60_000), id);
      const warmup = taskId === 'suzhou-postcard' ? '我到桥边啦，盲抽到胶片暖橘，你们抽到什么？'
        : taskId === 'city-wish' ? '我认领了替朋友看看那家老店，今天正好路过。你们想托我带回什么画面？'
        : taskId === 'new-year-eve' ? '先约好跨年那晚见！我可能在窗边，你们会在哪里迎接新年？'
        : '先在这里碰个头，慢慢来，不用赶。';
      feed(id, `demo-${members[0]}`, now - 40 * 60_000, { kind: 'text', content: warmup });
      if (members[1]) feed(id, `demo-${members[1]}`, now - 38 * 60_000, { kind: 'text', content: '收到！已经开始期待今天的小发现了。' });
      if (minutes < 0) {
        checkIn(id, `demo-${members[0]}`, taskId, 0, now - 8 * 60_000);
        feed(id, `demo-${members[1]}`, now - 5 * 60_000, { kind: 'text', content: taskId === 'suzhou-postcard' ? '暖橘这格好好看，我带着水面倒影这签，下一站一起走！' : '看到老店还在，好安心。我也去替你探探那家小书店。' });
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
}
