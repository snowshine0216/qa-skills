const DATASETS = Object.freeze({
  phase0: 'knowledge/inventory/artifacts.json',
  phase45: 'knowledge/cross-functional/',
})

const neutralDefinition = suite => ({
  case_id: '', query: '', evidence_fixture: '', required_behavior: '', required_negatives: '', primary_assertion: '',
  as_of: '', source_snapshot_id: '', knowledge_snapshot_id: '', limit: 0, positives: [], negatives: [],
  gates: { recall: 1, precision: 1, ndcg: 1 }, fixtures: [], expected_empty: false,
  ...(suite === 'phase0'
    ? { required_facets: {}, assert_selected_facets: {}, excluded_keys: [] }
    : { min_overlap: 1, expected_projection_errors: 0 }),
})

export const createEvaluationDraftState = (item, suite = item?.suite ?? item?.target_suite ?? 'phase0') => {
  const definition = item?.definition ?? neutralDefinition(suite)
  return {
    case_id: item?.case_id ?? '', suite, query: item?.query ?? definition.query ?? '', dataset: DATASETS[suite],
    expected_result: item?.expected_result ?? definition.required_behavior ?? '',
    required_positives: (item?.required_positives ?? definition.positives ?? []).join(', '),
    hard_negatives: (item?.hard_negatives ?? definition.negatives ?? []).join(', '),
    gates: JSON.stringify(item?.gates ?? definition.gates, null, 2),
    advanced: JSON.stringify(definition, null, 2), definition,
    ...(item?.definition_digest ? { base_case_id: item.case_id, base_case_digest: item.definition_digest } : {}),
  }
}

export const createEvaluationSuccessorState = saved => ({
  ...createEvaluationDraftState({
    ...saved, query: undefined, expected_result: undefined, required_positives: undefined,
    hard_negatives: undefined, gates: undefined, definition_digest: undefined,
  }, saved.target_suite),
  kind: saved.kind, supersedes_draft_id: saved.draft_id,
  ...(saved.kind === 'edit' ? { base_case_id: saved.base_case_id, base_case_digest: saved.base_case_digest } : {}),
})

export const parseEvaluationObject = value => {
  try {
    const result = JSON.parse(value)
    return result && typeof result === 'object' && !Array.isArray(result) ? result : null
  } catch { return null }
}

const nonEmpty = value => typeof value === 'string' && value.trim().length > 0
const completeFixture = value => value && ['artifact_id', 'label', 'search_text'].every(key => nonEmpty(value[key]))
export const missingEvaluationRequired = (draft, advanced) => [
  'case_id', 'query', 'expected_result', 'hard_negatives', ...(advanced?.expected_empty === true ? [] : ['required_positives']),
].find(key => !nonEmpty(draft[key]))

export const canSaveEvaluationDraft = draft => {
  const gates = parseEvaluationObject(draft.gates)
  const advanced = parseEvaluationObject(draft.advanced)
  return Boolean(gates && advanced && !missingEvaluationRequired(draft, advanced)
    && ['recall', 'precision', 'ndcg'].every(key => Number.isFinite(gates[key]))
    && ['evidence_fixture', 'required_negatives', 'primary_assertion', 'as_of', 'source_snapshot_id', 'knowledge_snapshot_id'].every(key => nonEmpty(advanced[key]))
    && Number.isInteger(advanced.limit) && advanced.limit > 0
    && Array.isArray(advanced.fixtures) && advanced.fixtures.length > 0 && advanced.fixtures.every(completeFixture))
}

const splitList = value => value.split(',').map(item => item.trim()).filter(Boolean)
const completeDefinition = (draft, gates, advanced) => ({
  ...advanced, case_id: draft.case_id, query: draft.query, required_behavior: draft.expected_result,
  positives: splitList(draft.required_positives), negatives: splitList(draft.hard_negatives), gates,
})
const supersession = draft => draft.supersedes_draft_id ? { supersedes_draft_id: draft.supersedes_draft_id } : {}

export const evaluationDraftRequest = (modal, gates, advanced) => (
  modal.draft.kind === 'edit' || (!modal.draft.kind && modal.editing)
    ? { kind: 'edit', base_case_id: modal.draft.base_case_id, expected_base_digest: modal.draft.base_case_digest, ...supersession(modal.draft), definition: completeDefinition(modal.draft, gates, advanced), actor: 'local-operator' }
    : { kind: 'new', target_suite: modal.draft.suite, ...supersession(modal.draft), definition: completeDefinition(modal.draft, gates, advanced), actor: 'local-operator' }
)

export const evaluationDraftDossier = draft => ({
  case_id: draft.case_id, suite: draft.target_suite, definition_digest: draft.definition_digest,
  query: draft.definition.query, expected_result: draft.definition.required_behavior, dataset: DATASETS[draft.target_suite],
  cutoff: draft.definition.limit, gates: draft.definition.gates, snapshots: {}, governed: false,
  required_positive_references: [], hard_negative_references: [], json_reference: null,
})
