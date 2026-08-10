import { describe, expect, it } from 'vitest'
import { consolidateIssue } from '../lib/consolidate.mjs'
import { completedExtraction, sourceFor } from './consolidate-fixtures.mjs'

describe('consolidateIssue', () => {
  it('returns retryable error for incomplete extraction without writing', async () => {
    const extraction = await completedExtraction()
    const writes = []
    const result = await consolidateIssue(sourceFor(extraction), {
      extraction: { ...extraction, status: 'retryable_incomplete' }, findConsolidation: async () => null,
      writeConsolidation: async (record) => { writes.push(record); return record },
    })
    expect(result).toMatchObject({ status: 'retryable_error', reason: 'EXTRACTION_INCOMPLETE' })
    expect(writes).toHaveLength(1)
  })

  it('writes one immutable consolidation from exact completed Task 2.4 evidence', async () => {
    const extraction = await completedExtraction()
    const writes = []
    const result = await consolidateIssue(sourceFor(extraction), {
      extraction, findConsolidation: async () => null,
      writeConsolidation: async (record) => { writes.push(record); return structuredClone(record) },
    })
    expect(result).toMatchObject({ status: 'completed', issueKey: 'BCDA-10700', observations: extraction.result.observations,
      triage: { reproductionState: 'confirmed', informationState: 'ready' }, modelTrace: { attemptId: 'attempt-1', resultHash: extraction.attempt.resultHash } })
    expect(Object.isFrozen(result)).toBe(true)
    expect(writes).toHaveLength(1)
  })

  it('replays identical stored bytes without a duplicate write and fails closed for conflict', async () => {
    const extraction = await completedExtraction()
    const source = sourceFor(extraction)
    let stored
    let writeCount = 0
    const writer = async (record) => { writeCount += 1; stored = structuredClone(record); return stored }
    await consolidateIssue(source, { extraction, findConsolidation: async () => null, writeConsolidation: writer })
    const replay = await consolidateIssue(source, { extraction, findConsolidation: async () => stored, writeConsolidation: writer })
    const conflict = await consolidateIssue(source, { extraction, findConsolidation: async () => ({ ...stored, status: 'retryable_error' }), writeConsolidation: writer })
    expect(replay).toEqual(stored)
    expect(conflict).toMatchObject({ status: 'retryable_error', reason: 'CONSOLIDATION_CONFLICT' })
    expect(stored.status).toBe('completed')
    expect(writeCount).toBe(1)
  })

  it('fails closed when source issue or revision differs from completed extraction evidence', async () => {
    const extraction = await completedExtraction()
    const source = { ...sourceFor(extraction), issueKey: 'BCDA-99999' }
    const result = await consolidateIssue(source, { extraction, findConsolidation: async () => null, writeConsolidation: async (record) => record })
    expect(result).toMatchObject({ status: 'retryable_error', reason: 'EXTRACTION_INCOMPLETE' })
  })

  it('rejects a writer return that does not exactly acknowledge the candidate', async () => {
    const extraction = await completedExtraction()
    const result = await consolidateIssue(sourceFor(extraction), {
      extraction, findConsolidation: async () => null,
      writeConsolidation: async (record) => ({ ...record, issueKey: 'BCDA-99999' }),
    })
    expect(result).toMatchObject({ status: 'retryable_error', reason: 'CONSOLIDATION_WRITE_CONFLICT' })
  })
})
