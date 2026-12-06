# Track D · 票根与档案

唯一可写范围为本目录。`index.tsx` 保留 `SettlementPage`、`TimelinePage`、`MyProfilePage`、`SettingsPage`、`ProfileOverlays` 五个固定导出。

- `SettlementPage.tsx`：实体票根特写、完成同行人、结算跳转。通过共享 `queryKeys.ticket(identityId, roomId)` 或导航 `state: { ticket: TicketCard }` 即时呈现；再 GET 刷新，pending 记忆每 3 秒在前台静默更新，错误保留已显示的票根。
- `TimelinePage.tsx`：上海时间、createdAt/id 稳定升序、按分钟/站点分组的多人图文、照片预览与头像入口。仅 `from=footprints/profile` 显示 `openSquad(taskId)` 轻胶囊。
- `ProfilePages.tsx` / `components.tsx`：本人档案、共享 UserProfileSheet 他人浮层、共享 TicketStubCard 分页墙、精确空态。进入他人票根先 `closeAll()`；仅被选中卡片启用共享 hero ID。
- `SettingsPage.tsx`：catalog 头像/兴趣、昵称编辑、低调体验身份列表。资料保存与身份切换均走 SessionProvider，禁用重复提交，由 Provider 清缓存、清浮层并更新体验视角。
- `data.ts`：共享 API/query key、带 AbortSignal 的查询、上海日期/分组规则。无生产 fixture、无跨 Track import。

## 验证

```sh
npm run typecheck
npm run check:boundaries
node tools/check-boundaries.mjs --track D --base 37793a3
node node_modules/vitest/vitest.mjs run src/features/memories/data.test.ts
bash src/features/memories/smoke/run.sh
flock /tmp/linkus-browser.lock bash -lc 'cd /home/ubuntu/projects/linkus-worktrees/track-d && npm run build'
```

`smoke/run.sh` 自带全机 `flock /tmp/linkus-browser.lock`，只运行一个 Chromium worker，专属 `PORT=3104`、`LINKUS_DATA_DIR=/tmp/linkus-data-d`。检测端口占用后才启动独立 Node 服务；EXIT/INT/TERM trap 只关闭该脚本启动的服务。无需常驻服务、无需安装依赖。不要直接运行 Playwright 配置而绕过互斥锁。

`smoke/fixtures.ts` 与一个 Playwright 脚本只用于测试。真实 client 不做降级或替换；`page.route('**/api/**')` 内仅拦截 `/api/` 请求，放行 Vite 模块。图片从仓库已有样张在内存裁切，不新增外网素材或修改 docs。5 组关键断言覆盖即时结算无占位、多人节点/放大图、转化来源边界、分页/他人浮层、资料编辑/身份切换后的精确空态。浏览器故意使用洛杉矶时区，验证上海展示不受设备时区影响。

本次为类型化 fixture 浏览器验收；真实 Track A 接口与 B/C 完整流程需在集成分支联验。iOS 微信材质、键盘与手势仍以真机验收为准。
