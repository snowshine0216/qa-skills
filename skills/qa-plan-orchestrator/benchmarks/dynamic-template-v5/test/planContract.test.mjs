import { describe, expect, it } from 'vitest'

const families = ['jira', 'confluence', 'github', 'figma', 'wiki', 'xf']
const lenses = [
  'analytics-privacy', 'bounded-recovery', 'legacy-route-configuration',
  'locale-accessibility-resilience', 'personalization-state-contracts',
  'provider-consumer-atomicity', 'release-governance', 'rollout-rollback',
  'test-effectiveness',
]
const layers = [
  'EndToEnd', 'Core Functional Flows', 'Error Handling / Recovery',
  'Regression / Known Risks', 'Compatibility', 'Security', 'i18n',
  'Accessibility', 'Performance / Resilience', 'Out of Scope / Assumptions',
  'Platform', 'Upgrade', 'UI Responsive', 'Pendo',
]

const brief = {
  risks: [{ id: 'RISK-001' }],
  lens_dispositions: lenses.map((lens_id) => ({ lens_id, status: 'covered' })),
}

const validPlan = () => [
  'Feature QA Plan (BCIN-8194)',
  '<!-- template_sha256: template-sha-123 -->',
  '## Pre-Requisites',
  '> No additional fixtures required — the feature exercises existing project objects.',
  '## Coverage Draft',
  ...layers.flatMap((layer, index) => [
    `- ${layer}`,
    '    - Coverage disposition',
    `        * <P${index === 0 ? 0 : 2}> ${index === 0 ? 'Snapshot happy path' : `${layer} disposition`}`,
    '            - Perform the evidence-backed check',
    '                - The observable result matches the cited contract',
    `            <!-- RISK-001; lens:${lenses[index % lenses.length]}; source:jira:AC2 -->`,
  ]),
  '## Coverage Lens Dispositions',
  '| lens_id | status | scenario_or_exclusion | reason | source_refs |',
  '|---|---|---|---|---|',
  ...lenses.map((id) => `| ${id} | covered | ${id} disposition | evidence-backed | jira:AC2 |`),
  '## Source Traceability Audit',
  '| source_family | disposition | scenario_or_exclusion_refs |',
  '|---|---|---|',
  ...families.map((id) => `| ${id} | used | Snapshot happy path |`),
  '## Journey Synthesis Table',
  '| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |',
  '|---|---|---|---|---|---|',
  '| Snapshot delivery | Snapshot happy path | — | — | jira:AC2 | non-applicable interruption and recovery — atomic save |',
  '',
].join('\n')

const loadSubject = async () => import('../lib/planContract.mjs').catch(() => ({
  validateDynamicPlan: () => ({ blocking_gaps: ['module missing'], deterministic_quality: 0 }),
}))

describe('validateDynamicPlan', () => {
  it('accepts a complete plan bound to its brief and template', async () => {
    const { validateDynamicPlan } = await loadSubject()
    const result = validateDynamicPlan(validPlan(), { brief, requiredFamilies: families, templateSha256: 'template-sha-123' })

    expect(result).toEqual({ blocking_gaps: [], deterministic_quality: 1, retained_risk_ids: ['RISK-001'] })
  })

  it('accepts Feature QA Plan (BCVE-6124) when featureId is that case', async () => {
    const { validateDynamicPlan } = await loadSubject()
    const plan = validPlan().replace('Feature QA Plan (BCIN-8194)', 'Feature QA Plan (BCVE-6124)')
    const result = validateDynamicPlan(plan, {
      brief, requiredFamilies: families, templateSha256: 'template-sha-123', featureId: 'BCVE-6124',
    })

    expect(result.blocking_gaps).toEqual([])
    expect(validateDynamicPlan(validPlan(), {
      brief, requiredFamilies: families, templateSha256: 'template-sha-123', featureId: 'BCVE-6124',
    }).blocking_gaps).toContain('missing BCVE-6124 plan title')
  })

  it.each([
    ['feature title', (plan) => plan.replace('Feature QA Plan (BCIN-8194)', 'Feature QA Plan'), 'missing BCIN-8194 plan title'],
    ['Pre-Requisites', (plan) => plan.replace('## Pre-Requisites', '## Setup'), 'missing ## Pre-Requisites'],
    ['priority scenarios', (plan) => plan.replaceAll(/<P[0-3]>/g, 'priority'), 'no prioritized scenarios'],
    ['template digest', (plan) => plan.replace('template-sha-123', 'wrong-sha'), 'missing template digest: template-sha-123'],
    ['canonical layer', (plan) => plan.replace('- Compatibility', '- Compatibility omitted'), 'missing canonical layer: Compatibility'],
    ['standard layer', (plan) => plan.replace('- Pendo', '- Analytics'), 'missing canonical layer: Pendo'],
    ['source family', (plan) => plan.replace('| xf | used |', '| reservoir | used |'), 'missing source traceability: xf'],
    ['risk id', (plan) => plan.replaceAll('RISK-001', 'RISK-999'), 'missing analysis risk: RISK-001'],
    ['lens id', (plan) => plan.replaceAll('analytics-privacy', 'analytics'), 'missing lens disposition: analytics-privacy'],
    ['journey table', (plan) => plan.replace('## Journey Synthesis Table', '## Journeys'), 'missing ## Journey Synthesis Table'],
    ['verbatim journey segment', (plan) => plan.replace('| Snapshot delivery | Snapshot happy path |', '| Snapshot delivery | Open and save Snapshot |'), 'unknown journey segment: Open and save Snapshot'],
    ['Unicode journey arrow', (plan) => `${plan}\nSnapshot happy path -> Compatibility disposition`, 'ASCII journey arrow is forbidden'],
    ['template placeholder', (plan) => `${plan}\n<Object-Type-A>`, 'unresolved template placeholder'],
  ])('catches removing the %s contract', async (_name, mutate, expected) => {
    const { validateDynamicPlan } = await loadSubject()
    const result = validateDynamicPlan(mutate(validPlan()), { brief, requiredFamilies: families, templateSha256: 'template-sha-123' })

    expect(result.blocking_gaps).toContain(expected)
  })
})
