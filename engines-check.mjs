/**
 * DSH 兼容性声明回归检查。
 *
 * 目的：确保本包声明了 `engines.dsh`，且该区间与 DSH 0.4.1-alpha.1 的安装门禁语义一致。
 *
 * 背景：DSH（`@deepseek-ai/dsh-app-boot` 的 `unmetRequirements`）在插件清单里
 * 没有 `engines.dsh` 时会退回检查 `@deepseek-ai/dsh-*` 的 `peerDependencies`，
 * 判定式为 `semver.satisfies(runtime, range, { includePrerelease: true })`。
 * 声明 `engines.dsh` 后，兼容范围由它**单独**决定。本次升级以实际验证的
 * 运行版本保持 0.4.0-rc.1 为下界，写成 `^0.4.0-rc.1`（>=0.4.0-rc.1 <0.5.0-0），
 * 因此同时兼容 0.4.0 与当前验证的 0.4.1-alpha.1。
 *
 * 无外部依赖：内置一个够用的 semver 区间比较器，避免检查脚本本身需要装包。
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = dirname(fileURLToPath(import.meta.url))
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8').replace(/^\uFEFF/, ''))

/** 解析 `X.Y.Z[-pre]`。 */
function parse(text) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(text.trim())
  if (m === null) return null
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] === undefined ? [] : m[4].split('.') }
}

/** 按 SemVer 优先级比较两个已解析版本。 */
function compare(a, b) {
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1
  }
  if (a.pre.length === 0 || b.pre.length === 0) {
    return a.pre.length === b.pre.length ? 0 : (a.pre.length === 0 ? 1 : -1)
  }
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i]
    const y = b.pre[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const nx = /^\d+$/.test(x)
    const ny = /^\d+$/.test(y)
    if (nx && ny && +x !== +y) return +x < +y ? -1 : 1
    if (nx !== ny) return nx ? -1 : 1
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
}

/**
 * 判定 version 是否满足 `^lower`（lower 为 X.Y.Z[-pre]；按 0.x 的 caret 规则
 * 上界为下一个 minor 的 `-0`）。
 */
function satisfiesCaret(version, lowerText) {
  const target = parse(version)
  const lower = parse(lowerText.replace(/^\^/, ''))
  if (target === null || lower === null) return false
  if (compare(target, lower) < 0) return false
  const upper = { major: lower.major, minor: lower.minor + 1, patch: 0, pre: ['0'] }
  return compare(target, upper) < 0
}

// 1) 必须声明 engines.dsh —— 它是唯一的兼容性来源
assert.equal(
  typeof manifest.engines?.dsh,
  'string',
  'package.json must declare engines.dsh so the DSH install gate reads one authoritative range',
)

const range = manifest.engines.dsh

// 2) 以实际验证的 0.4.0-rc.1 为下界
assert.equal(range, '^0.4.0-rc.1', 'engines.dsh must be ^0.4.0-rc.1 (running version as lower bound)')

// 3) 必须放行实际验证过的运行时及其同 0.4 线后续版本
for (const runtime of ['0.4.0-rc.1', '0.4.0-rc.2', '0.4.0', '0.4.1', '0.4.9', '0.4.1-alpha.1']) {
  assert.ok(
    satisfiesCaret(runtime, range),
    `engines.dsh must admit dsh ${runtime}, which the 0.4.0/0.4.1 contract covers`,
  )
}

// 4) 必须拒绝未验证的版本线（旧 0.3/0.2 与新 0.5）
for (const runtime of ['0.2.2-rc.3', '0.3.0-rc.4', '0.3.0', '0.4.0-alpha.3', '0.5.0-0', '0.5.0-alpha.1', '0.5.0']) {
  assert.ok(
    !satisfiesCaret(runtime, range),
    `engines.dsh must reject dsh ${runtime}, whose contract this package is not verified against`,
  )
}

// 5) 开发依赖与本次实际验证的 0.4.1-alpha.1 / cordis 4.3.1-alpha.1 / schemastery 3.21.1-alpha.1 对齐
const dev = manifest.devDependencies ?? {}
for (const [name, spec] of Object.entries(dev)) {
  if (name.startsWith('@deepseek-ai/dsh-')) {
    assert.equal(spec, '0.4.1-alpha.1', `devDependencies ${name} must pin the verified 0.4.1-alpha.1 SDK`)
  }
}
assert.equal(dev['@deepseek-ai/cordis'], '^4.3.1-alpha.1', 'devDependencies cordis must match 4.3.1-alpha.1')
assert.equal(dev['@deepseek-ai/schemastery'], '^3.21.1-alpha.1', 'devDependencies schemastery must match 3.21.1-alpha.1')
assert.equal(dev['react'], '^19.3.1', 'devDependencies react must match the React 19 client runtime')
assert.equal(dev['@types/react'], '~19.3.4', 'devDependencies @types/react must match React 19')
assert.equal(manifest.peerDependencies?.react, '^19.3.1', 'peerDependencies react must match the React 19 client runtime')

console.log(`OK compatibility declaration checks passed (engines.dsh = ${range})`)
