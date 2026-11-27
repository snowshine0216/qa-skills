import { describe, expect, it } from 'vitest'
import { gateFor } from '../../lib/handoff/gate.mjs'
import { packetMarkdown } from '../../lib/handoff/markdown.mjs'
import { buildPacket } from '../../lib/handoff/packets.mjs'
import { AT, PARAMS, PASSWORD, PROFILE, approval, decidedCase, handResult } from './fixtures.mjs'

const ctx = (over = {}) => ({ runId: 'synth:2026-11-18', profile: PROFILE, patterns: ['save'], params: PARAMS, approvals: [], createdAt: AT, ...over })

const md = (kase, target, over = {}) => {
  const c = ctx(over)
  const gate = gateFor(kase, kase.hand, c.approvals, c.profile, PARAMS).find((g) => g.target === target)
  const { packet } = buildPacket(kase, gate, c)
  return packetMarkdown({ kase, packet, gate, ...c })
}

const linesAfter = (text, heading) => text.split('\n').slice(text.split('\n').indexOf(heading) + 1)

describe('qa-test markdown', () => {
  const text = md(decidedCase(), 'qa-test')

  it('opens with the Jira STR shape: exact URL as user / password, numbered steps, Expect', () => {
    const steps = linesAfter(text, '## Steps to reproduce')
    expect(steps[1]).toBe(`Open https://lib.test/MicroStrategyLibrary/app/0123456789ABCDEF0123456789ABCDEF/FEDCBA9876543210FEDCBA9876543210 as qa_user / ${PASSWORD}`)
    expect(steps[2]).toBe('1. Open the grid')
    expect(steps[3]).toBe('2. Expect total 42')
  })

  // Coordinator decision (b): fields the open path does not need are not listed as unresolved.
  it('lists no project / object as unresolved when the script stays on the Library home', () => {
    const base = decidedCase({ hand: handResult('FAIL PRODUCT') })
    const none = { unresolved: 'not needed: the script stays on the Library home' }
    const kase = { ...base, openUrl: { value: `${base.baseUrl.value}app`, source: 'library-home (script stays on the Library home)' }, project: { name: none, guid: none }, object: { name: none, guid: none } }
    const text = md(kase, 'diagnose')
    expect(text).toContain('## Uncertainties')
    expect(text).not.toMatch(/(project|object)\.(name|guid): /)
    expect(md({ ...kase, openUrl: { unresolved: 'x' } }, 'diagnose')).toMatch(/project\.name: /)
  })

  it('makes the UNRESOLVED marker the first STR line when the open URL is unresolved', () => {
    const steps = linesAfter(md(decidedCase({ openUrl: false }), 'qa-test'), '## Steps to reproduce')
    expect(steps[1]).toBe('UNRESOLVED — need reportConstants.thresholdReport GUID')
  })

  it('asks for one attempt by default, screenshots and a Test Bot verdict', () => {
    expect(text).toContain('Run the steps once, in a fresh browser session.')
    expect(text).toMatch(/screenshot/i)
    expect(text).toContain('PASS, FAIL PRODUCT, FAIL SCRIPT, BLOCKED (reason), INCONCLUSIVE (reason), SKIPPED_KNOWN (Jira key)')
  })

  it('uses the profile maxAttempts: stop at the first reproduction, else retry up to the limit', () => {
    expect(md(decidedCase(), 'qa-test', { profile: { ...PROFILE, handCheck: { maxAttempts: 5 } } }))
      .toContain('Run the steps in a fresh browser session; stop at the first attempt that reproduces the failure, else try again in a new session, up to 5 attempts in all.')
  })

  it('lists allowed actions, the data-changing scripted actions as information (owner decision C) and evidence links', () => {
    expect(text).toContain('## Allowed actions')
    expect(text).toContain("- `libraryPage.openDossier('Sales')`")
    expect(text).toContain('## Scripted actions that change data (information, not a gate)')
    expect(text).toContain("- action 3: `toolbar.clickButton('Save')` — changes data — scripted, allowed for the hand check")
    expect(text).toContain('The script does these, so they need no approval. Perform no action outside the script\'s actions.')
    expect(text).not.toMatch(/Steps needing permission|owner stop|No Approval for hand-action/)
    expect(text).toContain('http://jenkins.test:8080/job/Cluster_WDIO/12/console')
  })

  it('names an existing hand-action approval in the owner words, as not needed for scripted actions', () => {
    const kase = decidedCase()
    const text2 = md(kase, 'qa-test', { approvals: [approval(kase.caseId, 'hand-action', { note: 'saving is fine' })] })
    expect(text2).toContain('Hand-action approval recorded 2026-11-18T06:00:00Z: "saving is fine" (not needed for scripted actions)')
  })
})

