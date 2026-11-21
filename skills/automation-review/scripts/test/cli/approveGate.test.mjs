import { describe, expect, it } from 'vitest'
import { gateDecision } from '../../lib/cli/approveGate.mjs'

const RUN = 'synth:2026-11-18:wdio-jenkins:J'
const kase = (tc, ticket, fix, cluster = 'J#1:a') => ({ caseId: `${RUN}:${tc}`, cluster, indicators: { ticket: { state: ticket }, fix: { state: fix }, evidence: null } })

describe('gateDecision (pure)', () => {
  const cases = [kase('TC1', 'awaiting-approval', 'not-needed'), kase('TC2', 'failed', 'failed'), kase('TC3', 'pending-hand', 'held'), kase('TC4', 'awaiting-approval', 'awaiting-approval', 'J#2:b'), kase('TC6', 'not-needed', 'proposal-only', 'J#3:c')]

  it.each([
    ['jira', 'TC1', true], ['jira', 'TC2', true], ['jira', 'TC3', false],
    ['fix', 'TC2', true], ['fix', 'TC4', true], ['fix', 'TC6', true], ['fix', 'TC1', false], ['fix', 'TC3', false],
    ['jira', 'TC6', false],
  ])('--for %s on %s → allowed %s (awaiting-approval or failed; proposal-only for fix: approve again)', (kind, tc, allowed) => {
    const out = gateDecision(cases, `${RUN}:${tc}`, kind, false)
    expect(Boolean(out.error)).toBe(!allowed)
  })

  it('names the current state and its reason in the refusal', () => {
    const held = { ...kase('TC5', 'not-needed', 'held'), indicators: { ticket: { state: 'not-needed' }, fix: { state: 'held', reason: 'grid may be broken' } } }
    expect(gateDecision([held], held.caseId, 'fix', false).error).toEqual({
      exitCode: 1, error: 'NOT_APPROVABLE', for: 'fix', actionState: 'held',
      message: `--for fix needs fix state awaiting-approval, failed or proposal-only; ${held.caseId} fix state is held (grid may be broken)`,
    })
  })

  it('--cluster keeps the siblings in an approvable state and lists the others as skipped', () => {
    const out = gateDecision(cases, `${RUN}:TC1`, 'jira', true)
    expect(out.cases.map((c) => c.caseId)).toEqual([`${RUN}:TC1`, `${RUN}:TC2`])
    expect(out.skipped).toEqual([{ caseId: `${RUN}:TC3`, state: 'pending-hand' }])
  })

  it('diagnose and hand-action are not gated here', () => {
    expect(gateDecision(cases, `${RUN}:TC3`, 'diagnose', true)).toEqual({ cases, skipped: [] })
    expect(gateDecision(cases, `${RUN}:TC3`, 'hand-action', false)).toEqual({ cases, skipped: [] })
  })
})
