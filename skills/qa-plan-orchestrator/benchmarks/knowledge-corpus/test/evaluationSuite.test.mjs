import { describe, expect, it } from 'vitest'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { summarizeRetrievalCases, runMutationCases } from '../lib/evaluationSuite.mjs'
import { runOfflineSuite } from '../lib/suiteRunner.mjs'

const corpusRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const record = {
  case_id: 'P0-status', feature_id: 'BCIN-1', query: 'status twin', as_of: '2026-08-03T00:00:00.000Z',
  source_snapshot_id: 'source-1', knowledge_snapshot_id: 'knowledge-1', limit: 5, mutation_guard: 'status',
  positives: ['good'], negatives: ['bad'], gates: { recall: 1, precision: 1, ndcg: 1 },
  fixtures: [
    { artifact_id: 'good', search_text: 'status twin' },
    { artifact_id: 'bad', search_text: 'status twin', status: 'candidate', boost: 20 },
  ],
}

describe('evaluationSuite', () => {
  it('summarizes deterministic case gates', () => {
    expect(summarizeRetrievalCases('phase0', [record])).toMatchObject({ summary: { total: 1, passed: 1, failed: 0 } })
  })

  it('requires every labeled guard mutation to make its case fail', () => {
    expect(runMutationCases([record])).toEqual([expect.objectContaining({ case_id: 'P0-status', guard: 'status', mutation_detected: true })])
  })

  it('runs only retrieval suites for the retrieval-all selector', async () => {
    const result = await runOfflineSuite(corpusRoot, 'retrieval-all')

    expect(result.suite).toBe('retrieval-all')
    expect(result.suites.map(({ suite }) => suite)).toEqual(['phase0', 'phase45'])
  })

  it('keeps the legacy all selector mixed with Golden', async () => {
    const result = await runOfflineSuite(corpusRoot, 'all')

    expect(result.suite).toBe('all')
    expect(result.suites.map(({ suite }) => suite)).toEqual(['phase0', 'phase45', 'golden'])
  })
})
