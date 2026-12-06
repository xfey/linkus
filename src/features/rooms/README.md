# Track C · 进行中 / 聊天 / 打卡

唯一可写范围为此目录；固定导出位于 `index.tsx`。真实页面只消费共享 API、会话、查询键、URL、OverlayProvider 和 UI 原语，fixture 仅由测试引入。

- `ActiveRoomsPage.tsx`：全部未关闭小队、形态/时间/人数/最近动态、既定空态。
- `ChatRoomPage.tsx`：常驻 LiquidGlass 任务卡、四类消息、输入胶囊、成员档案意图、移出与退出。卡片和独立打卡页使用 `heroIds.task(roomId)`。
- `room-data.ts`：身份隔离查询、前台在线 3 秒增量 feed、立即追完 hasMore、ID 去重、有序合并、写请求同内容重试复用幂等键。401 刷新会话；403/409 刷新房间。
- `CheckInPage.tsx`：各站独立草稿、最多 4 张 JPEG/PNG/WebP 文件预览/上传/移除/重试、图文校验、单站同步、原子完成与 settlement 跳转。失败保留草稿，离开清理对象 URL 和上传请求。完成失效发起身份的完整缓存。
- `ShanghaiMap.tsx`：手绘简化上海 WGS84 路网/水系；按任务真实节点投影，路线可手动切站，单地标居中。不限地点完全不挂地图。无外部瓦片/SDK/定位校验。
- `rooms.module.css`：仅控制层玻璃、白色内容卡、共享 token、手机容器内悬浮输入框。

## 验证

```sh
npm run typecheck
npm run check:boundaries
node tools/check-boundaries.mjs --track C --base 37793a3
node node_modules/vitest/vitest.mjs run src/features/rooms/room-logic.test.ts --maxWorkers=1 --no-cache
bash src/features/rooms/smoke.sh
flock /tmp/linkus-browser.lock bash -lc 'cd /home/ubuntu/projects/linkus-worktrees/track-c && npm run build'
```

`smoke.sh` 在 `/tmp/linkus-browser.lock` 下独占运行一个 Chromium worker 与一个临时前端服务（PORT=3103、LINKUS_DATA_DIR=/tmp/linkus-data-c），不启动业务数据库；EXIT/INT/TERM trap 清理自己创建的进程组。Vite 缓存、截图和日志都在本目录忽略的 `.artifacts/` 中。不要直接运行未加锁的 Playwright 命令。

`smoke.fixture.ts` 用冻结契约类型和 `page.route('**/api/**', …)` 拦截真实 API 路径；跳过 Vite 的 `/src/shared/api/*.ts` 模块请求。`smoke.spec.ts` 只有 5 个核心断言，串行覆盖多房列表、四类聊天/常驻浮层/游标/发送、SVG 切站/上传移除/打卡、三形态差异，以及房主移出/主动退出/原子完成 URL。Track D 的结算展示与 Track A 的持久化属于后续集成验收；本模块验证到结算 URL 和返回票根缓存。

浏览器 fixture 不等同于真实后端联调；iOS 微信的玻璃光学与软键盘仍需真机验收。
