import { describe, expect, it } from 'vitest'
import { applyRetention } from '../../lib/retention/index.mjs'

const NOW = '2026-08-14T00:00:00.000Z'
const DAY_MS = 24 * 60 * 60 * 1000
const iso = (ms) => new Date(ms).toISOString()
const daysBefore = (days, plusMs = 0) => iso(Date.parse(NOW) - days * DAY_MS + plusMs)

const secretPayload = {
  issueKey: 'BCDA-2',
  note: 'raw comment body about INC99999',
}

describe('applyRetention', () => {
  it('reduces eligibility without mutating arguments and appends a content-free manifest', () => {
    const artifacts = [
      { id: 'keep', kind: 'sanitized-trace', eligibleAt: daysBefore(90, 1) },
      {
        id: 'delete', kind: 'sanitized-trace', eligibleAt: daysBefore(90, 0),
        payload: secretPayload,
      },
    ]
    const holds = [{ kind: 'investigation', artifactId: 'other', resolved: false }]
    const snapshot = structuredClone({ artifacts, holds })
    const appended = []

    const result = applyRetention({
      artifacts,
      holds,
      now: NOW,
      appendManifest: (entry) => {
        appended.push(entry)
        return entry
      },
    })

    expect(artifacts).toEqual(snapshot.artifacts)
    expect(holds).toEqual(snapshot.holds)
    expect(result.kept.map((row) => row.id)).toEqual(['keep'])
    expect(result.eligible.map((row) => row.id)).toEqual(['delete'])
    expect(appended).toHaveLength(1)
    expect(result.manifest).toEqual(appended[0])
    expect(result.manifest.classes[0]).toMatchObject({
      class: 'detailed-sanitized',
      count: 1,
    })
    expect(result.manifest.classes[0].hashes).toHaveLength(1)
    expect(result.manifest.classes[0].eligibleRange).toEqual({
      start: artifacts[1].eligibleAt,
      end: artifacts[1].eligibleAt,
    })
    expect(JSON.stringify(result.manifest)).not.toContain('INC99999')
    expect(JSON.stringify(result.manifest)).not.toContain('raw comment')
    expect(JSON.stringify(result.manifest)).not.toMatch(/"body"|"comment"/i)
  })

  it('quarantines residual redaction findings with category and JSON path only', () => {
    const result = applyRetention({
      now: NOW,
      artifacts: [
        {
          id: 'secret',
          kind: 'sanitized-trace',
          eligibleAt: daysBefore(90, -1),
          payload: { issueKey: 'BCDA-1', token: 'synthetic-token' },
        },
        {
          id: 'allowlist',
          kind: 'sanitized-trace',
          eligibleAt: daysBefore(90, -1),
          allowedPaths: ['issueKey'],
          payload: { issueKey: 'BCDA-1', customerName: 'Acme' },
        },
      ],
    })

    expect(result.eligible).toEqual([])
    expect(result.quarantined.map((row) => row.id).sort()).toEqual(['allowlist', 'secret'])
    expect(result.quarantined.find((row) => row.id === 'secret').findings).toEqual([
      { type: 'token', path: '$.token' },
    ])
    expect(result.quarantined.find((row) => row.id === 'allowlist').findings).toEqual([
      { type: 'disallowed-field', path: '$.customerName' },
    ])
    expect(JSON.stringify(result.quarantined)).not.toContain('synthetic-token')
    expect(JSON.stringify(result.quarantined)).not.toContain('Acme')
  })

  it('degrades health under disk pressure without shortening policy', () => {
    const artifacts = [
      { id: 'young', kind: 'sanitized-trace', eligibleAt: daysBefore(90, 1) },
      { id: 'old', kind: 'sanitized-trace', eligibleAt: daysBefore(90, 0) },
    ]
    const pressed = applyRetention({ artifacts, now: NOW, diskPressure: true })
    const normal = applyRetention({ artifacts, now: NOW, diskPressure: false })

    expect(pressed.health).toBe('degraded')
    expect(pressed.acceptNewWork).toBe(false)
    expect(pressed.policyShortened).toBe(false)
    expect(pressed.retentionHorizons).toBe('90d/400d/24m')
    expect(pressed.kept.map((row) => row.id)).toEqual(normal.kept.map((row) => row.id))
    expect(pressed.eligible.map((row) => row.id)).toEqual(normal.eligible.map((row) => row.id))
    expect(normal.health).toBe('ok')
    expect(normal.acceptNewWork).toBe(true)
  })
})
