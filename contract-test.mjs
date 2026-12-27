/**
 * Client runtime contract test for dsh-obsidian-sync v5 against the
 * @deepseek-ai/* 0.4.0-rc.1 surface of the web profile.
 *
 * Loads the lazy-CJS client bundle (`{ id, factory, meta }`), runs `meta()`
 * and `factory(require)`, invokes `apply(ctx)` with a mock Cordis Context
 * providing slots / locale / configForms, and verifies:
 *   - loader metadata carries the CSS Module stylesheets (0.2.2-rc.2+ preset)
 *   - externals are required through `/client` module-table specifiers
 *   - locale dictionary registration (settings.dsh-obsidian-sync, zh + en)
 *   - detail pages register into plugins.bundle.config / plugins.row.config
 *   - vaultPath / searchEnabled / indexRefreshMs write through the config form
 *     via the page's injected actions
 *   - a missing configForms service degrades to a read-only page without throwing
 */
import { existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const here = path.dirname(fileURLToPath(import.meta.url))

// Resolve the client bundle portably, in priority order:
//   1. explicit override (DSH_OBSIDIAN_SYNC_CLIENT)
//   2. the locally built artifact — this is what gets published to npm
//   3. an installed copy in a DSH web profile
const clientCandidates = [
  process.env.DSH_OBSIDIAN_SYNC_CLIENT,
  path.join(here, 'lib', 'client.js'),
  process.env.DSH_PROFILE_NPM
    ? path.join(process.env.DSH_PROFILE_NPM, '@dingpenghui', 'dsh-obsidian-sync', 'lib', 'client.js')
    : undefined,
  path.join(os.homedir(), '.dsh', 'profiles', 'web', 'node_modules', '@dingpenghui', 'dsh-obsidian-sync', 'lib', 'client.js'),
].filter(Boolean)

const clientPath = clientCandidates.find((p) => existsSync(p))
if (!clientPath) {
  console.error('FAIL: client bundle not found; run `pnpm build` first. Tried:')
  for (const p of clientCandidates) console.error('  - ' + p)
  process.exit(1)
}
console.log('client bundle:', clientPath)
const realClient = readFileSync(clientPath, 'utf8')

let failures = 0
function check(name, fn) {
  try { fn(); console.log('PASS:', name) } catch (e) { failures++; console.error('FAIL:', name, '--', e.message) }
}
async function checkAsync(name, fn) {
  try { await fn(); console.log('PASS:', name) } catch (e) { failures++; console.error('FAIL:', name, '--', e.message) }
}
function assert(cond, msg) { if (!cond) throw new Error(msg) }

// ---- Load the lazy-CJS registration (0.4.0 module format) --------------------
let registration
const windowStub = { __ModuleLoader__: { load(record) { registration = record } } }
vm.runInNewContext(realClient, { window: windowStub })
assert(registration, 'registration wrapper did not call window.__ModuleLoader__.load')
assert(registration.id === '@dingpenghui/dsh-obsidian-sync', 'registration id mismatch: ' + registration.id)
assert(typeof registration.factory === 'function', 'factory missing')
assert(typeof registration.meta === 'function', 'meta provider missing')
const meta = registration.meta()
assert(meta && meta.stylesheets, 'meta.stylesheets missing')
const styleKey = 'src/client/PluginDetailPage.module.css'
assert(meta.stylesheets[styleKey] && typeof meta.stylesheets[styleKey].text === 'function', 'stylesheet descriptor missing for ' + styleKey)

// ---- React stub (platform external provided by the DSH client host) -----------
function h(type, props, ...kids) {
  return { $$typeof: 'react.element', type, props: { ...props, children: kids.length ? kids : undefined } }
}
const reactStub = {
  useState(init) {
    let v = typeof init === 'function' ? init() : init
    return [v, (n) => { v = typeof n === 'function' ? n(v) : n }]
  },
}
const jsxRuntimeStub = { jsx: h, jsxs: h, jsxDEV: h, Fragment: 'fragment' }

// ---- mock cordis Context ------------------------------------------------------
function makeCtx() {
  const ctx = {
    effects: [],
    _services: {},
    get(name) { return this._services[name] },
    effect(fn, label) {
      const handle = { label, disposed: false, cleanup: undefined }
      ctx.effects.push(handle)
      const cleanup = fn()
      if (typeof cleanup === 'function') handle.cleanup = cleanup
      return handle
    },
    on() { return () => {} },
  }
  return ctx
}

// ---- 0.4.0 configForms mock (status: loading | ready | unavailable) ----------
class Observable {
  constructor(initial) { this._v = initial; this._subs = new Set() }
  getSnapshot() { return this._v }
  subscribe(fn) { this._subs.add(fn); return () => this._subs.delete(fn) }
  set(v) { this._v = v; this._subs.forEach((f) => f()) }
}

function makeConfigForms(initialValue) {
  const forms = new Map()
  function makeForm(ns, value) {
    let rev = 1
    const subs = new Set()
    return {
      getSnapshot() {
        return { status: 'ready', value, base: value, user: value, writable: true, revision: rev }
      },
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn) },
      set(field, next) { value[field] = next; rev++; subs.forEach((f) => f()); return Promise.resolve(true) },
      unset(field) { delete value[field]; rev++; subs.forEach((f) => f()); return Promise.resolve(true) },
      mutate(ops, _expected) {
        for (const op of ops) {
          if (op.op === 'set') value[op.path[0]] = op.value
          else if (op.op === 'unset') delete value[op.path[0]]
        }
        rev++
        subs.forEach((f) => f())
        return Promise.resolve(true)
      },
    }
  }
  return {
    get(ns) {
      if (!forms.has(ns)) forms.set(ns, makeForm(ns, initialValue ? { ...initialValue } : {}))
      return forms.get(ns)
    },
    whileServed(_nss, fn) { return fn(new Set(_nss)) },
  }
}

