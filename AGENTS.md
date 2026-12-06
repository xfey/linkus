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

当前是阶段 0；server 是 501 占位而非业务完成。无用户另行授权，不把阶段0任务扩成四路业务开发。不实现任何非 Demo 功能。
