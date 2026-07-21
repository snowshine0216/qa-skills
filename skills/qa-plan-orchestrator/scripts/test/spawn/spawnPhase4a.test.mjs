// Mirrored leaf test for scripts/lib/spawn/spawnPhase4a.mjs. The dispatch/
// assembly path (spawnPhase4aShards) and writePhase4aAssemblyLog already have
// deep CLI-level coverage in scripts/test/runPhase.phase4aAssemblyLog.test.mjs
// and scripts/test/runPhase.poisonCacheRepair.test.mjs (via the runPhase.mjs
// facade). buildPhase4aAssemblyHeader — the pure central-H1/metadata-table
// builder every assembled candidate draft is prefixed with — had no coverage
// anywhere.
import { describe, it, expect } from 'vitest'
import { buildPhase4aAssemblyHeader } from '../../lib/spawn/spawnPhase4a.mjs'

describe('buildPhase4aAssemblyHeader', () => {
  it('uses task.feature_summary as the H1 title when present', () => {
    const { h1 } = buildPhase4aAssemblyHeader('BCIN-1', { feature_summary: 'Advanced Sort on grid columns' })
    expect(h1).toBe('# Feature QA Plan (BCIN-1)')
  })

  it('falls back to the featureId itself when feature_summary is absent', () => {
    const { h1 } = buildPhase4aAssemblyHeader('BCIN-1', {})
    expect(h1).toBe('# Feature QA Plan (BCIN-1)')
  })

  it('renders the metadata table with the feature summary and target_release', () => {
    const { metadataTable } = buildPhase4aAssemblyHeader('BCIN-1', {
      feature_summary: 'Advanced Sort',
      target_release: '11.6.0900',
    })
    expect(metadataTable).toBe([
      '| Field | Value |',
      '| --- | --- |',
      '| Feature | Advanced Sort |',
      '| Target Release | 11.6.0900 |',
    ].join('\n'))
  })

  it('falls back from target_release to fix_version, then to "TBD", in that order', () => {
    expect(buildPhase4aAssemblyHeader('BCIN-1', { fix_version: '11.6.0800' }).metadataTable).toContain('| Target Release | 11.6.0800 |')
    expect(buildPhase4aAssemblyHeader('BCIN-1', {}).metadataTable).toContain('| Target Release | TBD |')
  })

  it('defaults task to {} when omitted entirely, without throwing', () => {
    expect(() => buildPhase4aAssemblyHeader('BCIN-1')).not.toThrow()
  })
})
