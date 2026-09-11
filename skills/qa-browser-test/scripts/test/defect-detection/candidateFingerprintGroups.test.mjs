import { describe, expect, it } from 'vitest'
import { computeFingerprint } from '../../lib/defect-detection/defectFingerprint.mjs'
import { groupSurvivingCandidates } from '../../lib/defect-detection/candidateFingerprintGroups.mjs'

const net = (url, status, ts = 1) => ({
  channel: 'network', level: 'error', url, status, message: 'failed', ts,
})

const fingerprintOf = (signal) => computeFingerprint({ source: signal.channel, signal })

describe('groupSurvivingCandidates', () => {
  it('groups repeated fingerprints while keeping each member evidence path', () => {
    const first = net('https://env/static/chunk-app.js', 404, 1)
    const second = net('https://env/static/chunk-app.js', 404, 9)
    const other = net('https://env/api/session', 401, 2)
    const candidates = [
      {
        signal: first,
        fingerprint: fingerprintOf(first),
        evidence_paths: ['scenarios/scenario-01/result.json'],
      },
      {
        signal: second,
        fingerprint: fingerprintOf(second),
        evidence_paths: ['scenarios/scenario-02/attempts/1/result.json'],
      },
      {
        signal: other,
        fingerprint: fingerprintOf(other),
        evidence_path: 'scenarios/scenario-03/result.json',
      },
    ]

    const groups = groupSurvivingCandidates(candidates)

    expect(groups).toEqual([
      {
        fingerprint: fingerprintOf(other),
        count: 1,
        representative: other,
        members: ['scenarios/scenario-03/result.json'],
      },
      {
        fingerprint: fingerprintOf(first),
        count: 2,
        representative: first,
        members: [
          'scenarios/scenario-01/result.json',
          'scenarios/scenario-02/attempts/1/result.json',
        ],
      },
    ].sort((a, b) => a.fingerprint.localeCompare(b.fingerprint)))
    expect(candidates).toHaveLength(3)
  })

  it('does not delete raw candidates when grouping an empty list', () => {
    expect(groupSurvivingCandidates([])).toEqual([])
  })
})
