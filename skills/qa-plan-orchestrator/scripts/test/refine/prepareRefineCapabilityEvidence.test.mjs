// Moved verbatim out of refine.mjs (batch-7, step 4: capability-evidence
// preparation) — physical home is now
// lib/refine/prepareRefineCapabilityEvidence.mjs. The end-to-end,
// no-mock CapabilityDiscoveryHalt propagation proof lives at the subprocess
// level in ../refine.capabilityDiscoveryHalt.test.mjs (unchanged by this
// move, re-verified green). This file adds the FOCUSED unit-level signal
// characterization the brief requires BEFORE moving the catch block:
// OrchestratorSpawnSignal and CapabilityDiscoveryHalt both propagate
// uncaught, while every other Error degrades to a console.warn + stale
// pendingReview. ensureCapabilityEvidence is mocked at its own module
// boundary (real network/subprocess I/O several layers down — the kind of
// external I/O boundary CLAUDE.md sanctions vi.mock for) so each branch can
// be forced deterministically without a live fetch; prepareRefineCapabilityEvidence
// itself — the module under test — is never mocked.
import { describe, it, expect, vi } from 'vitest'

vi.mock('../../lib/capability/ensureCapabilityEvidence.mjs', async () => {
  const actual = await vi.importActual('../../lib/capability/ensureCapabilityEvidence.mjs')
  return { ...actual, ensureCapabilityEvidence: vi.fn() }
})

const { ensureCapabilityEvidence } = await import('../../lib/capability/ensureCapabilityEvidence.mjs')
const { OrchestratorSpawnSignal } = await import('../../lib/spawnAgents.mjs')
const { CapabilityDiscoveryHalt } = await import('../../lib/capability/capabilityDiscoveryHalt.mjs')
const { prepareRefineCapabilityEvidence, withPendingReviewMirrored } = await import('../../lib/refine/prepareRefineCapabilityEvidence.mjs')

const REQUIRED_DECISION_CONTEXT = {
  decision: { capability_applicability: 'required', legacy_reference: 'ref-x' },
  mapEntry: null,
  capabilitySlug: null,
  capabilityMatrixPaths: [],
}

const baseArgs = (overrides = {}) => ({
  decisionContext: REQUIRED_DECISION_CONTEXT,
  runDir: '/tmp/does-not-matter',
  featureId: 'BCIN-9999',
  env: {},
  currentPendingReview: null,
  ...overrides,
})

