import { createHash } from 'node:crypto'

const SHA = /^[0-9a-f]{64}$/
export const CURRENT_QPO_EXACT_CHECK_NAMES = Object.freeze([
  'feature_identity', 'input_digests', 'cutoff_isolation', 'jira_search_coverage', 'github_dispositions',
  'plan_grammar', 'golden_obligation_accounting', 'defect_key_partition', 'exact_coordinates',
  'foreign_feature_contamination', 'design_provenance', 'phase_completeness', 'model_receipts',
])
export const REDUCED_GENERATOR_EXACT_CHECK_NAMES = Object.freeze([
  'feature_identity', 'input_digests', 'cutoff_isolation', 'jira_search_coverage', 'github_dispositions',
  'plan_grammar', 'golden_obligation_accounting', 'defect_key_partition', 'exact_coordinates',
  'foreign_feature_contamination', 'design_provenance', 'generator_completeness', 'generator_receipts',
])
const names = CURRENT_QPO_EXACT_CHECK_NAMES
const freeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const immutable = value => freeze(structuredClone(value))
const safe = value => typeof value === 'string' && value.length > 0 && !/[\\/]/.test(value) && value !== '.' && value !== '..'
const identityValid = value => safe(value?.campaign) && safe(value?.case_id) && safe(value?.lane) && Number.isInteger(value?.trial) && value.trial > 0 && Number.isInteger(value?.attempt) && value.attempt > 0
const same = (left, right) => identityValid(left) && identityValid(right) && ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left[key] === right[key])
const coordinate = value => typeof value?.path === 'string' && value.path.startsWith('/') && SHA.test(value?.digest ?? '')
const scenarioCoordinate = value => coordinate(value) && Number.isInteger(value.line) && value.line > 0 && Number.isInteger(value.ordinal) && value.ordinal > 0
const generatedCoordinate = value => scenarioCoordinate(value) && typeof value.title === 'string' && value.title.trim() !== ''
const allCoordinates = value => Array.isArray(value) && value.length > 0 && value.every(coordinate)
const missing = name => ({ path: `/missing-evidence/${name}.json`, digest: createHash('sha256').update(`missing-evidence:${name}`).digest('hex'), missing: true })
const evidence = (name, rows) => allCoordinates(rows) ? rows : [missing(name)]
const keys = value => Array.isArray(value) && value.length > 0 && value.every(key => typeof key === 'string') && new Set(value).size === value.length
const sameSet = (left, right) => keys(left) && keys(right) && left.length === right.length && left.every(value => right.includes(value))
const jiraKey = value => String(value ?? '').trim().toUpperCase()
const githubComplete = value => value?.complete === true && sameSet(value.expected_keys, value.searched_keys)
  && Array.isArray(value.dispositions) && new Set(value.dispositions.map(row => jiraKey(row?.key))).size === value.dispositions.length
  && value.dispositions.length === value.searched_keys.length && value.dispositions.every(row => value.searched_keys.map(jiraKey).includes(jiraKey(row?.key)) && row.terminal === true && ['included', 'excluded_defect', 'excluded_mixed_defect', 'excluded_unmerged', 'open_non_citable'].includes(row.disposition) && (row.disposition !== 'included' || row.fetch_status === 'complete' || (row.fetchStatus?.metadataDigest && row.fetchStatus?.diffDigest)))
