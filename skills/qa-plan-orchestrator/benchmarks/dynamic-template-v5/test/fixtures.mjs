export const lensIds = [
  'analytics-privacy', 'bounded-recovery', 'legacy-route-configuration',
  'locale-accessibility-resilience', 'personalization-state-contracts',
  'provider-consumer-atomicity', 'release-governance', 'rollout-rollback',
  'test-effectiveness',
]

export const coverageBrief = {
  schema_version: '1.0.0',
  feature_id: 'BCIN-8194',
  source_families: ['jira', 'confluence', 'github', 'figma', 'wiki', 'xf']
    .map((id) => ({ id, disposition: 'used', source_refs: [`${id}:artifact`] })),
  risks: [{ id: 'RISK-001', priority: 'P0', statement: 'Delivery integrity risk.', source_refs: ['jira:AC2'], surfaces: ['Library'], lens_ids: ['bounded-recovery'] }],
  lens_dispositions: lensIds.map((lens_id) => ({ lens_id, status: 'covered', reason: 'Evidence-backed.', source_refs: ['jira:AC2'] })),
}

const layers = [
  'EndToEnd', 'Core Functional Flows', 'Error Handling / Recovery', 'Regression / Known Risks',
  'Compatibility', 'Security', 'i18n', 'Accessibility', 'Performance / Resilience',
  'Out of Scope / Assumptions', 'Platform', 'Upgrade', 'UI Responsive', 'Pendo',
]

const layerScenarioSteps = (layer) => layer === 'Out of Scope / Assumptions'
  ? ['            - Not an executable scenario: this coverage layer is deferred.']
  : [
    '            - Open the saved Library report and select Snapshot delivery.',
    '                - The subscription editor displays Snapshot as the selected delivery type.',
  ]

export const validPlan = (templateSha) => [
  'Feature QA Plan (BCIN-8194)',
  `<!-- template_sha256: ${templateSha} -->`,
  '## Pre-Requisites',
  '> No additional fixtures required — existing objects are sufficient.',
  '## Coverage Draft',
  ...layers.flatMap((layer, index) => [
    `- ${layer}`,
    '    - Coverage disposition',
    `        * <P2> ${index === 0 ? 'Snapshot happy path' : `${layer} disposition`}`,
    ...layerScenarioSteps(layer),
    `            <!-- RISK-001; lens:${lensIds[index % lensIds.length]}; source:jira:AC2 -->`,
  ]),
  '## Coverage Lens Dispositions',
  '| lens_id | status | scenario_or_exclusion | reason | source_refs |',
  '|---|---|---|---|---|',
  ...lensIds.map((id) => `| ${id} | covered | ${id} disposition | evidence-backed | jira:AC2 |`),
  '## Source Traceability Audit',
  '| source_family | disposition | scenario_or_exclusion_refs |',
  '|---|---|---|',
  ...['jira', 'confluence', 'github', 'figma', 'wiki', 'xf'].map((id) => `| ${id} | used | Snapshot happy path |`),
  '## Journey Synthesis Table',
  '| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |',
  '|---|---|---|---|---|---|',
  '| Snapshot delivery | Snapshot happy path | — | — | jira:AC2 | source-backed N/A |',
].join('\n')
