import { posix } from 'node:path'

const STATUSES = new Set(['existing', 'proposed', 'historical'])
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = value => typeof value === 'string' && value.trim().length > 0
const isTrimmed = value => isText(value) && value === value.trim()
const list = value => Array.isArray(value) ? value : []
const textList = value => Array.isArray(value) && value.length > 0 && value.every(isText)
const concrete = value => Array.isArray(value) ? textList(value)
  : typeof value === 'string' ? isText(value) : value !== null && value !== undefined
const safePath = value => isText(value) && !posix.isAbsolute(value) && !value.includes('\\')
  && !value.split('/').includes('..') && posix.normalize(value) === value
const pathRef = value => isObject(value) && safePath(value.path) && STATUSES.has(value.status)
const refList = value => Array.isArray(value) && value.length > 0 && value.every(pathRef)

const issue = (code, workItem, expected, actual) => ({
  code,
  requirementId: workItem?.requirementIds?.[0] ?? null,
  evidenceId: workItem?.id ?? null,
  expected,
  actual,
})
const add = (valid, code, item, expected, actual) => valid ? [] : [issue(code, item, expected, actual)]

const pathIndexResult = plan => {
  const rows = list(plan?.pathIndex)
  const validRows = rows.every(pathRef)
  const paths = rows.filter(pathRef).map(row => row.path)
  const unique = new Set(paths).size === paths.length
  const issues = [
    ...add(rows.length > 0 && validRows, 'INVALID_PATH_INDEX', null, 'non-empty canonical path references', plan?.pathIndex),
    ...add(unique, 'DUPLICATE_PATH_ENTRY', null, 'unique path index', paths),
  ]
  return { index: new Map(rows.filter(pathRef).map(row => [row.path, row.status])), issues }
}

const referenceIssue = (item, index, ref, allowed, role) => {
  if (!pathRef(ref)) return [issue('INVALID_PATH_REFERENCE', item, `${role} path reference`, ref)]
  const status = index.get(ref.path)
  return [
    ...add(allowed.includes(ref.status), 'INVALID_PATH_ROLE', item, allowed, ref),
    ...add(status !== undefined, 'PATH_NOT_INDEXED', item, ref.path, null),
    ...add(status === undefined || status === ref.status, 'PATH_STATUS_CONFLICT', item, status, ref.status),
  ]
}

const ownerIssues = (item, index) => {
  const paths = item.currentOwner?.paths
  return [
    ...add(refList(paths) && paths.every(ref => ref.status === 'existing'), 'OWNER_NOT_FILE', item, 'existing owner file references', paths),
    ...add(textList(item.currentOwner?.functions), 'MISSING_OWNER_FUNCTION', item, 'owner functions', item.currentOwner?.functions),
    ...list(paths).flatMap(ref => referenceIssue(item, index, ref, ['existing'], 'currentOwner')),
  ]
}

const evidenceIssues = (item, index) => {
  const rows = item.currentBehaviorEvidence
  if (!Array.isArray(rows) || rows.length === 0) return [issue('INCOMPLETE_CURRENT_EVIDENCE', item, 'current evidence with provenance', rows)]
  return rows.flatMap(row => !isObject(row) ? [issue('INCOMPLETE_CURRENT_EVIDENCE', item, 'evidence object', row)] : [
    ...referenceIssue(item, index, row.source, ['existing'], 'currentBehaviorEvidence'),
    ...add(isText(row.observation) && isText(row.provenance), 'INCOMPLETE_CURRENT_EVIDENCE', item, 'observation and provenance', row),
  ])
}

