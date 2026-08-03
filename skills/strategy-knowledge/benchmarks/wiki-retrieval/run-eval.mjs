#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rankExplainableEntries } from '../../scripts/lib/retrieval/wikiScore.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '..', '..', '..', '..')
const corpus = JSON.parse(readFileSync(join(here, 'corpus.json'), 'utf8'))
const catalog = JSON.parse(readFileSync(join(repoRoot, 'knowledge', '_catalog.json'), 'utf8'))

const dcg = (rows, relevant) => rows.reduce((sum, row, index) => (
  sum + (relevant.has(row.entry.slug) ? 1 / Math.log2(index + 2) : 0)
), 0)

function evaluateCase(testCase) {
  const eligible = catalog.entries.filter((entry) => entry.type !== 'cross_functional')
  const ranked = rankExplainableEntries(eligible, testCase.query_sources, { featureId: testCase.id })
  const selected = ranked.filter((row) => row.acceptanceGate.accepted).slice(0, 5)
  const slugs = selected.map((row) => row.entry.slug)
  const required = new Set(testCase.required)
  const relevant = new Set([...testCase.required, ...testCase.acceptable])
  const recall = testCase.required.filter((slug) => slugs.includes(slug)).length / testCase.required.length
  const precision = selected.length === 0 ? 0 : slugs.filter((slug) => relevant.has(slug)).length / selected.length
  const ideal = [...relevant].slice(0, 5).map((slug) => ({ entry: { slug } }))
  const ndcg = dcg(selected, relevant) / Math.max(dcg(ideal, relevant), 1)
  const hardNegatives = testCase.hard_negative.filter((slug) => slugs.includes(slug))
  return { id: testCase.id, recall, precision, ndcg, hardNegatives, slugs }
}

const results = corpus.cases.map(evaluateCase)
const bcin = results.find((row) => row.id === 'BCIN-8194')
const failed = results.filter((row) => row.recall < 1 || row.precision < 0.8 || row.ndcg < 0.9 || row.hardNegatives.length > 0)

for (const row of results) {
  console.log(`${row.id}: recall@5=${row.recall.toFixed(2)} precision@5=${row.precision.toFixed(2)} ndcg@5=${row.ndcg.toFixed(2)} hard_negative=${row.hardNegatives.length}`)
}
if (!bcin || failed.length > 0) {
  console.error(`wiki retrieval eval failed: ${failed.map((row) => row.id).join(', ') || 'BCIN-8194 missing'}`)
  process.exitCode = 1
}
