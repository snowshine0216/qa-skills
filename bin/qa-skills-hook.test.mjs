import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const HOOK = resolve(__dirname, 'qa-skills-hook')

let work, home, stubs
const stub = (name, line) =>
  writeFileSync(join(stubs, name),
    `#!/usr/bin/env bash\necho "$QA_SKILLS_UPDATE_OFFLINE" >> "${join(work, name + '.calls')}"\n${line ? `echo "${line}"` : ':'}\n`, { mode: 0o755 })

const run = (runtime, event, { upd = '', know = '', session = 's1', env = {} } = {}) => {
  stub('qa-skills-update-check', upd)
  stub('qa-skills-knowledge-check', know)
  return spawnSync('bash', [HOOK, runtime, event], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    input: JSON.stringify({ session_id: session, hook_event_name: event }),
    env: { ...process.env, QA_SKILLS_HOME: home, QA_SKILLS_HOOK_BIN: stubs, ...env },
  })
}
const context = (r) => JSON.parse(r.stdout)

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'qa-hook-'))
  home = join(work, 'home')
  stubs = join(work, 'bin')
  mkdirSync(stubs)
})
afterEach(() => rmSync(work, { recursive: true, force: true }))

const UPD = 'UPGRADE_AVAILABLE abc123 def456 12'

describe('bin/qa-skills-hook', () => {
  it('TC-01: prints nothing when up to date and no knowledge pending', () => {
    const r = run('claude', 'SessionStart')
    expect(r.stdout).toBe('')
    expect(r.status).toBe(0)
  }, 65000)

  it('TC-02: claude SessionStart emits hookSpecificOutput with the upgrade ask', () => {
    const out = context(run('claude', 'SessionStart', { upd: UPD }))
    expect(out.hookSpecificOutput.hookEventName).toBe('SessionStart')
    expect(out.hookSpecificOutput.additionalContext).toMatch(/12 commits behind/)
    expect(out.hookSpecificOutput.additionalContext).toMatch(/qa-skills update/)
  }, 65000)

  it('TC-03: codex UserPromptSubmit uses the same shape with its event name', () => {
    const out = context(run('codex', 'UserPromptSubmit', { upd: UPD }))
    expect(out.hookSpecificOutput.hookEventName).toBe('UserPromptSubmit')
  }, 65000)

  it('TC-04: copilot sessionStart emits a top-level additionalContext', () => {
    const out = context(run('copilot', 'sessionStart', { upd: UPD, know: 'KNOWLEDGE_PENDING 3' }))
    expect(out.additionalContext).toMatch(/12 commits behind/)
    expect(out.additionalContext).toMatch(/3 unshared knowledge/)
    expect(out.additionalContext).toMatch(/contribute/)
  }, 65000)

  it('TC-05: UserPromptSubmit stays quiet once the session already got the notice', () => {
    expect(run('claude', 'SessionStart', { upd: UPD }).stdout).not.toBe('')
    expect(run('claude', 'UserPromptSubmit', { upd: UPD }).stdout).toBe('')
    expect(run('claude', 'UserPromptSubmit', { upd: UPD, session: 's2' }).stdout).not.toBe('')
  }, 65000)

  it('TC-06: a snooze for today hides that notice only', () => {
    const today = new Date().toLocaleDateString('en-CA')
    mkdirSync(home, { recursive: true })
    writeFileSync(join(home, '.snooze-upgrade'), today)
    const r = run('claude', 'SessionStart', { upd: UPD, know: 'KNOWLEDGE_PENDING 1' })
    expect(context(r).hookSpecificOutput.additionalContext).not.toMatch(/behind/)
    expect(context(r).hookSpecificOutput.additionalContext).toMatch(/1 unshared knowledge/)
  }, 65000)

  it('TC-07: a snooze from an earlier day has expired', () => {
    mkdirSync(home, { recursive: true })
    writeFileSync(join(home, '.snooze-upgrade'), '2000-01-01')
    expect(run('claude', 'SessionStart', { upd: UPD }).stdout).toMatch(/behind/)
  }, 65000)

  it('TC-08: UPDATE_CHECK_FAILED is surfaced as a notice', () => {
    const r = run('claude', 'SessionStart', { upd: 'UPDATE_CHECK_FAILED no network' })
    expect(context(r).hookSpecificOutput.additionalContext).toMatch(/could not check/i)
  }, 65000)

  it('TC-09: never fails the agent, even for an unknown runtime', () => {
    const r = run('nope', 'x', { upd: UPD })
    expect(r.status).toBe(0)
    expect(r.stdout).toBe('')
  }, 65000)

  it('TC-10: QA_SKILLS_HOOKS=off disables all notices', () => {
    expect(run('claude', 'SessionStart', { upd: UPD, env: { QA_SKILLS_HOOKS: 'off' } }).stdout).toBe('')
  }, 65000)

  it('TC-11: UserPromptSubmit never asks the update check to fetch (offline mode)', () => {
    run('claude', 'UserPromptSubmit', { upd: UPD, session: 'fresh' })
    expect(readFileSync(join(work, 'qa-skills-update-check.calls'), 'utf8').trim()).toBe('1')
  }, 65000)

  it('TC-12: a session with nothing to report is checked once, not on every prompt', () => {
    run('claude', 'SessionStart', { session: 'quiet' })
    run('claude', 'UserPromptSubmit', { session: 'quiet' })
    run('claude', 'UserPromptSubmit', { session: 'quiet' })
    expect(readFileSync(join(work, 'qa-skills-update-check.calls'), 'utf8').trim().split('\n')).toHaveLength(1)
  }, 65000)

  it('TC-13: escapes control characters so the JSON always parses', () => {
    const out = run('claude', 'SessionStart', { upd: 'UPDATE_CHECK_FAILED bad\\r\\x01 "q"' })
    expect(() => JSON.parse(out.stdout)).not.toThrow()
  }, 65000)
})
