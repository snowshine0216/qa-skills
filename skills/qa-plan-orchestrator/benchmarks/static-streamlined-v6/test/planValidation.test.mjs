import { describe, expect, it } from 'vitest'
import { validateFinalPlan } from '../lib/planValidation.mjs'

const layers = ['EndToEnd', 'Core Functional Flows', 'Error Handling / Recovery', 'Regression / Known Risks', 'Compatibility', 'Security', 'i18n', 'Accessibility', 'Performance / Resilience', 'Out of Scope / Assumptions']
const families = ['jira', 'confluence', 'github', 'figma', 'wiki', 'xf']
const familyLabel = (family) => family === 'github' ? 'GitHub/PR' : family
const validPlan = () => [
  'Feature QA Plan (BCIN-8194)', '<!-- template_sha256: template-1 -->',
  '## Pre-Requisites', '> No additional fixtures required.', '## Coverage Draft',
  ...layers.flatMap((layer, index) => [`- ${layer}`, `    * <P${index === 0 ? 0 : 1}> [S-${String(index + 1).padStart(3, '0')}] ${layer} scenario`]),
  '## Source Traceability Audit',
  '| source_family | disposition | source_artifacts | ledger_or_scenario_refs | reason |',
  '|---|---|---|---|---|', ...families.map((family) => `| ${familyLabel(family)} | applied | sources/${family}.md | S-001 | evidence |`),
  '## Journey Synthesis Table',
  '| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |',
  '|---|---|---|---|---|---|',
  '| Save | EndToEnd scenario → Core Functional Flows scenario | — | — | jira | N/A |', '',
].join('\n')

describe('final plan deterministic validation', () => {
  const existingPaths = new Set(families.map((family) => `sources/${family}.md`))

  it('accepts exact canonical layers, source rows, priority IDs, and journey nodes', () => {
    const result = validateFinalPlan(validPlan(), { templateSha256: 'template-1', existingPaths })
    expect(result.violations).toEqual([])
    expect(result).toMatchObject({ populated_canonical_layers: 10, valid_source_families: 6, scenario_count: 10, p0_count: 1, journey_ok: true })
    expect(result.journey_scenario_ids).toEqual(['S-001', 'S-002'])
  })

  it('awards applied source rows only when their binding resolves to a ledger coordinate or scenario ID', () => {
    const invalid = validPlan().replaceAll('| S-001 | evidence |', '| DOES-NOT-EXIST | evidence |')
    const result = validateFinalPlan(invalid, { templateSha256: 'template-1', existingPaths, ledgerBindingIds: new Set(['coord-1']) })
    expect(result.valid_source_families).toBe(0)
    expect(result.violations).toContain('invalid source traceability disposition: jira')
  })

  it.each([
    ['duplicate canonical layer', (text) => `${text}\n- EndToEnd\n    * <P1> [S-999] Duplicate`, 'canonical layer must occur exactly once: EndToEnd'],
    ['missing source binding', (text) => text.replace('| xf | applied | sources/xf.md | S-001 | evidence |', '| xf | missing | nowhere | | |'), 'invalid source traceability disposition: xf'],
    ['unknown journey title', (text) => text.replace('EndToEnd scenario →', 'Unknown scenario →'), 'unknown journey node: Unknown scenario'],
    ['ASCII journey arrow', (text) => text.replace(' → ', ' -> '), 'ASCII journey arrow is forbidden'],
    ['missing stable ID', (text) => text.replace('[S-001] ', ''), 'every final scenario requires a stable scenario ID'],
  ])('rejects %s', (_name, mutate, violation) => {
    expect(validateFinalPlan(mutate(validPlan()), { templateSha256: 'template-1', existingPaths }).violations).toContain(violation)
  })
})
