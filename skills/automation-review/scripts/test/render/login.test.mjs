import { describe, it, expect } from 'vitest'
import { resolved, unresolved } from '../../../../../lib/qa-review/index.mjs'
import { fillLogin, loginText, withLoginFilled } from '../../lib/render/login.mjs'
import { renderRun } from '../../lib/render/renderRun.mjs'
import { syntheticInput } from './fixtures/synthetic.mjs'

const account = (user, password) => ({ user, password, ciUser: resolved('ci', 'console:L5'), webServerUser: resolved('admin', 'console:L5') })
const ACC = account(resolved('tqmsuser', 'console:L5'), resolved('s3cret&<pw>', 'console:L5', { secret: true }))

describe('loginText / fillLogin', () => {
  it('is "user / password" from the case account', () => {
    expect(loginText(ACC)).toBe('tqmsuser / s3cret&<pw>')
    expect(fillLogin('Open https://x.test/ as {{login}}', ACC)).toBe('Open https://x.test/ as tqmsuser / s3cret&<pw>')
  })

  it('an empty password reads "empty"; unresolved values read UNRESOLVED', () => {
    expect(loginText(account(resolved('u', 'console:L5'), resolved('', 'console:L5', { secret: true })))).toBe('u / empty')
    expect(loginText(account(unresolved('need report.user'), unresolved('need report.user.password', { secret: true }))))
      .toBe('UNRESOLVED — need report.user / UNRESOLVED — need report.user.password')
  })

  it('leaves text without the token alone and fills every occurrence', () => {
    expect(fillLogin('no token', ACC)).toBe('no token')
    expect(fillLogin('{{login}} and {{login}}', ACC)).toBe('tqmsuser / s3cret&<pw> and tqmsuser / s3cret&<pw>')
  })
})

describe('withLoginFilled', () => {
  const kase = {
    account: ACC,
    prose: { title: 't {{login}}', notes: 'n {{login}}', steps: ['Open u as {{login}}', '1. Expect x'], expect: 'e', actual: 'a', authoredBy: 'llm:c' },
    decision: { class: 'POSSIBLE PROD', doubt: 'log in as {{login}}' },
  }

  it('fills prose and the decision doubt, without touching the input', () => {
    const out = withLoginFilled(kase)
    expect(out.prose).toEqual({ ...kase.prose, title: 't tqmsuser / s3cret&<pw>', notes: 'n tqmsuser / s3cret&<pw>', steps: ['Open u as tqmsuser / s3cret&<pw>', '1. Expect x'] })
    expect(out.decision.doubt).toBe('log in as tqmsuser / s3cret&<pw>')
    expect(kase.prose.steps[0]).toBe('Open u as {{login}}')
  })

  it('a case without prose or decision is unchanged', () => {
    const bare = { account: ACC, prose: null, decision: null }
    expect(withLoginFilled(bare)).toEqual(bare)
  })
})

describe('renderRun fills {{login}} in the page (HTML only, escaped)', () => {
  const judged = () => {
    const input = syntheticInput()
    const cases = input.cases.map((c) => (c.tcId !== 'TC1002' ? c : {
      ...c,
      account: { ...c.account, user: resolved('tqmsuser', 'console:L5'), password: resolved('pw<1>', 'console:L5', { secret: true }) },
      decision: { class: 'SCRIPT', knownRef: null, decidedBy: 'llm:Cluster_WDIO#12:none:bbbb2222', prior: null, rulesFired: [],
        llm: { class: 'SCRIPT', confidence: 'medium', rationale: 'r', productCorrect: null, scriptReason: 'selector-changed' },
        guardrails: [], handTo: 'fix', couldBeProduct: false, doubt: null,
        versions: { pack: '41d2ddc5', judge: 'a1b2c3d4', synth: null, model: 'sonnet' }, decidedAt: '2026-11-18T02:01:00Z' },
      prose: { title: 'Menu', notes: 'Menu moved.', steps: ['Open UNRESOLVED — need project.guid, object.guid as {{login}}', '1. Click Menu', '2. Expect menu'],
        expect: 'menu', actual: 'none', authoredBy: 'llm:Cluster_WDIO#12:none:bbbb2222' },
    }))
    return { ...input, cases }
  }

  it('shows user / password in the steps and leaves no {{ anywhere', () => {
    const out = renderRun(judged())
    expect(out.errors).toEqual([])
    expect(out.html).toContain('<li>Open UNRESOLVED — need project.guid, object.guid as tqmsuser / pw&lt;1&gt;</li>')
    expect(out.html).not.toContain('{{')
    expect(JSON.stringify(out.summary)).not.toContain('pw<1>')
  })

  it('a leftover {{…}} in the page fails the self-check', () => {
    const input = judged()
    const cases = input.cases.map((c) => (c.tcId === 'TC1002' ? { ...c, prose: { ...c.prose, steps: ['Open x as {{user}}', '1. Expect y'] } } : c))
    const out = renderRun({ ...input, cases })
    expect(out.ok).toBe(false)
    expect(out.errors.join('\n')).toMatch(/self-check: 1 placeholder/)
  })
})
