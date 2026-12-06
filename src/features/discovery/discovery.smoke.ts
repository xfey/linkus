import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import type { ApiSuccess, CreateRoomRequest, CreateSessionRequest, TaskFilters, User } from '../../../shared/contracts';
import { createRoomSchema, createSessionSchema, taskQuerySchema } from '../../../shared/contracts';
import { catalog, friend, roomDetail, rooms, taskList, tasks, ticket } from './fixtures';

// Use discovery.smoke.sh: one machine-wide lock, one Chromium, one page, no workers.
if (process.env.LINKUS_B_BROWSER_LOCK !== 'held') throw new Error('Run bash src/features/discovery/discovery.smoke.sh to acquire the browser lock.');
const output = 'src/features/discovery/test-results';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles' });
  page.setDefaultTimeout(12_000);
  page.on('pageerror', error => errors.push(error.message));
  let user: User | null = null;
  const sessions: CreateSessionRequest[] = [];
  const creations: { input: CreateRoomRequest; key: string | undefined }[] = [];
  const filtersSeen: TaskFilters[] = [];
  let failCreate = true;
  const unexpected: string[] = [];
  const envelope = <T,>(data: T): ApiSuccess<T> => ({ data, meta: { requestId: 'track-b-smoke' } });
  await page.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    // Vite also serves /src/shared/api/*.ts; those are modules, not HTTP endpoints.
    if (!path.startsWith('/api/')) { await route.continue(); return; }
    let data: unknown;
    let status = 200;
    if (path === '/api/session' && request.method() === 'POST') {
      const input = createSessionSchema.parse(request.postDataJSON());
      sessions.push(input);
      user = { ...input, id: 'viewer', joinedAt: new Date().toISOString() };
      data = { user }; status = 201;
    } else if (path === '/api/session') data = { user };
    else if (path === '/api/catalog') data = catalog;
    else if (path === '/api/me/rooms') data = { items: [] };
    else if (path === '/api/tasks') {
      const filters = taskQuerySchema.parse(Object.fromEntries(url.searchParams));
      filtersSeen.push(filters);
      data = taskList(filters);
    } else if (/^\/api\/tasks\/[^/]+\/rooms$/.test(path)) data = { items: path.includes('/river/') ? rooms : [], total: path.includes('/river/') ? rooms.length : 0, nextCursor: null };
    else if (/^\/api\/tasks\/[^/]+\/tickets$/.test(path)) data = { items: path.includes('/river/') ? [ticket] : [], total: path.includes('/river/') ? 1 : 0, nextCursor: null };
    else if (/^\/api\/tasks\/[^/]+$/.test(path)) data = tasks.find(task => task.id === path.split('/').at(-1));
    else if (path === '/api/rooms/open/join') data = roomDetail(user!);
    else if (path === '/api/rooms' && request.method() === 'POST') {
      const input = createRoomSchema.parse(request.postDataJSON());
      creations.push({ input, key: request.headers()['idempotency-key'] });
      if (failCreate) {
        failCreate = false;
        await route.fulfill({ status: 500, json: { error: { code: 'INTERNAL_ERROR', message: '请重试' }, meta: { requestId: 'create-retry' } } });
        return;
      }
      data = roomDetail(user!, input); status = 201;
    } else if (path === `/api/users/${friend.id}`) data = { user: friend, joinedDays: 12, ticketCount: 1 };
    else if (path === `/api/users/${friend.id}/tickets`) data = { items: [ticket], total: 1, nextCursor: null };
    else {
      unexpected.push(`${request.method()} ${path}`);
      await route.fulfill({ status: 501, json: { error: { code: 'NOT_IMPLEMENTED', message: '未配置的测试请求' }, meta: { requestId: 'unexpected' } } });
      return;
    }
    await route.fulfill({ status, json: envelope(data) });
  });
  await page.route('**/seed/b-fixture/**', async route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1)!;
    if (name.endsWith('.webp')) await route.fulfill({ contentType: 'image/webp', body: await readFile(new URL(`./fixtures/${name}`, import.meta.url)) });
    else await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#e6e3dd"/><circle cx="32" cy="24" r="12" fill="#b1a79c"/><path d="M10 64v-8a22 22 0 0144 0v8" fill="#77776f"/></svg>' });
  });
  const base = 'http://127.0.0.1:3102';

  // 1. Catalog-driven 2×4 onboarding, one or all interests and single submission.
  await page.goto(`${base}/onboarding`);
  const interests = page.getByRole('group', { name: '兴趣标签' });
  await interests.getByRole('button', { name: '压马路', exact: true }).waitFor();
  const grid = await interests.evaluate(element => ({ count: element.children.length, columns: new Set([...element.children].map(child => child.getBoundingClientRect().x)).size }));
  for (const interest of catalog.interests) await interests.getByRole('button', { name: interest.label, exact: true }).click();
  const allSelected = await interests.locator('[aria-pressed="true"]').count() === 8 && await interests.locator(':disabled').count() === 0;
  for (const interest of catalog.interests.filter(item => item.id !== 'walk')) await interests.getByRole('button', { name: interest.label, exact: true }).click();
  await page.getByLabel('昵称', { exact: true }).fill('  阿满  ');
  await page.getByRole('button', { name: '选择小陈头像' }).click();
  await page.waitForTimeout(500); // Let the selection spring settle for the review image.
  await page.screenshot({ path: `${output}/onboarding.png` });
  await page.getByRole('button', { name: '逛逛上海' }).evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
  await page.waitForURL('**/discover');
  await page.getByRole('heading', { name: '碰头' }).waitFor();
  assert.deepEqual({ grid, allSelected, submissions: sessions.length, input: sessions[0] }, { grid: { count: 8, columns: 2 }, allSelected: true, submissions: 1, input: { nickname: '阿满', avatar: catalog.avatars[1]!.url, interestTags: ['walk'] } });
  console.log('PASS 1/5 引导：2×4、1–8 标签、头像昵称、重复提交保护');

  // 2. Collapsed controls, live facets, multidimensional filtering and empty reset.
  const filter = page.getByRole('button', { name: /^筛选/ });
  const initiallyCollapsed = await filter.getAttribute('aria-expanded') === 'false';
  await filter.click();
  const panel = page.getByRole('region', { name: '任务筛选' });
  await panel.getByRole('button', { name: /^路线/ }).click();
  await panel.getByRole('button', { name: /^随手拍/ }).click();
  await page.getByTestId('discovery-task-card').first().waitFor();
  const facet = await panel.getByRole('button', { name: /^路线/ }).textContent();
  await panel.getByRole('button', { name: '45 分钟内', exact: true }).click();
  await page.getByText('暂时没筛到合适的任务').waitFor();
  const empty = await page.getByTestId('discovery-task-card').count() === 0;
  await panel.getByRole('button', { name: '清空筛选' }).click();
  await page.getByTestId('discovery-task-card').nth(2).waitFor();
  await filter.click();
  await panel.waitFor({ state: 'detached' });
  assert.ok(initiallyCollapsed && facet === '路线' && empty && filtersSeen.some(value => value.types?.includes('route') && value.tags?.includes('photo') && value.duration === 'under45') && await page.getByTestId('discovery-task-card').count() === 3);
  console.log('PASS 2/5 筛选：默认折叠、组合条件、facets、空态与清空');

  // 3. The two-line information bar leaves ≥12px beside its fixed CTA, including 320px.
  const layouts = [];
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    layouts.push(...await page.getByTestId('task-footer').evaluateAll(elements => elements.map(element => {
      const info = element.querySelector<HTMLElement>('[data-testid="task-footer-info"]')!;
      const button = element.lastElementChild!;
      return { gap: button.getBoundingClientRect().left - info.getBoundingClientRect().right, rows: info.children.length, contained: button.getBoundingClientRect().right <= element.getBoundingClientRect().right && info.scrollWidth <= info.clientWidth, white: getComputedStyle(element.closest('article')!).backgroundColor === 'rgb(255, 255, 255)' };
    })));
    await page.screenshot({ path: `${output}/discover-${width}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.getByTestId('task-footer').getByText(/份足迹|差\s*\d/).count(), 0);
  assert.ok(layouts.every(layout => layout.gap >= 14 && layout.rows === 2 && layout.contained && layout.white));
  console.log('PASS 3/5 任务卡：390/320px 两行白底条、安全间距、精简组队状态');

  // 4. Same-level join/create cards, full rooms, profile return, Shanghai time and retry.
  await page.getByTestId('discovery-task-card').first().getByRole('button', { name: '参加', exact: true }).click();
  let sheet = page.getByRole('dialog', { name: tasks[0]!.title, exact: true });
  await sheet.getByTestId('public-room-card').first().waitFor();
  const join = sheet.getByRole('button', { name: '加入', exact: true });
  const create = sheet.getByRole('button', { name: '创建', exact: true });
  const buttonSizes = await Promise.all([join, create].map(locator => locator.evaluate(element => ({ height: element.getBoundingClientRect().height, width: element.getBoundingClientRect().width }))));
  const surfaces = await Promise.all([sheet.getByTestId('public-room-card').first(), sheet.getByTestId('create-room-card')].map(locator => locator.evaluate(element => ({ background: getComputedStyle(element).backgroundColor, radius: getComputedStyle(element).borderRadius }))));
  const unlimited = await sheet.getByRole('button', { name: '加入', exact: true }).count() === 2;
  await page.waitForTimeout(500); // Sheet motion is JS-driven, so screenshot animations=disabled cannot settle it.
  await page.screenshot({ path: `${output}/squad.png` });
  await sheet.getByLabel('备注（选填）').fill('穿米白外套');
  await sheet.getByRole('button', { name: '查看小陈的档案' }).first().click();
  const profile = page.getByRole('dialog', { name: '朋友的票根', exact: true });
  await profile.getByRole('button', { name: '关闭抽屉' }).click();
  sheet = page.getByRole('dialog', { name: tasks[0]!.title, exact: true });
  const preserved = await sheet.getByLabel('备注（选填）').inputValue() === '穿米白外套';
  await sheet.getByRole('button', { name: '加入', exact: true }).first().click();
  await page.waitForURL('**/rooms/open');
  await page.goto(`${base}/discover`);
  await page.getByTestId('discovery-task-card').first().getByRole('button', { name: '参加', exact: true }).click();
  sheet = page.getByRole('dialog', { name: tasks[0]!.title, exact: true });
  const wallTime = new Date(Date.now() + 2 * 86400_000 + 8 * 3600_000).toISOString().slice(0, 16);
  await sheet.getByLabel('开始时间（上海时间）').fill(wallTime);
  assert.equal(await sheet.getByLabel('人数上限').count(), 0);
  await sheet.getByLabel('备注（选填）').fill('穿米白外套');
  await sheet.getByRole('button', { name: '创建', exact: true }).click();
  await sheet.getByRole('alert').waitFor();
  const retainedAfterFailure = await sheet.getByLabel('备注（选填）').inputValue() === '穿米白外套';
  await page.screenshot({ path: `${output}/squad-retry.png` });
  await sheet.getByRole('button', { name: '创建', exact: true }).click();
  await page.waitForURL('**/rooms/created');
  assert.ok(JSON.stringify(buttonSizes[0]) === JSON.stringify(buttonSizes[1]) && JSON.stringify(surfaces[0]) === JSON.stringify(surfaces[1]) && unlimited && preserved && retainedAfterFailure && creations.length === 2 && Boolean(creations[0]?.key) && creations[0]?.key === creations[1]?.key && creations[1]?.input.startTime === new Date(`${wallTime}:00+08:00`).toISOString() && creations[1]?.input.capacity === undefined);
  console.log('PASS 4/5 组队：加入/创建同级、无人数上限、档案返回保留草稿、上海时区、幂等重试');

  // 5. Pure footprints browsing, empty state and the shared timeline URL.
  await page.goto(`${base}/discover`);
  await page.getByTestId('discovery-task-card').nth(1).getByRole('button', { name: '参加', exact: true }).click();
  await page.getByRole('button', { name: '查看任务足迹', exact: true }).click();
  await page.getByText('还没有人留下足迹，等你来写第一张票根').waitFor();
  await page.getByRole('dialog').getByRole('button', { name: '关闭抽屉' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '关闭抽屉' }).click();
  await page.getByTestId('discovery-task-card').first().getByRole('button', { name: '参加', exact: true }).click();
  await page.getByRole('button', { name: '查看任务足迹', exact: true }).click();
  const footprints = page.getByRole('dialog', { name: '任务足迹', exact: true });
  await footprints.getByRole('button', { name: `查看${tasks[0]!.title}的时间线` }).waitFor();
  const pure = await footprints.getByRole('button', { name: /我也想玩/ }).count() === 0;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${output}/footprints.png` });
  await footprints.getByRole('button', { name: `查看${tasks[0]!.title}的时间线` }).click();
  await page.waitForURL('**/tickets/history?from=footprints');
  assert.ok(pure && await page.getByRole('dialog').count() === 0 && errors.length === 0 && unexpected.length === 0, JSON.stringify({ errors, unexpected }));
  console.log('PASS 5/5 足迹：纯票根流、空态、无转化按钮、时间线来源与清栈');
} catch (error) {
  console.error('Browser errors:', errors);
  const failedPage = browser.contexts()[0]?.pages()[0];
  if (failedPage) {
    console.error('Page:', await failedPage.locator('body').innerText());
    await failedPage.screenshot({ path: `${output}/failure.png` });
  }
  throw error;
} finally {
  await browser.close();
}
