// Provenance stamping — PURE.
//
// Both ends are stamped because VERSION is a RANGE, not a point: the root
// VERSION file bumps several times a day and NON-MONOTONICALLY (2026-07-24
// alone: 0.15.49 -> 0.15.51 -> 0.15.49 -> 0.15.52.0, moving backwards as
// parallel worktree branches merged out of order). BCIN-8194's run spanned
// 08:46 -> 13:23 that day, straddling three bumps. A single stamp would name a
// version the run only partly ran under.
import { describe, it, expect } from 'vitest'
import {
  buildStartProvenance,
  buildFinalizeProvenance,
  versionDrifted,
  PROVENANCE_SCHEMA_VERSION,
} from '../provenance.mjs'

describe('buildStartProvenance', () => {
  it('stamps version, git sha and flags', () => {
    expect(buildStartProvenance({
      version: '0.15.52.1',
      gitSha: 'e15cd3f1aaaabbbbccccddddeeeeffff00001111',
      flags: ['--dry-run', '--no-xf-audit'],
    })).toEqual({
      provenance_schema_version: PROVENANCE_SCHEMA_VERSION,
      version_at_start: '0.15.52.1',
      git_sha: 'e15cd3f1aaaabbbbccccddddeeeeffff00001111',
      flags: ['--dry-run', '--no-xf-audit'],
    })
  })

  it('records an unreadable version as null rather than guessing', () => {
    const stamped = buildStartProvenance({ version: '', gitSha: '', flags: [] })
    expect(stamped.version_at_start).toBeNull()
    expect(stamped.git_sha).toBeNull()
  })

  it('normalizes flags to a sorted, de-duplicated array so the fingerprint is stable', () => {
    expect(buildStartProvenance({ flags: ['--resume', '--dry-run', '--dry-run'] }).flags)
      .toEqual(['--dry-run', '--resume'])
  })

  it('coerces a non-array flags input to an empty array', () => {
    expect(buildStartProvenance({ flags: '--dry-run' }).flags).toEqual([])
    expect(buildStartProvenance({}).flags).toEqual([])
  })

  it('does not mutate the flags array it is given', () => {
    const flags = ['--b', '--a']
    buildStartProvenance({ flags })
    expect(flags).toEqual(['--b', '--a'])
  })
})

describe('buildFinalizeProvenance', () => {
  it('stamps the finalize version and marks no drift when it matches', () => {
    expect(buildFinalizeProvenance({ versionAtStart: '0.15.52.1', version: '0.15.52.1' }))
      .toEqual({ version_at_finalize: '0.15.52.1', version_drifted: false })
  })

  it('marks drift when the version moved FORWARD mid-run', () => {
    expect(buildFinalizeProvenance({ versionAtStart: '0.15.49', version: '0.15.52.0' }))
      .toEqual({ version_at_finalize: '0.15.52.0', version_drifted: true })
  })

  it('marks drift when the version moved BACKWARD mid-run — the real 2026-07-24 case', () => {
    expect(buildFinalizeProvenance({ versionAtStart: '0.15.51', version: '0.15.49' }))
      .toEqual({ version_at_finalize: '0.15.49', version_drifted: true })
  })

  it('cannot claim drift when the start version was never recorded', () => {
    expect(buildFinalizeProvenance({ versionAtStart: null, version: '0.15.52.1' }))
      .toEqual({ version_at_finalize: '0.15.52.1', version_drifted: false })
  })

  it('cannot claim drift when the finalize version is unreadable', () => {
    expect(buildFinalizeProvenance({ versionAtStart: '0.15.52.1', version: '' }))
      .toEqual({ version_at_finalize: null, version_drifted: false })
  })
})

describe('versionDrifted', () => {
  it('is false unless BOTH ends are known and differ', () => {
    expect(versionDrifted('0.15.49', '0.15.52.0')).toBe(true)
    expect(versionDrifted('0.15.49', '0.15.49')).toBe(false)
    expect(versionDrifted(null, '0.15.49')).toBe(false)
    expect(versionDrifted('0.15.49', null)).toBe(false)
    expect(versionDrifted(null, null)).toBe(false)
  })

  it('compares the FULL dotted string — 0.15.52.0 and 0.15.52.1 are different runs', () => {
    expect(versionDrifted('0.15.52.0', '0.15.52.1')).toBe(true)
  })
})
