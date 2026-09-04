import { describe, expect, it } from 'vitest'
import { mergeTargetHistory, normalizeLegacyTerminalTargets } from '../../lib/containment/targetHistory.mjs'

describe('mergeTargetHistory', () => {
  it('unions retained matches by target and build number without mutating either input', () => {
    const fresh = [{ id: 'war', matches: [{ number: 4, result: 'RUNNING', version: 'v4' }] }]
    const cached = [{ id: 'war', matches: [{ number: 3, result: 'SUCCESS', version: 'v3' }] }]
    expect(mergeTargetHistory(fresh, cached)).toMatchObject([
      { id: 'war', matches: [{ number: 3, result: 'SUCCESS', version: 'v3' }, { number: 4, result: 'RUNNING', version: 'v4' }], first_seen: { number: 3 }, latest_successful: { number: 3 }, running: [{ number: 4 }], failed: [] },
    ])
    expect(fresh[0].matches).toHaveLength(1)
  })

  it('treats a Jenkins null result as in progress', () => {
    const targets = mergeTargetHistory([{ id: 'image', matches: [{ number: 5, result: null }] }])
    expect(targets[0].running).toEqual([expect.objectContaining({ number: 5, result: null, retained: true })])
  })

  it('separates fresh retained matches from aged-out historical observations using caller time', () => {
    const targets = mergeTargetHistory(
      [{ id: 'war', matches: [{ number: 4, result: 'SUCCESS', version: 'v4' }] }],
      [{ id: 'war', matches: [{ number: 3, result: 'SUCCESS', version: 'v3', observed_at: '2026-01-01T00:00:00Z' }, { number: 4, result: 'SUCCESS', version: 'v4', observed_at: '2026-01-01T00:00:00Z' }] }],
      { observedAt: '2026-01-02T00:00:00Z' },
    )
    expect(targets[0]).toMatchObject({ retained_count: 1, historical_count: 1, retention_gap: true })
    expect(targets[0].matches).toEqual(expect.arrayContaining([
      expect.objectContaining({ number: 3, retained: false, first_observed_at: '2026-01-01T00:00:00Z', last_observed_at: '2026-01-01T00:00:00Z' }),
      expect.objectContaining({ number: 4, retained: true, first_observed_at: '2026-01-01T00:00:00Z', last_observed_at: '2026-01-02T00:00:00Z' }),
    ]))
  })

  it('keys history by Jenkins build identity rather than mutable version or tag', () => {
    const targets = mergeTargetHistory(
      [{ id: 'war', matches: [{ number: 17, result: 'SUCCESS', version: '11.6.2' }] }],
      [{ id: 'war', matches: [{ number: 17, result: null, version: '11.6.1', observed_at: '2026-01-01T00:00:00Z' }] }],
      { observedAt: '2026-01-02T00:00:00Z' },
    )
    expect(targets[0]).toMatchObject({ retained_count: 1, historical_count: 0, retention_gap: false })
    expect(targets[0].matches).toEqual([expect.objectContaining({ number: 17, result: 'SUCCESS', version: '11.6.2' })])
  })

  it('preserves cached generic history flags through normalization after a resolution error', () => {
    const terminal = normalizeLegacyTerminalTargets({ targets: [{
      id: 'web-dossier-war', required: true, matches: [{ number: 17, result: 'SUCCESS', retained: false, first_observed_at: '2026-01-01T00:00:00Z', last_observed_at: '2026-01-01T00:00:00Z' }],
    }] }, [], '2026-01-02T00:00:00Z')
    expect(terminal.targets[0]).toMatchObject({ retained_count: 0, historical_count: 1, retention_gap: true })
    expect(terminal.targets[0].matches[0]).toMatchObject({ retained: false, first_observed_at: '2026-01-01T00:00:00Z', last_observed_at: '2026-01-01T00:00:00Z' })
  })

  it('normalizes a cached legacy terminal into configured generic target IDs without losing evidence', () => {
    const terminal = normalizeLegacyTerminalTargets({
      war: { number: 17, result: 'SUCCESS', warVersion: '11.6', evidence: { kind: 'source-ancestry', contains: true } },
      image: { number: 19, result: 'SUCCESS', dockerTag: 'image-11.6', evidence: { kind: 'embedded-artifact-reference' } },
      seen: true,
    }, [
      { id: 'web-dossier-war', kind: 'build', required: true },
      { id: 'web-dossier-image', kind: 'image', required: true },
    ], '2026-01-03T00:00:00Z')
    expect(terminal.seen).toBe(true)
    expect(terminal.war).toBeUndefined()
    expect(terminal.image).toBeUndefined()
    expect(terminal.targets[0].matches[0]).toMatchObject({ number: 17, version: '11.6', retained: false, first_observed_at: '2026-01-03T00:00:00Z', evidence: { kind: 'source-ancestry' } })
    expect(terminal.targets[1].matches[0]).toMatchObject({ number: 19, dockerTag: 'image-11.6', retained: false, evidence: { kind: 'embedded-artifact-reference' } })
  })
})
