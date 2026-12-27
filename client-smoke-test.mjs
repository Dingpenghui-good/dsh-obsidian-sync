/**
 * Client bundle smoke test for the DSH 0.4.0-rc.1 client-module format.
 *
 * Verifies:
 *   - lazy-CJS registration `{ id, factory, meta }` (0.2.2-rc.2+ metadata preset)
 *   - stylesheets travel through `meta().stylesheets`, never DOM injection
 *   - externals are required from the browser module table via `/client`
 *   - locale dictionaries and slot registrations are present
 */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

const libClient = path.resolve('lib', 'client.js')
const src = fs.readFileSync(libClient, 'utf8')

// 1. Execute the registration wrapper. The loader only records id/factory/meta;
//    neither the factory nor meta() may run at script execution time.
let registration
const windowStub = { __ModuleLoader__: { load(record) { registration = record } } }
vm.runInNewContext(src, { window: windowStub })
assert.ok(registration, 'window.__ModuleLoader__.load registration present')
assert.equal(registration.id, '@dingpenghui/dsh-obsidian-sync', 'registration id is the package name')
assert.equal(typeof registration.factory, 'function', 'factory wrapper present')
assert.equal(typeof registration.meta, 'function', 'meta provider present (lazy, not an eager object)')

// 2. 0.4.0 metadata: CSS Modules are exposed as stylesheet descriptors keyed by
//    the path within the package; nothing installs a <style> tag in the factory.
const meta = registration.meta()
const styleKey = 'src/client/PluginDetailPage.module.css'
assert.ok(meta && meta.stylesheets, 'meta.stylesheets present')
const descriptor = meta.stylesheets[styleKey]
assert.ok(descriptor && typeof descriptor.text === 'function', 'stylesheet descriptor for ' + styleKey)
const cssText = descriptor.text({ asset: (name) => 'asset://' + name })
assert.ok(cssText.includes('._'), 'compiled CSS Module class names use <hash>_<local>')
assert.ok(cssText.includes('var(--dsw-'), 'compiled CSS uses host theme tokens')
assert.ok(!src.includes('data-plugin-css'), 'bundle must not use the pre-0.2.2-rc.2 style tag protocol')
assert.ok(!src.includes('document.createElement'), 'factory must not create style elements')
assert.ok(!src.includes('appendChild'), 'factory must not append style elements')

// 3. Externals via the module table, using the /client specifiers recommended
//    since ui-primitives became an immediately dynamic Client package.
assert.ok(src.includes('require("@deepseek-ai/dsh-client-ui-primitives/client")'), 'ui-primitives/client external via require')
assert.ok(src.includes('require("react/jsx-runtime")'), 'react/jsx-runtime external via require')
assert.ok(!src.includes('require("@deepseek-ai/dsh-client-ui-primitives")'), 'must not require the old package-root specifier')
assert.ok(!/require\("@deepseek-ai\/dsh-client-ui-slots\/?"\)/.test(src), 'slots is type-only and not required at runtime')

// 4. The factory still returns { apply, inject }.
const fakeRequire = (id) => {
  if (id === 'react/jsx-runtime' || id === 'react') return { jsx: () => null, jsxs: () => null, jsxDEV: () => null, Fragment: 'fragment' }
  if (id === '@deepseek-ai/dsh-client-ui-primitives/client') return { SettingsFormModel: class {}, SettingsForm: () => null, Switch: () => null }
  throw new Error('unexpected require: ' + id)
}
const exportsObj = registration.factory(fakeRequire)
assert.equal(typeof exportsObj.apply, 'function', 'apply export present')
assert.deepEqual([...exportsObj.inject], ['slots', 'locale'], 'only hard dependencies are injected')

// 5. Locale dictionaries registered (zh + en for settings.dsh-obsidian-sync)
assert.ok(src.includes('settings.dsh-obsidian-sync'), 'locale namespace registered')
assert.ok(src.includes('vaultPath'), 'vaultPath field present in form')
assert.ok(src.includes('indexRefreshMs'), 'indexRefreshMs field present in form')
assert.ok(src.includes('searchEnabled'), 'searchEnabled field present in form')

// 6. Slot registrations present (plugins.bundle.config / plugins.row.config),
//    gated on configForms presence.
assert.ok(src.includes('plugins.bundle.config'), 'bundle detail slot registered')
assert.ok(src.includes('plugins.row.config'), 'row detail slot registered')
assert.ok(src.includes('configForms === void 0'), 'configForms presence guard present')

const dshRequires = [...src.matchAll(/require\("@deepseek-ai\/[^"]+"\)/g)].map((m) => m[0])
assert.ok(dshRequires.length >= 1, 'at least 1 @deepseek-ai external require()d, got ' + dshRequires.length)
console.log('  @deepseek-ai require() calls:', [...new Set(dshRequires)].join(', '))
console.log('  meta stylesheets:', Object.keys(meta.stylesheets).join(', '))

console.log('PASS: client bundle lazy-CJS wrapper + meta stylesheets + /client externals + locale + slots OK')
console.log('  size:', src.length, 'chars,', (src.length / 1024).toFixed(2), 'kB')
