# Track D

唯一可写范围为此目录。保留 index.tsx 导出：SettlementPage、TimelinePage、MyProfilePage、SettingsPage、ProfileOverlays。

完成票根以 roomId 为唯一标识；共享 TicketStubCard 只显示 completedMembers。具体时间线来自 TicketCard.timelineCheckIns，禁止未提交占位。from=footprints/profile 时才提供底部轻玻璃「我也想玩」，直接 useOverlays().openSquad(taskId)，不导入 B。

ProfileOverlays 接 user 浮层意图，给共享 UserProfileSheet 传 profile、标签与票根墙；B/C 都通过 openUser(id) 触发。设置内低调的体验身份列表用 api.session.identities()，切换必须 useSession().switchIdentity(id)，不能写另一套 localStorage 身份。

按 docs/04-tech-architecture.md 完成业务；测试/样式/素材留此目录，不改共享文件/根路由。
