import { describe, expect, it } from 'vitest'
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PASSWORD_CHECK, checkArgs, failedOutput, fillArgs, isPasswordAnswer, isSecretsPath, parseLoginArgs, redact, runLogin, secretForms, submitArgs } from '../../lib/hand/login.mjs'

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
    expect(fillArgs({ ref: 'e3', session: 's' }, 'pw x')).toEqual(['-s=s', '--raw', 'fill', 'e3', 'pw x'])
    expect(fillArgs({ ref: 'e3', session: null }, '')).toEqual(['--raw', 'fill', 'e3', ''])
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
  // The first call is the password-field check: it answers `true` unless told otherwise.
  const fakeSpawn = (statuses, { answer = 'true\n', fillOut = null } = {}) => {
    const calls = []
    const stdoutOf = (args) => (args.includes('eval') ? answer : args.includes('fill') && fillOut !== null ? fillOut : `ran ${args.join(' ')}\n`)
    const spawn = (cmd, args) => { calls.push([cmd, args]); return { status: statuses[calls.length - 1] ?? 0, stdout: stdoutOf(args), stderr: '' } }
    return { calls, spawn }
  }

  it('runs fill, then press Enter in the same session; the password is redacted from both outputs', () => {
    const { calls, spawn } = fakeSpawn([0, 0])
    const out = sink()
    expect(runLogin([secrets(), 'e12', '--session', 's1'], { spawn, out, err: sink() })).toBe(0)
    expect(calls).toEqual([
      ['playwright-cli', ['-s=s1', '--raw', 'eval', PASSWORD_CHECK, 'e12']],
      ['playwright-cli', ['-s=s1', '--raw', 'fill', 'e12', PW]],
      ['playwright-cli', ['-s=s1', '--raw', 'press', 'Enter']],
    ])
    expect(out.text()).not.toContain(PW)
    expect(out.text()).toContain('press Enter')
  })

  it('a failed fill is not submitted; its exit code is returned', () => {
    const { calls, spawn } = fakeSpawn([0, 3])
    expect(runLogin([secrets(), 'e12'], { spawn, out: sink(), err: sink() })).toBe(3)
    expect(calls).toHaveLength(2)
  })

  it('submitArgs is the Enter key press', () => {
    expect(submitArgs({ session: 's' })).toEqual(['-s=s', '--raw', 'press', 'Enter'])
    expect(submitArgs({ session: null })).toEqual(['--raw', 'press', 'Enter'])
  })

  it('a fill that prints an error text with exit 0 (playwright-cli does) is not submitted: exit 1', () => {
    const { calls, spawn } = fakeSpawn([0, 0], { fillOut: '### Error\nError: locator.fill: Timeout 5000ms exceeded.\n' })
    expect(runLogin([secrets(), 'e12'], { spawn, out: sink(), err: sink() })).toBe(1)
    expect(calls).toHaveLength(2)
  })
})

// Checkpoint F (security-auditor): a hand agent passed a mistyped ref, hand-login typed the password into a
// visible field, and a later snapshot printed it. hand-login now checks the ref is an input of type password
// first (the check returns a boolean only, never the field value) and refuses otherwise.
describe('hand-login types only into a password input', () => {
  const PW = 'Pw-Secret-991 x'
  const secrets = () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'ar-login-')), 'run', 'hand', 'secrets')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, 'c.json')
    writeFileSync(file, JSON.stringify({ caseId: 'c', user: 'u', password: PW }))
    chmodSync(file, 0o600)
    return file
  }
  const answering = (stdout) => {
    const calls = []
    return { calls, spawn: (cmd, args) => { calls.push(args); return { status: 0, stdout, stderr: '' } } }
  }

  it('the check is a raw eval of a boolean on that ref only', () => {
    expect(checkArgs({ ref: 'e4', session: 's' })).toEqual(['-s=s', '--raw', 'eval', PASSWORD_CHECK, 'e4'])
    expect(checkArgs({ ref: 'e4', session: null })).toEqual(['--raw', 'eval', PASSWORD_CHECK, 'e4'])
    expect(PASSWORD_CHECK).toContain("type === 'password'")
    expect(PASSWORD_CHECK).not.toMatch(/value/)
  })

  it('accepts only the exact answer true', () => {
    expect(isPasswordAnswer('true\n')).toBe(true)
    expect(isPasswordAnswer('false\n')).toBe(false)
    expect(isPasswordAnswer('### Error\nError: Ref e9 not found\n')).toBe(false)
    expect(isPasswordAnswer('')).toBe(false)
  })

  it('detects an error text in playwright-cli output', () => {
    expect(failedOutput('### Error\nError: x\n')).toBe(true)
    expect(failedOutput('')).toBe(false)
  })

  for (const [label, answer] of [['false', 'false\n'], ['an error text', '### Error\nError: Ref e7 not found in the current page snapshot.\n']]) {
    it(`refuses on ${label}: exit 1, no fill, the message names the ref only`, () => {
      const { calls, spawn } = answering(answer)
      const err = sink()
      const out = sink()
      expect(runLogin([secrets(), 'e7'], { spawn, out, err })).toBe(1)
      expect(calls).toHaveLength(1)
      expect(calls[0]).toContain('eval')
      expect(err.text()).toContain('e7')
      expect(err.text()).toContain('not a password input')
      expect(out.text() + err.text()).not.toContain(PW)
    })
  }

  it('redacts the password in its JSON- and JS-escaped forms too', () => {
    expect(secretForms("a'b\"c")).toEqual(expect.arrayContaining(["a'b\"c", "a'b\\\"c", "a\\'b\"c"]))
    expect(redact("fill('a\\'b\"c') a'b\"c", "a'b\"c")).toBe("fill('***') ***")
  })
})
