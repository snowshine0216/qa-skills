import { describe, expect, it } from 'vitest'
import { resolveSyncDataPaths, resolveSyncRunPaths } from '../../lib/confluence-sync/syncLifecycle.mjs'

describe('canonical sync lifecycle paths', () => {
  it('uses the shared identity and main-output run root for a new production run', () => {
    const paths = resolveSyncRunPaths({
      mainRoot: '/main', sourceId: 'cqt-feature-qa', release: '26.08',
      now: () => new Date('2026-08-04T00:00:00.123Z'),
      randomBytes: () => Buffer.from('11111111', 'hex'),
    })
    const runId = 'cqt-feature-qa-26.08-20260804T000000123Z-11111111'
    expect(paths).toEqual({
      runId,
      runDir: `/main/output/strategy-knowledge/confluence-sync/runs/${runId}`,
      scratchDir: `/main/output/strategy-knowledge/confluence-sync/runs/${runId}/scratch`,
    })
  })

  it('stages mutable mirror and corpus data under authoritative main output', () => {
    expect(resolveSyncDataPaths({ mainRoot: '/main', sourceId: 'cqt-feature-qa' })).toEqual({
      outputDir: '/main/output/strategy-knowledge/confluence-sync/mirror/cqt-feature-qa',
      knowledgeRoot: '/main/output/strategy-knowledge/confluence-sync/staging',
    })
  })
})
