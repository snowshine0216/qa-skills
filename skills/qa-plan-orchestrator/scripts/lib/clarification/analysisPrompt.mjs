import { join } from 'node:path'

const PROPOSAL_FIELDS = [
  'kind',
  'claim_statement',
  'question_text',
  'implicated_property',
  'coverage_coordinates',
  'evidence_refs',
  'proposed_closing_values',
  'trigger_ref_hashes',
  'affected_property',
  'implication_citation',
  'spine_row_status',
  'provisional_executable',
  'recommended_choice_id',
  'recommendation_rationale',
  'summary_text',
]

const TICKET_03_RULES = [
  'Ticket-03 rules:',
  '- observation never closes a claim; it may inform a question but is never a closing source.',
  '- Presence-only expected text without appear, remain-visible, hide, or remain-absent is an expected_transition gap.',
  '- In-menu spine coordinates that are neither evidenced nor excluded are applicability gaps.',
  '- Extra properties without an implication citation are dropped.',
  '- For every in-scope claim, emit the four executable-core properties (trigger_action, affected_property, expected_transition, observable_oracle) or an applicability not_applicable. Extra properties are not required.',
  '- documentation_weakness, exploratory_unknown, and execution_feasibility are not asked.',
]

function formatLegacy(legacyReference) {
  if (legacyReference == null || legacyReference === '') return 'unset'
  if (typeof legacyReference === 'string') return legacyReference
  return JSON.stringify(legacyReference)
}

function evidenceLines(featureId, runDir) {
  const contextDir = join(runDir, 'context')
  return [
    'Evidence files (read what exists):',
    `- ${join(contextDir, `jira_issue_${featureId}.md`)}`,
    `- ${join(contextDir, `confluence_design_${featureId}.md`)}`,
    `- ${join(contextDir, `github_traceability_${featureId}.md`)}`,
    `- ${join(contextDir, `figma_metadata_${featureId}.md`)}`,
    `- ${join(runDir, 'coverage_spine.json')}`,
  ]
}

export function buildClarificationAnalysisPrompt({
  featureId,
  runDir,
  featureType = null,
  legacyReference = null,
} = {}) {
  return [
    `Propose candidate clarification claims for ${featureId} as a JSON array.`,
    '',
    `Feature type: ${featureType ?? 'unset'}`,
    `Legacy reference: ${formatLegacy(legacyReference)}`,
    '',
    ...evidenceLines(featureId, runDir),
    '',
    ...TICKET_03_RULES,
    '',
    `Each proposal object uses these fields: ${PROPOSAL_FIELDS.join(', ')}.`,
    'Write only the JSON array to output_file. No commentary, no fences.',
  ].join('\n')
}
