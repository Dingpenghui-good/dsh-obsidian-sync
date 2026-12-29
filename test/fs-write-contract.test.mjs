/**
 * DSH 0.4.1-alpha.1 filesystem write contract regression.
 *
 * Every full-file write in the Host bundle must pass FsWriteOptions
 * ({ createMode: 0o644 }) as the third argument to fs.writeText. Runtime
 * suites additionally enforce this in their FileSystem test doubles.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
let sourceCalls = 0

for (const rel of ['src/index.ts', 'src/brain.ts']) {
  const lines = readFileSync(join(root, rel), 'utf8').split(/\r?\n/)
  for (const line of lines) {
    if (!line.includes('fs.writeText(')) continue
    sourceCalls++
    assert.match(line, /fs\.writeText\([^\n]*VAULT_WRITE_OPTIONS/, `${rel}: writeText must pass VAULT_WRITE_OPTIONS`)
    assert.doesNotMatch(line, /fs\.writeText\([^\n]*undefined,\s*undefined/, `${rel}: legacy writeText arguments are forbidden`)
  }
}
assert.ok(sourceCalls >= 5, `expected at least 5 writeText call sites, found ${sourceCalls}`)

const shared = readFileSync(join(root, 'src', 'shared.ts'), 'utf8')
assert.match(shared, /VAULT_WRITE_OPTIONS\s*=\s*\{\s*createMode:\s*0o644\s*\}/, 'shared write options must use createMode 0o644')

const built = readFileSync(join(root, 'lib', 'index.js'), 'utf8').split(/\r?\n/)
const builtCalls = built.filter(line => line.includes('fs.writeText('))
assert.ok(builtCalls.length >= 5, `expected at least 5 built writeText calls, found ${builtCalls.length}`)
for (const line of builtCalls) {
  assert.match(line, /VAULT_WRITE_OPTIONS/, 'built writeText call must pass VAULT_WRITE_OPTIONS')
}
assert.match(built.join('\n'), /const VAULT_WRITE_OPTIONS = \{ createMode: (?:0o644|420) \}/, 'built bundle must carry createMode 0o644')
console.log(`OK fs write contract: ${sourceCalls} source / ${builtCalls.length} built writeText calls use VAULT_WRITE_OPTIONS (createMode 0o644)`)
