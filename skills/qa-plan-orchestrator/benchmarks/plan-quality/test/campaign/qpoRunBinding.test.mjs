import { describe, expect, it } from 'vitest'
import { PHASE_ORDER } from '../../../../scripts/lib/workflowState/phaseOrder.mjs'
import { campaignOrderPreservedIn, createQpoRunBinding, matchesProductionPhaseOrder, QPO_PHASE_ROWS } from '../../lib/campaign/qpoRunBinding.mjs'

const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }
const source = path => ({ path, digest: 'a'.repeat(64) })
const discovery = () => ({ complete: true, candidates: [{ run_id: 'run-1', run_dir: '/qpo/run-1', canonical: true, terminal: true }], canonical_run_id: 'run-1', canonical_run_dir: '/qpo/run-1', task: { canonical: true, terminal: true, identity }, run: { canonical: true, terminal: true, identity }, trace: QPO_PHASE_ROWS.map(phase => ({ phase, status: 'terminal' })), hook: { phase: 'phase7', status: 'terminal' }, childReceiptSource: source('/qpo/run-1/receipts'), knowledgeDiffSource: source('/qpo/run-1/knowledge.diff') })
const receipt = (source, destination) => ({ source: source.path, destination, source_digest: source.digest, destination_digest: source.digest, created: true, no_replace: true })
const service = (readCanonicalDiscovery = async () => discovery()) => createQpoRunBinding({ readCanonicalDiscovery, realpath: async path => path, archiveChildReceiptsNoReplace: async ({ source, destination }) => receipt(source, destination), archiveKnowledgeDiffNoReplace: async ({ source, destination }) => receipt(source, destination) })

describe('QPO run binding', () => {
  it('requires complete discovery with one canonical terminal candidate and digest-equal archives', async () => {
    const result = await service().bind({ identity, archiveRoot: '/archive' })
    expect(result.ok).toBe(true)
    expect(result.archives.child_receipts.destination).toContain('trial-1/attempt-1')
  })

  it('rejects multiple candidate claims, foreign sources, and no-op archive receipts', async () => {
    const multiple = discovery(); multiple.candidates.push({ run_id: 'run-2', run_dir: '/qpo/run-2', canonical: true, terminal: true })
    await expect(service(async () => multiple).bind({ identity, archiveRoot: '/archive' })).rejects.toThrow(/one canonical/i)
    const foreign = discovery(); foreign.knowledgeDiffSource = source('/foreign/diff')
    await expect(service(async () => foreign).bind({ identity, archiveRoot: '/archive' })).rejects.toThrow(/source/i)
    const noOp = createQpoRunBinding({ readCanonicalDiscovery: async () => discovery(), realpath: async path => path, archiveChildReceiptsNoReplace: async () => ({}), archiveKnowledgeDiffNoReplace: async () => ({}) })
    await expect(noOp.bind({ identity, archiveRoot: '/archive' })).rejects.toThrow(/archive/i)
  })

  it('holds a literal phase contract separately from production phase order', async () => {
    expect(QPO_PHASE_ROWS).toHaveLength(14)
    expect(matchesProductionPhaseOrder([...QPO_PHASE_ROWS].reverse())).toBe(false)
    const spine = PHASE_ORDER.indexOf('phase_2_5_coverage_spine')
    const clarification = PHASE_ORDER.indexOf('phase_clarification')
    expect(spine).toBeGreaterThanOrEqual(0)
    expect(clarification).toBe(spine + 1)
    expect(campaignOrderPreservedIn(PHASE_ORDER)).toBe(true)
    expect(campaignOrderPreservedIn([...QPO_PHASE_ROWS].reverse())).toBe(false)
    const result = await service().bind({ identity, archiveRoot: '/archive' })
    expect(result.ok).toBe(true)
  })

  it('retains the canonical source records for a later binding verifier', async () => {
    const result = await service().bind({ identity, archiveRoot: '/archive' })
    expect(result.sources.child_receipts.path).toBe('/qpo/run-1/receipts')
    expect(result.archives.child_receipts.source_digest).toBe('a'.repeat(64))
    expect(result.archives.knowledge_diff.destination_digest).toBe('a'.repeat(64))
  })

  it('rejects a no-replace archive receipt whose current-byte digest diverges', async () => {
    const mismatched = createQpoRunBinding({
      readCanonicalDiscovery: async () => discovery(), realpath: async path => path,
      archiveChildReceiptsNoReplace: async ({ source, destination }) => ({ ...receipt(source, destination), destination_digest: 'b'.repeat(64) }),
      archiveKnowledgeDiffNoReplace: async ({ source, destination }) => receipt(source, destination),
    })
    await expect(mismatched.bind({ identity, archiveRoot: '/archive' })).rejects.toThrow(/archive/i)
  })
})
