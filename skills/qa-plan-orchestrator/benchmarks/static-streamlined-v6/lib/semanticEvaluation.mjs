import { createHash } from 'node:crypto'

export const SEMANTIC_VERDICTS = Object.freeze(['full', 'partial', 'missing', 'skipped'])
export const REFERENCE_COUNT = 53

const PRIORITY = /^\s*[*-]\s*<(?<priority>P[0-3])>\s*(?<title>.+?)\s*$/
const cleanTitle = (value) => String(value).replace(/<!--.*?-->/g, '').replace(/^(?:\[[^\]]+\]\s*)+/, '').trim()
const seedNumber = (seed) => createHash('sha256').update(String(seed)).digest().readUInt32LE(0)

function random(seed) {
  let state = seed >>> 0
  return () => {
    state += 0x6D2B79F5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

export function extractReferenceRows(text) {
  return String(text).split('\n').flatMap((line) => {
    const match = line.match(PRIORITY)
    if (!match || /\[explicit-exclusion\]/i.test(match.groups.title)) return []
    return [{ priority: match.groups.priority, title: cleanTitle(match.groups.title) }]
  }).map((row, index) => ({ reference_id: `REF-${String(index + 1).padStart(3, '0')}`, ...row }))
}

export function randomizeReferences(references, seed) {
  const shuffled = references.map((row) => ({ ...row }))
  const next = random(seedNumber(seed))
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const target = Math.floor(next() * (index + 1))
    ;[shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]]
  }
  return shuffled
}

export function validateDistinctSeeds(seeds) {
  const values = seeds.filter((seed) => String(seed ?? '').length > 0)
  return new Set(values).size === values.length ? [] : ['evaluator randomization seeds must be distinct']
}

export function blindCandidate(text) {
  return String(text)
    .replace(/^.*(?:profile_id|arm_id).*$/gim, '[identity removed]')
    .replace(/static-s[456]|dynamic-template-v5/gi, '[identity removed]')
}

export function buildBlindEvaluationPrompt({ candidateText, references, evaluatorPrompt, evaluatorRubric, inputPaths = [], outputPath }) {
  return [
    evaluatorPrompt,
    evaluatorRubric,
    `Read only these exact absolute benchmark inputs:\n${inputPaths.map((path) => `- ${path}`).join('\n')}`,
    `Write exactly one JSON result to this absolute path: ${outputPath}`,
    'Required output shape:',
    JSON.stringify({
      evaluator_output_schema_version: 1,
      metadata: { agent_name: 'qa-plan-comparator', model_id: '<runtime model id>', reasoning_effort: 'high' },
      verdicts: [{ reference_id: 'REF-001', verdict: 'full | partial | missing | skipped', rationale: '<concise evidence>' }],
    }, null, 2),
    'Candidate plan:',
    blindCandidate(candidateText),
    'Reference scenarios in randomized order:',
    JSON.stringify(references, null, 2),
  ].join('\n\n')
}

export function validateEvaluatorOutput(output, references) {
  const violations = []
  const rows = Array.isArray(output?.verdicts) ? output.verdicts : []
  const referenceIds = references.map((row) => row.reference_id)
  const ids = rows.map((row) => row.reference_id)
  if (references.length !== REFERENCE_COUNT) violations.push(`expected exactly 53 reference rows, found ${references.length}`)
  if (rows.length !== REFERENCE_COUNT) violations.push(`expected exactly 53 evaluator rows, found ${rows.length}`)
  if (new Set(ids).size !== ids.length) violations.push('evaluator output contains duplicate reference IDs')
  for (const id of referenceIds) if (!ids.includes(id)) violations.push(`missing evaluator row: ${id}`)
  for (const row of rows) {
    if (!referenceIds.includes(row.reference_id)) violations.push(`unknown evaluator reference: ${row.reference_id}`)
    if (!SEMANTIC_VERDICTS.includes(row.verdict)) violations.push(`invalid evaluator verdict: ${row.reference_id}`)
    if (!String(row.rationale ?? '').trim()) violations.push(`evaluator rationale is required: ${row.reference_id}`)
  }
  if (output?.evaluator_output_schema_version !== 1) violations.push('evaluator output schema version must be 1')
  if (output?.metadata?.agent_name !== 'qa-plan-comparator') violations.push('evaluator agent_name must be qa-plan-comparator')
  if (!String(output?.metadata?.model_id ?? '').trim()) violations.push('evaluator model_id is required')
  if (output?.metadata?.reasoning_effort !== 'high') violations.push('evaluator reasoning_effort must be high')
  return { ok: violations.length === 0, violations }
}

const joinedVerdict = (left, right) => {
  if (left === 'full' && right === 'full') return 'full'
  if (![left, right].some((value) => ['missing', 'skipped'].includes(value)) && [left, right].includes('partial')) return 'partial'
  if (left === 'skipped' && right === 'skipped') return 'skipped'
  return 'missing'
}

export function conservativeSemanticJoin(left, right, references) {
  const leftById = new Map(left.map((row) => [row.reference_id, row]))
  const rightById = new Map(right.map((row) => [row.reference_id, row]))
  const rows = references.map(({ reference_id }) => ({
    reference_id,
    evaluator_1: leftById.get(reference_id)?.verdict,
    evaluator_2: rightById.get(reference_id)?.verdict,
    verdict: joinedVerdict(leftById.get(reference_id)?.verdict, rightById.get(reference_id)?.verdict),
  }))
  const summary = Object.fromEntries(SEMANTIC_VERDICTS.map((verdict) => [verdict, rows.filter((row) => row.verdict === verdict).length]))
  const agreement = rows.filter((row) => row.evaluator_1 === row.evaluator_2).length / REFERENCE_COUNT
  const conservativeRetention = (summary.full + (0.5 * summary.partial)) / REFERENCE_COUNT
  const legacyDenominator = REFERENCE_COUNT - summary.skipped
  return {
    rows, summary, agreement, adjudication_required: agreement < 0.8,
    conservative_retention: conservativeRetention,
    legacy_non_skipped_retention: legacyDenominator === 0 ? 0 : (summary.full + (0.5 * summary.partial)) / legacyDenominator,
  }
}
