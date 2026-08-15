// The gate, and the one property that makes it worth anything: ITS
// EXPECTATIONS NEVER COME FROM THE TRACE.
//
// A lost write and a stage that never ran are the SAME ABSENCE in trace.jsonl.
// A gate that asked the trace what the trace should contain would therefore
// pass on every run, including the ones where instrumentation silently died —
// which is the exact failure this plan exists to detect.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildGateRecord, buildIoRecord, buildStageRecord, buildStepRecord } from '../events.mjs'
import { buildLlmDispatch, buildLlmCompletion } from '../llm.mjs'
import {
  COMPLETENESS_VIOLATIONS,
  checkCompleteness,
  stageExpectations,
} from '../completeness.mjs'

const PIPELINE = Object.freeze([
  { gate: 'phase_0_runtime_setup', stage: 'phase0', index: 0 },
  { gate: 'phase_1_evidence_gathering', stage: 'phase1', index: 1 },
  { gate: 'phase_4a_subcategory_draft', stage: 'phase4a', index: 2 },
  { gate: 'phase_4c_compress', stage: 'phase4c', index: 3 },
])

const TS = '2026-07-24T08:46:16.060Z'
const TS2 = '2026-07-24T08:47:00.000Z'
const TS3 = '2026-07-24T08:47:30.000Z'
const TS4 = '2026-07-24T08:48:00.000Z'

const costOpen = (stage, attempt = 1, timestamp = TS) => ({ kind: 'start', stage, attempt, timestamp, lifecycle: 'open' })
const costEnd = (stage, lifecycle = 'close', attempt = 1, timestamp = TS2) =>
  ({ kind: 'end', stage, attempt, timestamp, lifecycle })

const stage = (s, lifecycle, attempt = 1) =>
  buildStageRecord({ stage: s, attempt, timestamp: TS, lifecycle })

const typesOf = (result) => result.violations.map((violation) => violation.type)

describe('stageExpectations — PHASE_ORDER x cost_events.jsonl, and nothing else', () => {
  it('reserves a row for every pipeline phase, including ones that never ran', () => {
    const expectations = stageExpectations({ pipeline: PIPELINE, costEvents: [costOpen('phase0'), costEnd('phase0')] })

    expect(expectations.map((entry) => entry.stage)).toEqual(['phase0', 'phase1', 'phase4a', 'phase4c'])
    expect(expectations.find((entry) => entry.stage === 'phase4c')).toMatchObject({ ran: false, attempts: [] })
  })

  it('records the end lifecycle the cost tracker observed, per attempt', () => {
    const costEvents = [
      costOpen('phase4a', 1), costEnd('phase4a', 'close', 1),
      costOpen('phase4a', 2), costEnd('phase4a', 'fail', 2),
    ]
    const phase4a = stageExpectations({ pipeline: PIPELINE, costEvents }).find((e) => e.stage === 'phase4a')

    expect(phase4a.attempts.map((a) => [a.attempt, a.ended, a.endLifecycle]))
      .toEqual([[1, true, 'close'], [2, true, 'fail']])
  })

  // A SPAWN IS A PAUSE, NOT A CRASH. run.sh exits 0 on SPAWN_MANIFEST without
  // calling the close hook, so open-with-no-close is the NORMAL shape of every
  // spawning phase — and the median run pauses at every one of them.
  it('marks an open with no end as not-ended rather than inventing a close', () => {
    const phase1 = stageExpectations({ pipeline: PIPELINE, costEvents: [costOpen('phase1')] })
      .find((entry) => entry.stage === 'phase1')

    expect(phase1.attempts).toEqual([expect.objectContaining({ attempt: 1, ended: false, endLifecycle: null })])
    expect(phase1.ran).toBe(true)
  })

  it('ignores cost events for a stage that is not in the pipeline', () => {
    const expectations = stageExpectations({ pipeline: PIPELINE, costEvents: [costOpen('phase_invented')] })

    expect(expectations.map((entry) => entry.stage)).toEqual(['phase0', 'phase1', 'phase4a', 'phase4c'])
  })

  it('survives malformed cost rows instead of throwing', () => {
    const costEvents = [null, 'not-an-object', { kind: 'start' }, costOpen('phase0')]

    expect(() => stageExpectations({ pipeline: PIPELINE, costEvents })).not.toThrow()
    expect(stageExpectations({ pipeline: PIPELINE, costEvents })[0].attempts).toHaveLength(1)
  })

  it('normalizes the attempt exactly as the cost tracker does, so keys join', () => {
    const expectations = stageExpectations({
      pipeline: PIPELINE,
      costEvents: [{ kind: 'start', stage: 'phase0', timestamp: TS, lifecycle: 'open' }],
    })

    expect(expectations[0].attempts[0]).toMatchObject({ attempt: 1, key: 'phase0::1' })
  })

  it('resets ended and endLifecycle on a later cost start so the last segment wins', () => {
    const reopened = stageExpectations({
      pipeline: PIPELINE,
      costEvents: [costOpen('phase4a'), costEnd('phase4a', 'fail'), costOpen('phase4a', 1, TS3)],
    }).find((entry) => entry.stage === 'phase4a')

    expect(reopened.attempts).toEqual([
      expect.objectContaining({ attempt: 1, ended: false, endLifecycle: null }),
    ])

    const closed = stageExpectations({
      pipeline: PIPELINE,
      costEvents: [
        costOpen('phase4a'), costEnd('phase4a', 'fail'),
        costOpen('phase4a', 1, TS3), costEnd('phase4a', 'close', 1, TS4),
      ],
    }).find((entry) => entry.stage === 'phase4a')

    expect(closed.attempts).toEqual([
      expect.objectContaining({ attempt: 1, ended: true, endLifecycle: 'close' }),
    ])
  })
})

