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
  'wukang-leaves': [
    ['five_leaves', '最难找的紫红色，竟然藏在邮筒边。'],
    ['autumn_wall', '红砖墙下排开五片叶子，今天的秋天很完整。'],
  ],
  'suzhou-sunset': [
    ['suzhou_skyline', '今天的晚霞像橘子汽水，风吹着好舒服。'],
    ['river_reflect', '老房子在水里像一幅会动的油画。'],
    ['suzhou_golden', '路灯亮了，我们还是舍不得走。'],
  ],
  'anfu-details': [
    ['anfu_shops', '全场最佳：门口那把留给路人歇脚的小椅子。'],
    ['reading_desk', '给新朋友挑了本薄薄的散文，地铁上刚好读一篇。'],
    ['autumn_wall', '墙角的光走得比我们慢，多站了一会儿。'],
  ],
  'westbund-breeze': [
    ['bridge_rail', '十五分钟没刷手机，居然一点也不难。'],
    ['river_reflect', '脑子里的待办清单，被风轻轻翻了过去。'],
  ],
  'midnight-corner': [
    ['night_city', '街角亮着灯的小窗，看了让人很安心。'],
    ['night_city', '还好这座城市总有一盏灯陪着晚归的人。'],
  ],
  'weekly-book': [
    ['reading_desk', '《散步去》：想学着把寻常日子过得松一点。'],
    ['reading_desk', '这一页折了个角，等下次坐地铁再读。'],
  ],
};

/** A single version marker makes initialization safe, atomic and non-destructive on restart. */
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

    const history: [string, string, number, string[], string][] = [
      ['memory-leaves-1', 'wukang-leaves', 10, ['aman', 'chen'], '红砖墙下的五种秋天'],
      ['memory-sunset-1', 'suzhou-sunset', 9, ['chen', 'lin', 'aman'], '晚霞落在外白渡桥的第七分钟'],
      ['memory-anfu', 'anfu-details', 7, ['lin', 'zhou'], '小店门前，有一把留给路人的椅子'],
      ['memory-westbund', 'westbund-breeze', 6, ['chen', 'zhou'], '十五分钟，把心事交给江风'],
      ['memory-night', 'midnight-corner', 3, ['lin', 'lu'], '夜里那扇亮着灯的小窗'],
      ['memory-book', 'weekly-book', 2, ['zhou', 'lu'], '隔着城市，交换一个折角'],
      ['memory-leaves-2', 'wukang-leaves', 5, ['aman', 'lin'], '风里捡到的最后一片鹅黄'],
      ['memory-sunset-2', 'suzhou-sunset', 2, ['chen', 'aman', 'lu'], '天黑之前，刚好走到你拍的那道光'],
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
    const openRooms: [string, string, string[], number, number, string][] = [
      ['room-wukang-afternoon', 'wukang-leaves', ['aman', 'lin'], 90, 4, '武康路邮筒旁碰头，我背米色帆布包。'],
      ['room-wukang-tomorrow', 'wukang-leaves', ['zhou'], 1440, 4, '慢慢走，不赶路。'],
      ['room-suzhou-now', 'suzhou-sunset', ['chen', 'aman', 'lin'], -35, 4, '外白渡桥北口栏杆旁，手里拿杯咖啡。'],
      ['room-night-now', 'midnight-corner', ['lu', 'zhou', 'chen'], -20, 6, '各自在喜欢的角落，发张照片就算碰头。'],
      ['room-book-evening', 'weekly-book', ['zhou', 'lu'], 180, 6, '不用读完，带一句喜欢的话来。'],
    ];
    for (const [id, taskId, members, minutes, capacity, note] of openRooms) {
      const start = now + minutes * 60_000;
      createRoom(id, taskId, members, start, capacity, false, note);
      // Warm-up conversations are always in the past, even when the room starts tomorrow.
      db.prepare('UPDATE room_members SET joinedAt = ? WHERE roomId = ?').run(iso(now - 50 * 60_000), id);
      db.prepare('UPDATE feed SET createdAt = ? WHERE roomId = ?').run(iso(now - 50 * 60_000), id);
      feed(id, `demo-${members[0]}`, now - 40 * 60_000, { kind: 'text', content: taskId === 'suzhou-sunset' ? '我到桥边啦，穿米色外套，今天的风刚刚好。' : '先在这里碰个头，慢慢来，不用赶。' });
      if (members[1]) feed(id, `demo-${members[1]}`, now - 38 * 60_000, { kind: 'text', content: '收到！已经开始期待今天的小发现了。' });
      if (minutes < 0) {
        checkIn(id, `demo-${members[0]}`, taskId, 0, now - 8 * 60_000);
        feed(id, `demo-${members[1]}`, now - 5 * 60_000, { kind: 'text', content: taskId === 'suzhou-sunset' ? '这张拍得好好，下一站一起走！' : '好暖，我也去窗边拍一张。' });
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
}
