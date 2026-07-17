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

describe('validateConfig auth mode', () => {
  it('defaults authMode to form and requires OCU_PASSWORD', () => {
    expect(validateConfig(full).authMode).toBe('form')
    const { OCU_PASSWORD, ...noPass } = full
    expect(() => validateConfig(noPass)).toThrow(/OCU_PASSWORD/)
  })

  it('sets authMode oidc and does NOT require OCU_PASSWORD in oidc mode', () => {
    const { OCU_PASSWORD, ...noPass } = full
    const c = validateConfig({ ...noPass, OCU_AUTH_MODE: 'oidc' })
    expect(c.authMode).toBe('oidc')
    expect(c.primary.user).toBe('u1')
  })

  it('accepts an empty OCU_PASSWORD when the run opts in (admin accounts with no password)', () => {
    const c = validateConfig({ ...full, OCU_PASSWORD: '', OCU_ALLOW_EMPTY_PASSWORD: '1' })
    expect(c.authMode).toBe('form')
    expect(c.primary).toEqual({ user: 'u1', password: '' })
  })

  it('accepts an empty OCU_MOBILE_PASSWORD when the run opts in and part4 runs', () => {
    const c = validateConfig({ ...full, OCU_MOBILE_PASSWORD: '', OCU_ALLOW_EMPTY_PASSWORD: '1' })
    expect(c.mobile).toEqual({ user: 'u2', password: '' })
  })

  it('rejects an empty OCU_PASSWORD without the opt-in (the forgot-to-fill-in .env case)', () => {
    // `.env.example` ships a blank `OCU_PASSWORD=` and run.sh exports it as ''. Without the opt-in
    // that must stay a preflight error — otherwise a copied-but-unfilled .env launches a browser and
    // fails ~60s later looking like a rejected login.
    expect(() => validateConfig({ ...full, OCU_PASSWORD: '' })).toThrow(/OCU_PASSWORD/)
  })

  it('rejects an empty OCU_MOBILE_PASSWORD without the opt-in when part4 runs', () => {
    expect(() => validateConfig({ ...full, OCU_MOBILE_PASSWORD: '' })).toThrow(/OCU_MOBILE_PASSWORD/)
  })

  it('names the opt-in flag in the error so the fix is discoverable', () => {
    expect(() => validateConfig({ ...full, OCU_PASSWORD: '' })).toThrow(/OCU_ALLOW_EMPTY_PASSWORD/)
  })

  it('still rejects a null OCU_PASSWORD even with the opt-in (absent is not empty)', () => {
    expect(() => validateConfig({ ...full, OCU_PASSWORD: null, OCU_ALLOW_EMPTY_PASSWORD: '1' })).toThrow(/OCU_PASSWORD/)
  })

  it('still rejects a null OCU_MOBILE_PASSWORD when part4 runs', () => {
    expect(() => validateConfig({ ...full, OCU_MOBILE_PASSWORD: null })).toThrow(/OCU_MOBILE_PASSWORD/)
  })

  it('accepts both passwords empty on a full form-mode run when opted in', () => {
    // The stock `administrator` account on a fresh env — the case the opt-in exists to serve.
    const c = validateConfig({ ...full, OCU_PASSWORD: '', OCU_MOBILE_PASSWORD: '', OCU_ALLOW_EMPTY_PASSWORD: '1' })
    expect(c.primary.password).toBe('')
    expect(c.mobile.password).toBe('')
  })

  it('does not let the opt-in conjure a password that was never set', () => {
    const { OCU_PASSWORD, ...noPass } = full
    expect(() => validateConfig({ ...noPass, OCU_ALLOW_EMPTY_PASSWORD: '1' })).toThrow(/OCU_PASSWORD/)
  })

  it('still requires OCU_USER in oidc mode', () => {
    const { OCU_PASSWORD, OCU_USER, ...rest } = full
    expect(() => validateConfig({ ...rest, OCU_AUTH_MODE: 'oidc' })).toThrow(/OCU_USER/)
  })
})

describe('validateConfig parts-aware gating', () => {
  const libOnly = { LIBRARY_URL: 'https://lib.example.com', OCU_USER: 'u1', OCU_AUTH_MODE: 'oidc' }

  it('does not require WEB_URL when part3 is not in partsToRun', () => {
    const c = validateConfig(libOnly, { partsToRun: ['part1-dashboard', 'part2-report'] })
    expect(c.authMode).toBe('oidc')
    expect(c.urls.library).toBe('https://lib.example.com')
  })

  it('requires WEB_URL when part3 IS in partsToRun', () => {
    expect(() => validateConfig(libOnly, { partsToRun: ['part1-dashboard', 'part2-report', 'part3-web'] })).toThrow(/WEB_URL/)
  })

  it('does not require Mobile inputs when part4 is skipped (Library+Web oidc run)', () => {
    const c = validateConfig(
      { ...libOnly, WEB_URL: 'https://web.example.com' },
      { partsToRun: ['part1-dashboard', 'part2-report', 'part3-web'] },
    )
    expect(c.urls.web).toBe('https://web.example.com')
    expect(c.urls.mobile).toBeUndefined()
  })

  it('requires MOBILE_URL when part4 runs but MOBILE_URL is absent (oidc)', () => {
    expect(() =>
      validateConfig(
        { LIBRARY_URL: 'x', OCU_USER: 'u', OCU_AUTH_MODE: 'oidc' },
        { partsToRun: ['part4-mobile'] },
      ),
    ).toThrow(/MOBILE_URL/)
  })

  it('requires Mobile creds when part4 runs even in oidc mode (Mobile uses Basic auth, not OIDC)', () => {
    expect(() =>
      validateConfig(
        { LIBRARY_URL: 'https://lib', OCU_USER: 'u1', OCU_AUTH_MODE: 'oidc', MOBILE_URL: 'https://mob' },
        { partsToRun: ['part4-mobile'] },
      ),
    ).toThrow(/OCU_MOBILE_PASSWORD/)
  })

  it('trims whitespace on OCU_AUTH_MODE so "oidc " still selects oidc', () => {
    const c = validateConfig(
      { LIBRARY_URL: 'https://lib', OCU_USER: 'u1', OCU_AUTH_MODE: 'oidc ' },
      { partsToRun: ['part1-dashboard'] },
    )
    expect(c.authMode).toBe('oidc')
  })

  it('requires Mobile inputs when part4 IS in partsToRun (form mode)', () => {
    expect(() =>
      validateConfig(
        { LIBRARY_URL: 'x', OCU_USER: 'u', OCU_PASSWORD: 'p', MOBILE_URL: 'm' },
        { partsToRun: ['part4-mobile'] },
      ),
    ).toThrow(/OCU_MOBILE_PASSWORD/)
  })

  it('defaults partsToRun to all base parts (backward compatible: form full run)', () => {
    expect(() => validateConfig({ LIBRARY_URL: 'x' })).toThrow(/WEB_URL/)
    expect(() => validateConfig({ LIBRARY_URL: 'x' })).toThrow(/OCU_MOBILE_PASSWORD/)
  })
})
