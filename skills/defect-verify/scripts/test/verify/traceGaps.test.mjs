import { describe, it, expect } from 'vitest'
import { artifactGaps, expectedStages, renderGapWarning, traceGaps } from '../../lib/verify/traceGaps.mjs'

const FULL = ['read-ticket', 'build-inclusion', 'case-list', 'approve-cases', 'browser-confirm', 'verdict', 'approve-verdict', 'comment', 'apply']
const AUTO = FULL.filter((s) => s !== 'approve-cases' && s !== 'approve-verdict')
const stage = (name, lifecycle, s = '00:00') => ({ kind: 'stage', stage: name, lifecycle, ts: `2026-11-26T10:${s}.000Z` })
const closed = (names, closing = 'close') => names.flatMap((n) => [stage(n, 'open'), stage(n, closing, '00:30')])

describe('expectedStages', () => {
  it('a verdict run expects all nine stages', () => {
    for (const verdict of ['FIXED', 'NOT_FIXED', 'BLOCKED']) expect(expectedStages(verdict)).toEqual(FULL)
  })
  it('an auto-mode verdict run expects no approve-cases or approve-verdict (no human gate)', () => {
    for (const verdict of ['FIXED', 'NOT_FIXED', 'BLOCKED', 'NOT_TESTABLE']) expect(expectedStages(verdict, 'auto')).toEqual(AUTO)
  })
  it('an interactive (or legacy, mode unknown) NOT_TESTABLE run expects every stage, like the other verdicts (V3.5)', () => {
    expect(expectedStages('NOT_TESTABLE', 'interactive')).toEqual(FULL)
    expect(expectedStages('NOT_TESTABLE')).toEqual(FULL)
  })
  it('an auto-mode NOT_TESTABLE run with browser-confirm skipped and no human gates is complete', () => {
    const trace = [...closed(['read-ticket', 'build-inclusion', 'case-list']), ...closed(['browser-confirm'], 'skipped'), ...closed(['verdict', 'comment', 'apply'])]
    expect(traceGaps({ trace, verdict: 'NOT_TESTABLE', mode: 'auto' })).toEqual({ trace_complete: 1, stages_missing: 0 })
  })
  it('an auto-mode FIXED run without the human gates is complete', () => {
    expect(traceGaps({ trace: closed(AUTO), verdict: 'FIXED', mode: 'auto' })).toEqual({ trace_complete: 1, stages_missing: 0 })
  })
  it('a SKIPPED run expects the same two stages in either mode', () => {
    expect(expectedStages('SKIPPED', 'auto')).toEqual(['read-ticket', 'build-inclusion'])
  })
  it('a NO_ENV run expects the same two stages as SKIPPED in either mode', () => {
    expect(expectedStages('NO_ENV', 'auto')).toEqual(['read-ticket', 'build-inclusion'])
    expect(expectedStages('NO_ENV')).toEqual(['read-ticket', 'build-inclusion'])
  })
  it('a SKIPPED run expects only read-ticket and build-inclusion', () => {
    expect(expectedStages('SKIPPED')).toEqual(['read-ticket', 'build-inclusion'])
  })
})

describe('traceGaps', () => {
  it('a full run is complete', () => {
    expect(traceGaps({ trace: closed(FULL), verdict: 'FIXED' })).toEqual({ trace_complete: 1, stages_missing: 0 })
  })
  it('a run missing comment is incomplete by one', () => {
    expect(traceGaps({ trace: closed(FULL.filter((n) => n !== 'comment')), verdict: 'NOT_FIXED' })).toEqual({ trace_complete: 0, stages_missing: 1 })
  })
  it('a SKIPPED run with its two stages is complete', () => {
    expect(traceGaps({ trace: closed(['read-ticket', 'build-inclusion']), verdict: 'SKIPPED' })).toEqual({ trace_complete: 1, stages_missing: 0 })
  })
  it('a stage closed failed or skipped counts as present', () => {
    const trace = [...closed(['read-ticket'], 'fail'), ...closed(['build-inclusion'], 'skip')]
    expect(traceGaps({ trace, verdict: 'SKIPPED' })).toEqual({ trace_complete: 1, stages_missing: 0 })
  })
  it('an empty trace misses every expected stage', () => {
    expect(traceGaps({ trace: [], verdict: 'BLOCKED' })).toEqual({ trace_complete: 0, stages_missing: 9 })
  })
})

describe('artifactGaps', () => {
  const ALL = ['comment.json', 'comment-receipt.json', 'apply.json', 'cases.json', 'inclusion.json']
  it('names each artifact whose stage was not recorded', () => {
    expect(artifactGaps({ trace: [], files: ALL, screenshots: 2 })).toEqual([
      { file: 'comment.json', stage: 'comment' }, { file: 'comment-receipt.json', stage: 'comment' },
      { file: 'apply.json', stage: 'apply' }, { file: 'cases.json', stage: 'case-list' },
      { file: 'inclusion.json', stage: 'build-inclusion' }, { file: 'screenshots/', stage: 'browser-confirm' },
    ])
  })
  it('is empty when every artifact has its stage (any status)', () => {
    const trace = [...closed(['comment', 'apply', 'case-list']), ...closed(['build-inclusion'], 'fail'), stage('browser-confirm', 'open')]
    expect(artifactGaps({ trace, files: ALL, screenshots: 1 })).toEqual([])
  })
  it('ignores absent artifacts and other files', () => {
    expect(artifactGaps({ trace: [], files: ['results.json', 'trace.jsonl'], screenshots: 0 })).toEqual([])
  })
})

describe('renderGapWarning', () => {
  it('uses the agreed warning format', () => {
    expect(renderGapWarning({ file: 'comment.json', stage: 'comment' }))
      .toBe('defect-verify warning: comment.json exists but no comment step was recorded\n')
  })
})
