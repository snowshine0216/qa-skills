import { describe, it, expect } from 'vitest'
import { scrubCredentialLiterals } from '../../../lib/adapters/wdio-jenkins/credentialScrub.mjs'

describe('scrubCredentialLiterals', () => {
  it('masks the 2nd and later literal arguments of every login call, keeping the user', () => {
    expect(scrubCredentialLiterals("login('a', 'p1'); x(); signIn('b', 'p2', 'p3')")).toBe("login('a', '***'); x(); signIn('b', '***', '***')")
  })

  it('leaves non-credential calls and nested object arguments alone', () => {
    const text = "clickMenuItem('File', 'Close'); login('a', { remember: 'yes' })"
    expect(scrubCredentialLiterals(text)).toBe(text)
  })

  it('masks password properties and assignments, escaped quotes included', () => {
    expect(scrubCredentialLiterals("{ password: 'it\\'s', 'webServerPassword': \"w\" }; pwd = `t`"))
      .toBe("{ password: '***', 'webServerPassword': \"***\" }; pwd = `***`")
  })

  it('keeps the line count when a masked literal spans lines', () => {
    const text = 'login(u, `a\nb`)\nnext()'
    const out = scrubCredentialLiterals(text)
    expect(out.split('\n')).toHaveLength(3)
    expect(out).not.toContain('a\nb')
  })
})
