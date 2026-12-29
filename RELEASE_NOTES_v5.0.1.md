# v5.0.1 — 适配 DSH 0.4.1-alpha.1 的 `fs.writeText` 写入契约

当前运行版本 **DSH 0.4.1-alpha.1** 起，`fs.writeText` / `fs.writeBytes` 的第三个参数改为必填的 `FsWriteOptions`，必须包含 `createMode`。v5.0.0 仍传递 `undefined`，因此本插件的归档、索引、实时沉淀与每日/每周复盘写入都会报 `FS_INVALID_ARGUMENT`（搜索与读取不受影响）。v5.0.1 修复了全部写入路径。

## 修复

- 在 `src/shared.ts` 新增 `VAULT_WRITE_OPTIONS = { createMode: 0o644 }`（共享 Markdown 文件使用 0o644）。
- `src/index.ts`（归档笔记、索引页、每日/每周复盘）与 `src/brain.ts`（实时蒸馏沉淀）的所有 `fs.writeText` 调用改为：

  ```ts
  await fs.writeText(target, content, VAULT_WRITE_OPTIONS, undefined, policy)
  ```

- 旧的 DSH 0.4.0 将第三参当作可选 `expected` 写入守卫；不含已识别 `kind` 的对象按无条件写入处理，因此本次改法同时兼容 DSH 0.4.0 与 0.4.1-alpha.1。
- `engines.dsh` 保持 `^0.4.0-rc.1`（放行整个 0.4.x 版本线），无需版本豁免。

## 开发依赖与回归

- 开发依赖升级并锁定到当前 SDK：`@deepseek-ai/dsh-*@0.4.1-alpha.1`、`@deepseek-ai/cordis@^4.3.1-alpha.1`、`@deepseek-ai/schemastery@^3.21.1-alpha.1`；同时保留旧 Cordis / Schemastery 的 peer 兼容区间。
- 新增 `test/fs-write-contract.test.mjs`，静态校验 5 处源码与 5 处构建产物 `writeText` 调用均使用 `VAULT_WRITE_OPTIONS`，并确认构建产物中的 `createMode` 为 0o644。
- `test/auto-archive.test.mjs`、`test/brain-runtime.test.mjs` 的 FileSystem 替身改为按新契约校验第三参 `createMode`；旧脚本 `scripts/test-sync-session-date-idempotent.mjs` 同步校验。
- 文档更新：README、CHANGELOG、docs/BUILD-PROVENANCE.md。

## 验证结果（2026-12-29）

| 验证 | 结果 |
|---|---|
| `pnpm install --frozen-lockfile --offline` | 通过 |
| `pnpm run typecheck`（TypeScript 5.9.3 / DSH 0.4.1-alpha.1 类型） | 通过，0 错误 |
| `pnpm run build`（tsdown，对应 `build` 脚本） | 通过 |
| `pnpm test` | 通过：分词 16/16、索引 11/11、brain-runtime、auto-archive、`fs-write-contract`（5 处调用）、engines-check |
| `pnpm run test:contract` | 通过（9 项） |
| `pnpm run test:smoke` | 通过（工具注册、事件监听、bundle patch） |
| `pnpm run test:client` | 通过（lazy-CJS + meta stylesheets + `/client`） |
| `node scripts/test-sync-session-date-idempotent.mjs` | 通过 |
| 真实 DSH 0.4.1-alpha.1 `LocalFileSystem` + 构建后的 `lib/index.js` | 通过：在临时 vault 调用 `obsidian_sync_session` 成功写入归档笔记并更新索引 |

真实文件系统验证使用 Desktop 内置运行时（Electron-as-node）加载当前安装的 `@deepseek-ai/dsh-fs-local` 本地文件服务，并显式传入 `FsWriteOptions` 契约，确认不是仅在测试替身上通过。

## 兼容范围

- 支持：DSH `^0.4.0-rc.1`（0.4.x，已验证 0.4.1-alpha.1；按上游 0.4.0 写入契约核对仍兼容）。
- 不支持：DSH 0.2.x / 0.3.x，继续使用 4.1.0。
- 无配置、namespace、vault 目录结构或归档格式变更；升级到 5.0.1 后重启 DSH 或让插件管理器重载即可。
