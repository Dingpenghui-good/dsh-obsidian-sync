# v5.0.0 — DSH 0.4.0-rc.1 / React 19 兼容升级（Breaking）

本版本将插件适配到当前运行的 **DSH 0.4.0-rc.1**。由于最低 DSH 版本与客户端产物格式均发生
不兼容变更，按 major 升级为 **5.0.0**。

## 兼容性（Breaking）

- **DSH 版本要求**：`engines.dsh` 从 `>=0.2.0-rc.1 <0.3.0-0` 改为 **`^0.4.0-rc.1`**
  （即 >=0.4.0-rc.1 <0.5.0-0）。
- **旧版 DSH 不兼容**：0.2.x / 0.3.x 上的 DSH 会拒绝安装/激活本版本；请继续使用 4.1.0，
  或先把 DSH 升级到 0.4.0-rc.1 及以上。
- **客户端运行时**：Web/Desktop 客户端已切到 React 19；本插件客户端按 React 19 类型重新编译。
- **客户端产物格式**：`lib/client.js` 改为 DSH 0.4 的 lazy-CJS 注册格式
  `window.__ModuleLoader__.load({ id, factory, meta })`，CSS Modules 通过
  `meta().stylesheets` 提供，不再在 factory 内注入 `<style data-plugin-css>`。
- **配置/数据无迁移**：`dsh-obsidian-sync` 命名空间、vault 目录结构、归档笔记与索引格式不变；
  现有 `cordis.patch.yml` 配置可继续使用。

## 适用的 DSH 升级指南

从 0.2.2-rc.3 基线到 0.4.0-rc.1 逐项核查后，实际影响本插件的指南与处理：

| 指南 | 影响与修复 |
|---|---|
| `v0.4.0-alpha.3/llm-type-map-declarations` | `obsidian-brain` 的 `MessageSourceMap` 增强从 `declare module '@deepseek-ai/dsh-llm'` 迁到 `@deepseek-ai/dsh-llm/types`，避免与 Host 声明冲突时被 TypeScript 丢弃。 |
| `v0.2.3-alpha.2/client-packages-dynamic-plugins` | `ui-primitives` / `ui-slots` 改为 `immediately` 动态插件包；客户端值导入改为 `@deepseek-ai/dsh-client-ui-primitives/client`，类型增强改为 `@deepseek-ai/dsh-client-ui-slots/client`，并在 `dsh.client.inject` 中加入 `@deepseek-ai/dsh-client-ui-primitives`。 |
| `v0.2.3-alpha.2/react-19-client-runtime` | `react` / `react-dom` peer 与 dev 依赖改为 `^19.3.1`，`@types/react` 改为 `~19.3.4`，补 `@types/react-dom`；tsdown 客户端构建继续把 React 保持为 external。 |
| `v0.2.2-rc.2/client-module-metadata` | 重写 tsdown CSS Modules 插件：只导出类名映射，不注入 DOM；输出改为 `{ id, factory, meta: () => ({ stylesheets }) }`，由 renderer 安装/替换样式。 |
| `v0.2.3-alpha.3/session-store-package`、`session-construction-data`、`session-data-package` | 测试不再从 `@deepseek-ai/dsh-session` 取运行时 `Session`/`SessionId` 或调用已移除的 `Session.create`；改为 `PersistedSessionDataService` + `Session.fromData(data, { mode: 'create' })`（并加载 `dsh-session-data` 模块增强）。 |
| `v0.4.0-alpha.1/cordis-event-options` | `ctx.on()` 继续使用 `{ global: true }` 的 `EventOptions` 对象（未使用布尔简写）；新增 smoke 断言。 |
| `v0.4.0-alpha.2/cordis-std-timer` | 插件使用 Node 原生定时器 + `ctx.effect` 清理，不注入/读取 `timer` 服务；已核查，无需代码改动。 |
| `v0.2.3-alpha.2/tool-registry-roots`、`v0.3.0-rc.4/tool-registry-selector` | `ctx.tools.register(defineTool(...))` 仍受支持；在 0.4.0-rc.1 基础 profile 中实测 5 个 `obsidian_*` 工具注册成功。 |
| `v0.2.3-alpha.4/agent-creation-registry` | 读取当前路由仍通过 `ctx.agents.list()` / `agent.options`；未调用已移除的 `agentLoop.create*`。 |
| `v0.2.2-rc.3/settings-section-plugins-page` | 插件仍注册到保留的 `plugins.bundle.config` / `plugins.row.config` 槽位；无改动。 |
| 其余指南（CUA、Forge、compaction、workspace、session-search、ptc、subagent、voice、office 等） | 本插件未使用相关包/服务/槽位，核查后判定不适用。 |

## 修复与内部改进

- `cordis.patch.yml` 补全 `autoArchive` / `autoArchiveIdleMs` / `autoArchiveMinUserMessages` /
  `autoArchiveProvider` / `autoArchiveModel`，与 `Config` schema 和 README 对齐；修复前 profile
  patch 层缺少这些键，只能依赖 schema 默认值。
