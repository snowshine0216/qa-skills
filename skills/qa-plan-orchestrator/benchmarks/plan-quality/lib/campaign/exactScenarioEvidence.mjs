import { classifyTreeByCutoff, parseAsOf } from '../../../../scripts/lib/evidence/backtestCutoff.mjs'
import { extractExplicitJiraKeys } from '../../../../scripts/lib/evidence/explicitJiraKeys.mjs'
import { BULLET_RE, isScenarioLine, scenarioBlockBounds } from '../../../../scripts/lib/scenarioOps/scenarioBlockEngine.mjs'
import { parseDraftScenarioEntries } from '../../../../scripts/lib/promptDrafting/draftScenarioEntries.mjs'

const DEFECT_TYPES = new Set(['defect', 'bug'])
const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ')
const words = value => normalize(value).split(' ').filter(Boolean)
const coordinateAt = (coordinate, line, ordinal) => ({ ...coordinate, line, ordinal })
const nonEmpty = value => typeof value === 'string' && value.trim() !== ''
const asArray = value => Array.isArray(value) ? value : []
const keyOf = value => String(value?.key ?? value?.id ?? '').trim().toUpperCase()
const kindOf = value => String(value?.type ?? value?.issue_type ?? '').trim().toLowerCase()
const rowCoordinate = (row, fallback) => row?.coordinate?.path ? row.coordinate : fallback
const sortedCoordinates = rows => [...rows].sort((left, right) => left.line - right.line || left.ordinal - right.ordinal)
const sortedRefs = rows => [...rows].sort((left, right) => left.kind.localeCompare(right.kind) || left.id.localeCompare(right.id))

const inventoryMembers = jiraRows => {
  const members = asArray(jiraRows?.members ?? jiraRows?.inventory ?? jiraRows?.issues)
  if (jiraRows?.terminal !== true || members.length === 0) throw new Error('EXACT_ATTEMPT: Jira inventory must be terminal and nonempty')
  if (members.some(row => !nonEmpty(keyOf(row)) || !nonEmpty(row?.created) || !nonEmpty(kindOf(row)) || Number.isNaN(Date.parse(row.created)))) throw new Error('EXACT_ATTEMPT: Jira inventory is missing key, parseable creation date, or issue type')
  if (new Set(members.map(keyOf)).size !== members.length) throw new Error('EXACT_ATTEMPT: Jira inventory contains duplicate keys')
  return members.map(row => ({ key: keyOf(row), created: row.created, type: row.type ?? row.issue_type, coordinate: row.coordinate }))
}

const validateDisposition = (provided, classified) => {
  if (!provided) return
  const expected = new Map(classified.rows.map(row => [row.key, row.excluded]))
  if (!Array.isArray(provided) || provided.length !== expected.size || new Set(provided.map(keyOf)).size !== provided.length || provided.some(row => !expected.has(keyOf(row)) || typeof row.excluded !== 'boolean' || expected.get(keyOf(row)) !== row.excluded)) throw new Error('EXACT_ATTEMPT: Jira inventory disposition disagrees with recomputed cutoff')
}

const derivePartition = ({ jiraRows, asOf, featureId }) => {
  const cutoff = parseAsOf(asOf)
  if (!cutoff.ok) throw new Error('EXACT_ATTEMPT: Jira cutoff is invalid')
  const members = inventoryMembers(jiraRows)
  const classified = classifyTreeByCutoff({ members, cutoff, featureId, excludeDefects: false })
  if (classified.status !== 'ok') throw new Error('EXACT_ATTEMPT: Jira cutoff inventory is nonterminal or unresolved')
  validateDisposition(jiraRows?.rows ?? jiraRows?.dispositions, classified)
  const includedRows = members.filter(member => !classified.excluded.some(row => row.key === member.key))
  return { ...classified, includedRows, included: includedRows.map(row => row.key) }
}

const ledgerKeys = ledger => asArray(ledger?.search_ledger ?? ledger?.searched ?? ledger?.rows).map(keyOf).filter(Boolean)
const expectedSearch = partition => partition.includedRows.filter(row => !DEFECT_TYPES.has(kindOf(row))).map(row => row.key)
const searchCoverage = ({ partition, githubLedger }) => {
  const expected_keys = expectedSearch(partition)
  const records = asArray(githubLedger?.search_ledger ?? githubLedger?.searched ?? githubLedger?.rows)
  const searched_keys = records.map(keyOf).filter(Boolean)
  if (new Set(searched_keys).size !== searched_keys.length || expected_keys.length !== searched_keys.length || expected_keys.some(key => !searched_keys.includes(key))) throw new Error('EXACT_ATTEMPT: GitHub search ledger disagrees with cutoff-valid Jira inventory')
  if (records.some(row => !nonEmpty(keyOf(row)) || row.terminal !== true || (row.status ?? row.fetch_status) !== 'complete')) throw new Error('EXACT_ATTEMPT: GitHub search ledger is incomplete or nonterminal')
  const dispositionRows = [...asArray(githubLedger?.included_ledger).map(row => ({ ...row, disposition: 'included' })), ...asArray(githubLedger?.excluded_ledger)]
  if (new Set(dispositionRows.map(keyOf)).size !== dispositionRows.length || dispositionRows.some(row => !searched_keys.includes(keyOf(row)) || !nonEmpty(row.disposition) || row.terminal !== true) || dispositionRows.length !== searched_keys.length) throw new Error('EXACT_ATTEMPT: GitHub dispositions are not a complete partition')
  return { expected_keys, searched_keys, complete: true }
}

