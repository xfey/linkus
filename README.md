# LinkUs

上海城市微任务社交 Demo。阶段 1 四路业务已合并，当前进行阶段 2 全链路联调与验收。架构与接口见 [docs/04-tech-architecture.md](docs/04-tech-architecture.md)（其中阶段 0 交付记录为历史状态）。

```sh
npm ci
npm run dev       # http://localhost:3000
```

`/__ui` 可检查玻璃、票根、抽屉、头像及会话公共原语（仅开发环境）。生产服务同源提供 SPA、真实 API、`/seed` 素材与 `/uploads` 图片；首次启动自动初始化 SQLite 和上海示例社区。`/api/health` 返回 `phase: 'demo'`。

```sh
npm run typecheck
npm run check:boundaries
npm test
npx playwright install chromium webkit
npm run test:ui
npm run build
npm start
```

建议 Node24 LTS，当前 Node25 兼容。无需 API Key。`.env.example` 提供可选服务端配置；SQLite/上传图片默认落到 `.data/`，可通过 `LINKUS_DATA_DIR` 指定目录，不进入 dist 或 Git。使用 `PORT` 指定端口。备份时停服并保留整个数据目录，恢复时将 `LINKUS_DATA_DIR` 指向恢复目录。已配置 Git 远端；自动备份、CI 与部署状态需单独确认。

Track 所有权：A `server/`，B `src/features/discovery/`，C `src/features/rooms/`，D `src/features/memories/`。各路保留 index 公共导出；共享层与跨 Track 调整由集成负责人串行处理，详情见 [AGENTS.md](AGENTS.md)。浏览器验收与构建加锁运行，服务按需启动并在验证结束后关闭。