describe('independence — the gate cannot be told what to expect by the trace', () => {
  it('takes no trace argument at all: expectations are identical with and without one', () => {
    const costEvents = [costOpen('phase0'), costEnd('phase0'), costOpen('phase1')]
    const bare = stageExpectations({ pipeline: PIPELINE, costEvents })
    const withTrace = stageExpectations({
      pipeline: PIPELINE,
      costEvents,
      traceRecords: [stage('phase0', 'open'), stage('phase4a', 'open'), stage('phase4a', 'close')],
    })

    expect(withTrace).toEqual(bare)
  })

  it('does not treat a trace-only stage as having run', () => {
    const expectations = stageExpectations({
      pipeline: PIPELINE,
      costEvents: [],
      traceRecords: [stage('phase0', 'open'), stage('phase0', 'close')],
    })

    expect(expectations.find((entry) => entry.stage === 'phase0')).toMatchObject({ ran: false, attempts: [] })
    expect(expectations.every((entry) => entry.ran === false && entry.attempts.length === 0)).toBe(true)
  })

  // The load-bearing fixture. phase4a RAN — cost_events says so, twice — and the
  // trace has nothing for it. That is either a lost write or dead
  // instrumentation, and either way it must be visible.
  it('raises untraced_stage for a stage present in cost_events and absent from the trace', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [costOpen('phase0'), costEnd('phase0'), costOpen('phase4a'), costEnd('phase4a')],
      traceRecords: [stage('phase0', 'open'), stage('phase0', 'close')],
      status: 'finalized',
    })

    expect(typesOf(result)).toEqual(['untraced_stage'])
    expect(result.violations[0]).toMatchObject({ stage: 'phase4a', attempt: 1, gate: 'phase_4a_subcategory_draft' })
    expect(result.verdict).toBe('fail')
  })

  // Import analysis, both halves of the gate. Neither may name the trace file,
  // the writer, or any read primitive: the gate is handed records, it never
  // fetches them, and it certainly never asks the file what it should contain.
  it('names neither trace.jsonl nor the writer anywhere in either gate module', () => {
    const here = dirname(fileURLToPath(import.meta.url))

    for (const name of ['completeness.mjs', 'completenessChecks.mjs']) {
      const source = readFileSync(join(here, '..', name), 'utf8')
      const code = source.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n')

      expect(code, name).not.toMatch(/trace\.jsonl|TRACE_FILENAME|writer\.mjs|readFile|reportIo/)
    }
  })

  it('imports only the pure cost-tracker key helpers, the llm fold and the status predicate', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const specifiers = ['completeness.mjs', 'completenessChecks.mjs'].flatMap((name) => [
      ...readFileSync(join(here, '..', name), 'utf8').matchAll(/from\s+['"]([^'"]+)['"]/g),
    ].map((match) => match[1]))

    expect([...new Set(specifiers)].sort()).toEqual([
      '../cost-tracker/lifecycle.mjs', './completenessChecks.mjs', './llm.mjs', './status.mjs',
    ])
  })
})

