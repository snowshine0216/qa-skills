import { describe, expect, it } from 'vitest'
import { buildCasePacket, caseSemanticDigest, validateCasePacket } from '../../lib/investigation/casePacket.mjs'
import { provenRegressionLedger } from './fixtures/cda.mjs'

const NODE_IDS = Object.freeze([
  'customer', 'change', 'artifact', 'tests', 'investigation', 'action',
])

const CONTEXT = Object.freeze({
  snapshotId: 'snap-s31-a',
  reviewRevision: 4,
  lineageRevision: 'b'.repeat(64),
  featureRelease: null,
  bundleVersion: null,
  caseRevision: null,
  definitionVersion: 'customer-origins/v1',
})

const complaint = (summary = 'dashboard fails to render the selected dossier') => ({
  summary, reportBuild: '25.12', behaviorContract: null,
})

const packetOf = (overrides = {}) => buildCasePacket({
  caseKey: 'TEST-0001',
  context: CONTEXT,
  complaint: complaint(),
  source: null,
  ...overrides,
})

describe('case packet contract', () => {
  it('six nodes are present and ordered for every ticket', () => {
    const unknown = packetOf({ caseKey: 'TEST-0001' })
    const defect = packetOf({
      caseKey: 'TEST-DEF1',
      source: { kind: 'defect', id: 'DE332316', release: '25.08', decisionState: 'accepted' },
    })
    for (const packet of [unknown, defect, validateCasePacket(unknown)]) {
      expect(packet.nodes.map((node) => node.id)).toEqual([...NODE_IDS])
      expect(packet.schemaVersion).toBe('customer-defect-trends-case/v1')
      expect(packet).not.toHaveProperty('familyId')
    }
    expect(unknown.nodes.find((node) => node.id === 'tests')).toMatchObject({
      status: 'not-attempted', reason: 'not-attempted',
    })
    expect(unknown.nodes.find((node) => node.id === 'action')).toMatchObject({
      status: 'not-attempted', reason: 'not-attempted',
    })
    expect(unknown.nodes.find((node) => node.id === 'tests').reason).not.toMatch(/exhaust|searched/i)
    expect(() => validateCasePacket({ ...unknown, nodes: unknown.nodes.slice(1) })).toThrow()
    expect(() => validateCasePacket({
      ...unknown,
      nodes: [...unknown.nodes].toReversed(),
    })).toThrow()
    expect(() => validateCasePacket({
      ...unknown,
      nodes: unknown.nodes.map((node) => (
        node.id === 'tests'
          ? { ...node, status: 'not-attempted', reason: 'searched-exhausted', nextAction: 'none' }
          : node
      )),
    })).toThrow()
  })

  it('source ticket kind is retained', () => {
    const defect = packetOf({
      caseKey: 'TEST-DEF1',
      source: { kind: 'defect', id: 'DE332316', release: '25.08', decisionState: 'accepted' },
    })
    const other = packetOf({
      caseKey: 'TEST-OTH1',
      source: { kind: 'other', id: 'NDE-iframe', release: '26.02', decisionState: 'accepted' },
    })
    const unknown = packetOf({ caseKey: 'TEST-4871', source: null })
    expect(defect.source).toMatchObject({
      kind: 'defect', id: 'DE332316', release: '25.08', decisionState: 'accepted', proofStatus: 'absent',
    })
    expect(other.source).toMatchObject({
      kind: 'other', id: 'NDE-iframe', release: '26.02', decisionState: 'accepted', proofStatus: 'absent',
    })
    expect(defect.source.kind).not.toBe('feature')
    expect(other.source.kind).not.toBe('feature')
    expect(unknown.source).toBeNull()
    const proven = packetOf({
      caseKey: 'TEST-DEF1',
      source: { kind: 'defect', id: 'DE332316', release: '25.08', decisionState: 'accepted' },
      ledger: provenRegressionLedger(),
    })
    expect(proven.source.proofStatus).toBe('proven')
    expect(() => validateCasePacket({
      ...defect,
      source: { ...defect.source, id: '' },
    })).toThrow()
  })

  it('case tests preserve v1 digest when optional evidence is absent', () => {
    const first = packetOf()
    const second = packetOf()
    expect(first).not.toHaveProperty('testEvidence')
    expect(first).not.toHaveProperty('evidenceRevisionRefs')
    expect(caseSemanticDigest(first)).toBe(caseSemanticDigest(second))
    const withEvidence = buildCasePacket({
      caseKey: 'TEST-0001',
      context: CONTEXT,
      complaint: complaint(),
      testEvidence: {
        schemaVersion: 'customer-defect-trends-test-evidence/v1',
        requirementInventory: { kind: 'behavioral-requirements', requirements: [] },
        plans: [], assertions: [], attempts: [], cells: [], acquisitionReceiptIds: [],
      },
      evidenceRevisionRefs: {
        lookupDigest: 'a'.repeat(64), requirementDigest: 'b'.repeat(64),
        attemptDigest: 'c'.repeat(64), cellDigest: 'd'.repeat(64),
        sourceRelease: '25.11', sourceBundleVersion: 'bundle-a',
      },
    })
    expect(withEvidence.testEvidence.schemaVersion).toBe('customer-defect-trends-test-evidence/v1')
    expect(withEvidence.evidenceRevisionRefs.lookupDigest).toBe('a'.repeat(64))
    expect(withEvidence.context.featureRelease).toBeNull()
    expect(withEvidence.context.bundleVersion).toBeNull()
    expect(caseSemanticDigest(withEvidence)).not.toBe(caseSemanticDigest(first))
    expect(validateCasePacket(withEvidence).context.featureRelease).toBeNull()
  })
})
