import { describe, it, expect } from 'vitest'
import { createRunState, resolveVars, withConfigVars } from '../lib/state.mjs'

describe('createRunState', () => {
  const now = new Date(2026, 5, 3, 14, 30) // 2026-06-03 14:30 (month is 0-based)

  it('derives a stable runId from the injected date', () => {
    expect(createRunState(now).runId).toBe('ocu_20260603_1430')
  })

  it('suffixes the three object names', () => {
    const s = createRunState(now)
    expect(s.names.D01).toBe('D01_Lizhu_0603_1430')
    expect(s.names.R01).toBe('R01_Lizhu_0603_1430')
    expect(s.names.BM02).toBe('BM02_0603_1430')
  })
})

describe('resolveVars', () => {
  const state = createRunState(new Date(2026, 5, 3, 14, 30))

  it('replaces $D01 with the suffixed name', () => {
    expect(resolveVars('Open $D01 now', state)).toBe('Open D01_Lizhu_0603_1430 now')
  })

  it('leaves unknown $vars untouched', () => {
    expect(resolveVars('$NOPE', state)).toBe('$NOPE')
  })

  it('returns non-strings unchanged', () => {
    expect(resolveVars(42, state)).toBe(42)
  })
})

describe('withConfigVars', () => {
  const state = createRunState(new Date(2026, 5, 3, 14, 30))
  const config = {
    urls: { library: 'L', web: 'W', mobile: 'M' },
    primary: { user: 'u1', password: 'p1' },
    mobile: { user: 'u2', password: 'p2' },
  }
  it('adds url + login vars to the name map', () => {
    const s = withConfigVars(state, config)
    expect(s.names.LIBRARY_URL).toBe('L')
    expect(s.names.LOGIN_USER).toBe('u1')
    expect(s.names.MOBILE_LOGIN_PASS).toBe('p2')
    expect(s.names.D01).toBe('D01_Lizhu_0603_1430') // originals preserved
  })
})