describe('prepareRefineCapabilityEvidence', () => {
  it('not-required: returns the decisionContext untouched with pendingReview null, never calls ensureCapabilityEvidence', async () => {
    const decisionContext = { decision: { capability_applicability: 'not-applicable' } }
    const result = await prepareRefineCapabilityEvidence(baseArgs({ decisionContext }))
    expect(result).toEqual({ decision: { capability_applicability: 'not-applicable' }, pendingReview: null })
    expect(ensureCapabilityEvidence).not.toHaveBeenCalled()
  })

  // SIGNAL PROPAGATION (write before moving the catch, per the batch-7 brief):
  // a dispatch signal thrown deep inside ensureCapabilityEvidence must propagate
  // through prepareRefineCapabilityEvidence's try/catch unmodified — the catch's
  // `instanceof OrchestratorSpawnSignal` re-throw is the thing under test.
  it('SIGNAL PROPAGATION: OrchestratorSpawnSignal thrown by ensureCapabilityEvidence propagates uncaught', async () => {
    const signal = new OrchestratorSpawnSignal('/run/.orch-refine-capability-manifest.json')
    ensureCapabilityEvidence.mockRejectedValueOnce(signal)
    await expect(prepareRefineCapabilityEvidence(baseArgs())).rejects.toBe(signal)
  })

  // SIGNAL PROPAGATION: the discovery-proposal ASK must never be swallowed into
  // the generic CAPABILITY_EVIDENCE_PREPARE_FAILED degrade (the bug this catch's
  // `instanceof CapabilityDiscoveryHalt` branch exists to fix — see the
  // extraction's source comment). Also proved end-to-end (no mocks) by
  // ../refine.capabilityDiscoveryHalt.test.mjs.
  it('SIGNAL PROPAGATION: CapabilityDiscoveryHalt thrown by ensureCapabilityEvidence propagates uncaught, never demoted to a warn', async () => {
    const halt = new CapabilityDiscoveryHalt({ featureId: 'BCIN-9999', decision: REQUIRED_DECISION_CONTEXT.decision, candidate: { slug: 'x', score: 1 }, mode: 'refine' })
    ensureCapabilityEvidence.mockRejectedValueOnce(halt)
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(prepareRefineCapabilityEvidence(baseArgs())).rejects.toBe(halt)
    expect(warnSpy.mock.calls.some(([m]) => String(m).includes('CAPABILITY_EVIDENCE_PREPARE_FAILED'))).toBe(false)
    warnSpy.mockRestore()
  })

  it('a genuine failure (plain Error) degrades: warns CAPABILITY_EVIDENCE_PREPARE_FAILED and keeps the round\'s existing pendingReview, never throws', async () => {
    ensureCapabilityEvidence.mockRejectedValueOnce(new Error('CAPABILITY_FETCH_FAILED: boom'))
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const result = await prepareRefineCapabilityEvidence(baseArgs({ currentPendingReview: { slug: 'stale-slug', path: '/p' } }))
    expect(result).toEqual({ ...REQUIRED_DECISION_CONTEXT, pendingReview: { slug: 'stale-slug', path: '/p' } })
    expect(warnSpy.mock.calls.some(([m]) => String(m).includes('CAPABILITY_EVIDENCE_PREPARE_FAILED: CAPABILITY_FETCH_FAILED: boom'))).toBe(true)
    warnSpy.mockRestore()
  })

  it('stage "unreachable": warns CAPABILITY_DRAFT_INVALID per diagnostic and stays stale (currentPendingReview carried through)', async () => {
    ensureCapabilityEvidence.mockResolvedValueOnce({
      stage: 'unreachable',
      pendingReview: null,
      article: { diagnostics: [{ code: 'CAPABILITY_ARTICLE_UNREACHABLE', message: 'ENOENT' }] },
    })
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const result = await prepareRefineCapabilityEvidence(baseArgs({ currentPendingReview: { slug: 'kept', path: '/p' } }))
    expect(result).toEqual({ ...REQUIRED_DECISION_CONTEXT, pendingReview: { slug: 'kept', path: '/p' } })
    expect(warnSpy.mock.calls.some(([m]) => String(m).includes('CAPABILITY_DRAFT_INVALID: CAPABILITY_ARTICLE_UNREACHABLE: ENOENT'))).toBe(true)
    warnSpy.mockRestore()
    logSpy.mockRestore()
  })
})

// New coverage (batch-7): withPendingReviewMirrored previously had no direct
// unit test, only indirect exercise via refine.pendingReviewNotice.test.mjs's
// subprocess flow.
describe('withPendingReviewMirrored', () => {
  it('sets capability_draft_pending_review when pendingReview is truthy, without mutating the input task', () => {
    const task = { feature_id: 'X' }
    const result = withPendingReviewMirrored(task, { slug: 's', path: '/p' })
    expect(result).toEqual({ feature_id: 'X', capability_draft_pending_review: { slug: 's', path: '/p' } })
    expect(task).toEqual({ feature_id: 'X' }) // no mutation
  })

  it('removes capability_draft_pending_review (never leaves a stale null key) when pendingReview is null', () => {
    const task = { feature_id: 'X', capability_draft_pending_review: { slug: 'old', path: '/old' } }
    const result = withPendingReviewMirrored(task, null)
    expect(result).toEqual({ feature_id: 'X' })
    expect('capability_draft_pending_review' in result).toBe(false)
  })

  it('is a no-op shape when there is nothing to remove and pendingReview is null', () => {
    const task = { feature_id: 'X' }
    expect(withPendingReviewMirrored(task, null)).toEqual({ feature_id: 'X' })
  })
})
