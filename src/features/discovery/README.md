# Track B

唯一可写范围为此目录（包括测试、fixtures、CSS Modules、素材）。保留 index.tsx 导出：OnboardingPage、DiscoverPage、DiscoveryOverlays。

实现新人引导2×4、发现页默认收起筛选、紧凑组队底条、同级加入/创建抽屉和纯票根足迹抽屉。权威契约在仓库根 shared/contracts，客户端在 src/shared/api/client.ts，从具体源文件使用相对路径引用。

从 src/shared/session 读取 useSession；引导调用 onboard，不能自建身份状态。浮层 useOverlays，头像调用 openUser(id)，票根用 routes.ticket(roomId,'footprints')；不导入 D。加入/创建成功清浮层、刷新当前身份查询并 routes.room(roomId)。任务无独立详情页。

已实现：

- `OnboardingPage.tsx`：catalog 驱动的图标、兴趣与头像，至少 1 个、可全选 8 个标签，统一会话提交。
- `DiscoverPage.tsx` / `TaskCard.tsx`：折叠筛选、服务端 facets、16:10 插画封面、叠层头像与聚合小队数。卡片不额外拉每个任务的房间列表。
- `DiscoveryOverlays.tsx`：共享 OSM 预览、顶部足迹入口、同级加入/创建、上海时间、失败后保留草稿和幂等键；从头像档案返回保留表单；足迹纯浏览及共享 URL 跳转。
- 查询均带身份 scope 与 AbortSignal；创建/加入返回只失效发起身份，卸载中止请求。错误在原位显示，401 刷新会话，409 更新组队信息。

轻量验证（不安装依赖）：

```sh
cd /home/ubuntu/projects/linkus-worktrees/track-b
npm run typecheck
npm run check:boundaries
node tools/check-boundaries.mjs --track B --base 37793a3
bash src/features/discovery/discovery.smoke.sh
flock /tmp/linkus-browser.lock bash -lc 'cd /home/ubuntu/projects/linkus-worktrees/track-b && npm run build'
```

冒烟脚本自动持有 `/tmp/linkus-browser.lock`，只开一个 Chromium / 一个页面，以 3102 端口和 `/tmp/linkus-data-b` 启动临时服务，EXIT trap 仅清理自己的进程组。5 项断言覆盖引导、筛选、390/320px 底条、加入/创建与足迹；使用洛杉矶设备时区验证上海时间转换。截图和日志位于本目录 `test-results/`，已被仓库现有规则忽略。

`fixtures.ts` 仅由冒烟脚本导入，通过 `page.route` 返回契约 envelope，不进入生产页面，也不将 501 降级为空社区。`fixtures/*.webp` 是仓库样张的无文字照片裁片，仅供本模块测试；生产照片和头像完全来自 API。

当前已完成阶段 4 集成：真实 Express + SQLite 后端；发布、组队、打卡地图共用 shared/ui/ShanghaiMapView，禁止跨 Track import。发布形态分段固定在滚动区外，真实封面上传，拖钉地名尊重手动编辑；成功原子建任务和首房并进入聊天室。阶段 4 全链路验收见 docs/04-tech-architecture.md。
