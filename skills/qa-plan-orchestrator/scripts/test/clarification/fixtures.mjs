export const COMPOSE = Object.freeze({ kind: 'platform', token: 'Overlay-Canvas', mode: 'compose' })
export const CONSUME = Object.freeze({ kind: 'platform', token: 'Overlay-Canvas', mode: 'consume' })
export const REFERENT = Object.freeze({ kind: 'field', locator: 'clock.label', label: 'Clock label' })

export const HASH = Object.freeze({
  jira: '11'.repeat(32),
  confluence: '22'.repeat(32),
  observation: '33'.repeat(32),
  implementation: '44'.repeat(32),
  trigger: '55'.repeat(32),
})

export function overlaySpine(modes = ['compose'], dispositions = {}) {
  return {
    platform_matrix: [{ token: 'Overlay-Canvas', modes: [...modes] }],
    'not-applicable': [...(dispositions['not-applicable'] || [])],
    'out-of-scope': [...(dispositions['out-of-scope'] || [])],
    deferred: [...(dispositions.deferred || [])],
  }
}

export function evidenceRef({ source_kind = 'jira', locator = 'WIDGET-1', quote, sha256, role = 'closing_candidate' }) {
  return { source_kind, locator, quote, sha256, role }
}

export function proposal(overrides = {}) {
  return {
    kind: 'requirement_gap',
    claim_statement: 'The clock label appears when the widget opens.',
    question_text: 'What is the expected transition of the clock label?',
    implicated_property: 'expected_transition',
    coverage_coordinates: [{ ...COMPOSE }],
    evidence_refs: [
      evidenceRef({ quote: 'Clock label appears', sha256: HASH.jira }),
    ],
    proposed_closing_values: [{ closing_value: { relation: 'appear' }, evidence_index: 0 }],
    trigger_ref_hashes: [HASH.trigger],
    affected_property: 'clock_label',
    implication_citation: false,
    spine_row_status: 'confirmed',
    provisional_executable: false,
    recommended_choice_id: null,
    recommendation_rationale: null,
    summary_text: null,
    ...overrides,
  }
}

export function closedCoreProposals() {
  const coords = [{ ...COMPOSE }]
  const refs = [evidenceRef({ quote: 'intended requirement', sha256: HASH.jira })]
  const shared = {
    kind: 'requirement_gap',
    coverage_coordinates: coords,
    evidence_refs: refs,
    trigger_ref_hashes: [HASH.trigger],
    affected_property: 'clock_label',
    implication_citation: false,
    spine_row_status: 'confirmed',
    provisional_executable: false,
  }
  return [
    proposal({
      ...shared,
      implicated_property: 'applicability',
      claim_statement: 'The claim applies on Overlay-Canvas compose.',
      question_text: 'Is Overlay-Canvas compose in scope?',
      proposed_closing_values: [{ closing_value: { decision: 'in_scope' }, evidence_index: 0 }],
    }),
    proposal({
      ...shared,
      implicated_property: 'precondition',
      claim_statement: 'The widget is already open.',
      question_text: 'What is the precondition?',
      proposed_closing_values: [{
        closing_value: { statement: 'Widget is open', referents: [{ ...REFERENT }] },
        evidence_index: 0,
      }],
    }),
    proposal({
      ...shared,
      implicated_property: 'trigger_action',
      claim_statement: 'Opening the widget is the trigger.',
      question_text: 'What is the trigger action?',
      proposed_closing_values: [{ closing_value: { statement: 'Open the widget' }, evidence_index: 0 }],
    }),
    proposal({
      ...shared,
      implicated_property: 'affected_property',
      claim_statement: 'The clock label is the affected property.',
      question_text: 'What property is affected?',
      proposed_closing_values: [{
        closing_value: { name: 'clock_label', label: 'Clock label' },
        evidence_index: 0,
      }],
    }),
    proposal({
      ...shared,
      implicated_property: 'expected_transition',
      proposed_closing_values: [{ closing_value: { relation: 'appear' }, evidence_index: 0 }],
    }),
    proposal({
      ...shared,
      implicated_property: 'observable_oracle',
      claim_statement: 'The clock label is the unique referent.',
      question_text: 'What is the observable referent?',
      proposed_closing_values: [{ closing_value: { referent: { ...REFERENT } }, evidence_index: 0 }],
    }),
  ]
}
