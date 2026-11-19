import { describe, expect, it } from 'vitest'
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fillArgs, isSecretsPath, parseLoginArgs, redact, runLogin, submitArgs } from '../../lib/hand/login.mjs'

const sink = () => {
  const chunks = []
  return { write: (s) => chunks.push(s), text: () => chunks.join('') }
}

describe('hand-login pure parts', () => {
  it('parses the file, a snapshot ref and an optional --session', () => {
    expect(parseLoginArgs(['/r/hand/secrets/a.json', 'e12'])).toEqual({ ok: true, file: '/r/hand/secrets/a.json', ref: 'e12', session: null })
    expect(parseLoginArgs(['/f', 'e12', '--session', 's-1'])).toMatchObject({ ok: true, session: 's-1' })
    expect(parseLoginArgs(['/f', '--eval']).ok).toBe(false)
    expect(parseLoginArgs(['/f', 'e1', '--session', '-x']).ok).toBe(false)
    expect(parseLoginArgs(['/f']).ok).toBe(false)
  })

  it('accepts only a .json directly inside hand/secrets/', () => {
    expect(isSecretsPath('/d/run/hand/secrets/a.json')).toBe(true)
    expect(isSecretsPath('/d/run/secrets/a.json')).toBe(false)
    expect(isSecretsPath('/d/run/hand/secrets/x/a.json')).toBe(false)
    expect(isSecretsPath('/d/run/hand/secrets/a.txt')).toBe(false)
  })

  it('builds the argument array and redacts the password', () => {
    expect(fillArgs({ ref: 'e3', session: 's' }, 'pw x')).toEqual(['-s=s', 'fill', 'e3', 'pw x'])
    expect(fillArgs({ ref: 'e3', session: null }, '')).toEqual(['fill', 'e3', ''])
    expect(redact("fill('pw x') pw x", 'pw x')).toBe("fill('***') ***")
    expect(redact('text', '')).toBe('text')
  })

  it('refuses before spawning anything on bad usage', () => {
    const err = sink()
    const calls = []
    expect(runLogin(['/f'], { spawn: (...a) => calls.push(a), out: sink(), err })).toBe(1)
    expect(calls).toEqual([])
    expect(err.text()).toContain('usage:')
  })
})

// Pilot 2026-11-19: a hand agent took a page snapshot between hand-login.sh filling the password and its own
// click on "Log in", and the snapshot printed the field's value into its transcript. hand-login now fills and
// submits in one step (Enter in the password field), so no snapshot can see a filled password field.
describe('hand-login fills and submits in one step', () => {
  const PW = 'Pw-Secret-991 x'
  const secrets = () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'ar-login-')), 'run', 'hand', 'secrets')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, 'c.json')
    writeFileSync(file, JSON.stringify({ caseId: 'c', user: 'u', password: PW }))
    chmodSync(file, 0o600)
    return file
  }
  const fakeSpawn = (statuses) => {
    const calls = []
    const spawn = (cmd, args) => { calls.push([cmd, args]); return { status: statuses[calls.length - 1] ?? 0, stdout: `ran ${args.join(' ')}\n`, stderr: '' } }
    return { calls, spawn }
  }

  it('runs fill, then press Enter in the same session; the password is redacted from both outputs', () => {
    const { calls, spawn } = fakeSpawn([0, 0])
    const out = sink()
    expect(runLogin([secrets(), 'e12', '--session', 's1'], { spawn, out, err: sink() })).toBe(0)
    expect(calls).toEqual([['playwright-cli', ['-s=s1', 'fill', 'e12', PW]], ['playwright-cli', ['-s=s1', 'press', 'Enter']]])
    expect(out.text()).not.toContain(PW)
    expect(out.text()).toContain('press Enter')
  })

  it('a failed fill is not submitted; its exit code is returned', () => {
    const { calls, spawn } = fakeSpawn([3])
    expect(runLogin([secrets(), 'e12'], { spawn, out: sink(), err: sink() })).toBe(3)
    expect(calls).toHaveLength(1)
  })

  it('submitArgs is the Enter key press', () => {
    expect(submitArgs({ session: 's' })).toEqual(['-s=s', 'press', 'Enter'])
    expect(submitArgs({ session: null })).toEqual(['press', 'Enter'])
  })
})
