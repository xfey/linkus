# LinkUs 工作约定

先完整读 `docs/00-overview.md` 至 `docs/04-tech-architecture.md`，并查看 `docs/mockups/*.png`。产品范围以01/03为准；工业设计按一致性和优秀设计原则，不机械复刻样张。

共享工作区说明：可读 `/home/ubuntu/projects/.agents/README.md`；跨机器该文件不存在时以本仓库说明为准。不假定远端备份或 CI 已开启。

## 阶段 1 严格所有权

- A 只改 `server/**`。
- B 只改 `src/features/discovery/**`。
- C 只改 `src/features/rooms/**`。
- D 只改 `src/features/memories/**`。
- `src/app/**`、`src/shared/**`、`shared/**`、`tools/**`、`tests/**`、`docs/**`、根配置与 lockfile 为已冻结共享层，仅集成负责人串行修改。
- 保留各 Track index 的固定导出，业务测试、素材、CSS Modules 都放本 Track 内。禁止跨 Track import；使用共享 API、会话、URL builder、OverlayProvider。
- 并行工作采用独立分支/worktree；根共享依赖已安装，不能自行改依赖锁。需要契约调整时交给集成负责人，不能私自兼容另一套 DTO。

运行 `npm run typecheck`、`npm run check:boundaries`、`node tools/check-boundaries.mjs --track <A|B|C|D> --base <阶段0提交>` 与 `npm run build`。按修改范围运行单元/浏览器验证，不以构建通过代替业务验收。

开发与验证服务按需启动，不常驻运行。各 Agent 自行阅读启动说明，使用自己的端口与数据目录，并在工作结束后关闭自己启动的服务；不要关闭其他 Agent 的进程。

阶段 1–3 已集成，当前阶段 4 由集成负责人串行维护共享层、各 Track、依赖和文档。禁止跨 Track import。产品界面仅提供真实使用流程：设置页只编辑头像、昵称和兴趣，不暴露角色切换、Demo 或调试入口。组队预览、打卡与发布统一使用 shared/ui/ShanghaiMapView（Leaflet / OpenStreetMap），保留来源版权；时间线头像串轴、打卡轻创作区、发现 16 / 9.2 图文分离卡片以 docs/02 最新视觉规范为准。种子历史票根仅「三张照片组成明信片」（不限地点，3 人 / 3 张实拍）与「身边的隐藏角落」（徐汇 · 漕河泾开发区，2 人 / 2 张实拍）两张；note 与 aiMemoryTitle 留空。个人票根和计数只统计本人真正参与完成的房间，新昵称注册后的票根为空。登录仅按 trim 后的昵称匹配既有账号，头像选择不绑定账号；同名预置用户保留原头像与历史票根，设置时昵称不得与他人重名。漕河泾任务封面使用 caohejing_corner.webp。

产品文案按用户定稿，不额外添加介绍短语或预填示例句。引导与设置兴趣至少选 1 个，可全选 8 个；引导身份卡使用普通文档流，输入框字号至少 16px。地图使用参考图的低饱和浅底与柔和路线配色。路线打卡只有一个主按钮：非最后一站「发到聊天室」，最后一站「完成并生成票根」，不另设直接结算入口。

浏览器验收与构建必须使用 `flock /tmp/linkus-browser.lock`，单服务 / 单 Chromium、独立端口与数据目录，结束由 trap 清理自己的进程。压缩插画用 Sharp 串行处理，原始 `docs/assets/` PNG 与 `docs/realimg/` JPG 不入 Git。本地 `.ai.env` 与 `.amap.env` 密钥文件永远忽略入 Git。不得扩展为邀请制、重型社交 IM、商业化或其他未授权范围。
