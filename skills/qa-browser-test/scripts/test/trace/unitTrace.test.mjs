// B2 — the unit grain.
//
// A qa-browser-test run's real work is per-UNIT, not per-stage: one `execution`
// stage dispatches dozens of scenario units, and a stage-level trace reports
// that as one row. The grain below is `step` records carrying a `unit` field
// plus one `llm` record per unit (plan decision 4) — reusing the existing kinds
// rather than minting a sixth, so schema_version stays 1 and both reducers stay
// identical.
//
// NO RECEIPTS. Every field of the per-unit LLM record comes from artifacts the
// pipeline already writes — scenarios/<id>/{meta,usage,result}.json — never from
// something a subagent was asked to report about itself (parent plan decision
// 7). The fixture this file pins is the real BCIN-8194 container, committed
// under fixtures/unit-grain/ with a provenance record.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  UNIT_COMMIT_STEP, UNIT_DISPATCH_STEP,
  buildUnitLlmRecord, buildUnitStepRecord, readUnitArtifacts, traceUnitCommit, traceUnitDispatch,
} from '../../lib/trace/unitTrace.mjs'
import { validateRecord, isUnmeasurable } from '../../../../../lib/run-trace/schema.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURE_DIR = join(HERE, '..', 'fixtures', 'unit-grain', 'BCIN-8194')
const FIXTURE_UNIT = 'campaign_0203fa5f:master'

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const readTrace = (runDir) => (existsSync(join(runDir, 'trace.jsonl'))
  ? readFileSync(join(runDir, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
  : [])

describe('unit-grain fixture integrity', () => {
  const provenance = readJson(join(FIXTURE_DIR, 'provenance.json'))

  it('the committed bytes still match the recorded checksums', () => {
    for (const [file, sha] of Object.entries(provenance.fixture_files)) {
      const actual = createHash('sha256').update(readFileSync(join(FIXTURE_DIR, file))).digest('hex')
      expect(actual, `${file} drifted from its provenance record`).toBe(sha)
    }
  })

  // When this machine still has the run the fixture was taken from, prove the
  // copy is the original rather than something that was edited to make a pin
  // pass. Skipped elsewhere — the run directory is 1.5MB of live output and is
  // deliberately never committed.
  const liveDir = join(
    '/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/runs/legacy-BCIN-8194/scenarios',
    FIXTURE_UNIT,
  )
  it.skipIf(!existsSync(join(liveDir, 'meta.json')))('is byte-identical to the run it was taken from', () => {
    for (const file of Object.keys(provenance.fixture_files)) {
      expect(readFileSync(join(FIXTURE_DIR, file), 'utf8')).toBe(readFileSync(join(liveDir, file), 'utf8'))
    }
  })
})

describe('buildUnitStepRecord', () => {
  const base = {
    stage: 'execution', attempt: 1, unit: 'campaign_abc:master', generation: 3,
    name: UNIT_DISPATCH_STEP, status: 'ok', timestamp: '2026-07-28T00:00:00.000Z',
  }

  it('is a valid step record carrying the unit', () => {
    const record = buildUnitStepRecord(base)
    expect(validateRecord(record)).toEqual([])
    expect(record).toMatchObject({ kind: 'step', stage: 'execution', unit: 'campaign_abc:master' })
  })

  // The stage attempt and the unit generation are different numbers and mean
  // different things. The envelope attempt has to stay the STAGE's, because that
  // is the key the completeness gate joins on; the generation rides in its own
  // field so it is not lost either.
  it('keeps the stage attempt in the envelope and the generation beside it', () => {
    const record = buildUnitStepRecord({ ...base, attempt: 1, generation: 3 })
    expect(record.attempt).toBe(1)
    expect(record.unit_generation).toBe(3)
  })

  it('omits the unit field entirely when there is no unit', () => {
    expect(Object.hasOwn(buildUnitStepRecord({ ...base, unit: null }), 'unit')).toBe(false)
  })
})

describe('buildUnitLlmRecord — the BCIN-8194 container', () => {
  const meta = readJson(join(FIXTURE_DIR, 'meta.json'))
  const usage = readJson(join(FIXTURE_DIR, 'usage.json'))
  const record = buildUnitLlmRecord({
    stage: 'execution',
    attempt: 1,
    unit: FIXTURE_UNIT,
    runDir: '/runs/BCIN-8194',
    meta,
    usage,
    timestamp: '2026-07-28T00:00:00.000Z',
  })

  it('is a valid llm record', () => {
    expect(validateRecord(record)).toEqual([])
  })

  it('sources agent_name, the unit attempt and the model from the container', () => {
    expect(record.agent_name).toBe('qa-scenario-executor')
    expect(record.unit).toBe(FIXTURE_UNIT)
    expect(record.unit_generation).toBe(2)
    expect(record.model).toBe('claude-opus-4-7')
    expect(record.model_source).toBe('unit_usage_sidecar')
  })

  it('carries the sidecar’s own token source verbatim', () => {
    expect(record.token_source).toBe('estimator_skipped')
  })

  // The absence half of the contract. This unit's estimator never ran
  // (skip_reason: prompt_not_found), so every counter in the sidecar is 0 —
  // and 0 is a claim about the call while "nobody looked" is a claim about the
  // instrumentation. Collapsing them is what makes an instrumentation gap
  // invisible.
  it('renders an unmeasured token count as unmeasurable, with a reason, never as zero', () => {
    expect(isUnmeasurable(record.tokens)).toBe(true)
    expect(record.tokens.value).toBeNull()
    expect(record.tokens.reason).toContain('estimator_skipped')
    expect(record.tokens.reason).toContain('prompt_not_found')
  })

  // Decision 11: pass/fail/blocked stays in final_report.md and the
  // reverification report. A second, divergent account of the same verdict is
  // exactly what keeping it out prevents.
  it('does not carry the scenario outcome', () => {
    expect(isUnmeasurable(record.verdict)).toBe(true)
    expect(record.verdict.reason).toContain('final_report.md')

    // Structural, not textual: the builder is never handed result.json at all,
    // so there is no path by which this unit's `blocked` could reach the trace.
    // (The word appears in the verdict's REASON, which is the explanation of the
    // exclusion — the test has to distinguish the two.)
    const result = readJson(join(FIXTURE_DIR, 'result.json'))
    expect(result.status).toBe('blocked')
    const values = Object.entries(record).filter(([key]) => key !== 'verdict').map(([, value]) => value)
    expect(values).not.toContain(result.status)
  })

  // deriveCallId keys on the output file's BASENAME, which is right when each
  // call writes a distinctly-named artifact and catastrophic here: every unit's
  // result is `result.json`, so all of them would fold into one call.
  it('keys the call on the unit, not on its result filename', () => {
    const other = buildUnitLlmRecord({
      stage: 'execution', attempt: 1, unit: 'campaign_zzz:master', runDir: '/runs/BCIN-8194',
      meta: { ...meta, scenario_id: 'campaign_zzz:master' }, usage,
      timestamp: '2026-07-28T00:00:00.000Z',
    })
    expect(record.call_id).not.toBe(other.call_id)
    expect(record.call_id).toContain(FIXTURE_UNIT)
  })
})

describe('buildUnitLlmRecord — missing artifacts', () => {
  const at = { stage: 'execution', attempt: 1, unit: 'u1', runDir: '/runs/X', timestamp: '2026-07-28T00:00:00.000Z' }

  it('says why the model is unknown rather than defaulting to one', () => {
    const record = buildUnitLlmRecord({ ...at, meta: { agent_name: 'a' }, usage: null })
    expect(isUnmeasurable(record.model)).toBe(true)
    expect(record.model.reason).toContain('usage.json')
    expect(record.model_source).toBeNull()
  })

  it('says why the agent is unknown rather than inventing one', () => {
    const record = buildUnitLlmRecord({ ...at, meta: null, usage: null })
    expect(record.agent_name).toBeNull()
    expect(isUnmeasurable(record.tokens)).toBe(true)
    expect(record.tokens.reason).toContain('usage.json')
  })

  it('measures a real non-zero count when the estimator did run', () => {
    const record = buildUnitLlmRecord({
      ...at,
      meta: { agent_name: 'qa-scenario-executor', attempt: 1 },
      usage: {
        model: 'claude-opus-4-7', input_tokens: 4038, output_tokens: 1515,
        cache_read_tokens: 0, cache_creation_tokens: 0, tokens_source: 'estimated_chars_div_4',
      },
    })
    expect(record.tokens.measurable).toBe(true)
    expect(record.tokens.value).toEqual({ input: 4038, output: 1515, cache_read: 0, cache_creation: 0 })
    expect(record.token_source).toBe('estimated_chars_div_4')
  })

  it('carries fallback timing from the same usage sidecar as the unit tokens', () => {
    const record = buildUnitLlmRecord({
      ...at,
      meta: { agent_name: 'qa-scenario-executor', attempt: 1, timing_source: 'orchestrator_envelope' },
      usage: {
        model: 'claude-opus-4-7', input_tokens: 1, output_tokens: 1,
        tokens_source: 'estimated_chars_div_4', duration_ms: 120_000,
        timing_source: 'orchestrator_envelope',
      },
    })
    expect(record.duration_ms).toBe(120_000)
    expect(record.timing_source).toBe('orchestrator_envelope')
  })
})

describe('readUnitArtifacts', () => {
  let runDir

  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-unit-artifacts-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('reads the three files of a scenario container', async () => {
    const dir = join(runDir, 'scenarios', FIXTURE_UNIT)
    mkdirSync(dir, { recursive: true })
    for (const file of ['meta.json', 'usage.json', 'result.json']) {
      writeFileSync(join(dir, file), readFileSync(join(FIXTURE_DIR, file)))
    }

    const artifacts = await readUnitArtifacts(runDir, { kind: 'scenario', unitId: FIXTURE_UNIT })
    expect(artifacts.meta.agent_name).toBe('qa-scenario-executor')
    expect(artifacts.usage.tokens_source).toBe('estimator_skipped')
    expect(artifacts.result.scenario_id).toBe(FIXTURE_UNIT)
  })

  it('answers nulls, not a throw, for a container that is not there', async () => {
    expect(await readUnitArtifacts(runDir, { kind: 'scenario', unitId: 'nope' }))
      .toEqual({ meta: null, usage: null, result: null })
  })
})

describe('traceUnitDispatch / traceUnitCommit', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qbt-unit-trace-'))
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({ kind: 'start', stage: 'execution', attempt: 1 }) + '\n')
  })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes one step record naming the dispatched unit', async () => {
    await traceUnitDispatch(runDir, { kind: 'scenario', unitId: 'u1', generation: 2 })

    const steps = readTrace(runDir).filter((record) => record.kind === 'step')
    expect(steps).toHaveLength(1)
    expect(steps[0]).toMatchObject({
      stage: 'execution', attempt: 1, name: UNIT_DISPATCH_STEP, status: 'ok', unit: 'u1', unit_generation: 2,
    })
  })

  it('files an object unit under object_creation', async () => {
    await traceUnitDispatch(runDir, { kind: 'object', unitId: 'Dash A', generation: 1 })
    expect(readTrace(runDir)[0].stage).toBe('object_creation')
  })

  it('writes a step and an llm record on commit', async () => {
    const dir = join(runDir, 'scenarios', 'u1')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'meta.json'), JSON.stringify({ agent_name: 'qa-scenario-executor', attempt: 1 }))
    writeFileSync(join(dir, 'usage.json'), JSON.stringify({ model: 'm', input_tokens: 5, output_tokens: 6, tokens_source: 'reported' }))

    await traceUnitCommit(runDir, { kind: 'scenario', unitId: 'u1' })

    const records = readTrace(runDir)
    expect(records.filter((r) => r.kind === 'step' && r.name === UNIT_COMMIT_STEP)).toHaveLength(1)
    const llm = records.find((r) => r.kind === 'llm')
    expect(llm).toMatchObject({ unit: 'u1', agent_name: 'qa-scenario-executor', lifecycle: 'completed' })
  })

  // The negative contract, as everywhere else in the trace: instrumentation may
  // not fail the thing it observes.
  it('never throws when the run directory cannot be written to', async () => {
    const missing = join(runDir, 'gone')
    await expect(traceUnitDispatch(missing, { kind: 'scenario', unitId: 'u1', generation: 1 })).resolves.toBeUndefined()
    await expect(traceUnitCommit(missing, { kind: 'scenario', unitId: 'u1' })).resolves.toBeUndefined()
  })
})

