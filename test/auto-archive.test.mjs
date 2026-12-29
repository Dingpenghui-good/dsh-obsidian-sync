/**
 * 0.4.0-rc.1 自动归档 + 归档索引/检索回归测试（不启动 DSH 实例）。
 *
 * 用构建后的 lib/index.js（与发布产物一致）在真实临时 vault 上驱动：
 *   1. session/disposed 自动归档（无 LLM 时走启发式摘要兜底）→ 写 04-Archive 笔记
 *   2. 挂载 DSH-会话归档-索引.md 的按日期段（同 shortId 只有一行）
 *   3. 同会话重复释放幂等（不重复写盘）
 *   4. obsidian_sync_session 工具：固定日期归档、摘要未变跳过、摘要变更原地覆盖
 *   5. 写入后 obsidian_search / obsidian_read_note 能从新索引命中并读回
 *
 * 运行：node test/auto-archive.test.mjs（建议用 DSH 自带的 Node >= 24.22.3）
 */
import assert from 'node:assert/strict'
import * as nodeFs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, normalize } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import { Session } from '@deepseek-ai/dsh-session-store'
import '@deepseek-ai/dsh-session-data'
import { createUserMessage } from '@deepseek-ai/dsh-llm/message'
import { apply } from '../lib/index.js'

const VAULT = nodeFs.mkdtempSync(join(tmpdir(), 'obsidian-auto-archive-'))
const INDEX_PATH = join(VAULT, 'DSH-会话归档-索引.md')

function write(rel, text) {
  const full = join(VAULT, rel)
  nodeFs.mkdirSync(dirname(full), { recursive: true })
  nodeFs.writeFileSync(full, text, 'utf8')
}

write('DSH-会话归档-索引.md',
  '# DSH 会话归档索引\n\n## 约定说明\n\n- 说明\n\n## 按日期（倒序）\n\n'
  + '### 2026-11-19\n\n'
  + '- [[04-Archive/2026-11-19-aaaa1111-旧会话.md|旧会话]] (2026-11-19, aaaa1111-0000-0000-0000-000000000000)\n\n'
  + '## 未归档清单\n\n- 无（全部会话已归档）\n')
write('02-Projects/dsh-obsidian-sync.md', '# dsh-obsidian-sync\n\n活大脑插件：每轮检索注入、实时沉淀、自动归档。\n')
nodeFs.mkdirSync(join(VAULT, '04-Archive'), { recursive: true })

// ---------------------------------------------------------------------------
// 最小宿主替身：真实临时目录上的 FileSystem（只实现插件用到的接口）
// ---------------------------------------------------------------------------
function makeFs() {
  const resolve = async (p) => ({ displayPath: normalize(String(p)), targetKey: normalize(String(p)) })
  return {
    resolve,
    async stat(target) {
      try {
        const st = nodeFs.statSync(target.displayPath)
        return { type: st.isDirectory() ? 'directory' : 'file', version: String(st.mtimeMs), size: st.size }
      } catch {
        return undefined
      }
    },
    async listDir(target) {
      return nodeFs.readdirSync(target.displayPath, { withFileTypes: true }).map(entry => ({
        type: entry.isDirectory() ? 'directory' : 'file',
        name: entry.name,
        target: { displayPath: join(target.displayPath, entry.name) },
        size: 0,
      }))
    },
    async readText(target) { return nodeFs.readFileSync(target.displayPath, 'utf8') },
    async writeText(target, text, options) {
      assert.equal(options?.createMode, 0o644, 'DSH 0.4.1+ writeText requires FsWriteOptions.createMode')
      nodeFs.mkdirSync(dirname(target.displayPath), { recursive: true })
      nodeFs.writeFileSync(target.displayPath, text, 'utf8')
    },
  }
}

const listeners = []
const cleanups = []
const tools = new Map()
const logs = []
const settingsValue = {
  vaultPath: VAULT,
  searchEnabled: true,
  indexRefreshMs: 60000,
  brainRetrieval: false,
  brainAutoUpdate: false,
  autoArchive: true,
  autoArchiveIdleMs: 60000,
  autoArchiveMinUserMessages: 1,
  autoArchiveProvider: '',
  autoArchiveModel: '',
}
const ctx = {
  logger: {
    info: (...args) => logs.push(['info', ...args]),
    warn: (...args) => logs.push(['warn', ...args]),
    error: (...args) => logs.push(['error', ...args]),
  },
  get(name) {
    if (name === 'settings') return { describe: () => [{ ns: 'dsh-obsidian-sync', value: settingsValue }] }
    if (name === 'agents') return { list: () => [] }
    return undefined
  },
  on(event, handler, options) {
    listeners.push({ event, handler, options })
    return () => {}
  },
  effect(register) {
    const cleanup = register()
    if (typeof cleanup === 'function') cleanups.push(cleanup)
    return { dispose() {} }
  },
  tools: {
    register(definition) { tools.set(definition.name, definition); return () => tools.delete(definition.name) },
  },
  fs: makeFs(),
}

