import { test, expect } from '@playwright/test';
import sharp from 'sharp';
import type { ApiContract, ApiSuccess, OperationName, User, UserProfileDTO } from '../../../../shared/contracts';
import { switchIdentitySchema, updateProfileSchema } from '../../../../shared/contracts';
import { catalog, friend, me, newcomer, readyTicket, ticket, ticketsFor } from './fixtures';

// One browser, one journey, five core assertions. Only the real REST boundary is mocked.
test('Track D · settlement → timeline → profiles → settings', async ({ page }, testInfo) => {
  let currentUser: User = { ...me };
  let savedProfile: unknown = null;
  let identityWrites = 0;
  const unexpected: string[] = [];
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  let releaseTicket!: () => void;
  const ticketGate = new Promise<void>(resolve => { releaseTicket = resolve; });
  await page.addInitScript(({ initialTicket }) => {
    if (location.pathname.endsWith('/complete')) history.replaceState({ ...history.state, usr: { ticket: initialTicket } }, '');
  }, { initialTicket: ticket });
  const mockup = 'docs/mockups/05-ticket-and-timeline.png';
  const river = await sharp(mockup).extract({ left: 414, top: 350, width: 332, height: 245 }).resize(664).webp().toBuffer();
  const bridge = await sharp(mockup).extract({ left: 1114, top: 560, width: 320, height: 88 }).resize(640).webp().toBuffer();
  await page.route('**/seed/memories-smoke/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('.svg')) {
      const color = path.includes('avatar-b') ? '#c3b8a5' : path.includes('avatar-c') ? '#abb8b3' : '#c9cec9';
      await route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${color}"/><circle cx="32" cy="25" r="13" fill="#f0d9c4"/><path d="M17 24Q16 5 33 8Q49 8 47 24" fill="#393731"/><path d="M6 64Q8 40 32 40Q56 40 58 64" fill="#4c5757"/></svg>` });
    } else await route.fulfill({ contentType: 'image/webp', body: path.includes('bridge') ? bridge : river });
  });
  await page.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (!path.startsWith('/api/')) return route.continue();
    const reply = async <K extends OperationName>(_name: K, data: ApiContract[K]['response']) => route.fulfill({ json: { data, meta: { requestId: 'memories-smoke' } } satisfies ApiSuccess<ApiContract[K]['response']> });
    if (path === '/api/session') return reply('session', { user: currentUser });
    if (path === '/api/catalog') return reply('catalog', catalog);
    if (path === '/api/me/rooms') return reply('myRooms', { items: [] });
    if (path === '/api/demo-identities') return reply('identities', { items: [currentUser.id === me.id ? currentUser : me, friend, newcomer] });
    if (path === '/api/session/identity') {
      const input = switchIdentitySchema.parse(request.postDataJSON());
      currentUser = [me, friend, newcomer].find(user => user.id === input.userId)!;
      identityWrites++;
      return reply('switchIdentity', { user: currentUser });
    }
    if (path === '/api/me' && request.method() === 'PATCH') {
      const input = updateProfileSchema.parse(request.postDataJSON());
      savedProfile = input;
      currentUser = { ...currentUser, ...input };
      return reply('updateProfile', currentUser);
    }
    if (path === '/api/tickets/river-room') { await ticketGate; return reply('ticket', readyTicket); }
    const match = /^\/api\/users\/([^/]+)(\/tickets)?$/.exec(path);
    if (match) {
      const userId = match[1]!;
      if (match[2]) return reply('userTickets', ticketsFor(userId, url.searchParams.get('cursor')));
      const user = userId === currentUser.id ? currentUser : [me, friend, newcomer].find(user => user.id === userId)!;
      const profile: UserProfileDTO = { user, joinedDays: userId === newcomer.id ? 1 : 12, ticketCount: ticketsFor(userId, null).total };
      return reply('profile', profile);
    }
    unexpected.push(`${request.method()} ${path}`);
    await route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: '这个接口没有 fixture' }, meta: { requestId: 'memories-smoke' } } });
  });

  await test.step('1 · pending ticket appears before GET, completed companions only', async () => {
    await page.goto('/tickets/river-room/complete');
    await page.getByRole('heading', { name: ticket.aiMemoryTitle }).waitFor();
    await page.screenshot({ path: testInfo.outputPath('settlement.png') });
    expect({
      instantMemory: await page.getByRole('heading', { name: ticket.aiMemoryTitle }).isVisible(),
      companions: await page.getByText('2 人同行').isVisible(),
      avatars: await page.getByRole('button', { name: /查看.*的档案/ }).count(),
      placeholders: await page.getByText(/小禾|未提交|等待队友/).count(),
      actionsFit: await page.getByRole('button', { name: '收进我的票根' }).evaluate(button => button.getBoundingClientRect().bottom <= innerHeight),
    }).toEqual({ instantMemory: true, companions: true, avatars: 2, placeholders: 0, actionsFit: true });
    releaseTicket();
  });

  await test.step('2 · Shanghai chronology, both authors, image grid and preview', async () => {
    await page.getByRole('heading', { name: readyTicket.aiMemoryTitle }).waitFor();
    await page.getByRole('button', { name: '看时间线详情' }).click();
    await page.getByRole('list', { name: '同行打卡记录' }).waitFor();
    const captions = await page.getByRole('list', { name: '同行打卡记录' }).locator('article p').allTextContents();
    const headings = await page.getByRole('list', { name: '同行打卡记录' }).getByRole('heading').allTextContents();
    await page.getByRole('button', { name: '放大小陈的第 1 张照片' }).first().click();
    await page.getByRole('dialog').waitFor();
    const preview = await page.getByRole('dialog').getByRole('img', { name: '小陈的第 1 张照片' }).isVisible();
    await page.getByRole('button', { name: '关闭抽屉' }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.screenshot({ path: testInfo.outputPath('timeline.png') });
    expect({ captions, headings, preview, self: await page.getByText('阿满 · 我').isVisible(), join: await page.getByRole('button', { name: /我也想玩/ }).count() }).toEqual({
      captions: ['今天的晚霞像橘子汽水', '吹到江风的一瞬间松弛下来了', '老房子在水里像一幅油画'],
      headings: ['17:42 · 站 1 外白渡桥北口', '18:18 · 站 2 邮政博物馆对面河岸'], preview: true, self: true, join: 0,
    });
  });

  await test.step('3 · footprints opens squad; mine has no conversion control', async () => {
    await page.goto('/tickets/river-room?from=footprints');
    await page.getByRole('button', { name: /我也想玩这个任务/ }).click();
    await page.getByRole('dialog').waitFor();
    const squad = await page.getByRole('dialog').isVisible();
    await page.getByRole('button', { name: '关闭抽屉' }).click();
    await page.goto('/tickets/river-room?from=mine');
    await page.getByRole('list', { name: '同行打卡记录' }).waitFor();
    expect({ squad, mineJoin: await page.getByRole('button', { name: /我也想玩/ }).count() }).toEqual({ squad: true, mineJoin: 0 });
  });

  await test.step('4 · profile pagination, user overlay, clear stack into profile source', async () => {
    await page.goto('/me');
    await page.getByRole('button', { name: '加载更多' }).click();
    await page.getByRole('button', { name: '查看武康路凑齐五种颜色的落叶的时间线' }).waitFor();
    const total = await page.getByLabel('3 张票根').isVisible();
    const joined = await page.getByText('加入第 12 天').isVisible();
    await page.getByRole('main').evaluate(main => main.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath('profile.png') });
    await page.getByRole('button', { name: '查看小陈的档案' }).first().click();
    await page.getByRole('dialog', { name: friend.nickname }).waitFor();
    const tags = await page.getByRole('dialog').getByText('翻翻书', { exact: true }).isVisible();
    await page.screenshot({ path: testInfo.outputPath('profile-overlay.png') });
    await page.getByRole('dialog').getByRole('button', { name: `查看${ticket.task.title}的时间线` }).click();
    await page.getByRole('button', { name: /我也想玩/ }).waitFor();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    expect({ total, joined, tags, source: new URL(page.url()).searchParams.get('from'), dialogs: await page.getByRole('dialog').count() }).toEqual({ total: true, joined: true, tags: true, source: 'profile', dialogs: 0 });
  });

  await test.step('5 · edit profile, switch identity, refresh scoped wall to exact empty state', async () => {
    await page.goto('/me/settings');
    await page.getByLabel('昵称', { exact: true }).fill('阿满慢慢走');
    await page.getByRole('button', { name: '头像二', exact: true }).click();
    await page.getByRole('button', { name: '压马路', exact: true }).click();
    await page.getByRole('button', { name: '翻翻书', exact: true }).click();
    await page.getByRole('button', { name: '保存资料' }).click();
    await page.getByRole('heading', { name: '阿满慢慢走' }).waitFor();
    await page.getByRole('link', { name: '设置', exact: true }).click();
    await page.getByRole('button', { name: '切换为小禾', exact: true }).waitFor();
    await page.getByRole('main').evaluate(main => main.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath('settings.png') });
    await page.getByRole('button', { name: '切换为小禾', exact: true }).click();
    await page.getByRole('heading', { name: '小禾', exact: true }).waitFor();
    await page.getByText('还没有收集到票根', { exact: true }).waitFor();
    expect({
      savedProfile, identityWrites, identity: currentUser.id,
      empty: await page.getByText('完成第一个任务就会出现在这里', { exact: true }).isVisible(),
      oldTickets: await page.getByRole('button', { name: /的时间线/ }).count(), unexpected, pageErrors,
    }).toEqual({ savedProfile: { nickname: '阿满慢慢走', avatar: catalog.avatars[1]!.url, interestTags: ['photo', 'books'] }, identityWrites: 1, identity: newcomer.id, empty: true, oldTickets: 0, unexpected: [], pageErrors: [] });
  });
});