// The prompt a unit's subagent was handed.
//
// Unit calls carried an output_path and no prompt_path at all, so the ledger could
// show what a scenario produced and never what it was asked to do — while the
// prompt itself, 16 KB of it per scenario, sat inline in a spawn manifest that
// nothing referenced. llmTrace.mjs now writes that text to a sidecar beside the
// planned output, which for a unit IS its result.json, so the sidecar lands inside
// the unit's own container.
describe('buildUnitLlmRecord — the prompt sidecar', () => {
  const meta = readJson(join(FIXTURE_DIR, 'meta.json'))
  const usage = readJson(join(FIXTURE_DIR, 'usage.json'))

  const build = (over = {}) => buildUnitLlmRecord({
    stage: 'execution',
    attempt: 1,
    unit: FIXTURE_UNIT,
    runDir: '/runs/BCIN-8194',
    meta,
    usage,
    timestamp: '2026-07-28T00:00:00.000Z',
    ...over,
  })

  it('names the sidecar beside the unit result the manifest planned', () => {
    const record = build()
    expect(record.prompt_path).toBe(`${record.output_path}.prompt.txt`)
  })

  it('stays a valid llm record with the prompt path on it', () => {
    expect(validateRecord(build())).toEqual([])
  })

  // No result_path means the container never told us where the output went, so
  // there is no sidecar to name either. A derived `null.prompt.txt` would be a
  // path to nothing dressed up as a fact.
  it('reports no prompt path when the container names no result path', () => {
    const record = build({ meta: { ...meta, result_path: null } })
    expect(record.output_path).toBeNull()
    expect(record.prompt_path).toBeNull()
  })
})

