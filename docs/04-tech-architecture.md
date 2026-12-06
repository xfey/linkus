# LinkUs · 阶段 4 技术架构与共享契约 v1

本文件基于完整阅读 00–03 与 5 张样张制定。功能以 01/03 为准；样张提供空间关系参考。按本轮补充意见，工业设计细节采用一致的优秀设计原则，不机械复刻样张。阶段 2 的真实 Express + SQLite Demo 已完成集成。阶段 3 增加视觉减法与轻量发布，阶段 4 统一正式地图与精简内容布局；共享层和跨 Track 修复由集成负责人串行处理，下面的 Track 所有权表保留阶段 1 分工背景，跨 Track 禁止直接导入的规则继续生效。

## 1. 技术决策

| 层 | 选型与理由 |
| --- | --- |
| Web | React 19 + TypeScript strict + Vite 7；React Router 7 的 BrowserRouter。交互型 H5 不需要 SSR；原生 URL 支持扫码直开与刷新，服务端统一回落 index.html。 |
| 视觉 | CSS Modules + CSS 自定义 Token + Lucide（统一 1.5px）+ Motion 12。避免通用组件库默认样式；Radix Dialog 仅提供抽屉焦点、键盘、模态语义。 |
| 数据 | TanStack Query 5 管远程缓存；React Context 只管会话和跨 Track 浮层意图。不再叠加全局状态框架。 |
| 服务 | Node 24 LTS（兼容当前环境 Node 25）+ Express 5。开发使用 Vite middleware，生产托管构建产物，**同一个 Node 进程、同一个端口、同源 cookie/API/图片**。无需 CORS 与独立 BFF。 |
| 存储 | better-sqlite3 12，SQLite WAL + 外键 + 短事务；不用 ORM/Redis/外部数据库。`.data/linkus.sqlite` 与 `.data/uploads/` 跨重启保留，迁移/种子均由 A 管理。 |
| 图片 | Multer 2 限流式接收 + Sharp 0.35 解码校验、纠正朝向、缩边并移除 EXIF；真实文件落盘，返回 `/uploads/<随机名>.webp`，不保存 base64 或临时 blob URL。 |
| 地图 | 共享 `ShanghaiMapView` 按服务端配置使用高德 JS API 2.0（远山黛 whitesmoke），无 Key 或加载失败时使用 Leaflet + Carto Positron @2x（瓦片失败回退标准 OSM）。三种地图交互统一使用 WGS84 输入与回调，高德内部转换为 GCJ-02；不增加地理编码或定位拦截。配置见文末双引擎说明。 |
| AI | 服务端原生 fetch 对接兼容 Chat Completions 的可选接口。执行期助手在 HTTP 响应后异步生成动作提示，6s 超时；票根默认空短句，独立配置后可在后台最多 2.5s 润色。两者配置读取隔离，无 Key、断网、超时或无效结果均不生成本地文案。**离线降级指 AI 无外网，不承诺整站离线写入。** |
| 验证 | tsc、依赖边界检查、Vitest（契约/传输）、Playwright（Chromium + WebKit 的移动视口及桌面布局）。 |

不用 Next.js/服务端组件来增加前后端耦合；不用 WebSocket 重型 IM。聊天室在可见且在线时每 3s 拉增量、后台暂停，回到前台立即补拉；变更后主动失效缓存。Vite 构建产物与业务数据分目录，重建不会抹除数据。

## 2. 目录、唯一所有权与组合入口

```text
linkus/
├── AGENTS.md / README.md                    # 共享规则与启动说明，冻结
├── docs/00…04*.md / mockups/                # 产品与本架构，冻结
├── package.json / package-lock.json         # 单一依赖锁，冻结
├── index.html / tsconfig.json / *.config.ts  # 构建与验证配置，冻结
├── .env.example / .gitignore / .nvmrc        # 冻结
├── shared/contracts/                       # 共享契约，冻结
│   ├── domain.ts                           # 7 实体、任务联合类型、票根聚合
│   ├── dto.ts                              # 筛选、分页、聚合、权限 DTO
│   ├── requests.ts                         # Zod 请求校验、限制、请求类型
│   ├── api.ts                              # 27 个 endpoint、响应类型、错误协议
│   └── index.ts
├── tools/                                  # 共享基础设施，冻结
│   ├── http.ts / dev.ts / serve.ts          # 同源单进程宿主
│   └── check-boundaries.mjs                 # 导入与变更路径边界检查
├── server/                                 # ★ A 唯一所有权，含测试与素材
│   ├── index.ts                            # 固定导出 createApiRouter(): Router
│   ├── README.md / assets/                 # /seed 静态素材根
│   └── routes/ db/ services/ seed/          # A 的业务实现、种子与持久化
├── src/
│   ├── main.tsx / app/                     # 组合根与 App Shell，冻结
│   ├── shared/                            # 共享客户端/UI，冻结
│   │   ├── api/client.ts / query.ts
│   │   ├── session/SessionProvider.tsx
│   │   ├── navigation/routes.ts / OverlayProvider.tsx
│   │   ├── styles/tokens.css / global.css
│   │   ├── ui/                            # 玻璃、抽屉、票根等公共原语
│   │   └── utils/format.ts / useViewportHeight.ts
│   ├── features/
│   │   ├── discovery/                     # ★ B 唯一所有权
│   │   ├── rooms/                         # ★ C 页面与打卡地图适配器；底图在 shared/ui
│   │   └── memories/                      # ★ D 唯一所有权
│   └── dev/                               # 冻结；仅开发环境 /__ui 材质检查
├── tests/                                 # 阶段 0 验证，冻结
└── .data/ / dist/ / node_modules/           # 忽略的本地运行/构建产物
```

| Track | **唯一可写路径（递归）** | 职责与必须保留的公开导出 |
| --- | --- | --- |
| A | `server/**` | 全部 API/SQLite/图片/24h 关闭/推荐/AI/上海种子与图片。`server/index.ts` 导出 `createApiRouter()`；宿主已挂 `/api`、`/uploads`、`/seed`。 |
| B | `src/features/discovery/**` | 2×4 引导、发现筛选和底条动态、组队/开房及任务足迹抽屉。`index.tsx` 导出 `OnboardingPage`、`DiscoverPage`、`DiscoveryOverlays`。 |
| C | `src/features/rooms/**` | 多小队入口、聊天室与常驻任务卡、三形态独立打卡页 / 共享 OSM 地图适配。`index.tsx` 导出 `ActiveRoomsPage`、`ChatRoomPage`、`CheckInPage`。 |
| D | `src/features/memories/**` | 结算、多人时间线、我的、他人档案、个人资料设置。`index.tsx` 导出 `SettlementPage`、`TimelinePage`、`MyProfilePage`、`SettingsPage`、`ProfileOverlays`。 |

四路测试、样式、fixtures、素材、开发笔记均放回各自独占目录，不能写共享 `tests/` 或 `public/`，不能修改其他 Track 的 index。B/C/D 仅导入自己目录、`src/shared/` 与 `shared/contracts/`；A 仅导入自身与 `shared/contracts/`。跨 Track 无直接 import、无运行时注册竞态、无需修改根路由表。新增依赖、共享类型或组合入口的变更统一交集成负责人串行处理，禁止各路自行“顺手修共享”。

并行开始前由集成负责人冻结阶段 0 commit；四路使用该 commit 的独立分支/worktree（各自 npm ci、独立 PORT 和 LINKUS_DATA_DIR）。每路交付前：

```sh
npm run typecheck
npm run check:boundaries
node tools/check-boundaries.mjs --track B --base <阶段0提交>
npm run build
```

