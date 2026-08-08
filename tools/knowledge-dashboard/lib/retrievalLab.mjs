import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readEvalCase } from './evalReader.mjs'
import { readInventoryPreview } from './inventoryPreview.mjs'
import { isRetrievalEligible } from './knowledgeInventory.mjs'

const tokenize = value => [...new Set(String(value ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])]
const eligible = isRetrievalEligible
const validate = ({ query, limit }) => {
  if (!String(query ?? '').trim()) throw new Error('Retrieval query is required')
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new Error('Retrieval limit must be an integer from 1 to 20')
}
const fieldMatches = (record, tokens) => [
  ['title', record.title, 5], ['tags', (record.tags ?? []).join(' '), 3], ['body', record.content, 2], ['source', record.source, 1],
].flatMap(([field, value, weight]) => {
  const normalized = String(value ?? '').toLowerCase()
  const matched = tokens.filter(token => normalized.includes(token))
  return matched.length ? [{ field, tokens: matched, weight, contribution: matched.length * weight }] : []
})

export function rankInventory({ query, limit = 5, records }) {
  validate({ query, limit })
  const tokens = tokenize(query)
  const results = records.filter(eligible).map(record => {
    const matches = fieldMatches(record, tokens)
    return { ...record, score: matches.reduce((sum, match) => sum + match.contribution, 0), matches }
  }).filter(record => record.score > 0)
    .toSorted((left, right) => right.score - left.score || left.artifact_id.localeCompare(right.artifact_id))
    .slice(0, limit)
  return Object.freeze({ schema_version: 1, query: String(query).trim(), limit, tokens, results })
}

export async function retrieveInventory({ artifactReader, inventory, query, limit = 5 }) {
  validate({ query, limit })
  const sourceInventory = inventory ?? await artifactReader.inventory()
  const projectedById = new Map(sourceInventory.map(item => [item.artifact_id, item]))
  const eligibleInventory = sourceInventory.filter(eligible)
  const records = await Promise.all(eligibleInventory.map(async item => {
    const preview = await readInventoryPreview({
      artifactReader, artifactId: item.artifact_id, operation: 'Retrieval preview',
    })
    const projected = projectedById.get(item.artifact_id)
    return { ...preview, status: projected.status, searchable: projected.searchable }
  }))
  return rankInventory({ query, limit, records })
}

export async function replayRetrieval({ evaluationRoot, run_id, case_id }) {
  if (!run_id || !case_id) throw new Error('Retrieval replay requires run_id and case_id')
  const detail = await readEvalCase({ evaluationRoot, runId: run_id, caseId: case_id })
  const digest = (await readFile(join(evaluationRoot, run_id, 'result-digest.txt'), 'utf8')).trim()
  return {
    schema_version: 1, replayed_offline: true, run_id, case_id, result_digest: digest,
    selected: detail.case.selected, metrics: detail.case.metrics, trace: detail.case.trace,
    export: { case_id, cutoff: detail.case.cutoff ?? null, source_snapshot_id: detail.case.source_snapshot_id ?? null, knowledge_snapshot_id: detail.case.knowledge_snapshot_id ?? null },
  }
}
