# DSH Obsidian Sync

> DSH Cordis 插件：活大脑 —— 每轮对话前检索并注入知识库记忆 + 每轮结束实时沉淀 + 按需搜索 + 幂等归档 DSH 会话

当前版本：**5.0.1**（需要 DSH `^0.4.0-rc.1`，已在 0.4.1-alpha.1 上实测）

> **兼容性说明（v5.0.1）**：本版本支持 DSH `^0.4.0-rc.1`（0.4.x 线，上界 `<0.5.0-0`）。
> DSH 0.2.x / 0.3.x 请继续使用 4.1.0。客户端已适配 DSH 0.4 的 lazy-CJS 模块格式
> （`{ id, factory, meta }` + `meta.stylesheets`）与 React 19。v5.0.1 修复了 DSH
> 0.4.1-alpha.1 要求的 `fs.writeText` 写入选项（`createMode`），并保持对 0.4.0 的兼容。

## 设计理念

- **活大脑**：每轮首步自动检索知识库并把相关记忆注入本轮（`brainRetrieval`，默认开）；
  每轮结束把结论实时沉淀回知识库（`brainAutoUpdate`，默认关，启用会产生额外小模型调用）
- **零注入的按需检索**：`obsidian_search` / `obsidian_brief` / `obsidian_read_note` 仍按需调用
- 进程内 `fs` 服务（resolve/stat/listDir/readText/writeText），不起子进程
- 倒排索引 + 60s 增量重建（dirty 标记，跳过 `.obsidian` / `.git`）
- CJK bigram 分词 + 全文索引 + IDF 加权排序
- 按 `date + shortId` 幂等 upsert（标题变更不影响去重）
- 笔记写入 `vault/04-Archive/`，YAML frontmatter + Obsidian 原生标签
- 自动挂 `DSH-会话归档-索引.md` 的按日期段（双井号边界 + 同 shortId 去重）

## 活大脑

```
用户输入 → agent/inbox/inserted → 检索（沉淀层×2 / 流水层×1 / 标题加成）
        → agent.steer(记忆消息, source.kind='obsidian-brain') → 模型带记忆推理
轮结束   → agent/turn-stopping  → 小模型蒸馏 → 04-Archive 流水 + 02/03/05 摘要行 + 06-Brain/recent.md
```

- 注入是一条 **user 角色**消息，来源标记为 `obsidian-brain`：可审计、可区分，不污染系统提示、不破坏前缀缓存
- 注入用 `steer`（跟随已排队的输入，**不会额外唤醒**模型）；同一轮只注入一次，用户连发会合并
- 全程有上限与超时（`brainRetrievalMaxChars` / `brainRetrievalTimeoutMs`），任何失败都降级为「不注入」，不阻塞对话
- 实时沉淀幂等（同轮只写一次）、去噪（寒暄/纯确认跳过）、按小节大小滚动（`brainLogCapBytes`）
- 详见 [RELEASE_NOTES_v5.0.1.md](RELEASE_NOTES_v5.0.1.md)、[RELEASE_NOTES_v5.0.0.md](RELEASE_NOTES_v5.0.0.md)、[RELEASE_NOTES_v4.0.1.md](RELEASE_NOTES_v4.0.1.md) 与 [RELEASE_NOTES_v4.0.0.md](RELEASE_NOTES_v4.0.0.md)

## 提供的 Tool

> **命名约束**：工具名只使用 `^[a-zA-Z0-9_-]+$` 允许的字符（下划线，**不含点号**）。v3.4.2 及更早版本曾用 `obsidian.search` 这类点号命名，会被 provider 在请求校验阶段拒绝（HTTP 400，整个会话无法对话），请勿改回。

### `obsidian_brain`

查看活大脑状态与手动检索。

```jsonc
// 输入（query 可省略，仅返回状态）
{ "query": "知识库注入的超时和上限" }

// 输出
{
  "ok": true,
  "query": "知识库注入的超时和上限",
  "hits": [
    {
      "path": "02-Projects/dsh-obsidian-sync.md",
      "score": 8.42,
      "tier": "distilled",
      "matched": ["知识", "注入", "超时"]
    }
  ],
  "injectText": "【知识库记忆 · 每轮自动检索】…",
  "stats": { "injected": 12, "distilled": 3, "callsUsed": 3, "skippedNoHit": 4 },
  "vaultPath": "E:/dsh-workspace/obsidian-vault"
}
```