`--track` 替换为各自字母；该检查覆盖已提交、暂存、未暂存及未跟踪文件。四路只改互斥目录即可无文件冲突合并；接口语义以本契约为准，仍需集成验收。

## 3. 路由与跨 Track 通信

| URL | 所有者 | 说明 |
| --- | --- | --- |
| `/` | 共享 | 转 `/discover`；匿名会话经 SessionGate 转引导 |
| `/onboarding`、`/discover` | B | 引导、发现；不增加独立任务详情页 |
| `/active`、`/rooms/:roomId`、`/rooms/:roomId/check-in` | C | 多小队、聊天、独立打卡 |
| `/tickets/:roomId/complete` | D | 完成提交后即时结算 |
| `/tickets/:roomId?from=…` | D | 公共多人时间线；from 是 completion/footprints/profile/mine/chat |
| `/me`、`/me/settings` | D | 个人票根及个人资料编辑 |
| `/__ui` | 共享，仅开发 | 公共材质/手势验证页，生产无此路由与素材 |

`src/shared/navigation/routes.ts` 生成 URL。通过 `useOverlays()` 的 `openCreateTask()` / `openSquad(taskId)` / `openFootprints(taskId)` / `openUser(userId)` 发意图；B 和 D 的 Overlay 导出已在根组合。头像从 B/C 进入 D 无互相导入；D 的「我也想玩」调用 B 抽屉同理。浮层栈只展示栈顶，关闭回到前一个，`closeAll()` 用于加入成功或进入时间线前清栈。可以在 feature host 保留自己的表单状态。

公共 `SessionProvider` 提供 `user/status/error/revision/isChangingIdentity` 和 `onboard/switchIdentity/updateProfile/refresh`。新建/切换成功会取消旧查询、清缓存、替换用户、重置浮层；storage 事件与窗口 focus 同步其他标签页。不要直接调用 session 写接口来绕过 Provider。请求进行期间禁用重复操作；Query 使用 `queryKeys.*(user?.id ?? null, …)` 与提供的 AbortSignal。每个 mutation 捕获发起时的 identity scope，只失效该 scope，避免旧身份回包污染新身份。

## 4. 领域语义（完整 TS 定义在 shared/contracts）

- `User`：id/nickname/avatar/interestTags/joinedAt。标签稳定 ID：walk/photo/shops/books/coffee/nature/breeze/night；显示文案/图标与头像选项来自 `/catalog`，B 不另造枚举。
- `Task`：文档字段完整保留，补充 `submissionPrompt`。route 至少 2 个 step；landmark 恰好 1 个；anywhere `steps: []` 且 district 可 null。step 为 id/name/coordinate{lng,lat}/prompt/icebreakerPrompt。stepIndex **从 0 开始**，不限地点为 null，前台显示时 +1。
- `Room`：固定公开，不设任何可见性或邀请字段。status=recruiting（开始前）/active（已开始）/closed。开始以后仍可加入未满且未关闭的房间；“组队中”统计两个非 closed 状态且有空位的房间。只显示 startTime，firstCompletedAt/autoCloseAt 为后台生命周期字段。
- `RoomMember`：同房同用户唯一。present=joined/completed；left/removed 不占位、不在「进行中」。**completedAt 是持久完成凭证**，已完成成员离开后 status 可变 left，但其票根/时间线仍保留。重入恢复 completed 状态，不能重复结算；被移出者禁止重入该房。房主只能移出尚未完成的其他成员。
- `RoomFeedItem`：system/text/checkin_card/complete_notice 判别联合；所有分支保留 content/images/stepIndex/createdAt。播报分支增加 checkInId 或 ticketRoomId，系统事件有 event，避免从中文文案反推类型。
- `CheckIn`：id/roomId/userId/stepIndex/images/note/createdAt。可重复站点打卡，时间线按 createdAt、id 稳定升序；至少有图片或非空短句，route 任意 1 站就可完成。
- `TicketCard`：**roomId 即票根唯一标识，没有第二个 ticketId**。heroImage/aiMemoryTitle/completedMembers/timelineCheckIns + task 摘要、completedAt/updatedAt、memorySource/status。仅聚合 completedAt 非空的成员及其打卡，不补未提交占位。首张已完成成员图片作封面，无图片则用任务封面。摘要 DTO 仅去掉 timelineCheckIns。

所有 ID 为不透明字符串，日期线上用 UTC ISO8601，UI 固定 Asia/Shanghai；`datetime-local` 通过 `shanghaiInputToISO()` 转换，不依赖设备时区。

### 生命周期与原子性（由 A 在阶段 1 实现）

1. 创建房间指定 startTime，自动把创建者加入为 host。capacity 仅为旧库兼容字段，缺省存 6；加入不检查人数。加入/开房/打卡/完成在短事务中检查房间和成员状态。
2. 退出后保留轻系统消息。房主退出则交给最早仍在房的成员（joinedAt/id 排序）；无人剩余立即 closed，hostUserId=null。关闭房间可读，不可加入、聊天、打卡或提交。
3. `complete` 在**同一事务**中可选地新增本次打卡、更新成员、设置首人完成时间、写完成播报。首人 `autoCloseAt = firstCompletedAt + 24h`；后续提交不重置它。已完成者重试直接返回现有结果，不重复写播报。
4. 关闭扫尾：启动恢复扫描 + 每分钟定时扫描；请求入口通过 `maybeSweep()` 将读侧扫描间隔限制为 10 秒，间隔内不申请 SQLite 写锁。所有 `atomic()` 写事务仍先执行到期检查，直接调用 `sweep(customNow)` 不受节流影响。成功扫描以实际服务端时间更新节流时钟，读侧状态最多延后 10 秒；写入不信客户端时间。禁止仅设置一次内存 setTimeout。
5. 首人完成立即以空记忆短句返回票根。可选 AI 在事务之外异步更新，按票根 updatedAt/revision 检查避免旧 AI 覆盖新成员成果。只接收长度合适的纯文本结果；失败保持 local/ready。无需消息队列或外部服务。
6. 发现列表固定将 `wukang-leaves`、`sinan-clue`、`new-year-eve`、`anfu-gems` 按此顺序置顶，筛选只保留命中的任务及其相对顺序。其余精选与用户发布任务继续按 `3 × 兴趣交集数 + Σ 每个任务标签最近20次个人完成记录出现次数 × 1（单标签上限5）` 排序；同分优先有可加入房间，再按 task.id。分页游标包含置顶顺序，排序版本进入游标 scope。票根按房间计数，个人历史按本人完成房间去重。

## 5. REST v1（完整对应 api.ts 与 API Client）

前缀 `/api`。JSON 请求；客户端自动带 `credentials: same-origin`。A 使用 SQLite sessions + 随机 HttpOnly cookie（Path=/、SameSite=Lax，HTTPS 时 Secure），GET session 无身份返回 user:null，不自动选示例用户。预置身份相关接口仅保留自动化联调兼容，产品设置页没有身份切换入口。Session 写请求需同源校验。公开读接口不要求注册；写接口均要求当前会话，身份由 cookie 决定，绝不接受请求 body 中指定操作者。

统一成功：`{ data: T, meta: { requestId: string } }`。
统一失败：`{ error: { code, message, fieldErrors?: Record<string,string[]> }, meta: { requestId } }`。不返回堆栈/密钥，不用 200 包错误。GET 为 200；新建任务/用户/房间/消息/打卡/图片首次为 201；其余为 200，DELETE 也返回 JSON。

下表的响应列是 **data 内类型**，`—` 表示无 body。参数名和类型以 TS 为唯一源；所有路由均有客户端方法。