const check = (name, ok, rows) => ({ name, status: ok && allCoordinates(rows) ? 'valid' : 'invalid', evidence_coordinates: evidence(name, rows) })
const digestMatch = value => { const expected = value?.expected; const actual = value?.actual; const fields = Object.keys(expected ?? {}); return fields.length > 0 && fields.length === Object.keys(actual ?? {}).length && fields.every(key => SHA.test(expected[key] ?? '') && expected[key] === actual[key]) }
const nullableScenarioCoordinate = value => value === null || scenarioCoordinate(value)
const sorted = rows => rows.every((row, index) => index === 0 || `${rows[index - 1].kind}:${rows[index - 1].id}`.localeCompare(`${row.kind}:${row.id}`) < 0)
const sortedCoordinates = rows => rows.every((row, index) => index === 0 || rows[index - 1].line < row.line || (rows[index - 1].line === row.line && rows[index - 1].ordinal < row.ordinal))
const answerRow = row => ['golden', 'defect'].includes(row.kind) && typeof row.priority === 'string' && scenarioCoordinate(row.answer_coordinate)
  && Array.isArray(row.support_coordinates) && row.support_coordinates.every(scenarioCoordinate) && sortedCoordinates(row.support_coordinates) && new Set(row.support_coordinates.map(value => `${value.path}:${value.digest}:${value.line}:${value.ordinal}`)).size === row.support_coordinates.length && Array.isArray(row.judges) && JSON.stringify(row.judges) === JSON.stringify([row.kind === 'golden' ? 'generated-vs-golden' : 'generated-vs-defects'])
  && (row.kind !== 'defect' || row.post_cutoff === true)
  && ((row.status === 'covered' && generatedCoordinate(row.generated_coordinate) && row.support_coordinates.length > 0 && JSON.stringify(row.generated_coordinate) === JSON.stringify(row.support_coordinates[0])) || (row.status === 'missing' && row.generated_coordinate === null && row.support_coordinates.length === 0))
const generatedRow = row => {
  const refs = row.support_refs
  return /^generated:\d{4}$/.test(row.id) && Number(row.id.slice(-4)) === row.generated_coordinate?.ordinal && typeof row.priority === 'string' && typeof row.unsupported === 'boolean' && generatedCoordinate(row.generated_coordinate) && nullableScenarioCoordinate(row.answer_coordinate)
    && Array.isArray(row.judges) && row.judges.length === 0 && Array.isArray(row.support_coordinates) && row.support_coordinates.every(scenarioCoordinate) && Array.isArray(refs) && refs.every(ref => ['golden', 'defect'].includes(ref?.kind) && typeof ref?.id === 'string' && scenarioCoordinate(ref.answer_coordinate)) && sorted(refs)
    && new Set(refs.map(ref => `${ref.kind}:${ref.id}`)).size === refs.length && JSON.stringify(row.support_coordinates) === JSON.stringify(refs.map(ref => ref.answer_coordinate))
    && ((row.status === 'covered' && !row.unsupported && refs.length > 0 && coordinate(row.answer_coordinate) && JSON.stringify(row.answer_coordinate) === JSON.stringify(refs[0].answer_coordinate)) || (row.status === 'missing' && row.unsupported && refs.length === 0 && row.answer_coordinate === null))
}
const coverage = rows => {
  if (!Array.isArray(rows) || rows.length === 0 || new Set(rows.map(row => `${row?.kind}:${row?.id}`)).size !== rows.length || !rows.every(row => typeof row?.id === 'string' && ['covered', 'missing'].includes(row.status) && (row.kind === 'generated' ? generatedRow(row) : answerRow(row)))) return false
  const answers = rows.filter(row => row.kind !== 'generated'); const generated = rows.filter(row => row.kind === 'generated'); const answerByRef = new Map(answers.map(row => [`${row.kind}:${row.id}`, row]))
  const generatedSupports = generated.every(row => row.support_refs.every(ref => {
    const answer = answerByRef.get(`${ref.kind}:${ref.id}`)
    return answer && JSON.stringify(answer.answer_coordinate) === JSON.stringify(ref.answer_coordinate) && answer.support_coordinates.some(value => JSON.stringify(value) === JSON.stringify(row.generated_coordinate))
  }))
  const answerSupports = answers.every(answer => answer.support_coordinates.every(support => generated.some(row => JSON.stringify(row.generated_coordinate) === JSON.stringify(support) && row.support_refs.some(ref => ref.kind === answer.kind && ref.id === answer.id && JSON.stringify(ref.answer_coordinate) === JSON.stringify(answer.answer_coordinate)))))
  return generatedSupports && answerSupports
}
const coverageCoordinates = rows => (rows ?? []).flatMap(row => [row.generated_coordinate, row.answer_coordinate, ...(row.support_coordinates ?? [])]).filter(coordinate)
const derivedSources = (sources, identity, { reduced } = {}) => {
  const lock = sources?.input_lock
  const binding = sources?.binding
  if (reduced) return same(lock?.identity, identity) && same(binding?.identity, identity) && coordinate(lock) && coordinate(binding)
  const identities = [lock?.identity, binding?.identity, binding?.task_identity, binding?.run_identity, binding?.trace_identity, binding?.plan_identity, binding?.receipt_identity]
  return identities.every(value => same(value, identity)) && coordinate(lock) && coordinate(binding)
    && binding?.child_receipt_validation?.ok === true && Array.isArray(binding.child_receipt_validation.failures) && binding.child_receipt_validation.failures.length === 0
}

