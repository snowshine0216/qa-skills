import { describe, it, expect } from 'vitest'
import { mergeHooks, hookCommand, OWNED_MARKER } from '../hookConfig.mjs'

const ROOT = '/opt/qa-skills'
const ORCA = { hooks: [{ type: 'command', command: 'orca-hook.sh' }] }

describe('hookCommand', () => {
  it('quotes the install root and names runtime + event', () => {
    expect(hookCommand(ROOT, 'claude', 'SessionStart'))
      .toBe(`"/opt/qa-skills/bin/qa-skills-hook" claude SessionStart`)
    expect(hookCommand(ROOT, 'claude', 'SessionStart')).toContain(OWNED_MARKER)
  })
})

describe('mergeHooks (claude/codex settings shape)', () => {
  it('adds SessionStart and UserPromptSubmit entries to empty settings', () => {
    const out = mergeHooks({}, ROOT, 'claude')
    expect(out.hooks.SessionStart).toHaveLength(1)
    expect(out.hooks.SessionStart[0].hooks[0].command).toContain('claude SessionStart')
    expect(out.hooks.UserPromptSubmit[0].hooks[0].command).toContain('claude UserPromptSubmit')
    expect(out.hooks.SessionStart[0].hooks[0].timeout).toBe(15)
  })

  it('keeps foreign hooks and other settings untouched', () => {
    const settings = { model: 'x', hooks: { SessionStart: [ORCA], Stop: [ORCA] } }
    const out = mergeHooks(settings, ROOT, 'codex')
    expect(out.model).toBe('x')
    expect(out.hooks.Stop).toEqual([ORCA])
    expect(out.hooks.SessionStart[0]).toEqual(ORCA)
    expect(out.hooks.SessionStart).toHaveLength(2)
  })

  it('is idempotent and replaces a stale entry from an old install root', () => {
    const once = mergeHooks({}, '/old/root', 'claude')
    const twice = mergeHooks(mergeHooks(once, ROOT, 'claude'), ROOT, 'claude')
    expect(twice.hooks.SessionStart).toHaveLength(1)
    expect(twice.hooks.SessionStart[0].hooks[0].command).toContain(ROOT)
  })

  it('does not mutate its input', () => {
    const settings = { hooks: { SessionStart: [ORCA] } }
    const snapshot = JSON.stringify(settings)
    mergeHooks(settings, ROOT, 'claude')
    expect(JSON.stringify(settings)).toBe(snapshot)
  })
})

describe('mergeHooks (copilot hooks-file shape)', () => {
  it('writes a version-1 file with a sessionStart bash entry only', () => {
    const out = mergeHooks({}, ROOT, 'copilot')
    expect(out.version).toBe(1)
    expect(Object.keys(out.hooks)).toEqual(['sessionStart'])
    expect(out.hooks.sessionStart[0]).toMatchObject({ type: 'command', timeoutSec: 15 })
    expect(out.hooks.sessionStart[0].bash).toContain('copilot sessionStart')
  })
})