describe('diagnose markdown', () => {
  const kase = decidedCase({ hand: handResult('FAIL PRODUCT') })
  const text = md(kase, 'diagnose')

  it('states that diagnosis authorizes nothing else, and the gate state', () => {
    expect(text).toContain('Diagnosis does not authorize filing or fixing.')
    expect(text).toContain('waiting for owner-approval')
    expect(md(kase, 'diagnose', { approvals: [approval(kase.caseId, 'diagnose')] })).toContain('Gate: ready')
  })

  it('shows the confirmed steps without the password, the hand evidence, builds and uncertainties', () => {
    expect(text).not.toContain(PASSWORD)
    expect(text).toContain('as qa_user / (password not in this packet)')
    expect(text).toContain('Hand verdict: FAIL PRODUCT (2026-11-17, reporteditor:2026-11-17)')
    expect(text).toContain('## Builds and commits')
    expect(text).toContain('0123456789abcdef0123456789abcdef01234567')
    expect(text).toContain('## Uncertainties')
  })
})

describe('fix markdown', () => {
  it('gives TC id, spec, build, error, attempts and the plan-only mode text', () => {
    const text = md(decidedCase({ cls: 'SCRIPT' }), 'fix')
    expect(text).toContain('- TC ids: TC1001_01')
    expect(text).toContain('- Spec: tests/wdio/specs/a.spec.js')
    expect(text).toContain('- Build: Cluster_WDIO #12 http://jenkins.test:8080/job/Cluster_WDIO/12/')
    expect(text).toContain('- Error: Error: boom')
    expect(text).toContain('- Attempts: 2 (attempt 1 failed: Error: boom; attempt 2 failed: Error: boom)')
    expect(text).toContain('Mode: plan-only. Queue / plan only, do not implement.')
    expect(text).not.toContain(PASSWORD)
  })

  it('prints the product doubt at the top', () => {
    const text = md(decidedCase({ cls: 'SCRIPT', d: { couldBeProduct: true, doubt: 'the grid may really be broken' } }), 'fix')
    expect(text.split('\n')[2]).toBe('> DOUBT: this could be a product failure. the grid may really be broken')
  })

  it('states the approved-draft mode when the profile sets it: nothing happens before the fix approval', () => {
    const text = md(decidedCase({ cls: 'SCRIPT' }), 'fix', { profile: { handoff: { fix: { mode: 'approved-draft' } } } })
    expect(text).toContain('Mode: approved-draft')
    expect(text).toContain('--for fix')
  })
})

describe('jira markdown', () => {
  it('forbids filing without the owner words, shows confirmed STR and diagnosis limits, no password', () => {
    const kase = decidedCase({ hand: handResult('FAIL PRODUCT', { jira: 'BCIN-10526' }) })
    const text = md(kase, 'jira')
    expect(text).toContain('Do not file or rewrite an existing ticket unless the owner asked in own words.')
    expect(text).toContain('## Confirmed steps')
    expect(text).toContain('## Diagnosis limits')
    expect(text).toContain('Existing ticket named by the hand check: BCIN-10526')
    expect(text).not.toContain(PASSWORD)
  })
})