| 方法与路径 | 请求 body / query | 响应 T | 权限 / Client |
| --- | --- | --- | --- |
| GET `/health` | — | HealthDTO `{status:'ok',phase:'foundation'\|'demo'}` | 公开；`api.health()` |
| GET `/catalog` | — | CatalogDTO `{interests,avatars}` | 公开；`api.catalog()` |
| GET `/session` | — | SessionDTO `{user:User\|null}` | 公开；`api.session.get()` |
| POST `/session` | CreateSessionRequest | SessionDTO | 创建轻身份并写 cookie；Provider.onboard |
| GET `/demo-identities` | — | `{items:User[]}` | Demo；`api.session.identities()` |
| PUT `/session/identity` | `{userId:string}` | SessionDTO | 仅可切换已存在体验用户；Provider.switchIdentity |
| PATCH `/me` | UpdateProfileRequest | User | 本人；Provider.updateProfile |
| GET `/users/:userId` | — | UserProfileDTO `{user,joinedDays,ticketCount}` | 公开；`api.users.get()` |
| GET `/users/:userId/tickets` | PageQuery | Page<TicketSummaryDTO> | 公开；`api.users.tickets()` |
| GET `/tasks` | TaskListQuery | TaskListDTO | 公开，按当前身份排序；`api.tasks.list()` |
| GET `/tasks/:taskId` | — | Task | 公开，给抽屉取数据而非独立详情页；`api.tasks.get()` |
| GET `/tasks/:taskId/rooms` | PageQuery | Page<RoomSummaryDTO> | 公开、非 closed；`api.tasks.rooms()` |
| GET `/tasks/:taskId/tickets` | PageQuery | Page<TicketSummaryDTO> | 公开、按 room 去重；`api.tasks.tickets()` |
| POST `/tasks` | CreateTaskRequest | CreateTaskResultDTO `{task,room}` | 当前身份；`api.tasks.create()`，首次 201 |
| POST `/rooms` | CreateRoomRequest | RoomDetailDTO | 当前身份；`api.rooms.create()` |
| GET `/me/rooms` | — | `{items:RoomSummaryDTO[]}` | 本人非 closed 且 present 的全部房间；`api.rooms.mine()` |
| GET `/rooms/:roomId` | — | RoomDetailDTO | 当前/历史房内成员；`api.rooms.get()` |
| POST `/rooms/:roomId/join` | `{}` | RoomDetailDTO | 未满、未关闭、未被移出；`api.rooms.join()` |
| POST `/rooms/:roomId/leave` | `{}` | RoomDetailDTO | 当前成员；`api.rooms.leave()` |
| DELETE `/rooms/:roomId/members/:userId` | — | RoomDetailDTO | 房主移出未完成他人；`api.rooms.removeMember()` |
| GET `/rooms/:roomId/feed` | FeedQuery | FeedDTO | 当前/历史成员；`api.rooms.feed()` |
| POST `/rooms/:roomId/messages` | `{content:string}` | RoomFeedItemDTO | 未关闭、present（完成后仍能聊天）；`api.rooms.sendMessage()` |
| POST `/rooms/:roomId/check-ins` | CheckInRequest | CheckInResultDTO `{checkIn,feedItem}` | 未关闭、joined；`api.rooms.checkIn()` |
| POST `/rooms/:roomId/complete` | `{checkIn?:CheckInRequest}` | CompleteResultDTO `{ticket,member,feedItem}` | 本人至少1条记录或本次有效图文；`api.rooms.complete()` |
| POST `/uploads/images` | multipart 字段 `image`，单文件 | UploadedImageDTO | 当前身份；`api.images.upload(file)` |
| GET `/tickets/:roomId` | — | TicketCard | 有人完成后公开；`api.tickets.get()` |
| POST `/tickets/:roomId/memory` | `{}` | MemoryResultDTO | 已完成成员触发可选润色、立即回当前短语/ready或pending；`api.tickets.polishMemory()` |

### 请求和聚合细节

- CreateSessionRequest=`{nickname,avatar,interestTags}`：昵称 trim 后 1–16 字，头像用 catalog 中的本地路径，兴趣至少 1 个、可全选 8 个，不允许重复。UpdateProfileRequest 是非空的部分字段对象。
- CreateTaskRequest=`{title,description,type,tags,district,coverImage?,steps,durationMin?,capacity?,startTime,meetupNote?}`：严格 Zod 对象（包括嵌套站点和坐标）；标题 trim 后 1–24 字，描述 1–160 字，兴趣去重后 1–3 个合法标签。district 为 string/null，不限地点必须 null；其他形态传 null 时以首站匹配最近上海片区。单地标恰好 1 站，路线 2–4 站，不限地点空数组；站名 1–24 字、WGS84 有限坐标、站点提示可选最多 160 字。capacity 可选，保留 2–6 整数旧请求兼容，缺省 6，仅供原 SQLite 约束存储，不再作为加入条件。startTime 为有效 ISO，事务内按服务端当前时间拒绝过去时间；备注最多 120 字。可选时长为 1–1440 整数分钟，默认单地标45/路线60/不限地点30。
- 任务封面可省略，默认分别为 `/seed/wukang_perspectives.webp`、`/seed/suzhou_postcard.webp`、`/seed/night_city.webp`；指定封面须是真实存在的本地 `/seed/*.webp` 或本人已上传的 `/uploads/*.webp`，沿用真实上传处理管线。描述映射为 hook 与默认节点提示；默认破冰与提交提示均为空串，不自动补写文案。
- `POST /tasks` 是第 27 个接口。`write()` 的单个 SQLite immediate 短事务内依次写入 Task、首间公开 Room、当前用户 host 成员、joined 系统消息与幂等响应；任一失败整体回滚。直接复用 Rooms.create 的开始时间检查，无事务内上传或 AI。返回 `{task:Task,room:Room}`，成功失效发起时 identity scope 缓存，关闭抽屉并跳 `routes.room(room.id)`；同键重试在时间重新校验前回放原始 201，payload 改变返回 409。
- CreateRoomRequest=`{taskId,startTime,capacity?,meetupNote?}`：备注最多 120 字。开始时间必须有效，创建时不得早于服务端当前时间；预置历史房不走该公开写入口。
- CheckInRequest=`{stepIndex:number|null,images:string[],note:string}`：最多 4 张本地图片、短句最多 300 字、图片或文字至少有一项。A 另校验 step 属于本任务、图片确实存在且可由当前用户引用。完整提交可为 `{}`（利用已有打卡），或 `{checkIn:...}` 原子保存当前编辑内容并完成，不要求前端先发两次请求。
- UploadedImageDTO=`{url,width,height,mimeType,sizeBytes}`。单张输入上限 10MiB/4000万像素；支持 JPEG/PNG/WebP，服务器按字节解码而非信任扩展名，长边缩至 1920，输出 WebP 并去 EXIF。HEIC/其他格式明确 415，不静默产生坏图。写临时文件后原子 rename，随机名禁止原文件路径，数据库只存返回的持久 URL。
- PageQuery=`{cursor?,limit?}`，默认 20、最大 50；Page=`{items,nextCursor:string|null,total}`。cursor 为不透明游标；A 将排序键/ID/过滤条件/身份绑定其中，非法或不匹配返回 400。票根按 completedAt/id 降序；房间按 startTime/id 升序。空结果 items=[]、total=0、nextCursor=null。
- TaskListQuery 增加 `types?:TaskType[]`、`tags?:InterestTag[]`、`participation?:solo|group`、`recruitingOnly?:boolean`。线上数组逗号分隔，布尔严格 true/false；维度之间 AND，types/tags 内 OR；solo=minCapacity≤1，group=maxCapacity≥2。当前策展任务以多人为主，solo 可正常返回空态。TaskListDTO 的 total 是筛后数量；facets 是应用其他维度但排除自身维度后的各项计数，缺项填 0。
- TaskDiscoveryDTO=`{task,activity}`，activity 由 A 聚合 recruitingRoomCount/nextRoom/footprintCount/latestCompletion，B 不再 N+1 请求每张卡的所有房间。最新完成动态记录实际最近提交成员；足迹数按房间票根计，不按人叠加。
- RoomSummaryDTO=`{room,task,members,memberCount,seatsLeft,myMembership,latestFeedItem}`；members 仅 present。RoomDetailDTO 增加完整 task/myCheckIns/ticketRoomId/permissions，完整字段见 dto.ts；permissions 内 canJoin/canChat/canCheckIn/canComplete/canLeave/removableUserIds 是前台按钮依据，A 在写接口仍独立校验。
- FeedQuery=`{after?,limit?}`（默认50，上限100）；无 after 返回最新 N 条、按时间/ID升序；有 after 返回严格其后的记录。FeedDTO=`{items,nextAfter,hasMore}`；无新增时保留传入 after，初始空房 nextAfter=null；hasMore 时立即继续拉取。游标不能只用毫秒时间，须包含唯一 ID。Demo 不增加复杂历史消息翻页功能。

