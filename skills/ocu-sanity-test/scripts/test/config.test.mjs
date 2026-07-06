import { describe, it, expect } from 'vitest'
import { validateConfig, redact } from '../lib/config.mjs'

const full = {
  LIBRARY_URL: 'https://lib.example.com', WEB_URL: 'https://web.example.com',
  MOBILE_URL: 'https://mob.example.com',
  OCU_USER: 'u1', OCU_PASSWORD: 'p1',
  OCU_MOBILE_USER: 'u2', OCU_MOBILE_PASSWORD: 'p2',
}

describe('validateConfig', () => {
  it('returns a structured config when all inputs present', () => {
    const c = validateConfig(full)
    expect(c.urls).toMatchObject({ library: 'https://lib.example.com', web: 'https://web.example.com', mobile: 'https://mob.example.com' })
    expect(c.primary).toEqual({ user: 'u1', password: 'p1' })
    expect(c.mobile).toEqual({ user: 'u2', password: 'p2' })
    expect(c.flags.CatchErrorDetect).toBe(false)
    expect(c.urls.autoExpertIntake).toBe('https://lib.example.com/api/autoExpert/intake')
  })

  it('enables CatchErrorDetect from either flag spelling', () => {
    expect(validateConfig({ ...full, CatchErrorDetect: '1', OCU_P5_DASHBOARD_URL: 'https://lib/p5' }).flags.CatchErrorDetect).toBe(true)
    expect(validateConfig({ ...full, CATCH_ERROR_DETECT: 'true', OCU_P5_DASHBOARD_URL: 'https://lib/p5' }).flags.CatchErrorDetect).toBe(true)
    expect(validateConfig({ ...full, CATCH_ERROR_DETECT: '0' }).flags.CatchErrorDetect).toBe(false)
  })

  it('requires the P5 dashboard URL when CatchErrorDetect is enabled', () => {
    expect(() => validateConfig({ ...full, CATCH_ERROR_DETECT: '1' })).toThrow(/OCU_P5_DASHBOARD_URL/)
  })

  it('carries the P5 dashboard URL when CatchErrorDetect is enabled', () => {
    const c = validateConfig({ ...full, CATCH_ERROR_DETECT: '1', OCU_P5_DASHBOARD_URL: 'https://lib/p5' })
    expect(c.urls.p5Dashboard).toBe('https://lib/p5')
  })

  it('derives autoExpert intake from a Library app URL without keeping /app', () => {
    const c = validateConfig({
      ...full,
      LIBRARY_URL: 'https://tec-l-1265449.labs.microstrategy.com/MicroStrategyLibrary/app',
    })
    expect(c.urls.autoExpertIntake).toBe('https://tec-l-1265449.labs.microstrategy.com/MicroStrategyLibrary/api/autoExpert/intake')
  })

  it('throws listing every missing key', () => {
    expect(() => validateConfig({ LIBRARY_URL: 'x' })).toThrow(/WEB_URL/)
    expect(() => validateConfig({ LIBRARY_URL: 'x' })).toThrow(/OCU_MOBILE_PASSWORD/)
  })

  it('error message reminds about the three input groups', () => {
    expect(() => validateConfig({})).toThrow(/URLs.*Primary account.*Mobile account/s)
  })
})

describe('redact', () => {
  it('masks passwords for run.json', () => {
    const r = redact(validateConfig(full))
    expect(r.primary.password).toBe('***')
    expect(r.mobile.password).toBe('***')
    expect(r.urls.library).toBe('https://lib.example.com')
  })
})
