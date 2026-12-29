# 构建产物来源（lib/ 溯源）

`lib/` 随包发布，由 `src/` 经 tsdown 构建生成。发布前需要能验证「提交的 lib 与 src 一致」。

## 本仓库里 lib/ 的来源（v5.0.1）

| 项 | 值 |
|----|----|
| 构建时间 | 2026-12-29 |
| 构建命令 | `pnpm build`（等价 `node_modules/.bin/tsdown`；tsdown 0.22.14 / rolldown 1.2.8） |
| 构建运行时 | DSH 自带 Electron-as-node：`ELECTRON_RUN_AS_NODE=1`、Node v24.22.3 |
| 源目录 | 本仓库 `src/`（`E:\thelatestworkspace\dsh-obsidian-sync-plugin`） |
| SDK | `@deepseek-ai/dsh-*@0.4.1-alpha.1`、`@deepseek-ai/cordis@4.3.1-alpha.1`、`@deepseek-ai/schemastery@3.21.1-alpha.1` |
| `lib/index.js` | SHA256 前缀 `82B394468E45F7BA`（宿主代码：活大脑 + 搜索 + 自动归档 + 工具） |
| `lib/index.d.ts` | SHA256 前缀 `D006EF172DF4CD8B`，与 `lib/index.js` 同批产出 |
| `lib/client.js` | SHA256 前缀 `7E0425C545AA2B5D`，DSH 0.4 lazy-CJS 格式：`{ id, factory, meta }`，CSS 通过 `meta.stylesheets` 提供 |

> v5.0.0 起 `lib/client.js` 由 `pnpm build` 重新生成：不再在 factory 中注入
> `<style data-plugin-css>`，而是在 `meta()` 中暴露 `src/client/PluginDetailPage.module.css`
> 的样式文本；外部依赖改用 `@deepseek-ai/dsh-client-ui-primitives/client`。
> v5.0.1 起宿主 bundle 的 `fs.writeText` 使用 `{ createMode: 0o644 }`（`VAULT_WRITE_OPTIONS`），
> 以适配 DSH 0.4.1-alpha.1 的 `FsWriteOptions` 契约。

## 验证「lib 与 src 一致」

```bash
# 1. 类型检查（需要能解析 @deepseek-ai/dsh-* 与 @deepseek-ai/schemastery）
node node_modules/typescript/bin/tsc -p tsconfig.json

# 2. 重新构建，并与已提交的 lib 对比（无差异即一致）
node node_modules/tsdown/dist/run.mjs
git diff --stat -- lib   # 输出为空 = 一致
```

## 准备 node_modules

```bash
pnpm install          # 读取 package.json 与 pnpm-lock.yaml，安装 0.4.1-alpha.1 SDK 与构建工具
pnpm build            # = tsdown
pnpm typecheck        # = tsc -p tsconfig.json
```

本机 pnpm 11.21.0 实测可用。`pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`
列出了本次使用的 0.4.0/0.4.1-alpha.1 预发布包，避免刚发布的版本被 supply-chain 策略拦截。

## 已知环境注意点

- `npm view @deepseek-ai/dsh-client-locale@0.4.0-rc.1` 之类精确查询可能返回 404（npm
  使用缩写 packument / 本地缓存），但完整 registry 元数据与 tarball 存在，`pnpm install`
  可以正常解析并下载。不要仅凭 `npm view` 判断 SDK 未发布。
- DSH 0.4 要求 Node.js >= 24.22.3；PATH 中的 Node 较旧时，可用
  `ELECTRON_RUN_AS_NODE=1` + `$env:DSH_NODE_EXECUTABLE` 运行测试与构建。
- 临时 profile 验证请把 `DSH_HOME` 指向独立目录，不要改动用户正在使用的
  `~/.dsh/profiles/desktop`。