// ---- 0.4.0 slots mock ---------------------------------------------------------
function makeSlots() {
  const registered = []
  const factories = new Map()
  return {
    registered,
    inject(name, factory) {
      if (!factories.has(name)) factories.set(name, [])
      const list = factories.get(name)
      list.push(factory)
      const result = factory()
      return () => { if (typeof result === 'function') result() }
    },
    register(opts, component) {
      const entry = { ...opts, component }
      registered.push(entry)
      return () => { const i = registered.indexOf(entry); if (i >= 0) registered.splice(i, 1) }
    },
  }
}

function makeLocale() {
  const dicts = {}
  return { register(ns, dict) { dicts[ns] = dict; return () => { delete dicts[ns] } }, _dicts: dicts }
}

// ---- load the bundle's factory ------------------------------------------------
function loadBundle() {
  function mockRequire(id) {
    if (id === 'react') return reactStub
    if (id === 'react/jsx-runtime') return jsxRuntimeStub
    if (id === '@deepseek-ai/dsh-client-ui-primitives/client') {
      class SettingsFormModel {
        constructor(scope, fields) {
          this.scope = scope
          this.fields = fields
          this._drafts = new Map()
          this._subscribers = new Set()
          this._snapshot = this._project()
          this._scopeSub = scope.subscribe(() => { this._snapshot = this._project(); this._subscribers.forEach((f) => f()) })
          for (const f of fields) this._drafts.set(f.field, { text: '' })
        }
        _project() {
          const s = this.scope.getSnapshot()
          const state = {
            available: s.status === 'ready',
            writable: s.writable !== false,
            dirty: false,
            invalid: false,
            saving: false,
            failed: false,
            status: s.status,
            value: s.value ?? {},
            revision: s.revision,
          }
          for (const f of this.fields) {
            const raw = state.value?.[f.field]
            const draft = this._drafts.get(f.field)
            state[f.field] = {
              text: draft && draft.text !== '' ? draft.text : f.format(raw),
              overridden: draft ? draft.text !== '' : raw !== undefined && raw !== null,
              invalid: false,
            }
          }
          return state
        }
        getSnapshot() { return this._snapshot }
        subscribe(fn) { this._subscribers.add(fn); return () => this._subscribers.delete(fn) }
        edit(name, text) { this._drafts.set(name, { text }); this._snapshot = this._project(); this._subscribers.forEach((f) => f()) }
        clear(name) { this._drafts.set(name, { text: '' }); this._snapshot = this._project(); this._subscribers.forEach((f) => f()) }
        shell() {
          return {
            available: this._snapshot.available,
            writable: this._snapshot.writable,
            dirty: this._snapshot.dirty,
            invalid: this._snapshot.invalid,
            saving: this._snapshot.saving,
            failed: this._snapshot.failed,
          }
        }
        field(name) { return this._snapshot[name] }
        actions() {
          return {
            edit: (name, text) => this.edit(name, text),
            resetField: (name) => this.clear(name),
            save: () => this.save(),
            discard: () => this.discard(),
          }
        }
        bind(projector) {
          return {
            getSnapshot: () => projector(),
            subscribe: (fn) => this.subscribe(fn),
          }
        }
        async save() {
          const ops = []
          for (const f of this.fields) {
            const d = this._drafts.get(f.field)
            if (!d || d.text === '') continue
            const parsed = f.parse(d.text)
            if (parsed?.kind === 'set') ops.push({ op: 'set', path: [f.field], value: parsed.value })
            else if (parsed?.kind === 'clear') ops.push({ op: 'unset', path: [f.field] })
          }
          if (this.scope.mutate) await this.scope.mutate(ops, this.scope.getSnapshot().revision)
          for (const k of this._drafts.keys()) this._drafts.set(k, { text: '' })
          this._snapshot = this._project()
          this._subscribers.forEach((f) => f())
        }
        discard() {
          for (const k of this._drafts.keys()) this._drafts.set(k, { text: '' })
          this._snapshot = this._project()
          this._subscribers.forEach((f) => f())
        }
        dispose() {
          if (this._scopeSub) this._scopeSub()
          this._subscribers.clear()
        }
      }
      return {
        SettingsForm: (p) => h('form', p),
        Switch: (p) => h('switch', p),
        SettingsFormModel,
      }
    }
    if (id.startsWith('@deepseek-ai/')) {
      throw new Error('unexpected @deepseek-ai require in client bundle: ' + id)
    }
    throw new Error('unexpected require: ' + id)
  }

  return registration.factory(mockRequire)
}

