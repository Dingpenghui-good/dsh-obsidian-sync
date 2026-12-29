# Changelog

本文件记录本插件的重要变更。历史版本的详细说明见对应 `RELEASE_NOTES_v*.md`。

## [5.0.1] - 2026-12-29

### 修复 Fixed

- **DSH 0.4.1-alpha.1 写文件失败**：`fs.writeText` 的第三个参数改为必填的 `FsWriteOptions`，本插件所有 vault 写入（归档笔记、索引页、实时沉淀、每日/每周复盘）改用 `{ createMode: 0o644 }`，不再传 `undefined` 导致 `FS_INVALID_ARGUMENT`。
- 写入选项集中在 `src/shared.ts` 的 `VAULT_WRITE_OPTIONS`；旧 DSH 0.4.0 会把不含已识别 `kind` 的第三参按无条件写入处理，因此仍兼容 0.4.0。
- 测试/脚本的 FileSystem 替身改为校验 `createMode: 0o644`，`engines-check` 同步到 0.4.1-alpha.1 开发依赖。

### 变更 Changed

- 开发依赖更新为 `@deepseek-ai/dsh-*@0.4.1-alpha.1`、`cordis@^4.3.1-alpha.1`、`schemastery@^3.21.1-alpha.1`；`engines.dsh` 仍为 `^0.4.0-rc.1`，保持 0.4.0/0.4.1 双兼容。
- 重新生成 `lib/index.js` 与 source map；客户端产物未变。
- 验证：typecheck、build、`pnpm test`（含运行级/自动归档写入）、contract、smoke、client、旧脚本回归全部通过（详见 [RELEASE_NOTES_v5.0.1.md](RELEASE_NOTES_v5.0.1.md)）。

## [5.0.0] - 2026-12-27

### Breaking

- 适配 DSH **0.4.0-rc.1**：`engines.dsh` 改为 `^0.4.0-rc.1`；旧版 DSH 0.2.x / 0.3.x 不再受支持，请使用 4.1.0。
- 客户端产物升级为 DSH 0.4 lazy-CJS 模块元数据格式：`{ id, factory, meta }`，CSS Modules 改由 `meta().stylesheets` 提供，不再在 factory 内注入样式标签。
- 客户端依赖切到 React 19（peer `react@^19.3.1`，dev `@types/react@~19.3.4`）。

### Changed / Fixed

- `MessageSourceMap` 声明迁移到 `@deepseek-ai/dsh-llm/types`（升级指南 `v0.4.0-alpha.3/llm-type-map-declarations`）。
- `ui-primitives` / `ui-slots` 改用 `/client` 入口；`dsh.client.inject` 增加 `@deepseek-ai/dsh-client-ui-primitives`（`v0.2.3-alpha.2/client-packages-dynamic-plugins`）。
- 重写 tsdown 客户端构建的 CSS Modules 插件，输出符合 `v0.2.2-rc.2/client-module-metadata` 的元数据；不改变样式类名哈希约定。
- `cordis.patch.yml` 补全 `autoArchive*` 五个配置键，与 `Config` schema、README 对齐。
- 更新 `@deepseek-ai/dsh-*` devDependencies 到 `0.4.0-rc.1`、`@deepseek-ai/cordis` 到 `^4.3.0`、`@deepseek-ai/schemastery` 到 `^3.21.0`，重新生成 `pnpm-lock.yaml`；`pnpm-workspace.yaml` 增加 0.4.0-rc.1 预发布包的 `minimumReleaseAgeExclude`。
- 测试适配 0.4.0-rc.1：`Session.fromData` + `PersistedSessionDataService` 构造真实会话；新增 `test/auto-archive.test.mjs` 覆盖 `session/disposed` 自动归档、索引挂载/去重、工具归档幂等与检索闭环；`smoke-test`、`contract-test`、`client-smoke-test`、`engines-check`、`repro-client-activation` 全部更新。
- 重新构建 `lib/index.js`、`lib/index.d.ts`、`lib/client.js`。
- 验证：typecheck、build、`pnpm test`、contract/smoke/client、隔离临时 profile 的 Host 与 Web Client 激活均通过（详见 [RELEASE_NOTES_v5.0.0.md](RELEASE_NOTES_v5.0.0.md)）。

## [4.1.0] - 2026-10 / 11

- 新增 `autoArchive` 会话结束自动归档（静默计时 + 释放触发）、归档摘要、幂等指纹与 `raw_log` 落款。
- 修复索引新日期段被追加到文件末尾；抽出纯函数 `applyIndexEntry`，按日期倒序插入且不越过尾部二级标题，修复空行/CRLF/空内容边界。
- 新增 `test/index-entry.test.mjs`。详见 [RELEASE_NOTES_v4.1.0.md](RELEASE_NOTES_v4.1.0.md)。

## [4.0.2]

- 文档修正：README 重写为纯 UTF-8，补充离线环境与构建说明。详见 [RELEASE_NOTES_v4.0.2.md](RELEASE_NOTES_v4.0.2.md)。

## [4.0.1]

- 修复 `obsidian_brief` 在 Windows 上因反斜杠绝对路径与正斜杠分层前缀不匹配而恒返回三个空数组的问题；`obsidian_search` 的 `file` 改为 vault 相对路径，补全搜索→阅读闭环。详见 [RELEASE_NOTES_v4.0.1.md](RELEASE_NOTES_v4.0.1.md)。

## [4.0.0]

- 新增「活大脑」：每轮 `agent/inbox/inserted` 检索注入（`obsidian-brain` user 消息、steer、不额外唤醒）、每轮结束 `agent/turn-stopping` 小模型蒸馏、流水页/沉淀摘要行/`06-Brain/recent.md` 聚合。详见 [RELEASE_NOTES_v4.0.0.md](RELEASE_NOTES_v4.0.0.md)。

## Earlier releases

- 3.4.x 及更早版本的说明见仓库中的历史发布记录与 git 标签。