// The unit container, recorded as observed output.
//
// A unit's three files are the bulk of what a run writes: 25 containers on
// BCIN-8194, none of them named by any io record, all rendering `undeclared`. They
// cannot be DECLARED — the unit id is not knowable before execution schedules it —
// but at commit time they have just been written, so recording them is an
// observation rather than a guess.
describe('traceUnitCommit — the container as observed output', () => {
  let runDir

  const containerFiles = (unitId) => {
    const dir = join(runDir, 'scenarios', unitId)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'meta.json'), JSON.stringify({ attempt: 1, agent_name: 'qa-scenario-executor', result_path: `scenarios/${unitId}/result.json` }), 'utf8')
    writeFileSync(join(dir, 'usage.json'), JSON.stringify({ model: 'claude-sonnet-5', input_tokens: 10, output_tokens: 20, tokens_source: 'reported' }), 'utf8')
    writeFileSync(join(dir, 'result.json'), JSON.stringify({ scenario_id: unitId, status: 'pass' }), 'utf8')
    return dir
  }

  const observedPaths = () => readTrace(runDir)
    .filter((row) => row.kind === 'io' && row.declared === false)
    .map((row) => row.path)

  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-unit-observed-')) })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('records the three container files it just read', async () => {
    const dir = containerFiles('campaign_abc:master')
    await traceUnitCommit(runDir, { kind: 'scenario', unitId: 'campaign_abc:master' })

    expect(observedPaths().sort()).toEqual([
      join(dir, 'meta.json'), join(dir, 'result.json'), join(dir, 'usage.json'),
    ].sort())
  })

  it('records them as observations, never as declarations', async () => {
    containerFiles('campaign_abc:master')
    await traceUnitCommit(runDir, { kind: 'scenario', unitId: 'campaign_abc:master' })

    const io = readTrace(runDir).filter((row) => row.kind === 'io')
    expect(io.every((row) => row.declared === false)).toBe(true)
    expect(io.every((row) => row.present === true)).toBe(true)
  })

  it('still records the step and llm rows the commit already wrote', async () => {
    containerFiles('campaign_abc:master')
    await traceUnitCommit(runDir, { kind: 'scenario', unitId: 'campaign_abc:master' })

    const kindsSeen = new Set(readTrace(runDir).map((row) => row.kind))
    expect([...kindsSeen].sort()).toEqual(['io', 'llm', 'step'])
  })

  // A commit whose container is incomplete must still record what IS there. The
  // absent file gets `present: false`, which is a fact about the run rather than a
  // reason to record nothing.
  it('records an absent container file as present:false rather than skipping it', async () => {
    const dir = join(runDir, 'scenarios', 'campaign_thin:master')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'result.json'), '{}', 'utf8')
    await traceUnitCommit(runDir, { kind: 'scenario', unitId: 'campaign_thin:master' })

    const byPath = new Map(readTrace(runDir).filter((row) => row.kind === 'io').map((row) => [row.path, row]))
    expect(byPath.get(join(dir, 'result.json')).present).toBe(true)
    expect(byPath.get(join(dir, 'usage.json')).present).toBe(false)
  })
})

