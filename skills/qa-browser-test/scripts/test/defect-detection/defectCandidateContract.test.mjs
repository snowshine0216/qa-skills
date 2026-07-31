// skills/qa-browser-test/scripts/test/defect-detection/defectCandidateContract.test.mjs
// The C3 landing zone: the field name, the shape it carries, and the reader that
// turns an executor's `defect_candidates[]` back into ErrorSignal[].
import { describe, it, expect } from 'vitest'
import {
  DEFECT_CANDIDATE_FIELD,
  DEFECT_CANDIDATE_CHANNELS,
  defectCandidateContractProse,
  defectCandidateShapeExample,
  inspectDefectCandidates,
  readDefectCandidates,
} from '../../lib/defect-detection/defectCandidateContract.mjs'
import { coerceErrorSignal } from '../../lib/defect-detection/errorSignal.mjs'
import { normalizeCapture } from '../../lib/defect-detection/captureAdapter.mjs'

describe('the defect-candidate field', () => {
  it('is named defect_candidates and carries exactly the two C3 channels', () => {
    expect(DEFECT_CANDIDATE_FIELD).toBe('defect_candidates')
    expect([...DEFECT_CANDIDATE_CHANNELS]).toEqual(['console', 'network'])
  })

  it('names the field and every ErrorSignal key in the prose the executor reads', () => {
    const prose = defectCandidateContractProse()
    expect(prose).toContain('`defect_candidates`')
    for (const key of ['source', 'channel', 'level', 'url', 'status', 'message', 'ts']) {
      expect(prose).toContain(`\`${key}\``)
    }
    // The one fact C3 exists to record must not be collapsible into errors[].
    expect(prose).toContain('errors[]')
  })

  it('renders an example whose entries parse back as valid ErrorSignals', () => {
    const example = defectCandidateShapeExample()
    const parsed = JSON.parse(`{${example.replace(/,\s*$/, '')}}`)
    const entries = parsed[DEFECT_CANDIDATE_FIELD]
    expect(entries.length).toBeGreaterThan(0)
    for (const entry of entries) {
      expect(coerceErrorSignal(entry)).not.toBeNull()
      expect(entry.source).toBe(entry.channel)
    }
    // Both channels are exemplified — an executor copies what it is shown.
    expect(entries.map((e) => e.channel).sort()).toEqual(['console', 'network'])
  })
})

describe('readDefectCandidates', () => {
  it('returns [] for a result with no candidates, a non-array field, or no result at all', () => {
    expect(readDefectCandidates(null)).toEqual([])
    expect(readDefectCandidates({})).toEqual([])
    expect(readDefectCandidates({ defect_candidates: 'nope' })).toEqual([])
  })

  it('keeps well-formed candidates and drops entries with no usable channel', () => {
    const signals = readDefectCandidates({
      defect_candidates: [
        { channel: 'network', level: 'error', url: 'https://h/x.js', status: 404, message: 'Not Found', ts: 3 },
        { channel: 'invariant', level: 'error', url: '', status: null, message: 'inv broke', ts: 4 },
        { channel: 'console', level: 'error', url: '', status: null, message: 'TypeError: x', ts: 1 },
      ],
    })
    expect(signals.map((s) => s.message)).toEqual(['Not Found', 'TypeError: x'])
  })

  it('retains the required source while projecting valid console and network candidates to ErrorSignals', () => {
    const inspected = inspectDefectCandidates({
      defect_candidates: [
        { source: 'console', channel: 'console', url: '', status: null, message: 'TypeError: x', ts: 1 },
        { source: 'network', channel: 'network', url: 'https://h/x.js', status: 404, message: 'Not Found', ts: 2 },
      ],
    })
    expect(inspected.candidates.map((candidate) => candidate.source)).toEqual(['console', 'network'])
    expect(inspected.signals.map((signal) => signal.channel)).toEqual(['console', 'network'])
    expect(inspected.failures).toEqual([])
  })

  it('reports malformed entries and source/channel disagreements instead of silently dropping them', () => {
    const inspected = inspectDefectCandidates({
      defect_candidates: [
        { source: 'network', channel: 'console', message: 'mismatch', ts: 1 },
        { source: 'invariant', message: 'unknown source', ts: 2 },
      ],
    })
    expect(inspected.rawCount).toBe(2)
    expect(inspected.signals).toEqual([])
    expect(inspected.failures).toEqual([
      { code: 'DEFECT_CANDIDATE_MALFORMED', candidate_index: 0, detail: 'source and channel disagree' },
      { code: 'DEFECT_CANDIDATE_MALFORMED', candidate_index: 1, detail: 'source/channel must be console or network' },
    ])
  })

  it('reports a present non-array field but treats an absent field as a compatible legacy result', () => {
    expect(inspectDefectCandidates({}).failures).toEqual([])
    expect(inspectDefectCandidates({ defect_candidates: 'nope' }).failures).toEqual([
      {
        code: 'DEFECT_CANDIDATE_FIELD_MALFORMED',
        candidate_index: null,
        detail: 'defect_candidates must be an array, got string',
      },
    ])
  })

  it('accepts normalizeCapture output verbatim — the schema and the detection logic are one shape', () => {
    const signals = normalizeCapture({
      consoleEvents: [{ kind: 'pageerror', text: 'TypeError: undefined is not a function' }],
      networkEvents: [{ kind: 'requestfinished', url: 'https://h/mstr-vi-react-105.js', status: 404, statusText: 'Not Found' }],
    })
    expect(signals.length).toBe(2)
    expect(readDefectCandidates({ [DEFECT_CANDIDATE_FIELD]: signals })).toEqual(signals)
  })
})

describe('coerceErrorSignal', () => {
  it('rejects a non-object, an unknown channel, and an entry identified by nothing', () => {
    expect(coerceErrorSignal(null)).toBeNull()
    expect(coerceErrorSignal('boom')).toBeNull()
    expect(coerceErrorSignal({ channel: 'invariant', message: 'x' })).toBeNull()
    expect(coerceErrorSignal({ channel: 'console', message: '   ', url: '' })).toBeNull()
  })

  it('fills the defaults an executor is most likely to omit without inventing identity', () => {
    expect(coerceErrorSignal({ channel: 'console', message: 'TypeError: x' })).toEqual({
      channel: 'console', level: 'error', url: '', status: null, message: 'TypeError: x', ts: 0,
    })
  })

  it('keeps a numeric status and drops a non-numeric one rather than guessing', () => {
    expect(coerceErrorSignal({ channel: 'network', url: 'https://h/x', status: '404', message: 'nf' }).status).toBeNull()
    expect(coerceErrorSignal({ channel: 'network', url: 'https://h/x', status: 404, message: 'nf' }).status).toBe(404)
  })

  it('normalizes level to the ErrorSignal enum, defaulting an unknown one to error', () => {
    expect(coerceErrorSignal({ channel: 'console', message: 'm', level: 'warning' }).level).toBe('warning')
    expect(coerceErrorSignal({ channel: 'console', message: 'm', level: 'catastrophe' }).level).toBe('error')
  })
})
