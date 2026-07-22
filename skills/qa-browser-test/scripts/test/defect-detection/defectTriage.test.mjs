import { describe, it, expect } from 'vitest'
import {
  dedupeDefectsByFingerprint,
  filterDefectsBySeverity,
  redactDefectForOutput,
  defectToSuggestion,
  decideDefectFiling,
} from '../../lib/defect-detection/defectTriage.mjs'

// Minimal valid defect factory
function makeDefect(overrides = {}) {
  return {
    detected_at: '2026-06-10T00:00:00.000Z',
    scenario_id: 'scenario-01',
    severity: 'high',
    title: 'Test defect title',
    fingerprint: 'abc123',
    source: 'console',
    observed: 'Button click does nothing',
    expected: 'Modal should open',
    evidence: {},
    triage_state: 'new',
    ...overrides,
  }
}

// ─────────────────────────────────────────────
// dedupeDefectsByFingerprint
// ─────────────────────────────────────────────

describe('dedupeDefectsByFingerprint', () => {
  it('collapses 3 same-fingerprint defects to 1 with occurrences:3', () => {
    const d1 = makeDefect({ fingerprint: 'fp1', detected_at: '2026-06-10T01:00:00.000Z' })
    const d2 = makeDefect({ fingerprint: 'fp1', detected_at: '2026-06-10T00:30:00.000Z', scenario_id: 'scenario-02' })
    const d3 = makeDefect({ fingerprint: 'fp1', detected_at: '2026-06-10T02:00:00.000Z', scenario_id: 'scenario-03' })
    const result = dedupeDefectsByFingerprint([d1, d2, d3])
    expect(result).toHaveLength(1)
    expect(result[0].occurrences).toBe(3)
  })

  it('keeps the earliest detected_at for same-fingerprint group', () => {
    const d1 = makeDefect({ fingerprint: 'fp1', detected_at: '2026-06-10T01:00:00.000Z' })
    const d2 = makeDefect({ fingerprint: 'fp1', detected_at: '2026-06-10T00:30:00.000Z' })
    const result = dedupeDefectsByFingerprint([d1, d2])
    expect(result[0].detected_at).toBe('2026-06-10T00:30:00.000Z')
  })

  it('keeps different-fingerprint defects as separate entries', () => {
    const d1 = makeDefect({ fingerprint: 'fp1' })
    const d2 = makeDefect({ fingerprint: 'fp2' })
    const result = dedupeDefectsByFingerprint([d1, d2])
    expect(result).toHaveLength(2)
  })

  it('returns a new array (does not mutate input)', () => {
    const defects = [makeDefect({ fingerprint: 'fp1' })]
    const result = dedupeDefectsByFingerprint(defects)
    expect(result).not.toBe(defects)
  })

  it('returns empty array for empty input', () => {
    expect(dedupeDefectsByFingerprint([])).toEqual([])
  })

  it('sets occurrences:1 for a single unique defect', () => {
    const result = dedupeDefectsByFingerprint([makeDefect()])
    expect(result[0].occurrences).toBe(1)
  })
})

// ─────────────────────────────────────────────
// filterDefectsBySeverity
// ─────────────────────────────────────────────

describe('filterDefectsBySeverity', () => {
  it('keeps critical and high when gate is "high" (default)', () => {
    const defects = [
      makeDefect({ severity: 'critical' }),
      makeDefect({ severity: 'high' }),
      makeDefect({ severity: 'medium' }),
      makeDefect({ severity: 'low' }),
    ]
    const result = filterDefectsBySeverity(defects)
    expect(result).toHaveLength(2)
    expect(result.map(d => d.severity)).toEqual(expect.arrayContaining(['critical', 'high']))
  })

  it('drops medium and low when gate is "high"', () => {
    const defects = [
      makeDefect({ severity: 'medium' }),
      makeDefect({ severity: 'low' }),
    ]
    expect(filterDefectsBySeverity(defects, 'high')).toHaveLength(0)
  })

  it('keeps medium and above when gate is "medium"', () => {
    const defects = [
      makeDefect({ severity: 'critical' }),
      makeDefect({ severity: 'high' }),
      makeDefect({ severity: 'medium' }),
      makeDefect({ severity: 'low' }),
    ]
    const result = filterDefectsBySeverity(defects, 'medium')
    expect(result).toHaveLength(3)
  })

  it('keeps all when gate is "low"', () => {
    const defects = [
      makeDefect({ severity: 'critical' }),
      makeDefect({ severity: 'high' }),
      makeDefect({ severity: 'medium' }),
      makeDefect({ severity: 'low' }),
    ]
    expect(filterDefectsBySeverity(defects, 'low')).toHaveLength(4)
  })

  it('returns a new array (does not mutate input)', () => {
    const defects = [makeDefect({ severity: 'critical' })]
    const result = filterDefectsBySeverity(defects, 'high')
    expect(result).not.toBe(defects)
  })
})