describe('checkCompleteness', () => {
  const cleanCost = [costOpen('phase0'), costEnd('phase0')]
  const cleanTrace = [stage('phase0', 'open'), stage('phase0', 'close')]

  it('passes with no violations on a fully traced run', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE, costEvents: cleanCost, traceRecords: cleanTrace, status: 'finalized',
    })

    expect(result).toMatchObject({ verdict: 'pass', evaluated: true, violations: [] })
  })

  // (b) again, at the gate rather than the expectation: a paused phase has an
  // `open` and no terminal row IN BOTH CHANNELS. That agreement is health.
  it('does NOT violate on a spawning phase with an open and no close', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [...cleanCost, costOpen('phase1')],
      traceRecords: [
        ...cleanTrace,
        stage('phase1', 'open'),
        buildStepRecord({ stage: 'phase1', attempt: 1, timestamp: TS, name: 'spawn_pause', status: 'ok' }),
      ],
      status: 'finalized',
    })

    expect(result.violations).toEqual([])
  })

  it('raises unclosed_stage when the cost tracker saw an end and the trace never recorded one', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [...cleanCost, costOpen('phase1'), costEnd('phase1', 'close')],
      traceRecords: [...cleanTrace, stage('phase1', 'open')],
      status: 'finalized',
    })

    expect(typesOf(result)).toEqual(['unclosed_stage'])
    expect(result.violations[0].detail).toContain('close')
  })

  it('accepts fail and skip as terminal trace rows, not only close', () => {
    for (const lifecycle of ['fail', 'skip']) {
      const result = checkCompleteness({
        pipeline: PIPELINE,
        costEvents: [costOpen('phase0'), costEnd('phase0', lifecycle)],
        traceRecords: [stage('phase0', 'open'), stage('phase0', lifecycle)],
        status: 'finalized',
      })

      expect(result.violations, lifecycle).toEqual([])
    }
  })

  // A resumed attempt legitimately re-enters beginPhaseTrace and appends a
  // SECOND `open` for the same key. Counting rows instead of keys would turn
  // every resume into a violation.
  it('is idempotent over duplicate stage opens for one key', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: cleanCost,
      traceRecords: [stage('phase0', 'open'), stage('phase0', 'open'), stage('phase0', 'close')],
      status: 'finalized',
    })

    expect(result.violations).toEqual([])
  })

  // Every rejected validation round renames its declared output to
  // `<name>.rejected-<ts>`, so the 2026-07-27 pilot's gate reported two
  // missing_declared_artifact violations for two archives that worked exactly as
  // designed. The archival now RE-DECLARES the moved path, so the gate can tell a
  // relocation from a loss without learning one skill's filename convention.
  it('does not raise missing_declared_artifact for an output that was relocated', () => {
    const declared = buildIoRecord({
      stage: 'phase0', attempt: 1, timestamp: TS, direction: 'out',
      path: '/runs/x/phase5a_review_output_r1.md', declared: true, present: false,
    })
    const relocation = buildIoRecord({
      stage: 'phase0', attempt: 1, timestamp: TS, direction: 'out',
      path: '/runs/x/phase5a_review_output_r1.md', declared: true, present: false,
      relocatedTo: '/runs/x/phase5a_review_output_r1.md.rejected-20260727_134126Z',
    })
    const destination = buildIoRecord({
      stage: 'phase0', attempt: 1, timestamp: TS, direction: 'out',
      path: '/runs/x/phase5a_review_output_r1.md.rejected-20260727_134126Z', declared: false, present: true,
    })
    const result = checkCompleteness({
      pipeline: PIPELINE, costEvents: cleanCost,
      traceRecords: [...cleanTrace, declared, relocation, destination], status: 'finalized',
    })

    expect(typesOf(result)).toEqual([])
  })

  it('raises missing_declared_artifact when a relocation destination was never observed present', () => {
    const source = buildIoRecord({
      stage: 'phase0', attempt: 1, timestamp: TS, direction: 'out', path: '/runs/x/a.md',
      declared: true, present: false, relocatedTo: '/runs/x/a.md.rejected-missing',
    })
    const result = checkCompleteness({
      pipeline: PIPELINE, costEvents: cleanCost, traceRecords: [...cleanTrace, source], status: 'finalized',
    })

    expect(typesOf(result)).toEqual(['missing_declared_artifact'])
  })

  it('accepts a relocation chain only when its terminal destination is present in the same attempt', () => {
    const output = (path, extra = {}) => buildIoRecord({
      stage: 'phase0', attempt: 1, timestamp: TS, direction: 'out', path,
      declared: path === '/runs/x/a.md', present: false, ...extra,
    })
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: cleanCost,
      traceRecords: [
        ...cleanTrace,
        output('/runs/x/a.md', { relocatedTo: '/runs/x/b.md' }),
        output('/runs/x/b.md', { relocatedTo: '/runs/x/c.md' }),
        output('/runs/x/c.md', { present: true }),
      ],
      status: 'finalized',
    })

    expect(typesOf(result)).toEqual([])
  })

  // The relocation set used to be keyed by PATH ALONE, so one archival
  // suppressed missing_declared_artifact for that path everywhere — across
  // attempts and across stages. The supersession rule for declared outputs
  // right beside it is scoped to `(key, path)`; same file, same concern, two
  // different scopes, and the wider one hid a real loss behind a real archival.
  it('scopes a relocation to the attempt that recorded it, so a later loss of the same path still reports', () => {
    const io = (attempt, extra) => buildIoRecord({
      stage: 'phase0', attempt, timestamp: TS, direction: 'out',
      path: '/runs/x/round_output.md', declared: true, present: false, ...extra,
    })
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [costOpen('phase0', 1), costEnd('phase0', 'close', 1), costOpen('phase0', 2), costEnd('phase0', 'close', 2)],
      traceRecords: [
        stage('phase0', 'open', 1), stage('phase0', 'close', 1),
        stage('phase0', 'open', 2), stage('phase0', 'close', 2),
        io(1, { relocatedTo: '/runs/x/round_output.md.rejected-20260727_134126Z' }),
        buildIoRecord({
          stage: 'phase0', attempt: 1, timestamp: TS, direction: 'out',
          path: '/runs/x/round_output.md.rejected-20260727_134126Z', declared: false, present: true,
        }),
        io(2),
      ],
      status: 'finalized',
    })

    expect(typesOf(result)).toEqual(['missing_declared_artifact'])
    expect(result.violations[0].attempt).toBe(2)
  })

  it('still raises it for a declared output with no relocation recorded', () => {
    const io = buildIoRecord({
      stage: 'phase0', attempt: 1, timestamp: TS, direction: 'out',
      path: '/runs/x/phase0_output.md', declared: true, present: false,
    })
    const result = checkCompleteness({
      pipeline: PIPELINE, costEvents: cleanCost, traceRecords: [...cleanTrace, io], status: 'finalized',
    })

    expect(typesOf(result)).toEqual(['missing_declared_artifact'])
    expect(result.violations[0].detail).toContain('phase0_output.md')
  })

  // A RETRIED attempt re-declares the SAME path on every round. BCIN-8194's
  // pilot carries six io records for qa_plan_final.md, all phase7::1: four
  // `present: false` from the failed promotion rounds, then two `present: true`
  // once the file landed. Reading each record as its own fact reported four
  // missing artifacts for a file that is on disk with a matching sha. The last
  // record for a `(key, path)` is the only one that is a fact about the run.
  const declaredOut = (path, present, attempt = 1) => buildIoRecord({
    stage: 'phase0', attempt, timestamp: TS, direction: 'out', path, declared: true, present,
  })

  it('clears a declared output that a later record for the same path says landed', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: cleanCost,
      traceRecords: [
        ...cleanTrace,
        declaredOut('/runs/x/qa_plan_final.md', false),
        declaredOut('/runs/x/qa_plan_final.md', false),
        declaredOut('/runs/x/qa_plan_final.md', true),
      ],
      status: 'finalized',
    })

    expect(result.violations).toEqual([])
  })

  it('raises ONE violation, not three, when the last of three records still says missing', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: cleanCost,
      traceRecords: [
        ...cleanTrace,
        declaredOut('/runs/x/qa_plan_final.md', false),
        declaredOut('/runs/x/qa_plan_final.md', true),
        declaredOut('/runs/x/qa_plan_final.md', false),
      ],
      status: 'finalized',
    })

    expect(typesOf(result)).toEqual(['missing_declared_artifact'])
  })

  // The fold is per `(key, path)`, not per path and not per key: two paths are
  // two promises, and one attempt's success says nothing about another's.
  it('folds per (key, path), so two missing paths stay two violations', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: cleanCost,
      traceRecords: [...cleanTrace, declaredOut('/runs/x/a.md', false), declaredOut('/runs/x/b.md', false)],
      status: 'finalized',
    })

    expect(typesOf(result)).toEqual(['missing_declared_artifact', 'missing_declared_artifact'])
    expect(result.violations.map((v) => v.detail).join(' ')).toMatch(/a\.md[\s\S]*b\.md/)
  })

  it('does not let one attempt landing the path clear another attempt that never did', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [costOpen('phase0', 1), costEnd('phase0', 'fail', 1), costOpen('phase0', 2), costEnd('phase0', 'close', 2)],
      traceRecords: [
        stage('phase0', 'open', 1), stage('phase0', 'fail', 1),
        stage('phase0', 'open', 2), stage('phase0', 'close', 2),
        declaredOut('/runs/x/out.md', false, 1),
        declaredOut('/runs/x/out.md', true, 2),
      ],
      status: 'finalized',
    })

    expect(typesOf(result)).toEqual(['missing_declared_artifact'])
    expect(result.violations[0]).toMatchObject({ attempt: 1 })
  })

  it('does not raise missing_declared_artifact for an optional Phase 7 wiki snapshot', () => {
    const pipeline = [{ gate: 'phase_7_finalization', stage: 'phase7', index: 0 }]
    const result = checkCompleteness({
      pipeline,
      costEvents: [costOpen('phase7'), costEnd('phase7')],
      traceRecords: [
        stage('phase7', 'open'),
        stage('phase7', 'close'),
        buildIoRecord({
          stage: 'phase7', attempt: 1, timestamp: TS, direction: 'out',
          path: '/runs/x/qa_plan_final.md', declared: true, present: true,
        }),
        buildIoRecord({
          stage: 'phase7', attempt: 1, timestamp: TS, direction: 'out',
          path: '/runs/x/context/wiki_article_KEY.md', declared: false, present: false,
        }),
      ],
      status: 'finalized',
    })

    expect(typesOf(result)).toEqual([])
  })

  it('does not judge a declared INPUT, nor an undeclared output, nor one that landed', () => {
    const rows = [
      buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: TS, direction: 'in', path: '/a', declared: true, present: false }),
      buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: TS, direction: 'out', path: '/b', declared: false, present: false }),
      buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: TS, direction: 'out', path: '/c', declared: true, present: true }),
    ]
    const result = checkCompleteness({
      pipeline: PIPELINE, costEvents: cleanCost, traceRecords: [...cleanTrace, ...rows], status: 'finalized',
    })

    expect(result.violations).toEqual([])
  })

  it('withholds judgement on an artifact whose stage has not ended', () => {
    const io = buildIoRecord({
      stage: 'phase1', attempt: 1, timestamp: TS, direction: 'out', path: '/pending.md', declared: true, present: false,
    })
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [...cleanCost, costOpen('phase1')],
      traceRecords: [...cleanTrace, stage('phase1', 'open'), io],
      status: 'finalized',
    })

    expect(result.violations).toEqual([])
  })

  const dispatchOnly = buildLlmDispatch({
    stage: 'phase0', attempt: 1, timestamp: TS, callId: 'phase0::1::drafter::out.md',
    agentId: 'drafter', outputPath: '/runs/x/out.md',
  })

  it('raises llm_call_without_output for a dispatch that never completed', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE, costEvents: cleanCost, traceRecords: [...cleanTrace, dispatchOnly], status: 'finalized',
    })

    expect(typesOf(result)).toEqual(['llm_call_without_output'])
    expect(result.violations[0].detail).toContain('phase0::1::drafter::out.md')
  })

  it('clears once the completion half arrives, because the fold is by call_id', () => {
    const completion = buildLlmCompletion({
      stage: 'phase0', attempt: 1, timestamp: TS2, callId: 'phase0::1::drafter::out.md',
      outputPath: '/runs/x/out.md',
    })
    const result = checkCompleteness({
      pipeline: PIPELINE, costEvents: cleanCost,
      traceRecords: [...cleanTrace, dispatchOnly, completion], status: 'finalized',
    })

    expect(result.violations).toEqual([])
  })

  it('does not judge a dispatch belonging to a stage that is still paused', () => {
    const pending = buildLlmDispatch({
      stage: 'phase1', attempt: 1, timestamp: TS, callId: 'phase1::1::drafter::p1.md',
      agentId: 'drafter', outputPath: '/runs/x/p1.md',
    })
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [...cleanCost, costOpen('phase1')],
      traceRecords: [...cleanTrace, stage('phase1', 'open'), pending],
      status: 'finalized',
    })

    expect(result.violations).toEqual([])
  })

  it('raises trace_write_loss from the sticky flag, which lives in a different file than the trace', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE, costEvents: cleanCost, traceRecords: cleanTrace, status: 'finalized',
      traceHealth: { writeFailures: [{ reason: 'EACCES: permission denied', at: TS }] },
    })

    expect(typesOf(result)).toEqual(['trace_write_loss'])
    expect(result.violations[0].detail).toContain('EACCES')
  })

  it('raises unparsable_trace_line for a truncated trailing record', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE, costEvents: cleanCost, traceRecords: cleanTrace, status: 'finalized',
      traceHealth: { unparsableLines: 1, linesTotal: 3 },
    })

    expect(typesOf(result)).toEqual(['unparsable_trace_line'])
  })

  // run.json is the file the sticky flag lives in, so when IT is the thing that
  // could not be read the gate loses its independent oracle and has no way to
  // know it. The violation is that loss, stated: it carries the path and the
  // reason, and it fires on the same run whose `writeFailures` is `[]` only
  // because nothing could look.
  it('raises run_state_unreadable when the state file could not be read', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE, costEvents: cleanCost, traceRecords: cleanTrace, status: 'unknown',
      runStateReadFailure: { path: '/runs/x/run.json', reason: '/runs/x/run.json is not parsable JSON (60 bytes)' },
    })

    expect(typesOf(result)).toEqual(['run_state_unreadable'])
    expect(result.violations[0].detail).toContain('/runs/x/run.json')
    expect(result.violations[0].detail).toContain('not parsable JSON')
    expect(result.verdict).toBe('fail')
  })

  it('raises nothing extra when the state file read fine', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE, costEvents: cleanCost, traceRecords: cleanTrace, status: 'finalized',
      runStateReadFailure: null,
    })

    expect(typesOf(result)).toEqual([])
  })

  it('only ever emits violation types from the closed set', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [costOpen('phase0'), costEnd('phase0'), costOpen('phase4a'), costEnd('phase4a')],
      traceRecords: [stage('phase0', 'open'), dispatchOnly],
      status: 'finalized',
      traceHealth: { unparsableLines: 2, writeFailures: [{ reason: 'nope' }] },
    })

    for (const type of typesOf(result)) expect(COMPLETENESS_VIOLATIONS).toContain(type)
    expect(result.violations.length).toBeGreaterThan(3)
  })

  it('orders violations by pipeline index, then attempt, then type — never by input order', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [
        costOpen('phase4a'), costEnd('phase4a'),
        costOpen('phase0'), costEnd('phase0'),
        costOpen('phase1'), costEnd('phase1'),
      ],
      traceRecords: [],
      status: 'finalized',
    })

    expect(result.violations.map((violation) => violation.stage)).toEqual(['phase0', 'phase1', 'phase4a'])
  })
})

