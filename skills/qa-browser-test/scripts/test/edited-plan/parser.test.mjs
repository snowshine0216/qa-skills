import { describe, expect, it } from 'vitest'
import { parseEditedPlanShard } from '../../lib/edited-plan/parser.mjs'

const SHARD = `
\`\`\`markdown
### scenario-fenced — ignored
\`\`\`

### scenario-01--Library-Report--authoring — runnable
**Setup:**
1. [ ] Open the report.
**Checks:**
- [ ] The report opens.
**Notes:**
Keep it.

<!-- unit: scenario-02--Library-Report--authoring -->
### scenario-02--Library-Report--authoring — excluded
**Setup:**
1. [ ] Do not execute this unit.
**Checks:**
- [ ] This obsolete check is ignored.
**Notes:**
OPERATOR EXCLUDED.

### scenario-08--Library-Report--authoring — old surface
**Setup:**
1. [ ] Open Workstation.
**Checks:**
- [ ] It opens.
**Notes:**
Deprecated surface; leave for manual work.
`

describe('parseEditedPlanShard', () => {
  it('parses anchor-free and optional-anchor H3 units while ignoring fenced headings', () => {
    const parsed = parseEditedPlanShard(SHARD)
    expect(parsed.units.map((unit) => unit.id)).toEqual([
      'scenario-01--Library-Report--authoring',
      'scenario-02--Library-Report--authoring',
      'scenario-08--Library-Report--authoring',
    ])
    expect(parsed.units[0].checks).toEqual(['The report opens.'])
    expect(parsed.units[1].anchorId).toBe('scenario-02--Library-Report--authoring')
  })

  it('classifies only explicit operator exclusions and direct do-not-execute commands', () => {
    const parsed = parseEditedPlanShard(SHARD)
    expect(parsed.units[0].excluded).toBe(false)
    expect(parsed.units[1].exclusionReason).toMatch(/operator excluded|do not execute/i)
    expect(parsed.units[2].excluded).toBe(false)
  })

  it('rejects scenario ids that are not safe single filesystem components', () => {
    expect(() => parseEditedPlanShard('### ../../escape — unsafe\n**Checks:**\n- [ ] no\n'))
      .toThrow(/UNIT_ID_INVALID/)
  })

  it('uses the H3 id when an optional anchor is stale', () => {
    const parsed = parseEditedPlanShard('<!-- unit: old-id -->\n### scenario-new — current\n**Checks:**\n- [ ] current\n')
    expect(parsed.units[0]).toMatchObject({ id: 'scenario-new', anchorId: 'old-id' })
  })

  it('does not exclude runnable checks because stale Notes mention a deprecated surface', () => {
    const parsed = parseEditedPlanShard('### scenario-live — current\n**Setup:**\n1. [ ] Open Library.\n**Checks:**\n- [ ] The grid is visible.\n**Notes:** Deprecated surface history; this concrete Library flow is current.\n')
    expect(parsed.units[0].excluded).toBe(false)
  })

  it('parses numbered and plain-bullet authored checks', () => {
    const parsed = parseEditedPlanShard('### scenario-lists — lists\n**Checks:**\n1. First result is visible.\n2. [ ] Second result is visible.\n- Third result is visible.\n')
    expect(parsed.units[0].checks).toEqual([
      'First result is visible.', 'Second result is visible.', 'Third result is visible.',
    ])
  })
})