const wrapperCommand = value => isText(value) && /(?:^|\s)tools\/cdt-recovery\/scripts\/check\.mjs(?:\s|$)/.test(value)
const redIssues = item => {
  const red = item.redTest
  if (!isObject(red)) return [issue('MISSING_RED_TEST', item, 'canonical redTest', red)]
  const commands = list(item.verification?.commands)
  const tests = list(item.verification?.expectedTests)
  return [
    ...add(pathRef(red.path), 'MISSING_EXISTING_TEST', item, 'canonical RED test path', red.path),
    ...add(concrete(red.input), 'MISSING_RED_INPUT', item, 'concrete RED input', red.input),
    ...add(isText(red.assertion) && concrete(red.expected), 'MISSING_RED_RESULT', item, 'assertion and expected RED failure', red),
    ...add(concrete(red.greenExpected), 'MISSING_GREEN_RESULT', item, 'explicit GREEN result', red.greenExpected),
    ...add(isText(red.runnerCommand) && commands.includes(red.runnerCommand), 'RED_TEST_COMMAND_NOT_VERIFIED', item, 'exact verified runner command', red.runnerCommand),
    ...add(isText(red.name) && tests.includes(red.name), 'RED_TEST_IDENTITY_NOT_DISCOVERED', item, 'exact discovered test name', red.name),
    ...add(!wrapperCommand(red.runnerCommand), 'WRAPPER_ONLY_VERIFICATION', item, 'direct RED runner', red.runnerCommand),
  ]
}

const greenIssues = (item, index) => {
  const green = item.greenChange
  if (!isObject(green)) return [issue('MISSING_GREEN_CHANGE', item, 'canonical greenChange', green)]
  return [
    ...add(refList(green.files) && textList(green.functions), 'MISSING_GREEN_OWNER', item, 'files and functions', green),
    ...add(textList(green.callers) && textList(green.consumers), 'MISSING_OUTPUT_CONSUMER', item, 'callers and consumers', green),
    ...list(green.files).flatMap(ref => referenceIssue(item, index, ref, ['existing', 'proposed'], 'greenChange')),
  ]
}

const contractIssues = item => {
  const value = item.contract
  if (!isObject(value)) return [issue('UNDECLARED_CONTRACT_POLICY', item, 'canonical contract', value)]
  const fieldsValid = Array.isArray(value.fields) && value.fields.length > 0 && value.fields.every(field =>
    isObject(field) && ['name', 'semanticIdentity', 'definition'].every(key => isText(field[key])) && textList(field.consumers))
  const policiesValid = isText(value.schema) && isText(value.identity) && textList(value.states)
    && isText(value.unknowns) && isText(value.compatibility)
  return add(fieldsValid && policiesValid, 'UNDECLARED_CONTRACT_POLICY', item, 'typed field semantics and string policies', value)
}

const verificationIssues = (item, index) => {
  const value = item.verification
  const valid = isObject(value) && textList(value.commands) && textList(value.expectedTests)
    && refList(value.evidence) && value.commands.some(command => !wrapperCommand(command))
  return [
    ...add(valid, 'WRAPPER_ONLY_VERIFICATION', item, 'direct commands, named tests, and evidence paths', value),
    ...list(value?.evidence).flatMap(ref => referenceIssue(item, index, ref, ['existing', 'proposed'], 'verification')),
  ]
}

const decisionIssuesForItem = item => {
  const rows = item.openDecisions
  if (!Array.isArray(rows)) return [issue('MALFORMED_OPEN_DECISIONS', item, 'decision array', rows)]
  const seen = new Set()
  return rows.flatMap(row => {
    if (!isObject(row)) return [issue('MALFORMED_OPEN_DECISION', item, 'decision object', row)]
    const id = isText(row.id) ? row.id.trim() : null
    const malformed = !isTrimmed(row.id) || !isTrimmed(row.owner) || !isTrimmed(row.question) || typeof row.material !== 'boolean'
    const duplicate = id !== null && seen.has(id)
    if (id !== null) seen.add(id)
    return [
      ...add(!malformed, 'MALFORMED_OPEN_DECISION', item, 'trimmed id/owner/question and boolean material', row),
      ...add(!duplicate, 'DUPLICATE_OPEN_DECISION_ID', item, 'unique decision IDs', id),
      ...add(row.material !== true, 'OPEN_MATERIAL_DECISION', item, 'no open material decision', row),
    ]
  })
}

