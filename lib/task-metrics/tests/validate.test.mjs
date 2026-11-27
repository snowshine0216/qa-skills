import { describe, it, expect } from 'vitest'
import { validateTaskMetrics } from '../validate.mjs'
import { ownerExample, unavailableExample } from './fixtures.mjs'

const errorsOf = (record, opts) => validateTaskMetrics(record, opts)
const expectError = (record, pattern, opts) => expect(errorsOf(record, opts).join('\n')).toMatch(pattern)
const without = (record, key) => Object.fromEntries(Object.entries(record).filter(([k]) => k !== key))
const withAttempt = (record, i, patch) => ({ ...record, attempts: record.attempts.map((a, j) => (j === i ? { ...a, ...patch } : a)) })

describe('validateTaskMetrics: valid records', () => {
  it('accepts the owner example from SPEC D3', () => {
    expect(errorsOf(ownerExample())).toEqual([])
  })

  it('accepts an unavailable-cost record with every cost null', () => {
    expect(errorsOf(unavailableExample())).toEqual([])
  })

  it('accepts a record without context', () => {
    expect(errorsOf(without(ownerExample(), 'context'))).toEqual([])
  })

  it('accepts a review_run with a null agent_verdict and a skill without product build', () => {
    expect(errorsOf({ ...ownerExample(), task_type: 'review_run', agent_verdict: null, build_id: null, platform_version: null })).toEqual([])
  })

  it('accepts settled evaluation values and a reported cost source', () => {
    const r = { ...ownerExample(), reference_verdict: 'IMAGE', llm_cost_source: 'reported', evaluation: { outcome_correct: true, evidence_sufficient: false, failure_category: 'IMAGE' } }
    expect(errorsOf(r)).toEqual([])
  })

  it('accepts a UTC Z timestamp and fractional seconds', () => {
    expect(errorsOf({ ...ownerExample(), recorded_at: '2026-11-26T04:40:00.123Z' })).toEqual([])
  })

  it('does not mutate the record', () => {
    const r = Object.freeze(ownerExample())
    expect(() => errorsOf(r)).not.toThrow()
  })
})

describe('validateTaskMetrics: shape', () => {
  it('rejects a non-object', () => {
    expect(errorsOf(null)).toEqual(['(root): must be an object'])
    expect(errorsOf([])).toEqual(['(root): must be an object'])
  })

  it('rejects a wrong schema id', () => {
    expectError({ ...ownerExample(), schema: 'qa-task-metrics/v2' }, /schema: must be "qa-task-metrics\/v1"/)
  })

  it.each([
    'schema', 'skill', 'task_id', 'run_id', 'task_type', 'model', 'harness_version', 'product_area', 'build_id',
    'platform_version', 'agent_verdict', 'reference_verdict', 'evidence', 'round_id', 'attempt', 'attempts',
    'human_intervention_minutes', 'elapsed_seconds', 'llm_cost_usd', 'llm_cost_source', 'evaluation', 'recorded_at',
  ])('rejects a missing %s', (key) => {
    expectError(without(ownerExample(), key), new RegExp(`${key}: is required`))
  })

  it('rejects an unknown top-level key', () => {
    expectError({ ...ownerExample(), extra: 1 }, /extra: unknown key/)
  })

  it('rejects an empty required string', () => {
    expectError({ ...ownerExample(), task_id: '' }, /task_id: must be a non-empty string/)
  })

  it('rejects null for a non-nullable field', () => {
    expectError({ ...ownerExample(), model: null }, /model: must be a non-empty string/)
  })

  it('accepts a verify_batch (defect-verify batch overhead) with a null agent_verdict', () => {
    expect(errorsOf({ ...ownerExample(), task_type: 'verify_batch', agent_verdict: null })).toEqual([])
  })

  it('rejects a null agent_verdict outside a review_run', () => {
    expectError({ ...ownerExample(), agent_verdict: null }, /agent_verdict: may be null only for a review_run/)
  })

  it('rejects an unknown cost source', () => {
    expectError({ ...ownerExample(), llm_cost_source: 'guessed' }, /llm_cost_source: must be one of transcript, reported, backfill, unavailable/)
  })

  it('rejects a missing, extra or mistyped evaluation field', () => {
    expectError({ ...ownerExample(), evaluation: { outcome_correct: null, evidence_sufficient: null } }, /evaluation.failure_category: is required/)
    expectError({ ...ownerExample(), evaluation: { ...ownerExample().evaluation, extra: 1 } }, /evaluation.extra: unknown key/)
    expectError({ ...ownerExample(), evaluation: { ...ownerExample().evaluation, outcome_correct: 'yes' } }, /evaluation.outcome_correct: must be a boolean or null/)
    expectError({ ...ownerExample(), evaluation: { ...ownerExample().evaluation, failure_category: 3 } }, /evaluation.failure_category: must be a string or null/)
  })
})

