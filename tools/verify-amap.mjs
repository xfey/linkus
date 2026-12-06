import { chromium, expect } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import path from 'node:path';
import { gcj02ToWgs84, wgs84ToGcj02 } from '../src/shared/ui/geo.ts';

const local = parseEnv(await readFile(process.env.AMAP_ENV_FILE || '.amap.env', 'utf8'));
const secret = process.env.AMAP_SK ?? process.env.AMAP_SECURITY_JS_CODE ?? local.AMAP_SK ?? local.AMAP_SECURITY_JS_CODE;
const jsKey = process.env.AMAP_KEY ?? local.AMAP_KEY;
if (!secret || !jsKey) throw new Error('Real AMap verification requires a JS key and server security code');
const redact = value => [secret, jsKey, encodeURIComponent(secret), encodeURIComponent(jsKey)]
  .reduce((text, token) => text.replaceAll(token, '[redacted]'), String(value));
const origin = `http://127.0.0.1:${process.env.AMAP_TEST_PORT || 3195}`;
const output = path.resolve(process.env.AMAP_SCREENSHOT_DIR || '.data/amap-screenshots');
await mkdir(output, { recursive: true });
const report = { consoleErrors: [], pageErrors: [], httpErrors: [], leaks: [], modes: [], fallbacks: [] };
const metres = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));
const browser = await chromium.launch({ headless: true,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-webgl'] });
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void browser.close().finally(() => process.exit(1)); });
let page;
try {
  // AMap disables WebGL for the default Linux HeadlessChrome UA. Use mobile device
  // emulation, while retaining the real SDK, real network and actual WebGL renderer.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
  await context.addInitScript(() => {
    window.__amapMaps = []; window.__amapDestroyed = 0; window.__amapResized = 0;
    document.addEventListener('load', event => {
      if (!(event.target instanceof HTMLScriptElement) || !event.target.src.startsWith('https://webapi.amap.com/maps?') || !window.AMap) return;
      window.AMap.Map = new Proxy(window.AMap.Map, { construct(target, args) {
        const map = Reflect.construct(target, args);
        window.__amapMaps.push(map);
        const destroy = map.destroy.bind(map), resize = map.resize.bind(map);
        map.destroy = () => { window.__amapDestroyed++; return destroy(); };
        map.resize = () => { window.__amapResized++; return resize(); };
        return map;
      } });
    }, true);
  });
  page = await context.newPage();
  page.setDefaultTimeout(15000);
  let configRequests = 0, sdkRequests = 0, checkingFallback = false;
  const bodyChecks = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname === '/api/map-config') configRequests++;
    if (url.host === 'webapi.amap.com' && url.pathname === '/maps') sdkRequests++;
    if (request.url().includes(secret) || request.url().includes(encodeURIComponent(secret)) || request.postData()?.includes(secret)) report.leaks.push('request');
  });
  page.on('console', message => { if (message.type() === 'error' && !checkingFallback) report.consoleErrors.push(redact(message.text())); });
  page.on('pageerror', error => { report.pageErrors.push(redact(error.message)); });
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.status() >= 400 && !checkingFallback) report.httpErrors.push(`${response.status()} ${url.origin}${url.pathname}`);
    if (url.origin === origin || (url.host === 'webapi.amap.com' && url.pathname === '/maps')) {
      const type = response.headers()['content-type'] || '';
      if (/json|javascript|html|text/.test(type)) bodyChecks.push(response.text().then(body => {
        if (body.includes(secret) || body.includes(encodeURIComponent(secret))) report.leaks.push(`response ${url.pathname}`);
      }).catch(() => {}));
    }
  });
  const session = await context.request.post(`${origin}/api/session`, { headers: { origin },
    data: { nickname: '地图验证', avatar: '/seed/avatar_aman.webp', interestTags: ['walk', 'photo'] } });
  expect(session.status()).toBe(201);
  const apiConfig = await (await context.request.get(`${origin}/api/map-config`)).json();
  expect(apiConfig).toMatchObject({ provider: 'amap', serviceHost: '/_AMapService', style: 'amap://styles/whitesmoke', hasSecurityProxy: true });
  expect(JSON.stringify(apiConfig).includes(secret)).toBe(false);

  async function ready(testId) {
    const map = page.getByTestId(testId);
    await expect(map).toHaveAttribute('data-source', 'amap', { timeout: 15000 });
    await expect(map).toHaveAttribute('data-tiles', 'ready', { timeout: 15000 });
    await expect(map.locator('canvas')).toBeVisible();
    // complete precedes the last POI/style repaint in JS API 2.0.
    await page.waitForTimeout(2500);
    expect(await page.evaluate(() => window.__amapMaps.at(-1).getMapStyle())).toBe('amap://styles/whitesmoke');
    expect(await page.evaluate(() => window.AMap.Browser.isWebGL)).toBe(true);
    await expect(map.locator('.amap-logo')).toBeVisible();
    await expect(map.locator('.amap-copyright')).toBeVisible();
    await expect(map.locator('.amap-copyright')).toContainText('AutoNavi');
    await expect(map.getByRole('link', { name: '© 高德地图', exact: true })).toHaveCount(0);
    console.log(`Verified real AMap ${testId}`);
    return map;
  }
  async function pinsMatchStorage(testId) {
    const saved = await page.getByTestId(testId).locator('[data-pin-index]').evaluateAll(nodes => nodes.sort((a, b) => Number(a.dataset.pinIndex) - Number(b.dataset.pinIndex)).map(node => ({ lng: Number(node.dataset.lng), lat: Number(node.dataset.lat) })));
    const rendered = await page.evaluate(() => window.__amapMaps.at(-1).getAllOverlays('marker').sort((a, b) => Number(a.getContent().dataset.pinIndex) - Number(b.getContent().dataset.pinIndex)).map(marker => ({ lng: marker.getPosition().getLng(), lat: marker.getPosition().getLat() })));
    expect(rendered).toHaveLength(saved.length);
    saved.forEach((point, index) => expect(metres(wgs84ToGcj02(point), rendered[index])).toBeLessThan(1));
    return saved;
  }
  async function clickPin(map, index) {
    const pin = map.locator(`[data-pin-index="${index}"]`);
    // The selected SVG's point extends below its painted head.
    await pin.click({ position: { x: 22, y: await pin.getAttribute('aria-pressed') === 'true' ? 22 : 46 } });
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
  }
  await page.goto(`${origin}/discover`);
  await page.getByRole('button', { name: '参加：武康大楼换机位', exact: true }).click();
  let map = await ready('squad-map');
  expect((await map.boundingBox()).height).toBe(148);
  expect(await page.evaluate(() => window.__amapMaps.at(-1).getStatus())).toMatchObject({ dragEnable: false, zoomEnable: false });
  await pinsMatchStorage('squad-map');
  await page.screenshot({ path: path.join(output, '01-amap-squad-preview.png') });
  report.modes.push('preview: Wukang WGS84 → GCJ-02, 148px, readonly, whitesmoke, copyright');
  await page.getByRole('button', { name: '关闭抽屉' }).click();
  await page.getByRole('button', { name: '参加：身边的隐藏角落', exact: true }).click();
  await ready('squad-map'); await pinsMatchStorage('squad-map');
  await page.getByRole('button', { name: '关闭抽屉' }).click();
  await page.getByRole('button', { name: '参加：西岸轻户外漫步', exact: true }).click();
  await ready('squad-map'); await pinsMatchStorage('squad-map');
  await page.getByRole('button', { name: '创建', exact: true }).click();
  await expect(page).toHaveURL(/\/rooms\/[^/]+$/);
  await page.getByTestId('task-float').getByRole('link').click();
  map = await ready('shanghai-map');
  await pinsMatchStorage('shanghai-map');
  await clickPin(map, 1);
  await expect(page.getByRole('group', { name: '选择打卡站点' }).getByRole('button').nth(1)).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('留下此刻').fill('地图联调记录');
  await page.getByRole('button', { name: '发到聊天室', exact: true }).click();
  await expect(map.locator('[data-pin-index="1"]')).toHaveAttribute('data-completed', 'true');
  await page.getByLabel('留下此刻').fill('');
  await clickPin(map, 2);
  await expect(page.getByRole('button', { name: '完成并生成票根', exact: true })).toBeVisible();
  await page.screenshot({ path: path.join(output, '02-amap-checkin-route.png') });
  report.modes.push('checkin: West Bund coordinates, marker station switch, completed tick, final-station CTA');
  await page.getByRole('link', { name: '聊天室', exact: true }).click();
  await page.getByRole('link', { name: '返回进行中' }).click();
  await page.getByRole('link', { name: '发现', exact: true }).click();
  await page.getByRole('button', { name: '发个新玩法', exact: true }).click();
  map = await ready('shanghai-pin-picker');
  await map.scrollIntoViewIfNeeded();
  const box = await map.boundingBox();
  const target = { x: Math.round(box.width * .7), y: Math.round(box.height * .55) };
  const expectedGCJ = await page.evaluate(({ x, y }) => {
    const point = window.__amapMaps.at(-1).containerToLngLat(new window.AMap.Pixel(x, y));
    return { lng: point.getLng(), lat: point.getLat() };
  }, target);
  await map.click({ position: target });
  await expect.poll(async () => metres((await pinsMatchStorage('shanghai-pin-picker'))[0], gcj02ToWgs84(expectedGCJ))).toBeLessThan(1);
  await page.getByRole('button', { name: '路线', exact: true }).click();
  map = await ready('shanghai-pin-picker');
  await map.scrollIntoViewIfNeeded();
  let saved = await pinsMatchStorage('shanghai-pin-picker');
  const pin = map.locator('[data-pin-index="0"]');
  const pinBox = await pin.boundingBox();
  await page.mouse.move(pinBox.x + 22, pinBox.y + 22); await page.mouse.down();
  await page.mouse.move(pinBox.x + 62, pinBox.y + 42, { steps: 12 }); await page.mouse.up();
  await expect.poll(async () => metres((await pinsMatchStorage('shanghai-pin-picker'))[0], saved[0])).toBeGreaterThan(5);
  saved = await pinsMatchStorage('shanghai-pin-picker');
  await pin.focus(); await page.keyboard.press('ArrowRight');
  await expect.poll(async () => metres((await pinsMatchStorage('shanghai-pin-picker'))[0], saved[0])).toBeGreaterThan(1);
  await page.getByRole('button', { name: '加一站', exact: true }).click();
  await expect(map.locator('[data-pin-index]')).toHaveCount(3);
  await page.getByLabel('第 1 站名称').fill('自定集合点');
  await page.getByLabel('任务名', { exact: true }).fill('地图路线验证');
  await page.getByLabel('玩法描述', { exact: true }).fill('验证发布后的坐标保持一致');
  await page.getByRole('group', { name: '兴趣' }).getByRole('button', { name: '压马路', exact: true }).click();
  await map.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(output, '03-amap-create-pick.png') });
  saved = await pinsMatchStorage('shanghai-pin-picker');
  const published = page.waitForResponse(response => response.url() === `${origin}/api/tasks` && response.request().method() === 'POST');
  await page.getByRole('button', { name: '发布玩法', exact: true }).click();
  const publishResponse = await published;
  expect(publishResponse.status()).toBe(201);
  const result = (await publishResponse.json()).data;
  expect(result.task.steps.map(step => step.coordinate)).toEqual(saved);
  expect(result.task.steps[0].name).toBe('自定集合点');
  await page.getByTestId('task-float').getByRole('link').click();
  await ready('shanghai-map');
  expect(await pinsMatchStorage('shanghai-map')).toEqual(saved);
  report.modes.push('pick: click inverse transform, real drag, keyboard, add station, manual name, publish WGS84 persistence');
  expect(configRequests).toBe(1); expect(sdkRequests).toBe(1);
  const lifecycle = await page.evaluate(() => ({ created: window.__amapMaps.length, destroyed: window.__amapDestroyed, resized: window.__amapResized }));
  expect(lifecycle.destroyed).toBe(lifecycle.created - 1); expect(lifecycle.resized).toBeGreaterThan(0);
  report.lifecycle = lifecycle;
  expect(await page.evaluate(() => Object.keys(window._AMapSecurityConfig))).toEqual(['serviceHost']);
  await Promise.all(bodyChecks);
  expect(report.consoleErrors).toEqual([]); expect(report.pageErrors).toEqual([]); expect(report.httpErrors).toEqual([]); expect(report.leaks).toEqual([]);
  await context.close();

  // Fresh contexts exercise the automatic fallback with genuine Leaflet, including
  // a stalled script and an SDK constructor exception. Intentional network failures
  // are kept separate from the zero-error real AMap acceptance above.
  checkingFallback = true;
  for (const failure of ['no-key', 'script-error', 'script-timeout', 'initialization-error']) {
    const fallbackContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const fallbackSession = await fallbackContext.request.post(`${origin}/api/session`, { headers: { origin },
      data: { nickname: '回退验证', avatar: '/seed/avatar_aman.webp', interestTags: ['walk', 'photo'] } });
    expect(fallbackSession.status()).toBe(201);
    const fallbackPage = await fallbackContext.newPage();
    fallbackPage.setDefaultTimeout(15000);
    const errors = []; let requests = 0;
    fallbackPage.on('pageerror', error => errors.push(redact(error.message)));
    fallbackPage.on('request', request => { if (request.url().startsWith('https://webapi.amap.com/maps?')) requests++; });
    if (failure === 'no-key') await fallbackPage.route('**/api/map-config', route => route.fulfill({ json: { provider: 'osm' } }));
    else await fallbackPage.route('https://webapi.amap.com/maps?**', async route => {
      if (failure === 'script-error') await route.abort();
      else if (failure === 'initialization-error') await route.fulfill({ contentType: 'application/javascript', body: 'window.AMap={Map:class {constructor(){throw Error("test init failure")}}};' });
      else { await new Promise(resolve => setTimeout(resolve, 6500)); await route.abort().catch(() => {}); }
    });
    await fallbackPage.goto(`${origin}/discover`);
    await fallbackPage.getByRole('button', { name: '发个新玩法', exact: true }).click();
    const fallbackMap = fallbackPage.getByTestId('shanghai-pin-picker');
    await expect(fallbackMap).toHaveAttribute('data-source', /^(carto|osm)$/, { timeout: 20000 });
    await expect(fallbackMap.locator('[data-pin-index="0"]')).toBeVisible();
    const before = await fallbackMap.locator('[data-pin-index="0"]').getAttribute('data-lng');
    await fallbackMap.scrollIntoViewIfNeeded();
    await fallbackMap.click({ position: { x: 240, y: 130 } });
    await expect(fallbackMap.locator('[data-pin-index="0"]')).not.toHaveAttribute('data-lng', before);
    await expect(fallbackMap).toHaveAttribute('data-tiles', 'ready', { timeout: 20000 });
    expect(errors).toEqual([]); expect(requests).toBe(failure === 'no-key' ? 0 : 1);
    console.log(`Verified fallback ${failure}`);
    report.fallbacks.push(`${failure}: usable Leaflet with real tiles and WGS84 point picking`);
    await fallbackContext.close();
  }
  await writeFile(path.join(output, 'verification.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  if (page && !page.isClosed()) await page.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {});
  await writeFile(path.join(output, 'verification-failure.json'), JSON.stringify({ ...report, error: redact(error.stack) }, null, 2));
  console.error(redact(error.stack)); process.exitCode = 1;
} finally { await browser.close(); }