- 依赖与 lockfile 更新：所有 `@deepseek-ai/dsh-*` devDependencies 固定为 `0.4.0-rc.1`，
  `@deepseek-ai/cordis` 为 `^4.3.0`，`@deepseek-ai/schemastery` 为 `^3.21.0`；新增
  `dsh-session-store` / `dsh-session-data` / `dsh-session-data-persisted` 作为测试依赖。
  `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 增加 0.4.0-rc.1 系列。
- 测试与脚本更新：`test/brain-runtime.test.mjs`、`smoke-test.mjs`、`contract-test.mjs`、
  `client-smoke-test.mjs`、`engines-check.mjs`、`repro-client-activation.mjs` 适配 0.4.0-rc.1；
  新增 `test/auto-archive.test.mjs` 覆盖自动归档、索引挂载/去重、工具归档幂等与检索闭环。
- 构建产物 `lib/index.js`、`lib/index.d.ts`、`lib/client.js` 已用 `pnpm build` 重新生成并随包。

## 验证（本地实测，2026-12-27）

运行环境：DSH 0.4.0-rc.1（Desktop ASAR 安装）、Electron-as-node v24.22.3、pnpm 11.21.0。

| 命令/验证 | 结果 |
|---|---|
| `pnpm install`（重新生成 lockfile） | 通过；安装 `dsh-*@0.4.0-rc.1`、`cordis@4.3.0`、`schemastery@3.21.0`、`react@19.3.1`、`@types/react@19.3.4` |
| `pnpm typecheck`（tsc） | 通过，0 错误 |
| `pnpm build`（tsdown 0.22.14 / rolldown 1.2.8） | 通过；`lib/index.js` 97,528 B、`lib/client.js` 16,008 B |
| `pnpm test` | 通过：brain-retrieval 16/16、index-entry 11/11、brain-runtime 全组、auto-archive 全组、engines-check OK |
| `pnpm test:contract` | ALL PASS（9 项：meta/stylesheets、/client 外部依赖、locale、slot、3 个表单写入、缺失 configForms 降级） |
| `pnpm test:smoke` | PASS（apply、5 个工具注册、清理、事件监听 `{global:true}`、bundle patch 对齐） |
| `pnpm test:client` | PASS（lazy-CJS 注册、`meta.stylesheets`、无 DOM 样式注入、仅 `/client` 外部 require） |
| `node repro-client-activation.mjs` | APPLY OK（用真实 `SettingsFormModel` 驱动客户端 apply） |
| 临时 profile Host 激活（`DSH_HOME` 指向独立临时目录，base profile + 本插件 + 探针） | 通过：5 个 `obsidian_*` 工具可见；真实 Agent 会话释放触发 `session/disposed` 自动归档，写出 `04-Archive` 笔记并更新索引 |
| 临时 Web profile 激活（`--from-default-profile web`，独立 `DSH_HOME`，`--no-open --port` 临时端口） | 通过：`__DSH_BOOT__` 含本插件 entry，`inject` 含 `ui-primitives`、同步配置完整；实际请求 `lib/client.js` 返回 200，含 `meta stylesheets` 且无 `data-plugin-css` |

验证过程中未改动用户正在使用的 `desktop` profile；临时 profile 与临时 vault 建在系统临时目录并已清理。

## 尚未实机验证 / 已知风险

- 未在真实浏览器（Desktop Web UI）中打开插件详情页做视觉/交互验收：当前环境无浏览器控制，
  且不应改动用户正在使用的 desktop profile。`plugins.bundle.config` / `plugins.row.config`
  的 slot 注册、表单写入与样式元数据已由契约测试 + 真实 Web profile 的 boot graph / 产物请求验证；
  React 渲染与深浅主题的最终观感仍需人工在 0.4.0-rc.1 页面确认。
- 真实 LLM 路由下的自动归档摘要与 `brainAutoUpdate` 蒸馏未调用付费模型验证；测试使用启发式兜底
  与假 LLM 实现，代码路径与 0.4.0 SDK 的 `llm.stream` 契约一致。
- `lib/index.js` 在 0.4.0-rc.1 上运行时行为已验证；若后续 DSH 0.4.x 改动 `MessageSourceMap`
  或其他类型/槽位契约，需要按新指南重新评估（`engines.dsh` 上界为 `<0.5.0-0`）。

## 升级步骤

1. 将 DSH 升级到 `0.4.0-rc.1` 及以上（0.4.x）。
2. 更新插件到 `5.0.0`（npm 或本地路径），完全重启 DSH；本地 `link:` 安装无需额外操作。
3. 无需修改 `vaultPath` 等配置；建议打开 插件详情页 确认 `vaultPath` 正确、保存一次以验证表单写入。
4. 若要回退：旧版 DSH 请使用 4.1.0；DSH 0.4.0-rc.1 不兼容 4.x 客户端产物格式。