const bindingIssues = (item, stage) => [
  ...add(isTrimmed(item.id) && String(item.stage) === String(stage), 'INVALID_EXECUTION_BINDING', item, 'item id and active stage', { id: item.id, stage: item.stage }),
  ...add(textList(item.requirementIds) && isText(item.expectedBehavior) && isText(item.rollback), 'INVALID_EXECUTION_BINDING', item, 'requirements, expected behavior, rollback', item),
  ...add(Array.isArray(item.dependencies) && item.dependencies.every(dependency => isObject(dependency) && isText(dependency.type)), 'MALFORMED_DEPENDENCY', item, 'typed dependencies', item.dependencies),
]

const assessItem = (item, index, stage) => !isObject(item) ? [issue('INVALID_WORK_ITEM', null, 'work item object', item)] : [
  ...bindingIssues(item, stage), ...ownerIssues(item, index), ...evidenceIssues(item, index),
  ...redIssues(item), ...greenIssues(item, index), ...contractIssues(item),
  ...verificationIssues(item, index), ...decisionIssuesForItem(item),
]

const gateIssue = (code, gateId, expected, actual) => issue(code, { id: gateId, requirementIds: [] }, expected, actual)
const decisionIssueFor = (contract, stage, gateId) => {
  const matches = list(contract.decisionGates).filter(gate => gate.id === gateId)
  if (matches.length === 0) return [gateIssue('DECISION_GATE_MISSING', gateId, 'one declared gate', null)]
  if (matches.length > 1) return [gateIssue('DECISION_GATE_CONFLICT', gateId, 'one declared gate', matches)]
  const gate = matches[0]
  if (gate.status === 'rejected') return [gateIssue('DECISION_GATE_REJECTED', gateId, 'approved', gate.status)]
  if (gate.status !== 'approved') return [gateIssue('DECISION_GATE_UNRESOLVED', gateId, 'approved', gate.status)]
  const approved = /^user-message:.+/.test(gate.userDecisionRef ?? '') && gate.userDecisionRef !== contract.approvedPlan?.approvalRef
    && gate.stage0ApprovalApplies === false && String(gate.requiredBeforeStage) === String(stage)
  return approved ? [] : [gateIssue('DECISION_GATE_UNAPPROVED', gateId, 'distinct later user decision', gate)]
}

const stageDecisionIssues = (contract, stage) => {
  const refs = list(contract?.stages?.[stage]?.decisionRefs)
  const unique = [...new Set(refs)]
  const duplicate = unique.length === refs.length ? [] : [gateIssue('DECISION_GATE_CONFLICT', refs.find((id, i) => refs.indexOf(id) !== i), 'unique stage decision references', refs)]
  return [...duplicate, ...unique.flatMap(id => decisionIssueFor(contract, stage, id))]
}

export const assessReadiness = ({ contract, stage, sourceInventory }) => {
  const planIssues = sourceInventory?.schemaVersion === 'implementation-plan/v1'
    ? [] : [issue('INVALID_IMPLEMENTATION_PLAN_SCHEMA', null, 'implementation-plan/v1', sourceInventory?.schemaVersion)]
  const paths = pathIndexResult(sourceInventory)
  const expectedIds = contract?.stages?.[stage]?.workItems
  const items = list(sourceInventory?.workItems)
  const byId = new Map(items.filter(isObject).map(item => [item.id, item]))
  const missing = list(expectedIds).filter(id => !byId.has(id)).map(id => issue('WORK_ITEM_NOT_FOUND', { id }, 'inventory work item', null))
  const selected = items.filter(item => list(expectedIds).includes(item?.id))
  const issues = [...planIssues, ...paths.issues, ...stageDecisionIssues(contract, stage), ...missing,
    ...selected.flatMap(item => assessItem(item, paths.index, stage))]
  return { ready: issues.length === 0, issues }
}
