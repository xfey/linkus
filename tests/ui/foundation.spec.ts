import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/session', route => route.fulfill({ json: { data: { user: null }, meta: { requestId: 'test' } } }));
});

test('mobile shell, glass, paper cuts and focus-managed spring sheet', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/__ui');
  await expect(page.getByRole('heading', { name: /小事，也值得\s*好好发生。/ })).toBeVisible();
  const viewport = await page.getByTestId('app-viewport').boundingBox();
  expect(viewport?.width).toBe(390);
  const glass = page.getByRole('navigation', { name: '主导航' }).locator('div').first();
  expect(await glass.evaluate(el => getComputedStyle(el).backdropFilter)).toContain('blur(24px)');
  const ticket = page.getByRole('article').locator('div').first();
  expect(await ticket.evaluate(el => getComputedStyle(el).maskImage)).toContain('radial-gradient');
  const open = page.getByRole('button', { name: '打开半屏抽屉' });
  await open.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('同心圆角');
  await expect.poll(() => page.getByTestId('app-scene').evaluate(el => getComputedStyle(el).transform)).not.toBe('none');
  await page.keyboard.press('Tab');
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(open).toBeFocused();
  expect(errors).toEqual([]);
});

test('sheet follows a downward pointer gesture and closes', async ({ page }) => {
  await page.goto('/__ui');
  await page.getByRole('button', { name: '打开材质抽屉' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveCSS('transform', 'none');
  const box = await dialog.boundingBox();
  if (!box) throw new Error('Missing sheet');
  await page.mouse.move(box.x + box.width / 2, box.y + 13);
  await page.mouse.down();
  // Give WebKit a rendering frame per movement, as a physical drag would.
  for (let offset = 20; offset <= 220; offset += 20) {
    await page.mouse.move(box.x + box.width / 2, box.y + offset);
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
  }
  await page.mouse.up();
  await expect(dialog).not.toBeVisible();
});

test('desktop stays centered; reduced-motion remains usable; cross-track overlay hook works', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/__ui');
  const box = await page.getByTestId('app-viewport').boundingBox();
  expect(box?.width).toBe(430);
  expect(box?.x).toBe(505);
  await page.getByRole('button', { name: '查看阿满的档案' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '关闭抽屉' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('identity change refreshes cookie session and resists stale reads', async ({ page }) => {
  const first = { id: 'demo-a', nickname: '阿满', avatar: '/seed/a.webp', interestTags: ['walk', 'books'], joinedAt: '2026-11-01T00:00:00Z' };
  const second = { ...first, id: 'demo-b', nickname: '林夕' };
  let identity = first;
  let deferRead = false;
  let releaseRead: (() => void) | undefined;
  await page.route('**/api/session', async route => {
    const snapshot = identity;
    if (deferRead) await new Promise<void>(resolve => { releaseRead = resolve; });
    await route.fulfill({ json: { data: { user: snapshot }, meta: { requestId: 'read' } } }).catch(() => undefined);
  });
  await page.route('**/api/me/rooms', route => route.fulfill({ json: { data: { items: [] }, meta: { requestId: 'rooms' } } }));
  await page.route('**/api/session/identity', async route => { identity = second; await route.fulfill({ json: { data: { user: second }, meta: { requestId: 'switch' } } }); });
  await page.goto('/__ui');
  await expect(page.getByTestId('session-user')).toHaveText('阿满');
  deferRead = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => Boolean(releaseRead)).toBe(true);
  await page.getByRole('button', { name: '切换测试身份' }).click();
  await expect(page.getByTestId('session-user')).toHaveText('林夕');
  releaseRead?.();
  deferRead = false;
  await expect(page.getByTestId('session-user')).toHaveText('林夕');
  identity = first;
  await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'linkus:identity-changed', newValue: 'other-tab' })));
  await expect(page.getByTestId('session-user')).toHaveText('阿满');
  await page.reload();
  await expect(page.getByTestId('session-user')).toHaveText('阿满');
});
