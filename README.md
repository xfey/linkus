# LinkUs

上海城市微任务社交 Demo 的阶段 0 共享底座。架构与冻结接口见 [docs/04-tech-architecture.md](docs/04-tech-architecture.md)。

```sh
npm ci
npm run dev       # http://localhost:3000
```

`/__ui` 可检查玻璃、票根、抽屉、头像及会话公共原语（仅开发环境）。主业务路由是占位槽，`/api/health` 返回200，其他已定义 API 返回501，等待阶段1各 Track 实现。

```sh
npm run typecheck
npm run check:boundaries
npm test
npx playwright install chromium webkit
npm run test:ui
npm run build
npm start
```

建议 Node24 LTS，当前 Node25 兼容。无需 API Key。`.env.example` 提供可选服务端配置；SQLite/图片由阶段1 A 落到 `.data/`，不进入 dist 或 Git。备份时停服并保留整个数据目录，恢复时将 LINKUS_DATA_DIR 指向恢复目录。当前未设置远端仓库、自动备份或部署。

唯一可写目录：A `server/`，B `src/features/discovery/`，C `src/features/rooms/`，D `src/features/memories/`。共享文件冻结；各路保留 index 公共导出，不改根路由/依赖/共享契约，详情见 [AGENTS.md](AGENTS.md)。
