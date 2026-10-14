import { describe, it, expect } from 'vitest'
import { buildOutlineMarkdown, parseOutlineSubcategories } from '../../lib/outline/outlineMarkdown.mjs'
import { checkOutline, renderOutlineHalt } from '../../lib/outline/outlineGate.mjs'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { EVIDENCE, OPERATOR_CHECK, cleanProposal } from './fixtures.mjs'

const build = (proposal = cleanProposal(), opts = {}) => buildOutlineMarkdown({ featureId: 'F-1', evidence: EVIDENCE, proposal, ...opts })
const codes = (md, opts) => checkOutline(md, opts).problems.map((p) => p.code)

describe('outline markdown', () => {
  it('builds every canonical layer and parses subcategory details back', () => {
    const md = build()
    expect(checkOutline(md).ok).toBe(true)
    expect(parseOutlineSubcategories(md).find((s) => s.layer === 'X-Func')).toMatchObject({ title: 'Library interop', evidence: ['RISK-2'] })
  })
  it('adds the UI checklist sections when the plan has UI', () => {
    const md = build(cleanProposal({ empty_layer_reasons: { ...cleanProposal().empty_layer_reasons, Platform: 'x', Upgrade: 'x', 'UI Responsive': 'x', Pendo: 'x' } }), { hasUi: true })
    expect(md).toMatch(/^- Pendo$/m)
    expect(checkOutline(md, { hasUi: true }).ok).toBe(true)
  })
})

describe('outline gate rules', () => {
  it('refuses a non-canonical, duplicate or out-of-order layer', () => {
    expect(codes(build(cleanProposal({ subcategories: [...cleanProposal().subcategories, { layer: 'Widgets', title: 'w', intent: 'i' }] })))).toContain('unknown_layer')
    const md = build()
    expect(codes(`${md.replace('## Shared setups', '- Core Functional Flows\n    - again\n\n## Shared setups')}`)).toEqual(expect.arrayContaining(['duplicate_layer']))
    expect(codes(md.replace('- EndToEnd\n', '- Security\n    - Not applicable: x\n- EndToEnd\n').replace(/- Security\n    - Not applicable: no evidence touches this layer\n(?=- i18n)/, ''))).toContain('out_of_order_layer')
  })
  it('refuses an empty required layer with no reason', () => {
    const reasons = { ...cleanProposal().empty_layer_reasons }
    delete reasons.Security
    expect(codes(build(cleanProposal({ empty_layer_reasons: reasons })))).toContain('empty_layer_without_reason')
  })
  it('refuses an item assigned to no subcategory or to two', () => {
    const subs = cleanProposal().subcategories
    expect(codes(build(cleanProposal({ subcategories: subs.map((s) => ({ ...s, evidence: s.evidence.filter((id) => id !== 'RISK-1') })) })))).toContain('unassigned_evidence_item')
    expect(codes(build(cleanProposal({ subcategories: subs.map((s) => (s.layer === 'EndToEnd' ? { ...s, evidence: ['RISK-1'] } : s)) })))).toContain('evidence_assigned_twice')
  })
  it('matches operator-check ids case-insensitively (op-1 in the outline is OP-1)', () => {
    const subs = cleanProposal().subcategories.map((s) => (s.layer === 'X-Func' ? { ...s, evidence: [...s.evidence, 'op-1'] } : s))
    const md = buildOutlineMarkdown({ featureId: 'F-1', evidence: [...EVIDENCE, OPERATOR_CHECK], proposal: cleanProposal({ subcategories: subs }) })
    expect(md).toMatch(/op-1/)
    expect(checkOutline(md).problems).toEqual([])
    const outside = cleanProposal().subcategories.map((s) => (s.layer === 'Core Functional Flows' ? { ...s, evidence: [...s.evidence, 'Op-1'] } : s))
    const bad = buildOutlineMarkdown({ featureId: 'F-1', evidence: [...EVIDENCE, { ...OPERATOR_CHECK, id: 'op-1' }], proposal: cleanProposal({ subcategories: outside }) })
    expect(codes(bad)).toContain('operator_check_outside_xfunc')
    expect(codes(bad)).not.toContain('unknown_evidence_item')
  })
  it('refuses an operator check outside X-Func', () => {
    const subs = cleanProposal().subcategories.map((s) => (s.layer === 'X-Func' ? { ...s, evidence: [] } : s.layer === 'Core Functional Flows' ? { ...s, evidence: [...s.evidence, 'OP-1'] } : s))
    const md = buildOutlineMarkdown({ featureId: 'F-1', evidence: [...EVIDENCE, OPERATOR_CHECK], proposal: cleanProposal({ subcategories: subs }) })
    expect(codes(md)).toContain('operator_check_outside_xfunc')
  })
  it('refuses a low-confidence subcategory', () => {
    const subs = cleanProposal().subcategories.map((s) => (s.layer === 'EndToEnd' ? { ...s, confidence: 'low' } : s))
    expect(codes(build(cleanProposal({ subcategories: subs })))).toContain('low_confidence_subcategory')
  })
  it('renders an operator-ask halt naming the path and each problem', () => {
    const text = renderOutlineHalt({ outlinePath: '/r/plan_outline.md', problems: [{ code: 'unknown_layer', message: 'Top layer "W" is not an allowed layer.' }] })
    expect(text).toContain('OUTLINE: /r/plan_outline.md')
    expect(text).toContain('unknown_layer: Top layer "W"')
    expect(isOperatorAskHalt(text)).toBe(true)
  })
})
