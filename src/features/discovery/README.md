# Track B

唯一可写范围为此目录（包括测试、fixtures、CSS Modules、素材）。保留 index.tsx 导出：OnboardingPage、DiscoverPage、DiscoveryOverlays。

实现新人引导2×4、发现页默认收起筛选、单一底条动态、同级加入/创建抽屉和纯票根足迹抽屉。权威契约在仓库根 shared/contracts，客户端在 src/shared/api/client.ts，从具体源文件使用相对路径引用。

从 src/shared/session 读取 useSession；引导调用 onboard，不能自建身份状态。浮层 useOverlays，头像调用 openUser(id)，票根用 routes.ticket(roomId,'footprints')；不导入 D。加入/创建成功清浮层、刷新当前身份查询并 routes.room(roomId)。任务无独立详情页。

当前仅占位，按 docs/04-tech-architecture.md 接口开发，不改 app、共享组件或依赖。
