// Closed plain-JSON wire grammar. Semantic authority is checked separately.
export const canonical = value => JSON.stringify(value && typeof value === 'object'
  ? Array.isArray(value) ? value.map(item => JSON.parse(canonical(item)))
    : Object.fromEntries(Object.keys(value).sort().map(key => [key, JSON.parse(canonical(value[key]))]))
  : value)
export const same = (left, right) => canonical(left) === canonical(right)
export const sameSet = (left, right) => same(left.map(canonical).sort(), right.map(canonical).sort())
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
export const text = value => typeof value === 'string' && /\S/.test(value)
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
export const oneOf = (...checks) => value => checks.filter(check => check(value)).length === 1
export const enumeration = (...values) => value => values.includes(value)
export const list = (check, min = 0, unique = true) => value => Array.isArray(value) && value.length >= min
  && value.every(check) && (!unique || new Set(value.map(canonical)).size === value.length)
export const shape = (required, optional = {}) => value => object(value)
  && Object.entries(required).every(([key, check]) => Object.hasOwn(value, key) && check(value[key]))
  && Object.keys(value).every(key => Object.hasOwn(required, key) || (Object.hasOwn(optional, key) && optional[key](value[key])))
export const record = value => object(value) && Object.keys(value).length > 0
const coordinate = shape({ token: text, mode: enumeration('authoring', 'consumption') })
const coordinates = list(coordinate)
export const sourceRef = shape({ source_id: text, sha256: hash, locator: text, quote: text })
const refs = list(sourceRef)
const provenance = shape({ kind: enumeration('value-evidence-id', 'dimension-source', 'interaction-source'), value: text })
const sourceBridge = shape({ obligation_id: text, source_refs: list(sourceRef, 1), supports: list(enumeration('trigger', 'transition', 'oracle', 'scope', 'technical-uncertainty', 'equivalence', 'supporting-context', 'planned-technical-check'), 1) })
const selectedValue = value => object(value) || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
const decisionBridge = shape({
  bridge_id: text, decision_id: text, question_id: text, claim_key: text, implicated_property: text,
  selected_choice_id: text, selected_value: selectedValue, effect: enumeration('exclude', 'confirm', 'constrain'),
  subject: shape({ behavior_key: text, coordinates: list(coordinate, 1) }), obligation_ids: list(text), source_refs: refs,
  target_row_ids: list(text, 1), rationale: text, original_coordinates: list(record), decision_evidence_refs: list(record),
})
const transition = shape({ relation: enumeration('appear', 'hide', 'remain-visible', 'remain-absent', 'replace', 'add', 'change', 'retain', 'reject', 'remain-unchanged'), subject: text })
const oracleBase = { subject: text, expected: text, text }
const oracle = oneOf(
  shape({ ...oracleBase, kind: enumeration('visible_state', 'control_availability', 'content_equality') }),
  shape({ ...oracleBase, kind: enumeration('persistence'), across: enumeration('save-and-reopen', 'reload', 'session', 'navigate') }),
  shape({ ...oracleBase, kind: enumeration('source_independence'), comparison_target: text }),
)
const witness = shape({ witness_id: text, coordinates: list(coordinate, 1), action_fragments: list(text, 1), transition, oracle })
const contract = shape({ product_label: text, witnesses: list(witness, 1, false) })
const topic = shape({ kind: enumeration('transport', 'request-shape', 'parameter-translation', 'unmerged-change', 'unconfirmed-capability'), statement: text, source_refs: list(sourceRef, 1) })
const origin = oneOf(shape({ kind: enumeration('obligation'), obligation_id: text }), shape({ kind: enumeration('spine-feasibility'), provenance }))
const requirementBase = { requirement_id: text, raw_coordinate: text, origin, target_coordinates: list(coordinate, 1), source_refs: refs, decision_bridge_ids: list(text), rationale: text }
const requirement = oneOf(shape({ ...requirementBase, requirement: enumeration('required') }), shape({ ...requirementBase, requirement: enumeration('alternative'), alternative_group: text }))
const exclusion = shape({ requirement_id: text, coordinates: list(coordinate, 1), decision_bridge_ids: list(text, 1), reason: text })
const rowBase = {
  row_id: text, obligation_ids: list(text), source_bridges: list(sourceBridge, 0, false), decision_bridges: list(decisionBridge, 0, false),
  spine_provenance: list(provenance), required_coordinates: coordinates, coordinate_requirements: list(requirement, 0, false), coordinate_exclusions: list(exclusion, 0, false),
}
const row = oneOf(
  shape({ ...rowBase, disposition: enumeration('executable'), contract }, { planned_technical_checks: list(record, 1) }),
  shape({ ...rowBase, disposition: enumeration('supporting-context'), reason: text, supporting_context: record }),
  shape({ ...rowBase, disposition: enumeration('excluded'), reason: text }),
  shape({ ...rowBase, disposition: enumeration('equivalent'), reason: text, equivalent_to: text, equivalence_evidence_refs: list(sourceRef, 1) }),
  shape({ ...rowBase, disposition: enumeration('unresolved-technical'), reason: text, technical_topics: list(topic, 1, false), ui_witness_row_ids: list(text) }),
)
const projection = shape({ schema: enumeration('qpo-spine-execution-projection/v1'), feature_id: text, source_manifest_sha256: hash, obligations_sha256: hash, spine_sha256: hash, decisions_sha256: hash, rows: list(row, 1, false) })

export function projectionShapeFailures(value) {
  return projection(value) ? [] : ['invalid execution projection wire schema']
}