// The narrow variant observedIo.mjs's header describes and declines to do: the
// screenshots a result CITES, not the 249 it merely wrote. These are what
// `## Verification Detail` points a reader at, so a cited screenshot that is missing
// or overwritten makes the report's evidence unverifiable — and nothing noticed.
//
// Ten rows is ~4 KB against a 103,476-byte record, so the size argument that excludes
// the bulk does not reach them.
describe('traceUnitCommit — the screenshots the result CITES', () => {
  let runDir

  const UNIT = 'campaign_abc:master'
  const REL = `scenarios/${UNIT}/screenshots/002-small-viewport.png`

  const unitWith = (result, { shots = [] } = {}) => {
    const dir = join(runDir, 'scenarios', UNIT)
    mkdirSync(join(dir, 'screenshots'), { recursive: true })
    writeFileSync(join(dir, 'meta.json'), JSON.stringify({ attempt: 1 }), 'utf8')
    writeFileSync(join(dir, 'usage.json'), JSON.stringify({ input_tokens: 1, output_tokens: 2, tokens_source: 'reported' }), 'utf8')
    writeFileSync(join(dir, 'result.json'), JSON.stringify({ scenario_id: UNIT, status: 'pass', ...result }), 'utf8')
    for (const name of shots) writeFileSync(join(dir, 'screenshots', name), 'PNG', 'utf8')
    return dir
  }

  const observed = () => readTrace(runDir).filter((row) => row.kind === 'io' && row.declared === false)

  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-cited-shots-')) })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('records a cited screenshot as an observed output, resolved against the run dir', async () => {
    const dir = unitWith({ verification: [{ screenshots: [REL] }] }, { shots: ['002-small-viewport.png'] })
    await traceUnitCommit(runDir, { kind: 'scenario', unitId: UNIT })

    const row = observed().find((entry) => entry.path === join(dir, 'screenshots', '002-small-viewport.png'))
    expect(row).toBeDefined()
    // The whole point of the row: a hash and a presence check, so a cited screenshot
    // that later goes missing or is overwritten is detectable.
    expect(row.present).toBe(true)
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(row.bytes).toBe(3)
  })

  it('never promotes a cited screenshot to a declaration', async () => {
    unitWith({ errors: [{ screenshot: REL }] }, { shots: ['002-small-viewport.png'] })
    await traceUnitCommit(runDir, { kind: 'scenario', unitId: UNIT })

    expect(readTrace(runDir).filter((row) => row.kind === 'io').every((row) => row.declared === false)).toBe(true)
  })

  // The bulk stays out. A unit with 200 screenshots and one citation contributes one
  // screenshot row, not 200 — that is the entire difference from the variant
  // observedIo.mjs's header rejects.
  it('records ONLY the cited screenshots, not every file in the directory', async () => {
    const dir = unitWith(
      { check_results: [{ screenshots: [REL] }] },
      { shots: ['002-small-viewport.png', '003-uncited.png', '004-uncited.png'] },
    )
    await traceUnitCommit(runDir, { kind: 'scenario', unitId: UNIT })

    const shotRows = observed().filter((row) => row.path.includes('/screenshots/'))
    expect(shotRows.map((row) => row.path)).toEqual([join(dir, 'screenshots', '002-small-viewport.png')])
  })

  // The reason PR #532 had to land first. A bare name is not a location, and
  // resolving it would land as `present: false` — reading as evidence loss that never
  // happened, with no violation to make the mistake loud.
  it('records NO row for a bare-filename citation rather than guessing at it', async () => {
    unitWith({ check_results: [{ screenshots: ['002-small-viewport.png'] }] }, { shots: ['002-small-viewport.png'] })
    await traceUnitCommit(runDir, { kind: 'scenario', unitId: UNIT })

    expect(observed().filter((row) => row.path.includes('/screenshots/'))).toEqual([])
  })

  // A citation that resolves to nothing is the finding this row exists to surface, so
  // it is recorded rather than skipped: `present: false` on a path the run itself
  // named is real evidence loss, unlike a guessed one.
  it('records a cited screenshot that is GONE as present:false', async () => {
    const dir = unitWith({ verification: [{ screenshots: [REL] }] })
    await traceUnitCommit(runDir, { kind: 'scenario', unitId: UNIT })

    const row = observed().find((entry) => entry.path === join(dir, 'screenshots', '002-small-viewport.png'))
    expect(row.present).toBe(false)
  })

  it('still records the three container files beside the cited screenshot', async () => {
    const dir = unitWith({ verification: [{ screenshots: [REL] }] }, { shots: ['002-small-viewport.png'] })
    await traceUnitCommit(runDir, { kind: 'scenario', unitId: UNIT })

    for (const name of ['meta.json', 'usage.json', 'result.json']) {
      expect(observed().some((row) => row.path === join(dir, name)), name).toBe(true)
    }
  })

  it('does not throw on a result.json that cites nothing', async () => {
    unitWith({})
    await expect(traceUnitCommit(runDir, { kind: 'scenario', unitId: UNIT })).resolves.toBeUndefined()
    expect(observed().filter((row) => row.path.includes('/screenshots/'))).toEqual([])
  })
})
