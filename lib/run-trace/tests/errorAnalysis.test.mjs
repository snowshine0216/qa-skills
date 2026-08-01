// A `skipped` step is NOT a health signal on its own.
//
// S4 emits four distinct `skipped` confluence paths meaning very different
// things — already_present, no_seed_url, no_page_id, missing_env — and four
// `failed` ones. Aggregating on status alone reports "4 skipped steps" and hides
// that one of them is an unset credential and another is a legitimately empty
// corpus hit. The outcome CODE is carried as the reason's leading token
// specifically so grouping can happen without parsing prose.
import { describe, it, expect } from 'vitest'
import { buildGateRecord, buildStageRecord, buildStepRecord } from '../events.mjs'
import { analyzeErrors, outcomeCodeOf } from '../errorAnalysis.mjs'

const TS = '2026-07-24T08:46:16.000Z'
const step = (name, status, reason, stage = 'phase0', attempt = 1) =>
  buildStepRecord({ stage, attempt, timestamp: TS, name, status, reason })

describe('outcomeCodeOf', () => {
  it('reads the leading token of a `<code>: <prose>` reason', () => {
    expect(outcomeCodeOf('no_seed_url: task.seed_confluence_url is absent')).toBe('no_seed_url')
    expect(outcomeCodeOf('http_error: confluence api returned HTTP 401')).toBe('http_error')
  })

  // Not every converted site carries a code — several S4 reasons are prose, and
  // recordFailedStep's is a raw error string. Inventing a code for those would
  // manufacture a grouping that does not exist.
  it('returns null for prose with no leading code', () => {
    expect(outcomeCodeOf('no relevant wiki knowledge found for BCIN-8194')).toBeNull()
    expect(outcomeCodeOf('TypeError: cannot read properties of undefined')).toBeNull()
    expect(outcomeCodeOf('wrote /runs/x/out.md.prompt.txt')).toBeNull()
  })

  it('returns null for an absent or non-string reason', () => {
    expect(outcomeCodeOf(null)).toBeNull()
    expect(outcomeCodeOf('')).toBeNull()
    expect(outcomeCodeOf({ reason: 'x: y' })).toBeNull()
  })

  it('rejects a capitalised or spaced leading word, so `TypeError:` is not read as a code', () => {
    expect(outcomeCodeOf('TypeError: boom')).toBeNull()
    expect(outcomeCodeOf('two words: boom')).toBeNull()
  })
})

describe('analyzeErrors — grouping by path, never by status alone', () => {
  it('separates two skipped steps with different outcome codes', () => {
    const records = [
      step('confluence_page_title', 'skipped', 'no_seed_url: the fetcher was never called'),
      step('confluence_page_title', 'skipped', 'missing_env: confluence credentials absent: apiToken', 'phase0', 2),
    ]
    const { steps_by_path: paths } = analyzeErrors({ traceRecords: records })

    expect(paths.map((path) => path.outcome_code)).toEqual(['missing_env', 'no_seed_url'])
    expect(paths.every((path) => path.count === 1)).toBe(true)
  })

  it('merges repeats of the same path and counts them', () => {
    const records = [
      step('confluence_page_title', 'skipped', 'no_seed_url: a'),
      step('confluence_page_title', 'skipped', 'no_seed_url: b', 'phase0', 2),
    ]
    const [path] = analyzeErrors({ traceRecords: records }).steps_by_path

    expect(path).toMatchObject({ step: 'confluence_page_title', status: 'skipped', outcome_code: 'no_seed_url', count: 2 })
    expect(path.stages).toEqual(['phase0::1', 'phase0::2'])
    expect(path.occurrences).toEqual([
      { stage: 'phase0', attempt: 1, key: 'phase0::1', reason: 'no_seed_url: a' },
      { stage: 'phase0', attempt: 2, key: 'phase0::2', reason: 'no_seed_url: b' },
    ])
  })

  it('does not merge the same code across two different statuses', () => {
    const records = [step('x', 'skipped', 'code_a: one'), step('x', 'failed', 'code_a: two')]

    expect(analyzeErrors({ traceRecords: records }).steps_by_path).toHaveLength(2)
  })

  it('groups uncoded reasons under a null code rather than dropping them', () => {
    const records = [step('wiki_knowledge_retrieval', 'skipped', 'no relevant wiki knowledge found')]
    const [path] = analyzeErrors({ traceRecords: records }).steps_by_path

    expect(path).toMatchObject({ outcome_code: null, count: 1 })
    expect(path.sample_reason).toBe('no relevant wiki knowledge found')
  })

  it('ignores ok steps — the analysis is of what did not simply work', () => {
    const records = [step('a', 'ok', 'fine'), step('b', 'failed', 'boom: x')]

    expect(analyzeErrors({ traceRecords: records }).steps_by_path.map((p) => p.step)).toEqual(['b'])
  })

  it('orders paths by count descending, then step, then status, then code', () => {
    const records = [
      step('zeta', 'failed', 'a_code: x'),
      step('alpha', 'skipped', 'b_code: y'),
      step('alpha', 'skipped', 'b_code: y', 'phase1'),
    ]
    const paths = analyzeErrors({ traceRecords: records }).steps_by_path

    expect(paths.map((path) => [path.step, path.count])).toEqual([['alpha', 2], ['zeta', 1]])
  })
})

describe('analyzeErrors — stages and gates', () => {
  it('lists every stage that recorded a fail, with its error text', () => {
    const records = [
      buildStageRecord({ stage: 'phase5a', attempt: 2, timestamp: TS, lifecycle: 'fail', error: 'Error: halted' }),
      buildStageRecord({ stage: 'phase0', attempt: 1, timestamp: TS, lifecycle: 'close' }),
    ]
    const { failed_stages: failed } = analyzeErrors({ traceRecords: records })

    expect(failed).toEqual([{ stage: 'phase5a', attempt: 2, key: 'phase5a::2', ts: TS, error: 'Error: halted' }])
  })

  it('lists failing validator gates with their violations, newest input order preserved by key', () => {
    const records = [
      buildGateRecord({ stage: 'phase5a', attempt: 1, timestamp: TS, gate: 'scenario_count', verdict: 'fail', violations: ['too few'] }),
      buildGateRecord({ stage: 'phase5a', attempt: 1, timestamp: TS, gate: 'grammar', verdict: 'pass' }),
    ]
    const { gate_failures: failures } = analyzeErrors({ traceRecords: records })

    expect(failures).toEqual([{ stage: 'phase5a', attempt: 1, key: 'phase5a::1', gate: 'scenario_count', ts: TS, violations: ['too few'] }])
  })

  it('returns empty sections rather than throwing on junk input', () => {
    expect(analyzeErrors()).toEqual({ failed_stages: [], gate_failures: [], steps_by_path: [] })
    expect(analyzeErrors({ traceRecords: [null, 7, { kind: 'step' }] })).toEqual({
      failed_stages: [], gate_failures: [], steps_by_path: [],
    })
  })
})