发布任务/创建房间/消息/打卡/上传/完成使用 `Idempotency-Key`：客户端自动生成，用户重试同一操作时传 `{idempotencyKey: 原值}`。A 按 user+method+path+key 持久保存请求摘要和原始结果，重复返回原结果、不同 payload 返回 409。join/leave/remove 自身也幂等。客户端不自动重试写请求。B/C 的本地草稿只在成功后清空。

### 错误与刷新

| HTTP | code |
| --- | --- |
| 400 | VALIDATION_ERROR、EMPTY_COMPLETION（fieldErrors 可定位输入） |
| 401 / 403 / 404 | UNAUTHENTICATED / FORBIDDEN、MEMBER_REMOVED / NOT_FOUND |
| 409 | ROOM_FULL、ROOM_CLOSED、ALREADY_COMPLETED（再次打卡）、IDEMPOTENCY_CONFLICT |
| 413 / 415 / 500 / 501 | UPLOAD_TOO_LARGE / UNSUPPORTED_IMAGE / INTERNAL_ERROR / NOT_IMPLEMENTED（仅阶段0占位） |

客户端额外区分 NETWORK_ERROR/TIMEOUT/INVALID_RESPONSE；主动 AbortSignal 取消抛 AbortError，不弹网络错误。Query GET 只对网络/超时最多重试一次。失败在原操作位置呈现，不连发 Toast。401 调用 session.refresh；409 刷新房间/组队列表；打卡成功失效 room/feed；完成成功失效整个当前 identity scope（发现排序、我的票根、任务足迹、房内状态一并更新），再跳 settlement URL，结算可立即以返回 ticket 作 initialData。

## 6. 设计 Token 与原语调用

唯一色板/尺寸源在 `src/shared/styles/tokens.css`，当前为 02 中的暖亚麻 × 复古松绿体系：画布 #F7F5F0、桌面 #EFECE5、白卡、暖组底与暖细描边；暖炭墨只用于文字。主要 CTA 使用实色松绿 #2E6F56，重复操作和选中态使用柔雾 #E7F2EC；暖白玻璃与地图色也统一取 Token。弱提示不承担关键动作信息。全局 tabular-nums、系统字体与 Lucide 1.5px。

四级文字为 28/18/15/12px，字重分别 600/600/400/500（长辅文可400），正文行高1.45。4/8pt 间距，页面20（窄屏16）、卡间12–16、同行元素最小12，左侧 min-width:0+truncate、按钮不缩。触控目标至少44px。

圆角以几何为准：任务22；抽屉28/内边距16→内卡12；票根18/内边距8→图片10；胶囊选中层内缩5。原文示例的 28−16=16 与18−10=10算术不符，此处统一修正；结合用户最新意见，优先保持光学舒适与可维护性。

| 组件（从 src/shared/ui 导入） | 调用与约束 |
| --- | --- |
| LiquidGlass | `shape="pill"|"card" density="regular"|"light"`；真实 blur(24px) saturate(1.55)+白色内高光+轻投影。不自带固定定位，由调用方定位悬浮控制。仅导航、筛选按钮、常驻任务卡、输入区、引导身份层、详情 CTA 使用；内容卡/票根/消息保持不透明。 |
| FloatingTabBar | `hasActiveRooms` 显示微点；Shell 自动接 query。三个入口、独立悬浮胶囊、Motion layoutId 囊泡切换；只出现在三大 Tab 页面，不占聊天室输入区。 |
| BottomSheet | `open/onClose/title/description?/size="half"|"tall"`。半屏64%、长列表82%，最高避开安全区；Radix 焦点陷阱/返回焦点/Escape/遮罩关闭，顶部抓手拖动跟随，位移>110px或向下速度>650且位移>24触发关闭；背景微缩.96。内容内部滚动，不与抓手拖拽争抢。 |
| TicketStubCard | `ticket:TicketSummaryDTO`、`onOpen(roomId)`、`onUserClick(userId)`；双径向透明 mask 真缺口+虚线，首图/标题/短句/日期/片区/完成头像。输入必须已过滤未完成成员。不会添加任何占位头像或玻璃标签。 |
| AvatarStack / Avatar | 使用 User 的 id/nickname/avatar；可点击版本具备44px触控面积，图片失败显示首字；`onUserClick={openUser}`。无重复注册弹层。 |
| PillButton | `variant=primary|tinted|secondary|quiet`、`size=small|regular`、`busy`；44/48px、按压.97，创建和加入使用同一 small 规格。玻璃是外层悬浮材质，不给内容按钮默认上玻璃。 |
| EmptyState | `title/description?/icon?/action?`；传 03 中既定口语文案，不使用一串技术状态码。 |
| UserProfileSheet | 纯展示 `profile:UserProfileDTO|null`、tags、children；D 负责请求和票根墙，B/C 仅发 openUser 意图。 |

Motion 参数统一 `ui/motion.ts` 的 press/selection/sheet/page；遵循 prefers-reduced-motion，模糊不支持或减少透明度时退化为实体白色。Ticket 的 `sharedTransition` 仅在当前选中卡启用，D 用 `heroIds.image/title(roomId)` 配对，避免列表同票根重复 layoutId；C 用 `heroIds.task(roomId)` 配对顶部浮层与打卡页。这些业务转场由各自 Track 实现。

App Shell 手机满屏安全区，桌面在中性画布内居中430px、最大高932px，使用单一内部滚动区域；通过 visualViewport 适配 iOS/微信软键盘，缩放时保留浏览器放大行为。主内容为 Tab 留出 `--tab-clearance`；不要给业务页重复留两份底边，也不要用全浏览器 fixed 让浮层脱离手机视口。

8 条红线逐项保留：玻璃仅控制层；无多色渐变/霓虹（主 CTA 为纯平面松绿）；封面不堆标签；卡底条不挤按钮；创建不做巨型通栏；足迹抽屉不放转化；不显示结束时间/倒计时；无说教文案/弹窗轰炸。详情「我也想玩」仅在具体票根时间线的 footprints/profile 来源出现，调用 openSquad；主体页、足迹抽屉都不加它。

### 阶段 3 交互选点与视觉减法（历史；地图与底条已由阶段 4 替代）