### `obsidian_search`

在 Obsidian 知识库中按关键词搜索相关笔记（中英文均可，自动 CJK bigram 分词）。

```jsonc
// 输入
{ "topic": "npm 发布 2FA", "limit": 5 }

// 输出
{
  "ok": true,
  "matches": [
    {
      "file": "04-Archive/2026-09-12-3073121a-…md",
      "displayPath": "E:\\dsh-workspace\\obsidian-vault\\04-Archive\\2026-09-12-3073121a-…md",
      "score": 3.72,
      "snippet": "npm 2FA 查证：TOTP 已废弃…",
      "size": 4200,
      "matchReason": "npm pub lis 2fa"
    }
  ],
  "count": 5,
  "vaultPath": "E:/dsh-workspace/obsidian-vault"
}
```

> **v4.0.1 变更**：`file` 返回 **vault 相对路径**，可直接传给 `obsidian_read_note`
> （此前返回绝对路径，与 `obsidian_read_note` 的相对路径解析不匹配，搜索→阅读闭环断开）。
> 绝对路径另给 `displayPath`，保留可追溯性。

### `obsidian_brief`

开机简报：提炼页 top 3 + 最近 3 条归档 + `03-Areas/决策习惯与偏好.md` 全文。

```jsonc
{ "task": "检查 DSH 插件" }   // task 可省略，省略时返回全部提炼页按名称排序的 top 3
```

> **v4.0.1 修复**：此前在 Windows 上恒返回三个空数组——索引以反斜杠绝对路径为 key，
> 而分层判定用正斜杠前缀匹配，永远匹配不到。详见 [RELEASE_NOTES_v4.0.1.md](RELEASE_NOTES_v4.0.1.md)。

### `obsidian_read_note`

按 **vault 相对路径**读取笔记（解析 YAML frontmatter + 正文），补全「搜索 → 阅读」。
路径相对 vault 根，如 `02-Projects/dsh-obsidian-sync.md`。

### `obsidian_sync_session`

把会话幂等归档进 `04-Archive/`（`date + shortId` 幂等键，摘要未变跳过）并挂到索引页。
支持 `date` 参数回填历史会话。

## 安装

### 方式一：npm

```bash
dsh plugin --profile desktop add @dingpenghui/dsh-obsidian-sync
```

### 方式二：从本地路径安装（开发调试）

```bash
cd dsh-obsidian-sync-plugin
pnpm install
pnpm build
dsh plugin --profile desktop add .
```

> 插件宿主代码不参与 HMR：升级/替换后需**完全退出并重启 DSH**。
>
> 若之前用 `link:`/本地路径装过，重新安装前建议先 `remove`：
> 残留的目录 junction 会让 pnpm 以 `EPERM` 失败，需要先删掉
> `<profile>/node_modules/@dingpenghui/dsh-obsidian-sync` 这个链接（不要删到源目录）。

## 配置

在 profile 的 `cordis.patch.yml` 中（或插件详情页，保存后热生效）：

```yaml
- id: dsh-obsidian-sync
  name: '@dingpenghui/dsh-obsidian-sync'
  config:
    vaultPath: 'E:/dsh-workspace/obsidian-vault'
    searchEnabled: true
    indexRefreshMs: 60000
    brainRetrieval: true          # 每轮检索注入（默认开）
    brainRetrievalTopK: 3
    brainRetrievalMaxChars: 1800
    brainRetrievalMinScore: 2.5
    brainRetrievalTimeoutMs: 1500
    brainAutoUpdate: false        # 实时沉淀（默认关，会额外调用小模型）
    brainMemoryProvider: ''       # 留空 = 跟随当前 agent 路由
    brainMemoryModel: ''
    brainMemoryApiKeyEnv: ''      # 凭证引用名（不落密钥）
    brainMemoryMaxCalls: 20
    brainPinnedBudget: 2
    brainAutoCommit: false
    brainLogCapBytes: 200000
    autoArchive: true             # 会话结束（静默/释放）后自动归档（v4.1.0，默认开）
    autoArchiveIdleMs: 900000     # 静默多久视为会话结束（60000..3600000）
    autoArchiveMinUserMessages: 1 # 至少多少条用户消息才归档
    autoArchiveProvider: ''       # 归档摘要 provider（留空跟随当前路由）
    autoArchiveModel: ''          # 归档摘要 model（留空跟随当前路由）
```