describe('validateTaskMetrics: numbers', () => {
  it('rejects a negative number anywhere', () => {
    expectError({ ...ownerExample(), human_intervention_minutes: -1 }, /human_intervention_minutes: must not be negative/)
    expectError({ ...ownerExample(), context: { ...ownerExample().context, build: -400 } }, /context.build: must not be negative/)
  })

  it('rejects a non-finite number', () => {
    expectError({ ...ownerExample(), human_intervention_minutes: Number.NaN }, /human_intervention_minutes: must be a finite number/)
  })

  it('rejects an llm_cost_usd of null unless the source is unavailable', () => {
    expectError({ ...ownerExample(), llm_cost_usd: null }, /llm_cost_usd: may be null only when llm_cost_source is unavailable/)
  })

  it('rejects a cost when the source is unavailable', () => {
    expectError({ ...unavailableExample(), llm_cost_usd: 0.82 }, /llm_cost_usd: must be null when llm_cost_source is unavailable/)
    expectError(withAttempt(unavailableExample(), 0, { llm_cost_usd: 0.31 }), /attempts\[0\].llm_cost_usd: must be null when llm_cost_source is unavailable/)
  })
})

describe('validateTaskMetrics: attempts', () => {
  it('rejects attempt different from attempts.length', () => {
    expectError({ ...ownerExample(), attempt: 1 }, /attempt: must equal attempts.length \(2\)/)
  })

  it('rejects an empty attempts list', () => {
    expectError({ ...ownerExample(), attempt: 0, attempts: [], elapsed_seconds: 0, llm_cost_usd: 0 }, /attempts: must hold at least one attempt/)
  })

  it('rejects an attempt number out of order', () => {
    expectError(withAttempt(ownerExample(), 1, { n: 3 }), /attempts\[1\].n: must be 2/)
  })

  it('rejects a missing or unknown attempt key', () => {
    const { kind, ...noKind } = ownerExample().attempts[0]
    expectError({ ...ownerExample(), attempts: [noKind, ownerExample().attempts[1]] }, /attempts\[0\].kind: is required/)
    expectError(withAttempt(ownerExample(), 0, { extra: 1 }), /attempts\[0\].extra: unknown key/)
  })

  it('rejects an attempt cost of null when the source is known', () => {
    expectError(withAttempt(ownerExample(), 0, { llm_cost_usd: null }), /attempts\[0\].llm_cost_usd: may be null only when llm_cost_source is unavailable/)
  })

  it('rejects a top-level elapsed time that is not the attempt sum', () => {
    expectError({ ...ownerExample(), elapsed_seconds: 241 }, /elapsed_seconds: must equal the sum over attempts \(240\)/)
  })

  it('rejects a top-level cost that is not the attempt sum, within 1e-6', () => {
    expectError({ ...ownerExample(), llm_cost_usd: 0.83 }, /llm_cost_usd: must equal the sum over attempts \(0.82\)/)
    expect(errorsOf({ ...ownerExample(), llm_cost_usd: 0.8200004 })).toEqual([])
  })
})