// ─────────────────────────────────────────────
// redactDefectForOutput
// ─────────────────────────────────────────────

describe('redactDefectForOutput', () => {
  it('redacts authToken= in evidence.network[0] URL', () => {
    const defect = makeDefect({
      evidence: {
        network: ['https://example.com/api?authToken=supersecrettoken123'],
      },
    })
    const result = redactDefectForOutput(defect)
    expect(result.evidence.network[0]).toContain('[REDACTED]')
    expect(result.evidence.network[0]).not.toContain('supersecrettoken123')
  })

  it('converts signal.channels Set to an Array', () => {
    const defect = makeDefect({
      signal: { type: 'console-error', message: 'err', channels: new Set(['console', 'network']) },
    })
    const result = redactDefectForOutput(defect)
    expect(Array.isArray(result.signal.channels)).toBe(true)
    expect(result.signal.channels).toEqual(expect.arrayContaining(['console', 'network']))
  })

  it('sets redaction_applied:true', () => {
    const result = redactDefectForOutput(makeDefect())
    expect(result.redaction_applied).toBe(true)
  })

  it('does not mutate the input defect', () => {
    const defect = makeDefect({ evidence: { url: 'https://x.com?authToken=abc' } })
    redactDefectForOutput(defect)
    expect(defect.evidence.url).toBe('https://x.com?authToken=abc')
  })

  it('leaves defect without signal unchanged (no signal key added)', () => {
    const defect = makeDefect() // no signal field
    const result = redactDefectForOutput(defect)
    expect('signal' in result).toBe(false)
  })

  it('handles signal with non-Set channels (plain array) without throwing', () => {
    const defect = makeDefect({
      signal: { type: 'console-error', channels: ['console'] },
    })
    const result = redactDefectForOutput(defect)
    expect(Array.isArray(result.signal.channels)).toBe(true)
  })
})

// ─────────────────────────────────────────────
// defectToSuggestion
// ─────────────────────────────────────────────

describe('defectToSuggestion', () => {
  it('returns the 3 required meta keys', () => {
    const defect = makeDefect({ title: 'Grid sort not working', severity: 'high' })
    const s = defectToSuggestion(defect, 1)
    expect(s.meta.category).toBe('product-defect')
    expect(s.meta.severity).toBe('high')
    expect(s.meta.suggested_issue_title).toBe('Grid sort not working')
  })

  it('sets number to the seq argument', () => {
    const s = defectToSuggestion(makeDefect(), 5)
    expect(s.number).toBe(5)
  })

  it('sets title to defect.title', () => {
    const defect = makeDefect({ title: 'Pagination broken' })
    expect(defectToSuggestion(defect, 1).title).toBe('Pagination broken')
  })

  it('body contains observed and expected', () => {
    const defect = makeDefect({
      observed: 'Nothing happens on click',
      expected: 'Modal opens',
    })
    const s = defectToSuggestion(defect, 1)
    expect(s.body).toContain('Nothing happens on click')
    expect(s.body).toContain('Modal opens')
  })

  it('body contains source', () => {
    const defect = makeDefect({ source: 'console-channel' })
    expect(defectToSuggestion(defect, 1).body).toContain('console-channel')
  })

  it('body includes inv_id when present', () => {
    const defect = makeDefect({ inv_id: 'INV-007' })
    expect(defectToSuggestion(defect, 1).body).toContain('INV-007')
  })

  it('body omits inv_id section when absent', () => {
    const defect = makeDefect()
    const s = defectToSuggestion(defect, 1)
    expect(s.body).not.toContain('INV-')
  })

  it('body references Evidence section', () => {
    const defect = makeDefect({ evidence: { screenshot: 'screen.png' } })
    expect(defectToSuggestion(defect, 1).body).toContain('Evidence')
  })
})

// ─────────────────────────────────────────────
// decideDefectFiling
// ─────────────────────────────────────────────

describe('decideDefectFiling', () => {
  it('returns file:false with reason "file-defects-not-enabled" when fileDefects is false', () => {
    const result = decideDefectFiling({ fileDefects: false, precisionMeasured: true })
    expect(result).toEqual({ file: false, reason: 'file-defects-not-enabled' })
  })

  it('returns file:false with reason "precision-gate-not-met" when fileDefects true but precisionMeasured false', () => {
    const result = decideDefectFiling({ fileDefects: true, precisionMeasured: false })
    expect(result).toEqual({ file: false, reason: 'precision-gate-not-met' })
  })

  it('returns file:true with reason null when both flags are true', () => {
    const result = decideDefectFiling({ fileDefects: true, precisionMeasured: true })
    expect(result).toEqual({ file: true, reason: null })
  })

  it('defaults to file:false when both flags are false', () => {
    const result = decideDefectFiling({ fileDefects: false, precisionMeasured: false })
    expect(result.file).toBe(false)
  })
})
