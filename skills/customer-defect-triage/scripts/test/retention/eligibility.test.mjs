import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { eligibleForDeletion } from '../../lib/retention/index.mjs'

const FIXTURE = JSON.parse(readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../fixtures/redaction-retention-boundaries.json'),
  'utf8',
))
const NOW = FIXTURE.now
const DAY_MS = 24 * 60 * 60 * 1000
const iso = (ms) => new Date(ms).toISOString()
const daysBefore = (days, plusMs = 0) => iso(Date.parse(NOW) - days * DAY_MS + plusMs)
const addUtcMonths = (stamp, months) => {
  const date = new Date(stamp)
  return new Date(Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth() + months,
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  )).toISOString()
}

describe('eligibleForDeletion horizons', () => {
  it.each([
    ['sanitized-trace', 'eligibleAt', daysBefore(90, 1), false],
    ['sanitized-trace', 'eligibleAt', daysBefore(90, 0), true],
    ['sanitized-trace', 'eligibleAt', daysBefore(90, -1), true],
    ['sanitized-cost', 'eligibleAt', daysBefore(90, 0), true],
    ['prompt-input', 'eligibleAt', daysBefore(90, 0), true],
    ['structured-model-output', 'eligibleAt', daysBefore(90, 0), true],
    ['proposal-outcome', 'closedAt', daysBefore(400, 1), false],
    ['proposal-outcome', 'closedAt', daysBefore(400, 0), true],
    ['proposal-outcome', 'closedAt', daysBefore(400, -1), true],
    ['human-override', 'closedAt', daysBefore(400, 0), true],
    ['processed-by', 'closedAt', daysBefore(400, 0), true],
    ['jira-receipt', 'closedAt', daysBefore(400, 0), true],
    ['linked-audit', 'closedAt', daysBefore(400, 0), true],
    ['aggregate-report', 'eligibleAt', iso(Date.parse(addUtcMonths(NOW, -24)) + 1), false],
    ['aggregate-report', 'eligibleAt', addUtcMonths(NOW, -24), true],
    ['aggregate-report', 'eligibleAt', iso(Date.parse(addUtcMonths(NOW, -24)) - 1), true],
    ['version-registry', 'eligibleAt', addUtcMonths(NOW, -24), true],
    ['calibration-summary', 'eligibleAt', addUtcMonths(NOW, -24), true],
    ['deletion-manifest', 'eligibleAt', addUtcMonths(NOW, -24), true],
  ])('%s at %s=%s eligible=%s', (kind, field, stamp, expected) => {
    expect(eligibleForDeletion({
      artifact: { id: `${kind}-${field}`, kind, [field]: stamp },
      now: NOW,
      holds: [],
    })).toBe(expected)
  })
})

describe('eligibleForDeletion holds', () => {
  const pastTrace = {
    id: 'held-trace',
    kind: 'sanitized-trace',
    eligibleAt: daysBefore(90, -1),
  }

  it.each(['unresolved', 'open', 'investigation'])(
    'keeps a past-horizon artifact under an %s hold',
    (kind) => {
      expect(eligibleForDeletion({
        artifact: pastTrace,
        now: NOW,
        holds: [{ kind, artifactId: pastTrace.id, resolved: false }],
      })).toBe(false)
    },
  )

  it('deletes after an investigation hold is resolved', () => {
    expect(eligibleForDeletion({
      artifact: pastTrace,
      now: NOW,
      holds: [{ kind: 'investigation', artifactId: pastTrace.id, resolved: true }],
    })).toBe(true)
  })

  it('ignores a hold that names a different artifact', () => {
    expect(eligibleForDeletion({
      artifact: pastTrace,
      now: NOW,
      holds: [{ kind: 'investigation', artifactId: 'other', resolved: false }],
    })).toBe(true)
  })

  it.each(['unresolved-command', 'uncertain-write', 'open-lifecycle'])(
    'never time-deletes %s evidence',
    (kind) => {
      expect(eligibleForDeletion({
        artifact: { id: kind, kind, eligibleAt: '2020-01-01T00:00:00.000Z' },
        now: NOW,
        holds: [],
      })).toBe(false)
    },
  )
})

describe('eligibleForDeletion fixture boundaries', () => {
  it('matches every fixture expected keep/delete/quarantine outcome', () => {
    for (const artifact of FIXTURE.artifacts) {
      const eligible = eligibleForDeletion({ artifact, now: FIXTURE.now, holds: FIXTURE.holds })
      expect(eligible, artifact.id).toBe(artifact.expected === 'delete')
    }
  })
})