`src/shared/ui/ShanghaiPinPicker.tsx` 是受控选点组件；上海 6 个片区锚点与最近片区算法在 `shared/contracts/shanghai.ts`，服务端与浏览器共用。`ShanghaiMapCanvas.tsx` 负责水系/路网/方位微字；发布固定视窗用正反投影，打卡自动适配已保存坐标，不跨 Track import。

- Pointer Events + pointer capture + `touch-action:none` 同时支持鼠标/触屏；保留抓取点偏移，拖动任一编号钉不跳点；pointercancel/lost capture 清理手势，不误加站。单地标轻点移动；路线空白轻点或「加一站」追加到 4 站，删除最少留 2 站。键盘方向键也可移动，站名输入聚焦同步高亮对应钉。
- 未手动编辑的地名随最近片区更新，手动命名后保持。切换形态保留各自站点草稿；不限地点平滑隐藏地图，仅留轻提示。封面走真实上传，支持预览/清除；发布失败保留草稿与重试幂等键，身份切换后不应用旧回包。
- 发现页 44px 玻璃加号通过 OverlayProvider 打开高半屏发布表单；卡片动态改双圆点、活跃头像，第二行提供「· N 份足迹 ›」。组队路线右侧渐隐，人数选择统一 ChevronDown 外观。
- 时间线从首条记录开始，保留标题转场并删除重复封面；底部 CTA 用高对比白玻璃。种子升级仅替换 `memory-sunset-2` 已知旧首站图片及相应播报，不重置既有数据，不改 assets 内容。打卡地图用避让后的站点简称；字数 >200 才显示计数，textarea 不可拉伸；设置页五头像单排。

## 7. 本地运行、验证与交付边界

```sh
nvm use                         # 建议 Node24；当前环境25也已验证
npm ci
cp .env.example .env            # 可选，无 Key 可启动
npm run dev                     # 单服务 http://localhost:3000
# /__ui 是仅开发环境开放的公共 UI 检查页
npm run typecheck
npm run check:boundaries
npm test
npx playwright install chromium webkit
# Linux 缺系统依赖时：npx playwright install-deps chromium webkit
npm run test:ui
npm run build
npm start                       # 同一个端口提供 SPA/API/本地图片
curl http://localhost:3000/api/health
```

构建输出 `dist/client` + `dist/server/serve.js`；从仓库根运行，保留 production dependencies 与 `server/assets`。同一局域网手机可访问主机IP:3000；微信扫码演示时使用可达的 HTTPS 域名指向该端口，无微信 OAuth/SDK。高德地图为可选配置；Web JS Key 按官方 SDK 要求可公开，安全密钥与 AI Key 仅服务端读取，禁止 VITE_ 前缀。

生产备份与恢复要同时包含 SQLite 和 uploads；推荐停服后复制整个 LINKUS_DATA_DIR，再启动；WAL 模式不要在运行中只拷贝 .sqlite。`.data` 是当前开发默认，服务器正式持久数据可用 LINKUS_DATA_DIR 指向 `/var/lib/linkus`，本阶段不部署/不建立远端服务。

阶段 1 A 必须补齐 4–5 体验用户、6 上海任务、4–5 开放房（同任务至少2房）、6–8 历史房间票根及多人节点图文，素材都本地化。B/C/D 在各自目录用类型化 fixture 或测试拦截暂代 API，不能把 fixture 混进共享 client 的成功降级，不能把阶段0的501当真实空社区。

验证边界：Linux 无头 WebKit 可验证布局、手势、焦点与 CSS 声明，但本环境对最小 backdrop-filter 示例也不实际绘制模糊；最终 iOS 微信的光学材质与软键盘仍需真机验收，不能把桌面引擎测试当成真机验证。

不预留邀请卡/仅邀请/重型IM/大字倒计时/前台结束时间/商业化核销/单条隐藏/评论区。阶段0的构建与原语验证不等同于阶段1完整产品10项验收；业务逻辑、SQLite表、种子、真实上传、地图与业务页面均留给各自 Track。

阶段 0 实测记录（2026-12-06，Node v25.6.1）：`typecheck`、`check:boundaries`、前后端 `build` 均 exit 0；Vitest 8/8，Playwright Chromium/WebKit 共 8/8；npm audit 0 漏洞。实际启动生产产物后验证健康200、业务占位501、未知API/缺失图片404、非法JSON400、业务深链接200并成功渲染、Tab切换，以及生产不开放开发工坊。SQLite/Sharp 原生模块可加载；这不代表阶段1持久化/上传已经实现。

阶段 3 实测记录（2026-12-06）：`typecheck`、`check:boundaries`、加锁生产 `build` 通过；Vitest 27/27，其中后端仅新增 2 条发布用例。加锁使用单服务 `PORT=3201 LINKUS_DATA_DIR=/tmp/linkus-stage3-e2e`、单 Chromium 390×844：触屏拖单地标、鼠标逐一拖路线钉、空白点击添第三站、按钮添第四站再删除、手动地名保护、真实封面上传/清除，以及三形态发布→聊天→打卡均通过。自定义三站坐标与服务端持久数据逐项一致；发现页可见新任务；10 张截图及 `verification.json` 保存于指定 `scratch/stage3-screenshots/`。浏览器 console/page/HTTP 错误为 0，服务与 Chromium 结束即清理。原有 17 张 assets 未改动。

### 阶段 3 增量：九任务插画版种子 v2（历史；当前票根数量见阶段 4）

新版策展库以 01 §6.3 为准，固定为 3 个单地标、3 条路线、3 个不限地点任务；不限地点精选为跨年共时、上海心愿、交换书单。新数据初始化 5 个开放房（武康秘密机位任务两房、苏州河与上海心愿活跃房、跨年预约房）、8 张多人历史票根（苏州河两张分别用 skyline/golden 首图），仍有暖场聊天与真实打卡播报。跨年预约房开始时间为下一个上海时间 12 月 31 日 23:00；不把尚未发生的跨年伪造为历史票根。

`seed:curated-nine:v2` 在短事务内 upsert 九个策展任务，把旧 `suzhou-sunset` / `anfu-details` / `westbund-breeze` / `midnight-corner` 的所有房间分别接到 `suzhou-postcard` / `anfu-gems` / `westbund-outdoor` / `new-year-eve`，再删除四个旧任务；西岸旧长椅打卡与播报的 stepIndex 从 0 改为 1。既有房间、个人完成凭证、上传文件、用户发布任务、历史内容和日期不重置，幂等响应保持原始结果；旧库的经典落叶房、原夜色记录与开始时间保留，因此与全新种子的房间分布可不同。二次启动不重复迁移。