let bundle
let bundleLoadError
try { bundle = loadBundle() } catch (e) { bundleLoadError = e }

const result = (async () => {
  check('client bundle loads with 0.4.0 lazy-CJS registration and stylesheet metadata', () => {
    assert(!bundleLoadError, 'factory threw: ' + (bundleLoadError && bundleLoadError.message))
    assert(bundle && typeof bundle.apply === 'function', 'apply missing')
    assert(Array.isArray(bundle.inject), 'inject missing')
    assert(bundle.inject.includes('slots') && bundle.inject.includes('locale'), 'inject list mismatch: ' + JSON.stringify(bundle.inject))
    const css = meta.stylesheets[styleKey].text({ asset: () => '' })
    assert(css.includes('var(--dsw-'), 'stylesheet text does not use host theme tokens')
  })
  if (!bundle || bundleLoadError) return

  const ctx = makeCtx()
  ctx._services.slots = makeSlots()
  ctx._services.locale = makeLocale()
  const configForms = makeConfigForms({ vaultPath: 'E:/dsh-workspace/obsidian-vault', searchEnabled: true, indexRefreshMs: 60000 })
  ctx._services.configForms = configForms

  let applyError
  try { bundle.apply(ctx) } catch (e) { applyError = e }
  check('apply runs with slots + locale + configForms', () => assert(!applyError, 'apply threw: ' + (applyError && applyError.message)))

  const slots = ctx._services.slots
  check('no legacy settings row registered (detail page is the single entry point)', () => {
    const row = slots.registered.find((e) => e.name === 'settings.general.item')
    assert(!row, 'settings row should NOT be registered')
  })

  check('locale dictionaries registered (zh + en for settings.dsh-obsidian-sync)', () => {
    const dict = ctx._services.locale._dicts['settings.dsh-obsidian-sync']
    assert(dict && dict.zh && dict.en, 'dictionary missing')
    assert(dict.zh['page.vaultPath.label'] === 'Obsidian vault 路径', 'zh vaultPath label mismatch: ' + dict.zh['page.vaultPath.label'])
    assert(dict.en['form.save'] === 'Save', 'en save mismatch: ' + dict.en['form.save'])
  })

  check('detail pages register immediately (plugins.bundle.config + plugins.row.config)', () => {
    const bundleCfg = slots.registered.filter((e) => e.name === 'plugins.bundle.config')
    const rowCfg = slots.registered.filter((e) => e.name === 'plugins.row.config')
    assert(bundleCfg.length === 1, 'plugins.bundle.config should register immediately, got ' + bundleCfg.length)
    assert(rowCfg.length === 1, 'plugins.row.config should register immediately, got ' + rowCfg.length)
    assert(bundleCfg[0].key === '@dingpenghui/dsh-obsidian-sync', 'bundle key mismatch: ' + bundleCfg[0].key)
    assert(rowCfg[0].key === '@dingpenghui/dsh-obsidian-sync#dsh-obsidian-sync', 'row key mismatch: ' + rowCfg[0].key)
    assert(typeof bundleCfg[0].inject === 'function', 'bundle page inject face missing')
    assert(typeof rowCfg[0].inject === 'function', 'row page inject face missing')
    assert(bundleCfg[0].locale === 'settings.dsh-obsidian-sync', 'bundle locale mismatch')
  })

  const bundleCfg = slots.registered.find((e) => e.name === 'plugins.bundle.config')
  const face = bundleCfg.inject()
  await checkAsync('vaultPath writes through the config form via injected actions', async () => {
    face.edit('vaultPath', 'F:/my-vault')
    assert(face.hooks.obsidianSyncPage.getSnapshot().vaultPath.text === 'F:/my-vault', 'draft not projected')
    await face.save()
    assert(configForms.get('dsh-obsidian-sync').getSnapshot().value.vaultPath === 'F:/my-vault', 'form value not updated')
  })
  await checkAsync('searchEnabled writes through the config form via injected actions', async () => {
    face.edit('searchEnabled', 'false')
    await face.save()
    assert(configForms.get('dsh-obsidian-sync').getSnapshot().value.searchEnabled === false, 'form value not updated')
  })
  await checkAsync('indexRefreshMs writes through the config form via injected actions', async () => {
    face.edit('indexRefreshMs', '30000')
    await face.save()
    assert(configForms.get('dsh-obsidian-sync').getSnapshot().value.indexRefreshMs === 30000, 'form value not updated')
  })

  // Missing configForms must not fail activation.
  const ctx2 = makeCtx()
  ctx2._services.slots = makeSlots()
  ctx2._services.locale = makeLocale()
  let apply2Error
  try { bundle.apply(ctx2) } catch (e) { apply2Error = e }
  check('missing configForms degrades without throwing and registers no detail slot', () => {
    assert(!apply2Error, 'apply threw without configForms: ' + (apply2Error && apply2Error.message))
    assert(ctx2._services.locale._dicts['settings.dsh-obsidian-sync'], 'locale not registered without configForms')
    assert(ctx2._services.slots.registered.length === 0, 'detail slots must not register without configForms')
  })
})()

await result
console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
