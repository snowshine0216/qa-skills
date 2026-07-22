// Batch 2B split of capabilityDiscovery.mjs: the typed halt (class +
// rendered text) now lives in capabilityDiscoveryHalt.mjs. Focused pin of
// its direct import surface; the full HALT_*/PHASE/FEATURE/REASON/
// NEXT_ACTION shape suite stays in capabilityDiscovery.test.mjs (fresh mode)
// and refine.capabilityDiscoveryHalt.test.mjs (refine mode), both unchanged,
// importing through their existing facades.
import { describe, it, expect } from 'vitest'
import { CapabilityDiscoveryHalt, renderCapabilityDiscoveryHalt } from '../../lib/capability/capabilityDiscoveryHalt.mjs'

const candidate = { slug: 'capability-matrix-advanced-sort', score: 1, status: 'draft', title: 'Capability Matrix — Advanced Sort' }
const decision = { feature_type: 'parity-port', legacy_reference: 'Report Editor sorting', capability_applicability: 'required' }

describe('CapabilityDiscoveryHalt — typed identity', () => {
  it('is an Error subclass named CapabilityDiscoveryHalt, carrying the rendered message', () => {
    const halt = new CapabilityDiscoveryHalt('HALT_CAPABILITY_DISCOVERY_PROPOSED\n...')
    expect(halt).toBeInstanceOf(Error)
    expect(halt).toBeInstanceOf(CapabilityDiscoveryHalt)
    expect(halt.name).toBe('CapabilityDiscoveryHalt')
    expect(halt.message).toMatch(/^HALT_CAPABILITY_DISCOVERY_PROPOSED/)
    expect(halt.code).toBeUndefined() // deliberately code-less — falls into the generic exit-1 bucket
  })
})

describe('renderCapabilityDiscoveryHalt — direct import from the new leaf', () => {
  it('names the halt code, phase, feature, and candidate slug (fresh mode, the default)', () => {
    const text = renderCapabilityDiscoveryHalt({ featureId: 'BCIN-1234', decision, candidate })
    expect(text).toMatch(/^HALT_CAPABILITY_DISCOVERY_PROPOSED/)
    expect(text).toContain('PHASE: phase2_5')
    expect(text).toContain('FEATURE: BCIN-1234')
    expect(text).toContain('capability-matrix-advanced-sort')
    expect(text).toContain('--resume')
  })

  it('names the ACCEPT and REJECT re-declarations operators must supply', () => {
    const text = renderCapabilityDiscoveryHalt({ featureId: 'BCIN-1234', decision, candidate })
    expect(text).toContain('capability_applicability=required capability_matrix=capability-matrix-advanced-sort')
    expect(text).toContain('capability_applicability=required capability_matrix_rejected=capability-matrix-advanced-sort')
  })

  it('uses the refine-leg re-entry command (--refine <id>, never --resume) when mode is "refine"', () => {
    const text = renderCapabilityDiscoveryHalt({ featureId: 'BCIN-1234', decision, candidate, mode: 'refine' })
    expect(text).toContain('PHASE: refine')
    expect(text).toContain('--refine BCIN-1234')
    expect(text).not.toContain('--resume')
  })

  it('never claims a specific exit code', () => {
    expect(renderCapabilityDiscoveryHalt({ featureId: 'BCIN-1234', decision, candidate })).not.toMatch(/exit code 6/i)
  })
})
