import { describe, expect, it } from 'vitest'
import { createAttemptId, createRunId, isRunId, resolveRunDirectory } from '../lib/runIdentity.mjs'

describe('shared run identity', () => {
  it('stays unique when two runs start in the same millisecond', () => {
    const now = () => new Date('2026-08-04T00:00:00.123Z')
    const nonces = [Buffer.from('11111111', 'hex'), Buffer.from('22222222', 'hex')]
    const first = createRunId({ sourceId: 'cqt-feature-qa', release: '26.08', now, randomBytes: () => nonces.shift() })
    const second = createRunId({ sourceId: 'cqt-feature-qa', release: '26.08', now, randomBytes: () => nonces.shift() })
    expect(first).not.toBe(second)
    expect(isRunId(first)).toBe(true)
    expect(isRunId(second)).toBe(true)
  })

  it('builds path-safe run and attempt identities', () => {
    const runId = createRunId({
      sourceId: 'CQT Feature/QA', release: '26.08',
      now: () => new Date('2026-08-04T00:00:00.123Z'),
      randomBytes: () => Buffer.from('11111111', 'hex'),
    })
    expect(runId).toBe('cqt-feature-qa-26.08-20260804T000000123Z-11111111')
    expect(createAttemptId(runId, 1)).toBe(`${runId}-a001`)
    expect(resolveRunDirectory('/main/output/strategy-knowledge/confluence-sync', runId))
      .toBe(`/main/output/strategy-knowledge/confluence-sync/runs/${runId}`)
  })

  it.each(['../escape', '/absolute', 'sync bad', '', 'a'.repeat(129)])('rejects unsafe identity %j', value => {
    expect(isRunId(value)).toBe(false)
    expect(() => resolveRunDirectory('/main/output/sync', value)).toThrow(/run id/i)
  })

  it('rejects an invalid random suffix instead of weakening the identity contract', () => {
    expect(() => createRunId({
      sourceId: 'cqt-feature-qa', release: '26.08',
      randomBytes: () => Buffer.from('short'),
    })).toThrow(/four random bytes/i)
  })
})
