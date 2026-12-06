# Track A · Demo 后端

固定入口 `createApiRouter(): Router` 实现冻结契约的全部 27 个端点，健康检查为 `phase: 'demo'`。只依赖 `server/` 内模块、`shared/contracts/` 与已安装的根依赖。宿主负责 JSON 解析和 `/api`、`/uploads`、`/seed` 挂载。

## 运行与数据

从仓库根目录运行宿主，端口和数据目录由各自 worktree 独立设置：

```sh
PORT=3101 LINKUS_DATA_DIR=server/.test-manual npm run dev
# 演示结束后 Ctrl-C；保留数据目录可跨重启继续体验。
```

`LINKUS_DATA_DIR` 默认 `.data`，包含 `linkus.sqlite`、SQLite WAL/SHM 和 `uploads/`。首次启动在短事务内建表并填入版本化种子；以后启动不会重置用户改动或刷新历史日期。上传只保存处理后的 WebP。备份时停止宿主并复制整个数据目录。

初始化恢复扫描、每分钟 `unref()` 扫描与每次请求/写事务前检查共同保证生命周期。无需单独启动常驻任务。`store.closeStores()` 是测试/嵌入宿主的释放入口，会关闭数据库、扫描计时器并中止 AI 请求。

## 会话、写入与图片

- 匿名 `GET /session` 返回 `{ user: null }`。创建身份设随机 HttpOnly、SameSite=Lax、Path=/ cookie，SQLite 只存 cookie 的 SHA-256。会话 30 天有效，切换身份时轮换 cookie；体验身份列表仅包含 5 位预置用户。
- 写入检查 Origin，兼容同源 Referer / `Sec-Fetch-Site: same-origin`；跨站或缺少来源证明返回 403。命令行调用需要加 `Origin: <服务原点>`。所有写操作除创建轻身份外均需要会话。
- HTTP 宿主设置 `trust proxy = 1`，单层 HTTPS 反代需保留 Host 并正确设置 X-Forwarded-Proto，Cookie 自动为 Secure；也可用 `LINKUS_PUBLIC_ORIGIN=https://实际域名` 固定公开原点。
- 发布任务、开房、消息、打卡、完成、上传持久化 `Idempotency-Key`，同用户/方法/路径/键返回完整原始响应（含 requestId），修改 payload 返回 409。业务变更与幂等结果在同一 SQLite immediate 事务内提交。其他成员流转自身幂等。
- 图片按字节识别，JPEG/PNG/WebP 静态图、10MiB / 4000 万像素以内；自动朝向、长边最多 1920、移除元数据、转 WebP 后临时文件原子 rename。损坏/不支持的图返回 415，文件超限返回 413。客户端只能引用本人的已上传图片；预置用户可以复用其已有种子打卡里的图片。头像必须来自 catalog。
- 分页使用持久密钥签名游标，绑定排序键、ID、筛选和身份；聊天用时间 + 单调唯一 ID，在同一毫秒和服务器时钟回拨时也能继续增量读取。

发布任务 `POST /tasks` 在同一个短事务中创建任务、首间公开房、房主成员、入队系统消息及幂等响应。封面默认使用对应形态的本地种子图，也可指定已存在的种子图或本人的上传图；详细契约与地图选点说明见 `docs/04-tech-architecture.md`。

## 轻量 AI

不开 Key 即可完整结算。每次个人完成在事务内将记忆短句置为空串并更新票根 revision，响应直接返回；可选润色随后在事务外发起。`AI_API_KEY`、`AI_BASE_URL`、`AI_MODEL` 对应兼容 Chat Completions 的服务，`AI_TIMEOUT_MS` 可缩短超时，最大固定为 2500ms。仅接受 4–40 字单行纯文本，限制响应字节量；断网、超时、服务错误及非法结果保留空串或此前有效的外部模型结果，不生成本地抒情文案。新成员完成会中止旧润色，并以 revision 条件更新防止陈旧结果覆盖。密钥不会进入响应或日志。

## 上海种子与素材

- 5 位体验用户：阿满、小陈、林夕、小舟、陆陆，加入天数/兴趣各异。
- 9 个策展任务：武康秘密机位、思南细节、武康落叶、苏州河明信片、安福宝藏小店、西岸轻户外、跨年共时、上海心愿、每周一本书；地点为 WGS84，三种任务形态各 3 个。
- 5 个开放房：武康秘密机位有两间；苏州河和上海心愿房已有暖场聊天、图文打卡卡片，跨年房预约下一个上海时间 12 月 31 日 23:00。
- 2 张历史票根：苏州河三站各一图、思南三位队友各一图；仅聚合有完成凭证的成员，退房不抹除完成记录。
- 23 张本地 WebP：两组 10 张水粉插画统一 960×720、quality 82 / effort 6；三个旧封面别名同步更新，其余历史图与头像等待后续替换。所有 `/seed` 引用真实存在，无外链图片。

`seed/catalog.ts` 管九个任务，`seed/data.ts` 管版本化社区数据。旧库通过一次性 `seed:curated-nine:v2` 升级任务 ID 与西岸长椅站点索引，保留用户任务、房间、成员、打卡、上传及日期；不会重新填充或刷新既有开放房。迁移与坐标来源详见 `docs/04-tech-architecture.md`。

重新转换第一组插画（原始 PNG 保留本地、`docs/assets/` 已忽略入库）：

```sh
node server/seed/prepare-illustrations.mjs [原始插画目录]
```

`seed/build-assets.mjs` 是阶段 1 旧素材构建脚本；新版封面使用上述转换脚本，避免被旧素材覆盖。

## 聚焦验证

唯一业务测试文件 `server/server.test.ts`，共 13 条核心用例，通过真实临时 HTTP 服务和 SQLite 验证 27 个端点。测试数据与临时图片全部在 `server/.test-*`，测试退出后清除；无需 Chromium。

```sh
npm run typecheck
node tools/check-boundaries.mjs --track A --base 37793a3
npx vitest run server/server.test.ts
flock /tmp/linkus-browser.lock bash -lc 'cd /home/ubuntu/projects/linkus-worktrees/track-a && npm run build'
```

阶段 4：`seed:concise-copy:v3` 更新策展短文案；`seed:two-histories:v4` 收敛具名历史种子房，保留用户数据。生产 HTTP 入口设置 trust proxy=1，单层 HTTPS 反代需保留 Host 与 X-Forwarded-Proto。

视觉校准：`seed:visual-clarity:v5` 一次性更新九个预置任务标题、清空两张历史票根的 `aiMemoryTitle`，并仅清理已知种子房中初次种子时间之前的预置套话。用户参与数据、上传与幂等响应不变。