const priorityFor = line => (line.match(/<P(\d+)>/i)?.[1] ? `P${line.match(/<P(\d+)>/i)[1]}` : 'other')
const scenarios = ({ planBytes, planCoordinate }) => {
  const content = Buffer.from(planBytes).toString('utf8'); const lines = content.split(/\r?\n/); const parsed = parseDraftScenarioEntries(content)
  const starts = lines.map((line, index) => ({ line, index })).filter(({ line }) => {
    const match = line.match(BULLET_RE); return Boolean(match && isScenarioLine(line.slice(match[0].length)))
  })
  if (starts.length !== parsed.length) throw new Error('EXACT_ATTEMPT: production scenario grammar disagrees with exact bounds')
  return starts.map(({ index: start }, ordinal) => {
    const bounds = scenarioBlockBounds(lines, start)
    const first = lines[start].replace(BULLET_RE, '')
    const title = parsed[ordinal].title
    const indent = lines[start].match(BULLET_RE)[1].length
    const body = lines.slice(bounds.start + 1, bounds.end).filter(line => (line.match(BULLET_RE)?.[1].length ?? -1) > indent).join('\n')
    return { id: `generated:${String(ordinal + 1).padStart(4, '0')}`, title, text: body, priority: priorityFor(first), coordinate: { ...coordinateAt(planCoordinate, start + 1, ordinal + 1), title }, bounds: { start_line: bounds.start + 1, end_line: bounds.end } }
  })
}

const containsTerms = (text, statement) => {
  const expected = words(statement); const actual = words(text)
  if (['product team', 'design', 'test environment'].includes(normalize(statement))) return false
  return expected.length > 0 && actual.some((_, index) => expected.every((term, offset) => actual[index + offset] === term))
}

const goldenRowsFor = ({ goldenRows, scenarioRows, goldenCoordinate }) => asArray(goldenRows).map(row => {
  const matches = scenarioRows.filter(candidate => containsTerms(candidate.text, row.statement ?? row.text ?? row.id))
  const scenario = matches[0] ?? null; const answer_coordinate = rowCoordinate(row, goldenCoordinate); const support_coordinates = sortedCoordinates(matches.map(match => match.coordinate))
  return { id: String(row.id ?? row.obligation_id), kind: 'golden', priority: row.priority ?? 'other', status: scenario ? 'covered' : 'missing', generated_coordinate: scenario?.coordinate ?? null, answer_coordinate, support_coordinates, matches: support_coordinates, judges: ['generated-vs-golden'] }
})

const defectRowsFor = ({ partition, scenarioRows, jiraCoordinate, jiraRows, featureId }) => {
  const coordinates = new Map(asArray(jiraRows?.members ?? jiraRows?.inventory ?? jiraRows?.issues).map(row => [keyOf(row), row.coordinate]))
  return partition.excluded
  .filter(row => DEFECT_TYPES.has(kindOf(row)))
  .map(row => {
    const matches = scenarioRows.filter(candidate => extractExplicitJiraKeys(candidate.text, { featureId }).includes(row.key)); const scenario = matches[0] ?? null; const support_coordinates = sortedCoordinates(matches.map(match => match.coordinate))
    return { id: row.key, kind: 'defect', priority: 'P1', post_cutoff: true, status: scenario ? 'covered' : 'missing', generated_coordinate: scenario?.coordinate ?? null, answer_coordinate: rowCoordinate({ ...row, coordinate: coordinates.get(row.key) }, jiraCoordinate), support_coordinates, matches: support_coordinates, judges: ['generated-vs-defects'] }
  })
}

const generatedRowsFor = ({ scenarioRows, answers }) => scenarioRows.map(scenario => {
  const refs = sortedRefs(answers.filter(row => row.status === 'covered' && row.support_coordinates.some(coordinate => coordinate.path === scenario.coordinate.path && coordinate.digest === scenario.coordinate.digest && coordinate.line === scenario.coordinate.line && coordinate.ordinal === scenario.coordinate.ordinal)).map(row => ({ kind: row.kind, id: row.id, answer_coordinate: row.answer_coordinate })))
  return { id: scenario.id, kind: 'generated', priority: scenario.priority, status: refs.length ? 'covered' : 'missing', unsupported: refs.length === 0, generated_coordinate: scenario.coordinate, answer_coordinate: refs[0]?.answer_coordinate ?? null, support_coordinates: refs.map(row => row.answer_coordinate), support_refs: refs.map(({ kind, id, answer_coordinate }) => ({ kind, id, answer_coordinate })), judges: [] }
})

export const deriveExactScenarioEvidence = ({ identity, planCoordinate, planBytes, jiraCoordinate, jiraRows, githubCoordinate, githubLedger, goldenCoordinate, goldenRows, asOf }) => {
  if (!identity?.case_id || !planCoordinate?.path || !jiraCoordinate?.path || !githubCoordinate?.path || !goldenCoordinate?.path) throw new Error('EXACT_ATTEMPT: derivation requires bound identity and coordinates')
  const partition = derivePartition({ jiraRows, asOf, featureId: identity.case_id })
  const search = searchCoverage({ partition, githubLedger })
  const scenarioRows = scenarios({ planBytes, planCoordinate })
  if (scenarioRows.length === 0) throw new Error('EXACT_ATTEMPT: generated plan has no scenario blocks')
  const answerRows = [...goldenRowsFor({ goldenRows, scenarioRows, goldenCoordinate }), ...defectRowsFor({ partition, scenarioRows, jiraCoordinate, jiraRows, featureId: identity.case_id })]
  const generatedRows = generatedRowsFor({ scenarioRows, answers: answerRows })
  return Object.freeze({ answerRows: Object.freeze(answerRows), generatedRows: Object.freeze(generatedRows), partition: Object.freeze({ included: partition.included, excluded: partition.excluded, cutoffIso: partition.cutoffIso }), searchCoverage: Object.freeze({ ...search, coordinates: [githubCoordinate] }) })
}
