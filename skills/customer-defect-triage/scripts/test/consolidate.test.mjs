import { describe, expect, it } from 'vitest'
import { consolidateIssue } from '../lib/consolidate.mjs'
import { completedExtraction, sourceFor } from './consolidate-fixtures.mjs'

describe('consolidateIssue', () => {
  it('publishes a retryable error for incomplete extraction without triage', async () => {
    const extraction = await completedExtraction()
    const writes = []
    const result = await consolidateIssue(sourceFor(extraction), {
      extraction: { ...extraction, resumeState: { ...extraction.resumeState, status: 'retryable_incomplete', reason: 'PARTIAL_WRITE:cost' } }, findConsolidation: async () => null,
      writeConsolidation: async (record) => { writes.push(record); return record },
    })
    expect(result).toMatchObject({ status: 'retryable_error', reason: 'EXTRACTION_INCOMPLETE' })
    expect(writes).toHaveLength(1)
  })

  it('writes one immutable consolidation from exact completed Task 2.4 evidence', async () => {
    const extraction = await completedExtraction()
    const writes = []
    const result = await consolidateIssue(sourceFor(extraction), {
      extraction, receiptReaders: extraction.receiptReaders, findConsolidation: async () => null,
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
    await consolidateIssue(source, { extraction, receiptReaders: extraction.receiptReaders, findConsolidation: async () => null, writeConsolidation: writer })
    const replay = await consolidateIssue(source, { extraction, receiptReaders: extraction.receiptReaders, findConsolidation: async () => stored, writeConsolidation: writer })
    const conflict = await consolidateIssue(source, { extraction, receiptReaders: extraction.receiptReaders, findConsolidation: async () => ({ ...stored, status: 'retryable_error' }), writeConsolidation: writer })
    expect(replay).toEqual(stored)
    expect(conflict).toMatchObject({ status: 'retryable_error', reason: 'CONSOLIDATION_CONFLICT' })
    expect(stored.status).toBe('completed')
    expect(writeCount).toBe(1)
  })

  it('fails closed when source issue or revision differs from completed extraction evidence', async () => {
    const extraction = await completedExtraction()
    const source = { ...sourceFor(extraction), issueKey: 'BCDA-99999' }
    const result = await consolidateIssue(source, { extraction, receiptReaders: extraction.receiptReaders, findConsolidation: async () => null, writeConsolidation: async (record) => record })
    expect(result).toMatchObject({ status: 'retryable_error', reason: 'EXTRACTION_INCOMPLETE' })
  })

  it('rejects a writer return that does not exactly acknowledge the candidate', async () => {
    const extraction = await completedExtraction()
    const result = await consolidateIssue(sourceFor(extraction), {
      extraction, receiptReaders: extraction.receiptReaders, findConsolidation: async () => null,
      writeConsolidation: async (record) => ({ ...record, issueKey: 'BCDA-99999' }),
    })
    expect(result).toMatchObject({ status: 'retryable_error', reason: 'CONSOLIDATION_WRITE_CONFLICT' })
  })

  it('rejects a changed source revision even when an extraction wrapper repeats it', async () => {
    const extraction = await completedExtraction()
    const source = { ...sourceFor(extraction), sourceRevision: '2026-08-11T00:00:00.000Z' }
    const result = await consolidateIssue(source, { extraction: { ...extraction, sourceRevision: source.sourceRevision },
      receiptReaders: extraction.receiptReaders, findConsolidation: async () => null, writeConsolidation: async (record) => record })
    expect(result).toMatchObject({ status: 'retryable_error', reason: 'EXTRACTION_INCOMPLETE' })
  })

  it.each(['resume missing', 'resume partial', 'receipt reader unavailable'])
  ('publishes retryable error without triage for %s', async (caseName) => {
    const extraction = await completedExtraction()
    const changed = caseName === 'resume missing' ? { ...extraction, resumeState: null } :
      caseName === 'resume partial' ? { ...extraction, resumeState: { ...extraction.resumeState, status: 'retryable_incomplete', reason: 'PARTIAL_WRITE:cost' } } : extraction
    const result = await consolidateIssue(sourceFor(extraction), { extraction: changed,
      receiptReaders: caseName === 'receipt reader unavailable' ? undefined : extraction.receiptReaders,
      findConsolidation: async () => null, writeConsolidation: async (record) => record })
    expect(result).toMatchObject({ status: 'retryable_error', reason: 'EXTRACTION_INCOMPLETE' })
    expect(result).not.toHaveProperty('triage')
  })
})
