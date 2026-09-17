import { describe, expect, test } from 'vitest'

const loadRender = () => import('../../scripts/lib/handoff/render.mjs')
const stage = { id: '0', milestone: 'Stage 0 gate', worktree: '/repo/worktree' }
const boundary = {
  personalInstallationDigest: 'd'.repeat(64), rootSessionId: 'root-A',
  sessionIdentityAssurance: 'host-provided', freshSessionUserRef: null, sessionObservabilityLimit: null,
  handoffPath: 'docs/handoffs/recovery.md', transitionReceiptPath: 'evidence/s0/transition.json',
}
const closedStage = { ...stage, ...boundary }
const gateResult = { schema: 'cdt-stage-gate-result/v1', status: 'ready', issues: [], ...boundary }
const nextStage = {
  id: '1',
  milestone: 'All three acquired inventories — exact bytes\nremain on this second line.  ',
  firstCommand: 'node tools/cdt-recovery/scripts/start-stage.mjs --stage 1',
}
const results = overrides => ({
  automatedReceipts: [{ id: 'A0.1', sha256: 'a'.repeat(64) }],
  visualReceipts: [{ id: 'E0.1', sha256: 'b'.repeat(64) }],
  sourceRevisions: [{ source: 'plan', sha256: 'c'.repeat(64) }],
  unresolvedLimits: [],
  ...overrides,
})

describe('renderHandoff', () => {
  test('renders an open rejected stage with its next repair action', async () => {
    const { renderHandoff } = await loadRender()
    const output = renderHandoff({
      stage,
      results: results({ rejection: { evidenceId: 'E0.2', reason: 'mobile mismatch' }, nextAction: 'recapture mobile' }),
      approval: null, merge: null, nextStage,
    })
    expect(output).toContain('Machine transition state: open')
    expect(output).toContain('Human handoff Status: open')
    expect(output).toContain('E0.2: mobile mismatch')
    expect(output).toContain('Next action: recapture mobile')
    expect(output).not.toContain('Human handoff Status: closed')
  })

  test('renders merge-without-handoff as transition-repair', async () => {
    const { renderHandoff } = await loadRender()
    const output = renderHandoff({
      stage, results: results({ state: 'transition-repair' }), approval: { decision: 'accepted', userMessageRef: 'user-message:42' },
      merge: { sha: 'merge-sha', prNumber: 42 }, nextStage,
    })
    expect(output).toContain('Machine transition state: transition-repair')
    expect(output).toContain('Human handoff Status: transition-repair')
    expect(output).toContain('Stage merge SHA: merge-sha')
    expect(output).not.toContain('Human handoff Status: closed')
  })

  test('renders closed identities, exact receipts, literal first command, and verbatim next milestone', async () => {
    const { renderHandoff } = await loadRender()
    const output = renderHandoff({
      stage: closedStage,
      results: results({ state: 'handoff-committed', unresolvedLimits: ['runtime resolution unobservable'] }),
      approval: { decision: 'accepted', userMessageRef: 'user-message:42' },
      merge: { sha: 'merge-sha', prNumber: 42 },
      nextStage, gateResult,
    })
    expect(output).toContain('Human handoff Status: closed')
    expect(output).toContain('Machine transition state: handoff-committed')
    expect(output).toContain('A0.1 aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
    expect(output).toContain('E0.1 bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb')
    expect(output).toContain(nextStage.milestone)
    expect(output).toContain(`First command: ${nextStage.firstCommand}`)
    expect(output).toContain('Worktree: /repo/worktree')
    expect(output).not.toContain('Handoff commit SHA:')
  })

  test('does not put its own future commit SHA into the handoff bytes', async () => {
    const { renderHandoff } = await loadRender()
    const output = renderHandoff({
      stage: closedStage, results: results({ state: 'handoff-committed', handoffCommitSha: 'future-sha' }),
      approval: { decision: 'accepted', userMessageRef: 'user-message:42' },
      merge: { sha: 'merge-sha', prNumber: 42 }, nextStage, gateResult,
    })
    expect(output).not.toContain('future-sha')
    expect(output).toContain('Stage merge SHA: merge-sha')
  })

  test('renders and validates distinct machine state plus exact gate boundary identities', async () => {
    const { renderHandoff } = await loadRender()
    const input = { stage: closedStage, results: results({ state: 'handoff-committed' }),
      approval: { decision: 'accepted', userMessageRef: 'user-message:42' },
      merge: { sha: 'merge-sha', prNumber: 42 }, nextStage, gateResult }
    const output = renderHandoff(input)
    expect(output).toContain('Human handoff Status: closed')
    expect(output).toContain('Machine transition state: handoff-committed')
    expect(output).toContain('Session identity assurance: host-provided')
    expect(output).toContain('Handoff path: docs/handoffs/recovery.md')
    expect(output).toContain('Transition receipt path: evidence/s0/transition.json')
    expect(output).toContain(`Personal installation digest: ${'d'.repeat(64)}`)
    for (const field of Object.keys(boundary)) {
      const invalid = structuredClone(input)
      invalid.gateResult[field] = invalid.gateResult[field] === null ? 'tampered' : null
      expect(() => renderHandoff(invalid), field).toThrow(/HANDOFF_BOUNDARY_MISMATCH/)
      const omitted = structuredClone(input)
      delete omitted.gateResult[field]
      expect(() => renderHandoff(omitted), `missing ${field}`).toThrow(/HANDOFF_BOUNDARY_MISMATCH/)
    }
    expect(() => renderHandoff({ ...input, merge: null })).toThrow(/HANDOFF_BOUNDARY_MISMATCH/)
  })
})
