import { describe, expect, it } from 'vitest'
import { buildOutlineMarkdown, parseOutlineEvidenceItems, parseOutlineSubcategories } from '../../lib/outline/outlineMarkdown.mjs'
import { checkOutline } from '../../lib/outline/outlineGate.mjs'
import { cleanProposal } from './fixtures.mjs'

const IDS = [
  'SPINE:action:Save as a Filter',
  'SPINE:kind:attribute, metric',
  'SPINE:oracle:the "private" copy',
  'SPINE:property:[report owned]',
  'SPINE:property:back\\slash',
  'SPINE:oracle:literal [kind]: suffix, "quoted"',
  '["looks like JSON"]',
  'OP-complex, check',
]
const canonicalIds = IDS.map((id) => id.startsWith('OP-') ? id.toUpperCase() : id)
const evidence = IDS.map((id) => ({ id, kind: id.startsWith('OP-') ? 'operator_check' : 'spine', text: 'verified contract' }))

function proposalWith(assignments = IDS) {
  return cleanProposal({ subcategories: cleanProposal().subcategories.map((sub) => ({
    ...sub, evidence: sub.layer === 'X-Func' ? assignments : [],
  })) })
}

function build(proposal = proposalWith()) {
  return buildOutlineMarkdown({ featureId: 'BCIN-9416', evidence, proposal })
}

describe('outline evidence identity encoding', () => {
  it('round-trips complex evidence IDs through the real writer, both parsers and gate', () => {
    const proposal = proposalWith()
    const before = JSON.stringify({ evidence, proposal })
    const markdown = build(proposal)
    expect(parseOutlineEvidenceItems(markdown)).toEqual(evidence.map((item, index) => ({ id: canonicalIds[index], kind: item.kind })))
    expect(parseOutlineSubcategories(markdown).find((sub) => sub.layer === 'X-Func').evidence).toEqual(canonicalIds)
    expect(checkOutline(markdown).problems).toEqual([])
    expect(JSON.stringify({ evidence, proposal })).toBe(before)
  })

  it('retains legacy comma-delimited IDs, OP normalization and subcategory details', () => {
    const markdown = '- X-Func\n    - Legacy interop\n        - Intent: check behavior\n        - Evidence: SPINE:kind:grid, op-check1\n        - Setup: SETUP-1, SETUP-2\n        - Confidence: HIGH\n## Evidence items\n- SPINE:kind:grid [spine]: grid\n- Op-check1 [operator_check]: operator check\n'
    expect(parseOutlineSubcategories(markdown)).toEqual([{
      layer: 'X-Func', title: 'Legacy interop', intent: 'check behavior',
      evidence: ['SPINE:kind:grid', 'OP-CHECK1'], setups: ['SETUP-1', 'SETUP-2'], confidence: 'high',
    }])
    expect(parseOutlineEvidenceItems(markdown)).toEqual([
      { id: 'SPINE:kind:grid', kind: 'spine' }, { id: 'OP-CHECK1', kind: 'operator_check' },
    ])
  })

  it('rejects an unknown complex assignment', () => {
    expect(checkOutline(build(proposalWith([...IDS, 'unknown, "contract"']))).problems)
      .toContainEqual(expect.objectContaining({ code: 'unknown_evidence_item', item: 'unknown, "contract"' }))
  })

  it('rejects an unassigned complex evidence item', () => {
    expect(checkOutline(build(proposalWith(IDS.slice(1)))).problems)
      .toContainEqual(expect.objectContaining({ code: 'unassigned_evidence_item', item: IDS[0] }))
  })

  it('rejects duplicate complex evidence assignments', () => {
    const proposal = proposalWith()
    const duplicate = { ...proposal, subcategories: proposal.subcategories.map((sub) => sub.layer === 'EndToEnd' ? { ...sub, evidence: [IDS[1]] } : sub) }
    expect(checkOutline(build(duplicate)).problems)
      .toContainEqual(expect.objectContaining({ code: 'evidence_assigned_twice', item: IDS[1] }))
  })

  it('rejects a complex operator check outside X-Func', () => {
    const proposal = proposalWith(IDS.slice(0, -1))
    const misplaced = { ...proposal, subcategories: proposal.subcategories.map((sub) => sub.layer === 'Core Functional Flows' ? { ...sub, evidence: [IDS.at(-1)] } : sub) }
    expect(checkOutline(build(misplaced)).problems)
      .toContainEqual(expect.objectContaining({ code: 'operator_check_outside_xfunc', item: canonicalIds.at(-1) }))
  })

  it.each(['["SPINE:kind:grid",', '[7]', '[null]', '[{}]'])('fails closed on malformed JSON evidence assignments: %s', (assignment) => {
    expect(() => parseOutlineSubcategories(`- X-Func\n    - Interop\n        - Evidence: ${assignment}`)).toThrow()
  })

  it.each([
    '- "broken ID [spine]: malformed JSON string',
    '- "bad\\q" [spine]: invalid JSON escape',
    '- "valid ID" [spine] missing delimiter',
  ])('fails closed on malformed serialized catalog rows: %s', (row) => {
    const markdown = `${build()}\n${row}\n`
    expect(() => parseOutlineEvidenceItems(markdown)).toThrow()
    expect(() => checkOutline(markdown)).toThrow()
  })

  it('preserves serialized ID boundary whitespace and distinct identities with OP normalization', () => {
    const ids = [' ID ', 'ID', ' op-mixed ']
    const expectedIds = [' ID ', 'ID', ' OP-MIXED ']
    const items = ids.map((id) => ({ id, kind: 'spine', text: 'distinct contract' }))
    const markdown = buildOutlineMarkdown({ featureId: 'F-1', evidence: items, proposal: proposalWith(ids) })
    expect(parseOutlineEvidenceItems(markdown).map((item) => item.id)).toEqual(expectedIds)
    expect(parseOutlineSubcategories(markdown).find((sub) => sub.layer === 'X-Func').evidence).toEqual(expectedIds)
    expect(checkOutline(markdown).problems).toEqual([])
  })
})