const buildExactChecks = ({ selected, identity, expected, source, reduced }) => {
  const row = {
    feature_identity: () => check('feature_identity', same(identity, expected) && same(source?.identity, expected) && derivedSources(source?.sources, expected, { reduced }), source?.digests?.coordinates),
    input_digests: () => check('input_digests', digestMatch(source?.digests), source?.digests?.coordinates),
    cutoff_isolation: () => check('cutoff_isolation', source?.cutoff?.ok === true, source?.cutoff?.coordinates),
    jira_search_coverage: () => check('jira_search_coverage', source?.jira?.complete === true && sameSet(source?.jira?.expected_keys, source?.jira?.searched_keys), source?.jira?.coordinates),
    github_dispositions: () => check('github_dispositions', githubComplete(source?.github), source?.github?.coordinates),
    plan_grammar: () => check('plan_grammar', source?.plan?.grammar_ok === true, source?.plan?.coordinates),
    golden_obligation_accounting: () => check('golden_obligation_accounting', Number.isInteger(source?.golden?.expected_count) && source.golden.expected_count > 0 && source.golden.expected_count === source.golden.accounted_count, source?.golden?.coordinates),
    defect_key_partition: () => check('defect_key_partition', sameSet(source?.defects?.expected_keys, [...(source?.defects?.included_keys ?? []), ...(source?.defects?.excluded_keys ?? [])]), source?.defects?.coordinates),
    exact_coordinates: () => check('exact_coordinates', coverage(source?.exact_coverage), coverageCoordinates(source?.exact_coverage)),
    foreign_feature_contamination: () => check('foreign_feature_contamination', Array.isArray(source?.contamination?.matches) && source.contamination.matches.length === 0, source?.contamination?.coordinates),
    design_provenance: () => check('design_provenance', source?.design?.ok === true, source?.design?.coordinates),
    phase_completeness: () => check('phase_completeness', source?.phases?.complete === true && same(source?.phases?.identity ?? source?.sources?.binding?.trace_identity, expected), source?.phases?.coordinates),
    model_receipts: () => check('model_receipts', source?.model?.orchestrator_ok === true && source?.model?.children_ok === true && same(source?.model?.identity ?? source?.sources?.binding?.receipt_identity, expected) && source?.model?.child_receipt_validation?.ok !== false, source?.model?.coordinates),
    generator_completeness: () => check('generator_completeness', source?.generator?.complete === true && same(source?.generator?.identity, expected), source?.generator?.coordinates),
    generator_receipts: () => check('generator_receipts', source?.generator?.receipts_ok === true && same(source?.generator?.identity, expected), source?.generator?.coordinates),
  }
  return selected.map(name => (row[name] ?? (() => check(name, false, [])))())
}

export const createExactEvaluator = ({ expectedIdentity, frozenEvidence, checkNames, reduced = false } = {}) => {
  const expected = immutable(expectedIdentity)
  const source = immutable(frozenEvidence)
  const selected = checkNames ?? (reduced ? REDUCED_GENERATOR_EXACT_CHECK_NAMES : names)
  const reducedMode = reduced || selected.includes('generator_completeness')
  const evaluate = ({ identity } = {}) => {
    const checks = buildExactChecks({ selected, identity, expected, source, reduced: reducedMode })
    return immutable({ status: checks.every(row => row.status === 'valid') ? 'valid' : 'invalid', identity: expected, checks, rows: source?.exact_coverage ?? [], measurements: { contamination_count: source?.contamination?.matches?.length ?? 0 }, evidence_coordinates: checks.map(row => ({ name: row.name, coordinates: row.evidence_coordinates })) })
  }
  return Object.freeze({ evaluate })
}
