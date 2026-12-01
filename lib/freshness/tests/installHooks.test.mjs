import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLI = resolve(__dirname, '..', 'installHooks.mjs')
const ROOT = '/opt/qa-skills'

let home
const run = (...args) =>
  spawnSync(process.execPath, [CLI, '--root', ROOT, '--home', home, ...args], {
    timeout: NODE_TIMEOUT_MS, encoding: 'utf8',
  })
const readJson = (rel) => JSON.parse(readFileSync(join(home, rel), 'utf8'))

beforeEach(() => { home = mkdtempSync(join(tmpdir(), 'qa-install-hooks-')) })
afterEach(() => rmSync(home, { recursive: true, force: true }))

describe('lib/freshness/installHooks.mjs', () => {
  it('TC-01: writes claude, codex and copilot user-level hooks', () => {
    mkdirSync(join(home, '.codex'))
    mkdirSync(join(home, '.copilot'))
    const r = run()
    expect(r.status).toBe(0)
    expect(readJson('.claude/settings.json').hooks.SessionStart[0].hooks[0].command).toContain('claude SessionStart')
    expect(readJson('.codex/hooks.json').hooks.UserPromptSubmit[0].hooks[0].command).toContain('codex UserPromptSubmit')
    expect(readJson('.copilot/hooks/qa-skills.json').hooks.sessionStart[0].bash).toContain('copilot sessionStart')
  }, 30000)

  it('TC-02: preserves existing settings and foreign hooks', () => {
    mkdirSync(join(home, '.claude'), { recursive: true })
    writeFileSync(join(home, '.claude/settings.json'),
      JSON.stringify({ model: 'opus', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'x' }] }] } }))
    run()
    const s = readJson('.claude/settings.json')
    expect(s.model).toBe('opus')
    expect(s.hooks.Stop[0].hooks[0].command).toBe('x')
  }, 30000)

  it('TC-03: refuses to touch an unparseable settings file and exits 1', () => {
    mkdirSync(join(home, '.claude'), { recursive: true })
    writeFileSync(join(home, '.claude/settings.json'), '{ not json')
    const r = run('--only', 'claude')
    expect(r.status).toBe(1)
    expect(readFileSync(join(home, '.claude/settings.json'), 'utf8')).toBe('{ not json')
  }, 30000)

  it('TC-05: skips codex/copilot when that runtime is not installed (no config dir)', () => {
    const r = run()
    expect(r.status).toBe(0)
    expect(existsSync(join(home, '.claude/settings.json'))).toBe(true)
    expect(existsSync(join(home, '.codex'))).toBe(false)
    expect(existsSync(join(home, '.copilot'))).toBe(false)
  }, 30000)

  it('TC-04: --only limits the runtimes written', () => {
    run('--only', 'codex')
    expect(existsSync(join(home, '.codex/hooks.json'))).toBe(true)
    expect(existsSync(join(home, '.claude/settings.json'))).toBe(false)
  }, 30000)
})
