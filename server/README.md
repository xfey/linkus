# Track A

本目录为 A 唯一可写范围，包含全部服务逻辑、测试、种子和素材。固定入口：`index.ts` 导出同步 `createApiRouter(): express.Router`；当前仅健康检查与501占位，不连接数据库。

按 `../docs/04-tech-architecture.md` 实现全部26个 endpoint（健康已可用），共享请求校验与返回类型位于 `../shared/contracts/`。宿主已挂 `/api`；这里的 Router 路径不要重复加 /api。

推荐在本目录创建 `db/`（迁移、事务、仓储）、`routes/`、`services/`（推荐/AI/关闭扫描/上传）、`seed/`、`assets/`、各功能测试。`assets/` 映射 `/seed`，上传文件写 LINKUS_DATA_DIR/uploads，SQLite 写 LINKUS_DATA_DIR/linkus.sqlite。不要把种子图写到公共 public 目录。

优先验证容量竞争、首人24h与重启恢复、幂等、已完成人退出仍保留票根、文字单独完成、异步AI离线兜底及图片字节校验。身份是 Demo cookie 会话，切换不得绕开 shared SessionProvider。无需实现非 Demo 能力。