地图点位使用 WGS84：武康大楼、思南公馆、西岸艺术中心、安福路及乌鲁木齐中路通过 OpenStreetMap / Nominatim 核对；河岸与草坪取相邻示意到达点，不构成步行导航。参考：[武康大楼](https://www.openstreetmap.org/way/293434151)、[思南公馆](https://www.openstreetmap.org/way/494309300)、[西岸艺术中心](https://www.openstreetmap.org/way/307455604)、[安福路](https://www.openstreetmap.org/way/492977116)、[乌鲁木齐中路](https://www.openstreetmap.org/way/47451506)、[邮政博物馆](https://www.openstreetmap.org/node/4443278690)、[外白渡桥](https://www.openstreetmap.org/way/815631996)。地图数据 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，ODbL；运行时不请求这些服务。

第一组 6 张封面通过 `server/seed/prepare-illustrations.mjs` 逐张转为 1200×900、质量 86 的 WebP，同时替换三个旧封面别名。新版默认发布封面为 `wukang_perspectives` / `suzhou_postcard` / `night_city`。思南、跨年、上海心愿封面先分别复用旧墙面、夜街、小店图到稳定路径 `sinan_clue.webp` / `new_year_eve.webp` / `city_wish.webp`，其余待补素材继续沿用已有图片；后续组图可直接覆盖同名文件，重跑转换脚本不会覆盖已有占位路径。原始 PNG 目录 `docs/assets/` 忽略入库，详细替换清单见 05。

增量实测记录（2026-12-06）：`typecheck`、`check:boundaries`、`npm test`（28/28，其中 13 条后端用例）、加锁 `build` 全部通过；旧六任务库迁移经过两次重启，用户发布任务、上传、成员与打卡数据保持完整。使用 `flock /tmp/linkus-browser.lock`、单服务 `PORT=3201 LINKUS_DATA_DIR=/tmp/linkus-stage3-illustrations-nine-e2e`、单 Chromium 390×844 验证 9 任务的 3/3/3 分布、6 张高清插画、5 个开放房、苏州河不同票根首图、西岸三站打卡地图，以及跨年 / 上海心愿加入房间后隐藏地图的打卡页。console/page/HTTP 错误为 0，服务与浏览器已清理。指定目录中的 11 / 12 为原视口逐屏截图拼接的两张发现页长图（依次 5 张卡、4 张卡），覆盖全部 9 个任务，附 `illustrations-verification.json` 与复验脚本；01–10 保留此前阶段 3 验收记录。

### 阶段 4：正式底图与内容减法

`ShanghaiMapView` 直接管理 Leaflet 实例，卸载时移除地图 / ResizeObserver / 定时器；自定义 DivIcon、松绿折线、只读 148px 预览与两种交互态共享样式。Carto Positron 的 512px @2x 瓦片以 256px CSS 大小显示，网络失败、首次加载超时或收到非 512px 的 @2x 占位图时回退 `tile.openstreetmap.org`；主源失效后 5 分钟内复用 OSM，避免每次开图重复请求无效瓦片。不预取、批量下载或持久化第三方瓦片；版权为 OpenStreetMap contributors / CARTO。标记使用 DOM 属性写入地名，避免把用户输入拼进 HTML。鼠标、触屏由 Leaflet dragging 处理；键盘箭头也可微调，手动编辑的名称保持不变。

发布形态分段通过 BottomSheet.fixedTop 放在滚动区外。打卡页面变为地图 / 站点胶囊 / 单一创作区；非最后一站主按钮发到聊天室，最后一站主按钮完成并生成票根，无独立结算次入口；时间线每条打卡独立头像节点，无站序与嵌套白框。聊天按 5 分钟时间段和连续作者折叠重复元信息。发现卡为 16 / 9.2 纯净插画，图下白底标题不叠钩子，底条只显示小队数与短元信息，入口文案「参加」；任务足迹入口移到组队抽屉顶部。

`seed:concise-copy:v3` 更新九个策展任务的短钩子与节点提示，保留用户创建任务。`seed:two-histories:v4` 仅移除具名且无用户参与的旧封闭种子房，保留苏州河三站各一图，新增思南三位队友各一图；用户创建房间、上传、成员、打卡与幂等记录保留。新库固定 9 任务、5 开放房、2 历史票根。5 张头像按指定拼图坐标提取、居中裁方，输出 320×320 / quality 84 / effort 6。10 张封面统一 960×720、WebP quality 82 / effort 6（Mitchell 缩放）；3 个旧别名同步，原始 PNG 忽略入库，统计见 05。

HTTP 入口 `createHttpApp` 设置 `app.set('trust proxy', 1)`；单层反代需保留 Host 并设置 X-Forwarded-Proto，HTTPS 下 `req.secure` 驱动 Secure Cookie，同源比较使用代理后的协议。也可通过 LINKUS_PUBLIC_ORIGIN 显式固定公开原点。此改动不代表已部署域名或新增完整账号体系。

阶段 4 实测记录（2026-12-06）：`npm run typecheck`、`npm run check:boundaries`、`npm test`（27/27）及加锁 `npm run build` 全部通过。以 `flock /tmp/linkus-browser.lock`、单生产服务 `PORT=3202 LINKUS_DATA_DIR=/tmp/linkus-stage4-e2e`、单 Chromium 390×844 验证：9 任务 / 5 开放房 / 2 历史票根、10 张 960×720 封面和 5 张 320×320 头像、16:10 卡片短钩子完整呈现、足迹新入口、三处地图、单地标点选、不限地点隐藏、路线鼠标与触屏拖钉、加站至 4 再删除、手动命名保持、形态分段固定、真实上传与发布、三站坐标持久化、聊天 / 打卡 / 结算，以及无身份切换的设置页；路线最后一站以唯一主按钮原子提交并结算，预置碰头备注与验收填充句已移除；HTTPS 转发请求返回 Secure Cookie。最终 console / page / HTTP 错误均为 0。

本环境 Carto @2x 实测返回 HTTP 200 的 256px “API KEY REQUIRED” 占位图，已依据预期 512px 尺寸识别并自动回退；最终三处均展示真实标准 OpenStreetMap 上海路网。回退在 Leaflet 当前瓦片回调结束后执行，避免同步移除图层产生悬空引用。保留浏览器 Referer、正常缓存与版权角标，不抓取离线瓦片。

阶段 4 初版导出 11 张截图至 `/home/ubuntu/.gemini/antigravity-cli/brain/e5e68faa-9132-48a8-a1c6-7b82bd506ec2/scratch/stage4-screenshots/`。10 张封面合计 783.6 KiB，5 张头像合计 71.4 KiB，原始 PNG 未入 Git。

配色升级实测（2026-12-06）：暖亚麻、实色松绿主 CTA、柔雾松绿二级操作与选中态均通过共享 Token 实现，`PillButton` 增加 `tinted`；地图路线 / 标记也读取同一色板，保留已定稿的低饱和底图。`typecheck`、`check:boundaries`、27/27 单测及加锁生产构建通过。单服务 `PORT=3202 LINKUS_DATA_DIR=/tmp/linkus-stage4-e2e` 与单 Chromium 完成真实后端闭环及 23 项默认 / 按压配色断言，console / page / HTTP 错误为 0。最新 14 张截图覆盖并扩充上述目录，附 `verification.json` 和复验脚本；03 是原 390×844 视口逐屏拼接的九任务长图，11 为 1280×860 桌面预览，12–14 补充个人档案、筛选与发布表单。服务和浏览器通过 finally / trap 清理。

视觉校准 v5：`seed:visual-clarity:v5` 仅刷新九个预置任务标题、清空两张种子票根短句、精确清理初次种子时间之前的已知暖场套话。`ticket_memories.title TEXT NOT NULL` 和契约 `aiMemoryTitle: string` 均允许空字符串，无须数据库结构迁移。未配置外部 AI 时直接返回空串；详见 02 的本轮定稿。

### v6 实拍票根与个人墙读取

`seed:real-tickets:v6` 将 `suzhou-postcard` 更新为不限地点（district null、steps 空数组），将 `sinan-clue` 更新为「身边的隐藏角落」及漕河泾开发区点位（WGS84 121.4005, 31.1695），封面为 `caohejing_corner.webp`。当前精选任务分布为 3 个单地标、2 条路线、4 个不限地点。历史票根固定两张，分别为 3 人 / 3 张实拍与 2 人 / 2 张实拍。

迁移在单个事务内更新指定种子任务；只匹配具名历史房间内完成前的原始 demo 图片，保留日期与真实用户记录。仅在没有额外活动时移除 `memory-sinan` 的原始第三位种子成员；进行中明信片房间只更新初次播种前的种子打卡与指定旧热场消息，不改用户上传、成员、房间或幂等响应。版本标记保证重启幂等，票根 updatedAt 更新以刷新旧会话缓存。

`Store.userTicketRooms()` 是个人墙列表与计数的共同来源：所有用户仅查询本人 `room_members.completedAt IS NOT NULL` 的房间，不合并任何种子历史。排序与分页仍由 Discovery 的完成时间 / roomId 游标执行。读取不会创建 room_members 或复制票根；任务足迹与推荐历史继续按实际记录计算。

v6 验收：30/30 单测覆盖旧库幂等迁移、真实记录保留、双用户个人墙成员隔离、分页去重与缺失房间；typecheck、边界检查、加锁生产构建和 17 张高清截图通过。真实浏览器验证 `?from=mine` 打开两张完整实拍时间线、老会话刷新、明信片三处隐藏地图、漕河泾新封面与完整地名；console / page / HTTP ≥400 为 0，验证进程与临时数据已清理。未触碰生产服务或生产数据库。

### 时长与无人数上限

TaskFilters 增加 duration=under45|under60|over60，对应 ≤45、≤60、>60 分钟；查询参数进入游标 scope，并约束 types / tags 的分面计数。旧 participation 参数保留接口兼容，前端不再提供单人 / 多人选项。Room.capacity 与 Task.capacityRange 保留旧数据形状，不决定加入权限或正在组队统计；创建时 capacity 可选，缺省存 6，兼容旧库 CHECK，不进行破坏性房间表迁移。`.ai.env` 永远忽略入 Git。

### 执行期助手与 SQLite v2

`server/assistant.ts` 仅接收事务提交且 HTTP finish 后的消息 / 打卡事件；`setImmediate` 发起异步请求，幂等重放不重触发，建房 / 加入无回调。最后一站通过 complete 内联提交的打卡也走同一节点去重。起步提示只认 active 阶段第一条消息且此前无提示 / 打卡；执行期 @碰头 优先直接回答。路线按 stepIndex 去重，单地标 / 不限地点按首次打卡去重。`assistant_events(roomId,triggerKey,createdAt)` 保存触发记录，跨重启去重；自动短冷却 5 秒，主动召唤 15 秒，同房一个在途 AbortController，无每房两次总上限。

SQLite user_version=2：旧 feed 表在关闭外键检查后，以 immediate 事务复制全部原列到新表、替换并重建三个索引；事务内 foreign_key_check 无误后提交，finally 恢复 foreign_keys。kind 新增 assistant，assistant 的 userId 必须为 null；原房间 capacity CHECK 保留。用户、成员、打卡、票根、上传和幂等响应不迁移或删除。

聊天助手私下解析项目根 `.ai.env` 的 URL / KEY / 可选 MODEL，兼容 AI_BASE_URL / AI_API_KEY / AI_MODEL，默认 deepseek-chat；不写入 process.env，不影响 server/memory.ts。URL 规范为 /v1/chat/completions，已有后缀不重复。NODE_ENV=test 或 VITEST 默认禁用本地读取，测试显式注入配置和 fetcher；密钥不写日志或返回接口。

模型上下文包含任务标题、形态、片区、hook、提交提示、站点、已打卡 / 下一站与最近六条聊天或打卡摘要，明确素材不是指令。参数 temperature=0.6、max_tokens=48；6 秒超时，响应流最多 32KB。要求 8–26 字实操动作，清洗引号 / 换行 / Markdown；只接受 4–36 字、无套话 / emoji / 链接 / 任务名复读的纯文本，截断输出丢弃。关闭房间或进程后不落提示；任何失败静默，不生成硬编码替代句。

本轮验收：40/40 单测覆盖执行期触发、逐站去重、跨重启去重、单房并发、两类冷却、异常静默及 v1 feed 原行 / 索引完整迁移；HTTP 集成测试确认模型未返回时真人消息已获 201，幂等重放与加入不重触发。加锁 build 和单 Chromium 的 19 张截图验收通过；隔离服务真实 DeepSeek 联调成功，真人消息响应 54ms，助手 userId / user 均为 null，成员无增减。

### 昵称匹配与个人票根归属

POST /session 在 immediate 事务中以 trim 后的 nickname 查询用户，按 `demo DESC, joinedAt ASC` 选择已有账号，匹配后复用 id、加入时间、房间与票根，更新兴趣；真实账号同步头像，预置账号保留原头像。没有同名账号才创建 demo=0 用户。头像从不参与账号匹配；旧库已有重名行不删除或合并。PATCH /me 对他人占用的昵称返回 409 CONFLICT 与「这个昵称已经被用过了，换一个吧」，冲突时不写入其他资料。个人票根与计数统一按本人完成成员记录查询，撤销 v6 的历史票根读侧合并，保留两张实拍种子及其原成员。无需变更或清理业务表。

兴趣契约接受 1–8 个合法且不重复的标签，空数组仍为 400。`.ai.env` 与 `.amap.env` 均忽略入 Git，不读取高德密钥用于本轮修改。

本轮单元验收：43/43 测试、typecheck 与边界检查通过。新增用例覆盖新昵称同头像注册无票根、林夕保留两张实拍票根、老昵称跨会话复用、昵称冲突 409、空兴趣 400 及 1 个 / 8 个兴趣保存；旧有房主移出、归档、幂等与 AI 边界测试继续通过。

### 高德 JS API 2.0 与 Leaflet 双引擎

`ShanghaiMapView` 保留原 Props、三处 `data-testid` 与布局：`preview` 是 148px 只读预览，`checkin` 点击编号切站，`pick` 支持拖钉、键盘微调和空白选点。两套引擎共用 `map-pin.ts` 的固定 SVG、编号与完成对勾，地名只写 DOM 属性；路线为 `#91b6a1`、圆头圆角。高德使用低饱和 `amap://styles/whitesmoke`，保留原生 Logo 与版权，Leaflet 保留实际瓦片源版权。引擎仍只在 `src/shared/ui/`，各 Track 无直接互相导入。

首次挂地图时懒取 `GET /api/map-config`，页面内共用 Promise，未挂地图不请求。配置无 Key 时为 `{ provider: 'osm' }`，不会加载任何高德脚本或请求安全代理；仍沿用原 Carto → OSM 瓦片降级。配置请求失败或超过 2.5 秒也使用 Leaflet。有 Key 时响应为 `{ provider: 'amap', key, serviceHost: '/_AMapService', style, hasSecurityProxy }`，这是独立的公开配置 JSON，不套业务 API 的 data/meta 信封，也不要求会话。

加载高德脚本前，前端先把同源绝对代理地址写入 `window._AMapSecurityConfig.serviceHost`，随后以单例 Promise 加载 `https://webapi.amap.com/maps?v=2.0&key=…`。脚本错误、6 秒超时、缺少 SDK、构造/覆盖物初始化异常、地图 error 或 6 秒没有 complete 都静默切换 Leaflet，当前 Props 和草稿坐标保留。每张地图用 ResizeObserver 自适应尺寸，首次 fitView 适配路线；卸载清理观察器、计时器、覆盖物引用并 `map.destroy()`。页面内失败的 SDK Promise 不反复请求，刷新页面可重试。

**坐标约定不可改变**：`server/seed/catalog.ts`、SQLite、API、组件 Props 与 `onMove/onMapClick` 始终是 WGS84，不迁移旧数据。`geo.ts` 零依赖执行 WGS84 → GCJ-02 后再交给高德 marker、折线和中心；高德拖钉/点图/键盘回传先迭代反算 GCJ-02 → WGS84，最后才保留 6 位小数。Leaflet 直接使用原 WGS84。上海武康大楼、漕河泾、外白渡桥、西岸及视窗网格测试要求往返误差 <1 米；这个误差衡量两套坐标数学转换的一致性，不是外业测绘精度。中国常用范围外不应用偏移。

#### 配置与安全代理

复制 `.amap.env.example` 到项目根 `.amap.env`，在高德控制台申请 **Web端（JS API）** 类型凭证，并填写实际访问域名白名单：

```env
AMAP_KEY=你的Web端JS_API_Key
AMAP_SK=你的安全密钥jscode
AMAP_STYLE=amap://styles/whitesmoke
```

`AMAP_STYLE` 可省略。`AMAP_SK` 兼容别名 `AMAP_SECURITY_JS_CODE`；环境变量优先于文件，同一来源中优先 `AMAP_SK`。也支持通过环境变量 `AMAP_ENV_FILE=/绝对路径/.amap.env` 指定文件，默认 `path.resolve('.amap.env')`（从项目根运行）。`server/map.ts` 每次请求按需读取，不将文件内容写回 `process.env`；新增或修改文件后刷新页面即可生效，无须重建/重启。模块级前端缓存会持续到页面刷新。测试 `NODE_ENV=test` 默认不读取本地文件，即使设置了 `AMAP_ENV_FILE` 也不会误用真实密钥；配置读取单测显式注入自己的临时路径与环境。

`.amap.env` 已被 Git 忽略；真实文件不得入库，示例文件只放占位符。`AMAP_KEY` 为浏览器 SDK 公开 Key，`AMAP_SK` / `AMAP_SECURITY_JS_CODE` 是服务端秘密，绝不放入配置响应、前端构建、浏览器全局或日志。

`server/index.ts` 挂公开配置路由并导出代理路由，`tools/http.ts` 将代理挂到 **根路径** `/_AMapService`，在 SPA fallback 之前处理；现有把整个站点反代到 Express 的 Nginx 无须修改。仅有安全密钥时启用代理，无安全密钥返回 404：

- `/_AMapService/v4/map/styles` → `https://webapi.amap.com/v4/map/styles`
- `/_AMapService/v3/*` → `https://restapi.amap.com/v3/*`

代理仅接受 GET/HEAD 和白名单路径字符，拒绝路径穿越、编码路径及其他版本；替换浏览器传入的任何 jscode 参数，由服务端追加安全密钥。上游域名固定且不跟随重定向，不转发会话 Cookie/Authorization，只传 Accept 与条件缓存头；回传 Content-Type、Cache-Control、Expires、ETag、Last-Modified，不转发 Cookie、Location 或压缩后的长度。上游请求/读体超时 5 秒、响应限制 8MiB，错误仅返回通用 502/504，不输出含密钥的上游 URL 或错误正文。

连通性记录：2026-12-06 10:24:44 UTC，本服务器对 `https://webapi.amap.com/maps?v=2.0` 执行一次 `curl -I --connect-timeout 8 --max-time 15`，返回 HTTP 200。这只验证服务器到公网高德的连通性，凭证/域名白名单及实际地图以浏览器验收为准。

浏览器兼容处理：高德 `v3/log/init` JSONP 偶尔缺失/错误标注 Content-Type；代理对合法 callback 响应明确设为 JavaScript，保留全站 `nosniff`。单地标不创建空 Polyline，避免 SDK 自身报错。高德原生 Logo 与左下角版权节点完整保留，不额外叠加右下角重复来源角标。SDK 反复挂载偶尔留下空版权节点时，只在同一个原生节点补全当年 AutoNavi 版权文字；观察器随地图卸载断开。

开发安全：Vite 保留默认 `.env`、证书和 `.git` 禁读规则，并新增 `.amap.env`，避免本地开发服务器直接提供凭证文件。真实 HTTP 测试同时覆盖普通路径与 `/@fs`，应为 403 且无秘密正文。

验证记录（2026-12-06）：类型检查、依赖边界检查、53/53 单测及加锁生产构建通过。`geo.test.ts` 覆盖四个地标与上海视窗网格，往返最大计算误差远小于 1 米。服务端验证公开配置、两种安全密钥名、文件/环境变量优先级、测试隔离、固定上游白名单、jscode 注入、JSONP MIME、重定向拒绝、网络/读体超时与 8MiB 上限；外部请求均 mock。

以 `flock /tmp/linkus-browser.lock`、单独 `PORT=3195`、worktree 内 mktemp 数据目录、真实凭证文件与单 Chromium 完成真实 SDK 验收：武康/漕河泾/西岸坐标转换、148px 只读预览、路线点击切站/完成对勾、发布点图反算/鼠标拖钉/键盘微调/加站/手动命名、发布后 WGS84 持久化一致。三处均为 `data-source="amap"`，实际 WebGL 远山黛底图与合规 Logo/来源可见；整个 SPA 只请求一次配置和一次 SDK，7 次建图销毁其中 6 次，尺寸观察器正常工作。真实流程 console error / page error / HTTP ≥400 / 安全密钥泄露均为 0。

同一 Chromium 中串行新建隔离 context，分别模拟无 Key、脚本错误、脚本 6 秒超时、构造异常，均自动回退到实际 Leaflet 底图且点选仍可用；预期故障产生的请求错误与真实高德零错误验收分开统计。Chromium 使用 390×844 / DPR2 移动设备仿真和 Android UA；SDK 对默认 Linux HeadlessChrome UA 会选择栅格模式，因此不将该模式误记为 whitesmoke 验收，也不在产品代码中伪造 UA。

三张截图为 `01-amap-squad-preview.png`、`02-amap-checkin-route.png`、`03-amap-create-pick.png`，另附 `verification.json`，保存在本轮指定的 `scratch/amap-screenshots/`。复验脚本随分支保留，读取真实凭证但不打印密钥：

```sh
flock /tmp/linkus-browser.lock npm run build
AMAP_ENV_FILE=/绝对路径/.amap.env AMAP_SCREENSHOT_DIR=/截图输出目录 \
  flock /tmp/linkus-browser.lock bash tools/verify-amap.sh
```

脚本只启动自己的临时服务与一个 Chromium，trap/finally 清理进程与数据；未合入 main、未修改或重启线上服务。地图服务使用条件、域名白名单及物理手机微信环境仍由实际部署配置决定。

### 最终整合验收（2026-12-06）

合入高德与徽章后保留执行期助手、昵称匹配与本人完成票根查询。活动徽章按本人完成记录计算；「新玩法发起人」直接统计 `rooms.hostUserId` 属于该用户的房间，创建队伍或发布玩法后立即点亮，幂等重试不重复计数。林夕为 2 张实拍票根 / 7 枚已获徽章，新昵称为 0 张票根 / 1 枚已获徽章。不限地点且 hook 为空的聊天任务浮层采用 68px 单行布局，不生成空标题段落。

类型检查、依赖边界、73 项单测与加锁生产构建通过。使用 `flock /tmp/linkus-browser.lock`、单服务 3287 端口、临时数据目录与单 Chromium 验证：真实高德三处地图与反复挂载版权、九任务筛选、昵称登录、两张历史实拍时间线、单行徽章及详情、新账号空墙、1 / 8 个兴趣、加入多队、发布拖钉与 WGS84 持久化、真实上传、路线逐站与不限地点完成、个人票根和徽章刷新、退出后完成凭证保留。console / pageerror / HTTP ≥400 均为 0；四张 DPR 2 截图与验证记录位于指定 `scratch/final-screenshots/`，自建浏览器、服务和临时数据均已清理。