apply(ctx)

const disposedListeners = listeners.filter(item => item.event === 'session/disposed')
assert.equal(disposedListeners.length, 1, 'session/disposed 监听器已注册')
assert.deepEqual(disposedListeners[0].options, { global: true }, 'session/disposed 必须使用 { global: true }')
assert.ok(tools.has('obsidian_sync_session'), 'obsidian_sync_session 工具已注册')
assert.ok(tools.has('obsidian_search'), 'obsidian_search 工具已注册')

// ---------------------------------------------------------------------------
// 真实 Session（0.4.0：Session.fromData + PersistedSessionDataService，无后端时仅内存）
// ---------------------------------------------------------------------------
const runtimeCtx = new Context()
await runtimeCtx.plugin(PersistedSessionDataService)
const sessionId = 'session-11111111-1111-1111-1111-111111111111'
const sessionData = await runtimeCtx.sessionData.create(sessionId)
const session = Session.fromData(sessionData, { mode: 'create' })
session.append('user/message', createUserMessage({
  content: [{ type: 'text', text: '帮我确认知识库归档链路是否工作' }],
  source: { kind: 'user' },
}), { surfaceOp: 'append' })
session.append('assistant/message', {
  turn: 1,
  step: 1,
  message: {
    role: 'assistant',
    content: [{ type: 'text', text: '已经确认归档流程按 date + shortId 幂等写入，并更新索引页。' }],
    source: { kind: 'model', provider: 'fake', model: 'fake-model' },
  },
  stream: [],
}, { surfaceOp: 'append' })

function archiveFiles() {
  return nodeFs.readdirSync(join(VAULT, '04-Archive')).filter(name => name.endsWith('.md'))
}
async function waitFor(predicate, label, timeoutMs = 5000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error('timeout waiting for ' + label)
}

// 1) session/disposed 自动归档
const today = new Date().toISOString().slice(0, 10)
disposedListeners[0].handler(session)
await waitFor(() => archiveFiles().some(name => name.startsWith(today + '-11111111-')), 'auto archive note')
const autoFile = archiveFiles().find(name => name.startsWith(today + '-11111111-'))
const autoText = nodeFs.readFileSync(join(VAULT, '04-Archive', autoFile), 'utf8')
assert.ok(autoText.includes('# DSH 会话: 帮我确认知识库归档链路是否工作'), '归档标题取首条用户输入')
assert.ok(autoText.includes('已经确认归档流程按 date + shortId 幂等写入'), '启发式摘要包含助手结论')
assert.ok(autoText.includes('tags: [Obsidian归档, 自动归档]'), '自动归档标签写入 frontmatter')
console.log('  ok   session/disposed 自动归档写出 04-Archive/' + autoFile)

// 2) 索引页挂载
await waitFor(() => nodeFs.readFileSync(INDEX_PATH, 'utf8').includes(autoFile.replace(/\.md$/, '')), 'index entry')
let indexText = nodeFs.readFileSync(INDEX_PATH, 'utf8')
assert.ok(indexText.includes('### ' + today), '索引页新增当天日期段')
assert.ok(indexText.includes('[[04-Archive/' + autoFile + '|'), '索引页挂载新归档笔记')
assert.equal((indexText.match(new RegExp('11111111-1111-1111-1111-111111111111', 'g')) ?? []).length, 1, '同会话索引行只有一行')
console.log('  ok   归档笔记挂载到 DSH-会话归档-索引.md 的当天日期段')

// 3) 重复释放幂等
const before = nodeFs.readFileSync(join(VAULT, '04-Archive', autoFile), 'utf8')
disposedListeners[0].handler(session)
await new Promise(resolve => setTimeout(resolve, 200))
assert.equal(nodeFs.readFileSync(join(VAULT, '04-Archive', autoFile), 'utf8'), before, '重复释放不应重写相同摘要')
console.log('  ok   同会话重复释放幂等')

