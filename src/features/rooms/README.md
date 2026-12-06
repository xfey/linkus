# Track C

唯一可写范围为此目录，地图 SVG、坐标投影和测试也在此。保留 index.tsx 导出：ActiveRoomsPage、ChatRoomPage、CheckInPage。

消费 shared/contracts 与 src/shared/api、session、ui。地图只用本地 SVG 和 Task.steps 的 WGS84；不加载外部瓦片/SDK。anywhere 不渲染地图，landmark 单节点，route 可手动切站、任意1站完成。

轻聊天用增量 feed（可见时3s轮询，后台暂停）；统一 API 上传后用持久URL提交，完成调用 rooms.complete 并立即 routes.settlement(roomId)，不能等AI/其他成员。头像 openUser(id)，不导入 D。顶部常驻玻璃卡与页面用 heroIds.task(roomId) 配对；不显示 autoCloseAt 或倒计时。

仅替换当前占位，按 docs/04-tech-architecture.md 实现，不改共享层/组合根。
