// The test login line of a new Jira ticket (SPEC-duplicates-and-login L1), pure.
import { describe, expect, it } from 'vitest'
import { markdownToAdf } from '../../../../../lib/jira/adf.mjs'
import { loginLine, withLoginParagraph, withoutPassword } from '../../lib/file/login.mjs'

const user = { value: 'qa_tester', source: 'spec:L4' }
const password = { value: 'Pw-*Sentinel*_1', source: 'spec:L5', secret: true }

describe('loginLine: from account.user and account.password only', () => {
  it('a resolved user and password: "Login: <user> / <password>"', () => {
    expect(loginLine({ user, password })).toBe('Login: qa_tester / Pw-*Sentinel*_1')
  })

  it('the console CI password standing in for the account password is used (it is account.password)', () => {
    const ci = { value: 'ci-pw', source: 'derived:account.ciPassword', secret: true }
    expect(loginLine({ user, password: ci })).toBe('Login: qa_tester / ci-pw')
  })

  it('an empty password: "(no password)"', () => {
    expect(loginLine({ user, password: { value: '', source: 'spec:L5', secret: true } })).toBe('Login: qa_tester (no password)')
  })

  it('an unresolved or missing password: "(password not known)"', () => {
    expect(loginLine({ user, password: { unresolved: 'need consts.pw' } })).toBe('Login: qa_tester (password not known)')
    expect(loginLine({ user })).toBe('Login: qa_tester (password not known)')
  })

  it('never ciPassword or webServerPassword as such', () => {
    const account = {
      user, password: { unresolved: 'need consts.pw' },
      ciPassword: { value: 'ci-secret', source: 'console:L3', secret: true }, webServerPassword: { value: 'ws-secret', source: 'console:L4', secret: true },
    }
    expect(loginLine(account)).toBe('Login: qa_tester (password not known)')
  })

  it('an unresolved, empty or missing user, or no account: no line', () => {
    expect(loginLine({ user: { unresolved: 'need consts.user' }, password })).toBeNull()
    expect(loginLine({ user: { value: '', source: 's' }, password })).toBeNull()
    expect(loginLine({ password })).toBeNull()
    expect(loginLine(undefined)).toBeNull()
  })
})

const DESCRIPTION = 'D\n\n## Environment\nLibrary web, Chrome\n\n## Evidence\nTest case: TC1 (Job)'
const headingText = (node) => node.content.map((c) => c.text).join('')

describe('withLoginParagraph: the line as one literal paragraph at the end of the Environment section', () => {
  it('inserted right before the Evidence heading, text verbatim (no markdown parsing of the password)', () => {
    const adf = markdownToAdf(DESCRIPTION)
    const out = withLoginParagraph(adf, 'Login: qa_tester / Pw-*Sentinel*_1')
    const at = out.content.findIndex((n) => n.type === 'heading' && headingText(n) === 'Evidence')
    expect(out.content[at - 1]).toEqual({ type: 'paragraph', content: [{ type: 'text', text: 'Login: qa_tester / Pw-*Sentinel*_1' }] })
    expect(out.content[at - 2]).toEqual(adf.content[at - 2])
    expect(headingText(out.content[at - 3])).toBe('Environment')
    expect(out.content).toHaveLength(adf.content.length + 1)
  })

  it('no line: the document unchanged; the input never mutated', () => {
    const adf = Object.freeze(markdownToAdf(DESCRIPTION))
    expect(withLoginParagraph(adf, null)).toBe(adf)
    const before = JSON.stringify(adf)
    withLoginParagraph(adf, 'Login: u / p')
    expect(JSON.stringify(adf)).toBe(before)
  })
})

describe('withoutPassword: a text the attempt records, the account password redacted', () => {
  it('replaces every occurrence of a non-empty password; an empty or unresolved one changes nothing', () => {
    expect(withoutPassword('x Pw-*Sentinel*_1 y Pw-*Sentinel*_1', { user, password })).toBe('x [redacted] y [redacted]')
    expect(withoutPassword('x', { user, password: { value: '', source: 's' } })).toBe('x')
    expect(withoutPassword('x', { user, password: { unresolved: 'r' } })).toBe('x')
    expect(withoutPassword('x', undefined)).toBe('x')
  })
})