describe('mid-flight runs are not broken runs', () => {
  it('returns not_yet_evaluated for in_progress, with no violations, however incomplete the trace', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [costOpen('phase0'), costEnd('phase0'), costOpen('phase4a'), costEnd('phase4a')],
      traceRecords: [],
      status: 'in_progress',
      traceHealth: { unparsableLines: 1 },
    })

    expect(result).toMatchObject({ verdict: 'not_yet_evaluated', evaluated: false, violations: [] })
    expect(result.reason).toMatch(/in_progress/)
  })

  // An abandoned run WILL NOT progress. Suppressing its gaps is the silence the
  // plan removes; three such runs are on disk right now.
  it('does evaluate an abandoned run', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [costOpen('phase0'), costEnd('phase0')],
      traceRecords: [],
      status: 'abandoned',
    })

    expect(result.evaluated).toBe(true)
    expect(typesOf(result)).toEqual(['untraced_stage'])
  })

  it('refuses to judge an unrecognized status', () => {
    const result = checkCompleteness({ pipeline: PIPELINE, costEvents: [], traceRecords: [], status: 'weird' })

    expect(result.verdict).toBe('not_yet_evaluated')
  })

  // The mirror image of the two cases above. `unknown` is not a live run and
  // not an unnameable one — it is a run whose state file could not be read, and
  // the whole point of naming it was to stop that from buying silence.
  it('does evaluate a run whose state file could not be read', () => {
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [costOpen('phase0'), costEnd('phase0')],
      traceRecords: [],
      status: 'unknown',
      runStateReadFailure: { path: '/runs/x/run.json', reason: 'EACCES' },
    })

    expect(result.evaluated).toBe(true)
    expect(typesOf(result)).toEqual(['untraced_stage', 'run_state_unreadable'])
  })
})

describe('gate records are evidence, not expectations', () => {
  it('does not treat a failing validator gate as a completeness violation', () => {
    const failing = buildGateRecord({
      stage: 'phase0', attempt: 1, timestamp: TS, gate: 'scenario_count', verdict: 'fail', violations: ['too few'],
    })
    const result = checkCompleteness({
      pipeline: PIPELINE,
      costEvents: [costOpen('phase0'), costEnd('phase0')],
      traceRecords: [stage('phase0', 'open'), stage('phase0', 'close'), failing],
      status: 'finalized',
    })

    expect(result.violations).toEqual([])
  })
})
