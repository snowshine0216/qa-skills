import { describe, expect, it } from 'vitest'
import { fillArgs, isSecretsPath, parseLoginArgs, redact, runLogin } from '../../lib/hand/login.mjs'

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
