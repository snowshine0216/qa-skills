import { describe, expect, it } from 'vitest'
import { decideDiagnosis } from '../../lib/diagnosis/rca-gate.mjs'

const runtimeEvidence = {
  hooksInstalledAt: 1,
  action: { id: 'action-1', startedAt: 2, completedAt: 3 },
  network: [{ actionId: 'action-1', timestamp: 2, method: 'POST', url: '/api/run', status: 200 }],
  consoleEvents: [{ actionId: 'action-1', timestamp: 3, level: 'error', message: 'failed', source: null, stack: null }],
  networkArtifact: 'analysis/network/captures.json',
  consoleArtifact: 'analysis/console/events.json',
}

describe('diagnosis-only RCA gate', () => {
  it('starts diagnosis only after a confirmed successful in-house reproduction', () => {
    expect(decideDiagnosis({
      mode: 'reproduce-and-diagnose',
      inhouseStatus: 'reproduced-confirmed',
      runtimeEvidence,
    }))
      .toEqual({ start: true, mode: 'diagnosis-only' })
  })

  it.each(['artifact-only', 'reproduce-and-diagnose'])('does not start diagnosis without confirmation', (mode) => {
    expect(decideDiagnosis({ mode, inhouseStatus: 'not-reproduced' }).start).toBe(false)
  })

  it('does not start diagnosis without valid correlated runtime artifacts', () => {
    expect(decideDiagnosis({
      mode: 'reproduce-and-diagnose', inhouseStatus: 'reproduced-confirmed', runtimeEvidence: { valid: false },
    }).start).toBe(false)
  })
})