所有字段均有默认值，可不配置直接挂载。`vaultPath` 必须指向一个存在的
Obsidian vault（PARA 结构：`02-Projects` / `03-Areas` / `04-Archive` / `05-Resources`
与 `DSH-会话归档-索引.md`）；路径错则搜索与归档全部失败。

## 开发

```bash
pnpm install      # 首次：安装 tsdown / typescript / lightningcss 等构建工具
pnpm build        # tsdown 构建 → lib/（lib/ 随包发布，必须提交）
pnpm typecheck    # tsc --noEmit
```

`lib/` 的出处与「如何验证 lib 与 src 一致」见 [docs/BUILD-PROVENANCE.md](docs/BUILD-PROVENANCE.md)。
DSH 0.4 的 SDK（`@deepseek-ai/dsh-*@0.4.1-alpha.1`、`cordis@4.3.1-alpha.1`、`schemastery@3.21.1-alpha.1`）
已在本仓库的 `devDependencies` 中固定，由 `pnpm install` 安装；lockfile 随仓库提交。

> 依赖请用 **pnpm** 安装：`npm view` 的缩写 packument 可能对预发布 SDK 返回 404/ETARGET，
> 但完整 registry 元数据与 tarball 存在，pnpm 可以正常解析和下载；不要据此断定 SDK 未发布。
> DSH 0.4 要求 Node.js >= 24.22.3；PATH 中的 Node 较旧时，测试可改用 DSH 自带的
> Electron-as-node（`ELECTRON_RUN_AS_NODE=1` + `$env:DSH_NODE_EXECUTABLE`）。

### 测试

```bash
pnpm test                # brain-retrieval(16) + index-entry(11) + brain-runtime + auto-archive + engines-check
pnpm test:contract       # 客户端 bundle 契约（meta/stylesheets、/client 外部依赖、slot 注册、表单写入）
pnpm test:smoke          # Host apply / 工具注册 / 0.4 事件监听
pnpm test:client         # 客户端 lazy-CJS 格式与元数据冒烟
```

`brain-runtime.test.mjs` 用真实的 `@deepseek-ai/dsh-session` 与 `@deepseek-ai/dsh-llm`
（0.4.x：`Session.fromData` + `PersistedSessionDataService`）构造会话，驱动真实的
`src/brain.ts`，只把 LLM 换成固定输出的假实现 —— 不需要拉起 DSH 就能验证全链路。
`test/auto-archive.test.mjs` 用构建后的 `lib/index.js` 在临时 vault 上验证
`session/disposed` 自动归档、索引页按日期挂载/去重、工具归档幂等与检索闭环；
两个测试的 FileSystem 替身均按 0.4.1-alpha.1 的契约校验 `writeText` 第三参的
`createMode: 0o644`。

### 目录约定

本插件工程**单独**放在 `dsh-obsidian-sync-plugin/`。Obsidian vault
（`dsh-obsidian-sync/`）只存知识库内容，不要再把源码或构建产物拷进去：
两份 `src/` 会造成「改了不生效」的错觉，产物也会带错构建来源路径。

## 发布

```bash
# 1. 确认产物与源码一致
pnpm build && git diff --stat -- lib

# 2. 版本号 + 提交
#    注意 package.json 的 version 与 RELEASE_NOTES_v<version>.md 必须对齐
npm version patch --no-git-tag-version
git commit -am "chore: release vX.Y.Z"

# 3. 打 tag 并发布（npm 需要本地 .npmrc 里的 token）
git push origin main --tags
npm publish
```

`.npmrc` 不入版本库（含 npm access token），发布前需本地配置。
发布前请手动跑一遍 `pnpm typecheck` 与上面两套测试。

## 许可证

MIT

---

**作者**：Dingpenghui-good
**仓库**：https://github.com/Dingpenghui-good/dsh-obsidian-sync
