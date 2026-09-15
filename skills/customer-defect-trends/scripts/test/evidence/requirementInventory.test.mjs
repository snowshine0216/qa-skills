import { describe, expect, it } from 'vitest'
import { readRequirementInventory } from '../../lib/evidence/requirementInventory.mjs'
import {
  adfRequirementTable,
  CASE_KEY,
  censusAdmission,
  CUTOFF_AT,
  markdownRequirementTable,
  REQ_SOURCE,
  REQUIREMENT_IDS,
  SOURCE_RELEASE,
  storageRequirementTable,
  TABLE_EVIDENCE_ID,
  tenRequirements,
} from './fixtures/coverageCells.mjs'

const baseInput = (overrides = {}) => ({
  caseKey: CASE_KEY,
  sourceIdentity: REQ_SOURCE,
  sourceRelease: SOURCE_RELEASE,
  cutoffAt: CUTOFF_AT,
  sources: [],
  admission: censusAdmission(),
  ...overrides,
})

const idsOf = (inventory) => inventory.requirements.map((row) => row.requirementId)

describe('readRequirementInventory', () => {
  it('independent requirement table admits only provenance bound obligations', () => {
    const markdown = readRequirementInventory(baseInput({
      sources: [{
        identity: REQ_SOURCE,
        representation: 'markdown-table',
        content: markdownRequirementTable(),
        capturedDigest: REQ_SOURCE.digest,
        locator: { kind: 'table', id: 'req-md' },
        evidenceIds: [TABLE_EVIDENCE_ID],
      }],
    }))
    expect(idsOf(markdown)).toEqual([...REQUIREMENT_IDS])
    expect(markdown.kind).toBe('behavioral-requirements')
    expect(markdown.completeness).toBe('complete')
    expect(markdown.requirements[0].requirementCellId).toMatch(/^[a-f0-9]{64}$/)

    const adf = readRequirementInventory(baseInput({
      sources: [{
        identity: REQ_SOURCE,
        representation: 'adf-table',
        content: adfRequirementTable(),
        capturedDigest: REQ_SOURCE.digest,
        evidenceIds: [TABLE_EVIDENCE_ID],
      }],
    }))
    expect(idsOf(adf)).toEqual(idsOf(markdown))
    expect(adf.requirements.map((row) => row.requirementCellId)).toEqual(
      markdown.requirements.map((row) => row.requirementCellId),
    )

    const storage = readRequirementInventory(baseInput({
      sources: [{
        identity: REQ_SOURCE,
        representation: 'storage-table',
        content: storageRequirementTable(),
        capturedDigest: REQ_SOURCE.digest,
        evidenceIds: [TABLE_EVIDENCE_ID],
      }],
    }))
    expect(idsOf(storage)).toEqual(idsOf(markdown))

    const otherSource = { ...REQ_SOURCE, id: 'req-table-other', digest: 'ee'.repeat(32) }
    const duplicateLocal = readRequirementInventory(baseInput({
      sourceIdentity: otherSource,
      admission: censusAdmission({ sourceDigest: otherSource.digest }),
      sources: [{
        identity: otherSource,
        representation: 'markdown-table',
        content: markdownRequirementTable(tenRequirements().slice(0, 1)),
        capturedDigest: otherSource.digest,
        evidenceIds: [TABLE_EVIDENCE_ID],
      }],
    }))
    expect(duplicateLocal.requirements[0].requirementId).toBe('R01')
    expect(duplicateLocal.requirements[0].requirementCellId).not.toBe(markdown.requirements[0].requirementCellId)

    const prose = readRequirementInventory(baseInput({
      admission: censusAdmission({ completeness: 'unknown', censusStatement: null, evidenceIds: [] }),
      sources: [{
        identity: REQ_SOURCE,
        representation: 'prose',
        content: 'The login behavior must work on web.',
        capturedDigest: REQ_SOURCE.digest,
        evidenceIds: [TABLE_EVIDENCE_ID],
      }],
    }))
    expect(prose.requirements).toEqual([])
    expect(prose.reason).toBe('structured-requirement-inventory-unavailable')

    const extracted = readRequirementInventory(baseInput({
      admission: {
        sourceKind: 'requirements',
        sourceDigest: REQ_SOURCE.digest,
        scope: { release: SOURCE_RELEASE, caseKey: CASE_KEY },
        completeness: 'complete',
        evidenceIds: [],
      },
      sources: [{
        identity: REQ_SOURCE,
        representation: 'markdown-table',
        content: markdownRequirementTable(),
        capturedDigest: REQ_SOURCE.digest,
        evidenceIds: [TABLE_EVIDENCE_ID],
      }],
    }))
    expect(extracted.completeness).toBe('partial')
    expect(extracted.completeness).not.toBe('complete')
  })

  it('test plan rows and unproven completeness cannot create a requirement census', () => {
    const labelledPlan = readRequirementInventory(baseInput({
      admission: censusAdmission({ sourceKind: 'test-plan' }),
      sources: [{
        identity: REQ_SOURCE,
        representation: 'markdown-table',
        content: markdownRequirementTable(),
        capturedDigest: REQ_SOURCE.digest,
        evidenceIds: [TABLE_EVIDENCE_ID],
      }],
    }))
    expect(labelledPlan.kind).toBe('behavioral-requirements')
    expect(labelledPlan.requirements).toEqual([])
    expect(labelledPlan.completeness).toBe('unknown')

    const absent = readRequirementInventory(baseInput({
      admission: null,
      sources: [],
    }))
    expect(absent.kind).toBe('behavioral-requirements')
    expect(absent.requirements).toEqual([])
    expect(absent.completeness).toBe('unknown')
    expect(absent.reason).toMatch(/unavailable|missing/)

    const partial = readRequirementInventory(baseInput({
      admission: censusAdmission({ completeness: 'partial', censusStatement: null }),
      sources: [{
        identity: REQ_SOURCE,
        representation: 'markdown-table',
        content: markdownRequirementTable(tenRequirements().slice(0, 3)),
        capturedDigest: REQ_SOURCE.digest,
        evidenceIds: [TABLE_EVIDENCE_ID],
      }],
    }))
    expect(partial.completeness).toBe('partial')
    expect(partial.completeness).not.toBe('complete')
  })
})