// 4) obsidian_sync_session 工具
const syncTool = tools.get('obsidian_sync_session')
const fixedDate = '2026-12-01'
const toolSessionId = 'session-abcdef12-2222-3333-4444-555555555555'
const first = await syncTool.execute({
  session_id: toolSessionId,
  title: '归档工具回归',
  summary: '第一版摘要：验证固定日期归档与索引挂载。',
  tags: ['回归'],
  related: [],
  raw_log: '',
  date: fixedDate,
}, {})
assert.equal(first.ok, true, '工具归档成功: ' + JSON.stringify(first))
assert.equal(first.file, '04-Archive/' + fixedDate + '-abcdef12-归档工具回归.md')
assert.equal(first.index, 'updated')
const manualPath = join(VAULT, first.file)
assert.ok(nodeFs.existsSync(manualPath), '工具归档文件已写入')
indexText = nodeFs.readFileSync(INDEX_PATH, 'utf8')
assert.ok(indexText.includes('### ' + fixedDate), '固定日期段已插入')
assert.ok(indexText.includes('[[04-Archive/' + fixedDate + '-abcdef12-归档工具回归.md|归档工具回归]]'), '索引行包含相对路径与标题')
assert.ok(indexText.indexOf('### ' + fixedDate) < indexText.indexOf('## 未归档清单'), '新日期段未越过尾部二级标题')
console.log('  ok   obsidian_sync_session 固定日期归档 + 索引按倒序插入')

const second = await syncTool.execute({
  session_id: toolSessionId,
  title: '归档工具回归',
  summary: '第一版摘要：验证固定日期归档与索引挂载。',
  tags: ['回归'],
  related: [],
  raw_log: '',
  date: fixedDate,
}, {})
assert.equal(second.ok, true)
assert.equal(second.skipped, true, '摘要未变应跳过')
assert.equal(second.reason, 'summary unchanged')
const manualBefore = nodeFs.readFileSync(manualPath, 'utf8')
const third = await syncTool.execute({
  session_id: toolSessionId,
  title: '归档工具回归',
  summary: '第二版摘要：摘要变更后原地覆盖并保持索引行唯一。',
  tags: ['回归', '更新'],
  related: [],
  raw_log: '',
  date: fixedDate,
}, {})
assert.equal(third.ok, true)
assert.equal(third.skipped, false, '摘要变更应覆盖写入')
const manualAfter = nodeFs.readFileSync(manualPath, 'utf8')
assert.notEqual(manualAfter, manualBefore)
assert.ok(manualAfter.includes('第二版摘要：摘要变更后原地覆盖并保持索引行唯一。'))
assert.ok(!manualAfter.includes('第一版摘要'))
indexText = nodeFs.readFileSync(INDEX_PATH, 'utf8')
assert.equal((indexText.match(/abcdef12-归档工具回归/g) ?? []).length, 1, '同 shortId 索引行唯一')
assert.ok(indexText.includes('tags: [回归, 更新]') === false, '索引页不写 frontmatter')
console.log('  ok   摘要未变跳过 / 摘要变更原地覆盖且索引行不重复')

// 5) 写入后索引与检索闭环
const search = tools.get('obsidian_search')
const searchResult = await search.execute({ topic: '归档工具回归 摘要', limit: 5 }, { signal: new AbortController().signal })
assert.equal(searchResult.ok, true)
const hit = searchResult.matches.find(item => item.file === first.file)
assert.ok(hit, 'obsidian_search 命中新写入的归档笔记: ' + JSON.stringify(searchResult.matches))
assert.ok(hit.displayPath.includes('04-Archive'), 'displayPath 为绝对路径')
const read = tools.get('obsidian_read_note')
const readResult = await read.execute({ path: first.file }, {})
assert.equal(readResult.ok, true)
assert.ok(readResult.body.includes('第二版摘要：摘要变更后原地覆盖并保持索引行唯一。'))
assert.equal(readResult.frontmatter.date, fixedDate)
console.log('  ok   obsidian_search → obsidian_read_note 检索/阅读闭环')

// 清理定时器（索引刷新、每日/每周复盘轮询）
for (const cleanup of cleanups) cleanup()
nodeFs.rmSync(VAULT, { recursive: true, force: true })
console.log('\n自动归档 + 归档索引/检索回归测试全部通过')
