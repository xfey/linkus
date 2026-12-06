import { expect, test } from '@playwright/test';
import { installRoomsFixture, photoFile } from './smoke.fixture';

// Five checkpoints, one browser/page, no real API writes or external image service.
test('多小队 → 聊天 → 手动切站打卡 → 不限地点 → 退出与完成', async ({ page }, testInfo) => {
  const fixture = await installRoomsFixture(page);
  await test.step('全部未关闭小队以三种形态展示', async () => {
    await page.goto('/active');
    await expect(page.locator('ul a[href^="/rooms/"]')).toHaveCount(3);
  });
  await test.step('顶部玻璃常驻、四类消息与游标增量发送', async () => {
    await page.locator('a[href="/rooms/route"]').click();
    await page.getByRole('textbox', { name: '发一句话' }).fill('我到桥边了');
    await page.getByRole('button', { name: '发送消息' }).click();
    await expect.poll(async () => {
      const glass = page.getByTestId('task-float');
      const pinned = await glass.evaluate(element => {
        const dock = element.parentElement!;
        const style = getComputedStyle(element);
        return getComputedStyle(dock).position === 'sticky' && element.getBoundingClientRect().top < 100 && style.backdropFilter.includes('blur');
      });
      const feedText = await page.getByRole('log').innerText();
      return { pinned, sent: feedText.includes('我到桥边了'), cursor: fixture.requests.some(r => r.path.includes('/feed?after=')), kinds: ['小陈加入了房间', '晚霞像一杯橘子汽水', '林夕留下了一张票根'].every(text => feedText.includes(text)) };
    }).toEqual({ pinned: true, sent: true, cursor: true, kinds: true });
    await page.screenshot({ path: testInfo.outputPath('chat.png') });
  });
  await test.step('OpenStreetMap 切站、真实文件上传与打卡回流', async () => {
    await page.getByTestId('task-float').getByRole('link').click();
    await page.getByRole('group', { name: '选择打卡站点' }).getByRole('button').nth(2).click();
    await page.getByTestId('shanghai-map').getByRole('button', { name: /^2 / }).click();
    await page.getByLabel('选择打卡照片').setInputFiles([photoFile, { ...photoFile, name: 'second.png' }]);
    await page.getByRole('button', { name: '移除照片 2' }).click();
    await page.getByLabel('留下此刻', { exact: false }).fill('路灯亮起来的时候，河面也亮了');
    await page.getByRole('button', { name: '发到聊天室', exact: true }).click();
    await expect.poll(async () => ({
      nodes: await page.getByTestId('shanghai-map').getByRole('button').count(),
      selected: await page.getByTestId('shanghai-map').getByRole('button', { name: /^2 / }).getAttribute('aria-pressed'),
      done: await page.getByTestId('shanghai-map').getByRole('button', { name: /^2 / }).getAttribute('data-completed'),
      saved: fixture.rooms.get('route')?.myCheckIns.map(item => ({ step: item.stepIndex, images: item.images.length, note: item.note })),
    })).toEqual({ nodes: 3, selected: 'true', done: 'true', saved: [{ step: 1, images: 1, note: '路灯亮起来的时候，河面也亮了' }] });
    await page.locator('main').evaluate(element => { element.scrollTop = 0; });
    await page.waitForFunction(() => [...document.querySelectorAll('[data-room-hero]')].every(element => getComputedStyle(element).transform === 'none'));
    await page.screenshot({ path: testInfo.outputPath('check-in.png') });
  });
  await test.step('单地标聚焦与不限地点完全隐去地图', async () => {
    await page.goto('/rooms/landmark/check-in');
    await page.getByTestId('shanghai-map').waitFor();
    const landmarkNodes = await page.getByTestId('shanghai-map').getByRole('button').count();
    const landmarkTabs = await page.getByRole('group', { name: '选择打卡站点' }).count();
    await page.goto('/rooms/anywhere');
    await page.getByTestId('task-float').waitFor();
    const chatText = await page.getByTestId('task-float').innerText();
    await page.getByTestId('task-float').getByRole('link').click();
    await page.getByRole('heading', { name: '任务打卡' }).waitFor();
    await expect.poll(async () => ({ landmarkNodes, landmarkTabs, maps: await page.getByTestId('shanghai-map').count(), countdown: /倒计时|结束时间|剩余\s*\d/.test(await page.locator('main').innerText()), meta: chatText.includes('不限地点') && chatText.includes('2 人在队伍中') })).toEqual({ landmarkNodes: 1, landmarkTabs: 0, maps: 0, countdown: false, meta: true });
    await page.waitForFunction(() => [...document.querySelectorAll('[data-room-hero]')].every(element => getComputedStyle(element).transform === 'none'));
    await page.screenshot({ path: testInfo.outputPath('anywhere.png') });
  });
  await test.step('房主移出、主动退出、原子完成立即到结算 URL', async () => {
    await page.goto('/rooms/route');
    await page.getByRole('button', { name: '小队菜单' }).click();
    await page.getByRole('button', { name: '移出', exact: true }).click();
    await page.getByRole('button', { name: '确认移出' }).click();
    await page.getByRole('button', { name: '确认移出' }).waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: '退出房间', exact: true }).click();
    await page.getByRole('button', { name: '确认退出' }).click();
    await page.waitForURL('**/active');
    const exitPath = new URL(page.url()).pathname;
    await page.locator('a[href="/rooms/anywhere"]').click();
    await page.getByTestId('task-float').getByRole('link').click();
    await page.getByLabel('选择打卡照片').setInputFiles(photoFile);
    await page.getByLabel('留下此刻', { exact: false }).fill('窗外的灯，刚好陪我读完这一页');
    await page.getByRole('button', { name: '完成并生成票根', exact: true }).click();
    await page.waitForURL('**/tickets/anywhere/complete');
    const completion = fixture.requests.find(r => r.path === '/api/rooms/anywhere/complete');
    await expect({ exitPath, settlementPath: new URL(page.url()).pathname, completeBody: completion?.body, idempotent: Boolean(completion?.key), removed: fixture.requests.some(r => r.path.endsWith('/members/friend')), separateCheckIn: fixture.requests.some(r => r.path === '/api/rooms/anywhere/check-ins') }).toEqual({ exitPath: '/active', settlementPath: '/tickets/anywhere/complete', completeBody: { checkIn: { stepIndex: null, images: [expect.stringMatching(/^\/uploads\/fixture-\d+\.webp$/)], note: '窗外的灯，刚好陪我读完这一页' } }, idempotent: true, removed: true, separateCheckIn: false });
  });
});