describe('validateTaskMetrics: timestamps', () => {
  it.each(['2026-11-26T12:40:00', '2026-11-26', 'yesterday', '2026-13-40T12:40:00+08:00'])('rejects recorded_at %s', (value) => {
    expectError({ ...ownerExample(), recorded_at: value }, /recorded_at: must be an ISO-8601 timestamp with an offset/)
  })

  it('rejects an attempt timestamp without offset', () => {
    expectError(withAttempt(ownerExample(), 1, { ended_at: '2026-11-26T12:36:50' }), /attempts\[1\].ended_at: must be an ISO-8601 timestamp with an offset/)
  })
})

describe('validateTaskMetrics: evidence paths', () => {
  it.each([
    ['/etc/passwd', /evidence\[0\]: must be a relative path/],
    ['C:\\runs\\x.json', /evidence\[0\]: must be a relative path/],
    ['\\\\host\\share', /evidence\[0\]: must be a relative path/],
    ['../other/x.json', /evidence\[0\]: must stay inside the run folder/],
    ['cases/../../x.json', /evidence\[0\]: must stay inside the run folder/],
    ['cases\\..\\x.json', /evidence\[0\]: must stay inside the run folder/],
    ['', /evidence\[0\]: must be a non-empty string/],
  ])('rejects %s', (path, pattern) => {
    expectError({ ...ownerExample(), evidence: [path] }, pattern)
  })

  it('rejects a non-array evidence', () => {
    expectError({ ...ownerExample(), evidence: 'cases/x.json' }, /evidence: must be an array/)
  })

  it('accepts a path whose name merely contains two dots', () => {
    expect(errorsOf({ ...ownerExample(), evidence: ['cases/a..b.json'] })).toEqual([])
  })
})

describe('validateTaskMetrics: context', () => {
  it('rejects a nested value in context', () => {
    expectError({ ...ownerExample(), context: { round: { id: 1 } } }, /context.round: must be a string, number or null/)
  })

  it('rejects a non-object context', () => {
    expectError({ ...ownerExample(), context: ['grid'] }, /context: must be a flat object/)
  })

  it('accepts null values in context', () => {
    expect(errorsOf({ ...ownerExample(), context: { pipeline: 'grid', build: null } })).toEqual([])
  })
})

describe('validateTaskMetrics: secrets', () => {
  it('rejects a password in a string value', () => {
    expectError({ ...ownerExample(), context: { url: 'https://lib/?password=hunter2' } }, /context.url: holds a secret/)
  })

  it('rejects a URL with userinfo credentials in an attempt outcome', () => {
    expectError(withAttempt(ownerExample(), 0, { outcome: 'ran on https://admin:pw@host/x' }), /attempts\[0\].outcome: holds a secret/)
  })

  it('rejects a bearer token in an evidence path', () => {
    expectError({ ...ownerExample(), evidence: ['Bearer abc.def'] }, /evidence\[0\]: holds a secret/)
  })

  it('rejects a credential key in context', () => {
    expectError({ ...ownerExample(), context: { password: 'x' } }, /context.password: credential key/)
  })

  it('rejects an object flagged secret by qa-review', () => {
    expectError({ ...ownerExample(), evaluation: { ...ownerExample().evaluation, failure_category: { value: 'x', secret: true } } }, /evaluation.failure_category: holds a secret/)
  })
})

describe('validateTaskMetrics: attempt thinking_effort (SPEC-nft-tab-layout L5)', () => {
  it('accepts one level or distinct levels joined by /, and an attempt without it', () => {
    expect(errorsOf(withAttempt(ownerExample(), 0, { thinking_effort: 'high' }))).toEqual([])
    expect(errorsOf(withAttempt(ownerExample(), 1, { thinking_effort: 'high/xhigh' }))).toEqual([])
    expect(errorsOf(ownerExample())).toEqual([])
  })

  it.each([null, '', 'High', 'h', 'high/', 'high//low', 'high xhigh', 'abcdefghijk', 3, ['high']])('rejects thinking_effort %j', (value) => {
    expectError(withAttempt(ownerExample(), 0, { thinking_effort: value }), /attempts\[0\]\.thinking_effort: must be one effort level or levels joined by \//)
  })
})

describe('validateTaskMetrics: run folder', () => {
  it('accepts an evidence path inside the given run folder', () => {
    expect(errorsOf(ownerExample(), { runDir: '/tmp/run' })).toEqual([])
  })
})
