// S3: the stage half of the trace, and the one decision the plan left open —
// how a SPAWN looks.
//
// run.sh already drives a full stage lifecycle in bash (node HOOK open | fail |
// close, writing cost_events.jsonl) and on SPAWN_MANIFEST it exits 0 WITHOUT
// calling the close hook. So a spawning stage legitimately has an `open` with no
// `close` in cost_events until the resumed process closes it. The trace is
// emitted node-side (it needs per-branch io knowledge bash does not have) and
// MUST reproduce that same shape, or the S6 completeness gate — whose
// expectations come from PHASE_ORDER x cost_events.jsonl and never from the
// trace — reads a perfectly normal spawn as a missing close.
//
// A spawn is therefore a stage PAUSE: `open`, then a `step` record naming the
// manifest, and no terminal stage row. The step is what lets S6 tell "paused for
// a subagent" apart from "crashed leaving the stage open" without either
// widening the closed 4-verb stage lifecycle or touching cost_events.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { beginPhaseTrace, endPhaseTrace, traceMaterializedInput, tracePhaseSpawnPause } from '../../lib/cli/phaseTrace.mjs'
import { PHASE_TO_GATE } from '../../lib/workflowState/phasePipeline.mjs'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'

const FEATURE = 'BCIN-TRACE-1'

function makeRunDir(files = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-phase-trace-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  for (const [name, body] of Object.entries(files)) {
    const path = join(runDir, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, body, 'utf8')
  }
  return runDir
}

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const stages = (records) => records.filter((r) => r.kind === 'stage')
const steps = (records) => records.filter((r) => r.kind === 'step')
const ios = (records) => records.filter((r) => r.kind === 'io')

async function withRunDir(files, fn) {
  const runDir = makeRunDir(files)
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

describe('beginPhaseTrace / endPhaseTrace — the three terminal shapes', () => {
  it('declares every dynamically named artifact produced before a phase closes', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase7', FEATURE, runDir)
      const output = join(runDir, 'context', `final_plan_summary_${FEATURE}.md`)
      writeFileSync(output, '# summary')
      await endPhaseTrace(ctx, null)

      expect(readTrace(runDir).find((row) => row.kind === 'io' && row.path === output)).toMatchObject({
        stage: 'phase7', direction: 'out', declared: false, present: true,
      })
    })
  })
  it('a phase that completes writes open then close', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase2', FEATURE, runDir)
      await endPhaseTrace(ctx, null)
      expect(stages(readTrace(runDir)).map((r) => r.lifecycle)).toEqual(['open', 'close'])
    })
  })

  it('a phase that throws writes open then fail, carrying the error text', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase2', FEATURE, runDir)
      await endPhaseTrace(ctx, new Error('PHASE_0_BLOCKED: jira unreachable'))
      const rows = stages(readTrace(runDir))
      expect(rows.map((r) => r.lifecycle)).toEqual(['open', 'fail'])
      expect(rows[1].error).toMatch(/PHASE_0_BLOCKED: jira unreachable/)
    })
  })

  // The decision, pinned. A spawn is NOT a failure: runPhase.mjs catches
  // OrchestratorSpawnSignal, prints SPAWN_MANIFEST and exits 0.
  it('OrchestratorSpawnSignal leaves the stage OPEN — no fail row, no close row', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase4a', FEATURE, runDir)
      await endPhaseTrace(ctx, new OrchestratorSpawnSignal('/tmp/m.json'))
      expect(stages(readTrace(runDir)).map((r) => r.lifecycle)).toEqual(['open'])
    })
  })

  it('a spawn is recorded as a PAUSE step naming the manifest, not as a stage verdict', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase4a', FEATURE, runDir)
      await endPhaseTrace(ctx, new OrchestratorSpawnSignal('/tmp/manifest-4a.json'))
      const [pause] = steps(readTrace(runDir))
      expect(pause).toMatchObject({ name: 'spawn_pause', status: 'ok', stage: 'phase4a' })
      expect(pause.reason).toContain('/tmp/manifest-4a.json')
    })
  })

  // cost_events.jsonl is the S6 gate's INDEPENDENT ORACLE. If the trace ever
  // disagrees with it on the open/close shape of a spawn, the gate is measuring
  // its own instrumentation instead of the run.
  it('the spawn shape matches cost_events: one open, zero terminal rows, on BOTH sides', async () => {
    await withRunDir({}, async (runDir) => {
      writeFileSync(join(runDir, 'cost_events.jsonl'),
        '{"kind":"start","stage":"phase4a","attempt":1,"timestamp":"2026-07-27T00:00:00.000Z","lifecycle":"open"}\n', 'utf8')
      const ctx = await beginPhaseTrace('phase4a', FEATURE, runDir)
      await endPhaseTrace(ctx, new OrchestratorSpawnSignal('/tmp/m.json'))
      const traceStages = stages(readTrace(runDir))
      expect(traceStages.filter((r) => r.lifecycle === 'open')).toHaveLength(1)
      expect(traceStages.filter((r) => r.lifecycle === 'close' || r.lifecycle === 'fail')).toHaveLength(0)
    })
  })
})

describe('attempt derivation — it MUST equal the cost_events attempt', () => {
  // dispatchPhase(phaseId, featureId, runDir, dryRun) is handed no round. run.sh
  // resolves one via phaseLifecycle.mjs and writes the open hook BEFORE invoking
  // node, so by the time node reaches this code findOpenAttempt sees exactly the
  // round bash used. Deriving it any other way (a fresh counter, a guess) makes
  // the S6 gate's stage-key cross-check meaningless.
  it('adopts the OPEN attempt run.sh already wrote to cost_events', async () => {
    await withRunDir({}, async (runDir) => {
      writeFileSync(join(runDir, 'cost_events.jsonl'),
        '{"kind":"start","stage":"phase4a","attempt":3,"timestamp":"2026-07-27T00:00:00.000Z","lifecycle":"open"}\n', 'utf8')
      const ctx = await beginPhaseTrace('phase4a', FEATURE, runDir)
      await endPhaseTrace(ctx, null)
      expect(readTrace(runDir).every((r) => r.attempt === 3)).toBe(true)
    })
  })

  it('falls back to the phase round on task.json when no attempt is open yet', async () => {
    await withRunDir({ 'task.json': JSON.stringify({ feature_id: FEATURE, phase4a_round: 2 }) }, async (runDir) => {
      const ctx = await beginPhaseTrace('phase4a', FEATURE, runDir)
      await endPhaseTrace(ctx, null)
      expect(readTrace(runDir).every((r) => r.attempt === 3)).toBe(true)
    })
  })

  it('a non-round-tracked phase is attempt 1', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase2', FEATURE, runDir)
      await endPhaseTrace(ctx, null)
      expect(readTrace(runDir).every((r) => r.attempt === 1)).toBe(true)
    })
  })
})

describe('material artifact tracing uses producer/read-time facts', () => {
  it('records a Phase 7 input again after objects_to_create.json materializes', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase7', FEATURE, runDir)
      const objectsPath = join(runDir, 'objects_to_create.json')
      writeFileSync(objectsPath, '{"strategy_objects":[]}', 'utf8')

      await traceMaterializedInput(ctx, objectsPath)

      const rows = ios(readTrace(runDir)).filter((row) => row.path === objectsPath)
      expect(rows.map((row) => row.present)).toEqual([false, true])
      expect(rows[1]).toMatchObject({ stage: 'phase7', attempt: ctx.attempt, direction: 'in', declared: false })
    })
  })

  it('uses the completed disk round for Phase 4a outputs instead of predicting the next round', async () => {
    await withRunDir({
      'task.json': JSON.stringify({ phase4a_round: 0, phase4a_disk_round: 0, phase4a_shards: ['grid'] }),
    }, async (runDir) => {
      const ctx = await beginPhaseTrace('phase4a', FEATURE, runDir)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        phase4a_round: 1,
        phase4a_disk_round: 1,
        phase4a_shards: ['grid'],
      }), 'utf8')

      await endPhaseTrace(ctx, null)

      const paths = ios(readTrace(runDir)).filter((row) => row.direction === 'out').map((row) => row.path)
      expect(paths).toContain(join(runDir, 'drafts', 'qa_plan_phase4a_shard_grid_r1.md'))
      expect(paths.every((path) => !path.includes('_r2.'))).toBe(true)
    })
  })

  it('uses the completed disk round for Phase 4c outputs instead of predicting the next round', async () => {
    await withRunDir({
      'task.json': JSON.stringify({ phase4c_round: 0, phase4c_disk_round: 0, compress_groups: [{ gid: 'g0' }] }),
    }, async (runDir) => {
      const ctx = await beginPhaseTrace('phase4c', FEATURE, runDir)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        phase4c_round: 1,
        phase4c_disk_round: 1,
        compress_groups: [{ gid: 'g0' }],
      }), 'utf8')

      await endPhaseTrace(ctx, null)

      const paths = ios(readTrace(runDir)).filter((row) => row.direction === 'out').map((row) => row.path)
      expect(paths).toEqual(expect.arrayContaining([
        join(runDir, 'compress_group_g0_r1.json'),
        join(runDir, 'drafts', 'qa_plan_phase4c_r1.md'),
      ]))
      expect(paths.every((path) => !path.includes('_r2.'))).toBe(true)
    })
  })

  it('uses the completed disk round for successful Phase 5a material outputs', async () => {
    await withRunDir({ 'task.json': JSON.stringify({ phase5a_round: 1, phase5a_disk_round: 1 }) }, async (runDir) => {
      const ctx = await beginPhaseTrace('phase5a', FEATURE, runDir)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({ phase5a_round: 2, phase5a_disk_round: 2 }), 'utf8')

      await endPhaseTrace(ctx, null)

      const paths = ios(readTrace(runDir)).filter((row) => row.direction === 'out').map((row) => row.path)
      expect(paths).toContain(join(runDir, 'context', `review_notes_${FEATURE}_phase5a_r2.md`))
      expect(paths.every((path) => !path.includes('_r1.'))).toBe(true)
    })
  })

  it('records the exact versioned review inputs Phase 5b reads', async () => {
    await withRunDir({
      'task.json': JSON.stringify({
        phase5a_round: 2,
        latest_draft_path: 'drafts/qa_plan_phase5a_r2.md',
      }),
      [`context/review_notes_${FEATURE}_phase5a_r2.md`]: '# notes',
      [`context/review_delta_${FEATURE}_phase5a_r2.md`]: '# delta',
    }, async (runDir) => {
      const ctx = await beginPhaseTrace('phase5b', FEATURE, runDir)
      const paths = ios(readTrace(runDir)).filter((row) => row.direction === 'in').map((row) => row.path)

      expect(paths).toContain(join(runDir, 'context', `review_notes_${FEATURE}_phase5a_r2.md`))
      expect(paths).toContain(join(runDir, 'context', `review_delta_${FEATURE}_phase5a_r2.md`))
      expect(paths).not.toContain(join(runDir, 'context', `review_notes_${FEATURE}.md`))
      expect(ctx.attempt).toBe(1)
    })
  })

  it('records the exact versioned review and checkpoint inputs Phase 6 reads', async () => {
    await withRunDir({
      'task.json': JSON.stringify({
        phase5a_round: 2,
        phase5b_round: 3,
        latest_draft_path: 'drafts/qa_plan_phase5b_r3.md',
      }),
      [`context/review_notes_${FEATURE}_phase5a_r2.md`]: '# notes',
      [`context/review_delta_${FEATURE}_phase5a_r2.md`]: '# delta',
      [`context/checkpoint_audit_${FEATURE}_phase5b_r3.md`]: '# audit',
      [`context/checkpoint_delta_${FEATURE}_phase5b_r3.md`]: '# delta',
    }, async (runDir) => {
      await beginPhaseTrace('phase6', FEATURE, runDir)
      const paths = ios(readTrace(runDir)).filter((row) => row.direction === 'in').map((row) => row.path)

      expect(paths).toEqual(expect.arrayContaining([
        join(runDir, 'context', `review_notes_${FEATURE}_phase5a_r2.md`),
        join(runDir, 'context', `review_delta_${FEATURE}_phase5a_r2.md`),
        join(runDir, 'context', `checkpoint_audit_${FEATURE}_phase5b_r3.md`),
        join(runDir, 'context', `checkpoint_delta_${FEATURE}_phase5b_r3.md`),
      ]))
      expect(paths).not.toContain(join(runDir, 'context', `checkpoint_audit_${FEATURE}.md`))
    })
  })
})

describe('declared io', () => {
  it('inputs are declared at open, with present reflecting what is actually on disk', async () => {
    const task = { feature_id: FEATURE, latest_draft_path: 'drafts/qa_plan_phase4b_r1.md' }
    await withRunDir({ 'task.json': JSON.stringify(task) }, async (runDir) => {
      writeFileSync(join(runDir, 'context', `artifact_lookup_${FEATURE}.md`), '# lookup\n', 'utf8')
      const ctx = await beginPhaseTrace('phase5a', FEATURE, runDir)
      const inputs = ios(readTrace(runDir)).filter((r) => r.direction === 'in')
      const lookup = inputs.find((r) => r.path.endsWith(`artifact_lookup_${FEATURE}.md`))
      const draft = inputs.find((r) => r.path.endsWith('qa_plan_phase4b_r1.md'))
      expect(lookup).toMatchObject({ declared: true, present: true })
      expect(draft).toMatchObject({ declared: true, present: false })
      await endPhaseTrace(ctx, null)
    })
  })

  it('outputs are declared at close, and a declared-but-missing artifact says so', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase2', FEATURE, runDir)
      await endPhaseTrace(ctx, null)
      const [output] = ios(readTrace(runDir)).filter((r) => r.direction === 'out')
      expect(output).toMatchObject({ declared: true, present: false })
      expect(output.path).toContain(`artifact_lookup_${FEATURE}.md`)
    })
  })

  it('records bytes and a sha for an output that landed', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase2', FEATURE, runDir)
      writeFileSync(join(runDir, 'context', `artifact_lookup_${FEATURE}.md`), 'hello', 'utf8')
      await endPhaseTrace(ctx, null)
      const [output] = ios(readTrace(runDir)).filter((r) => r.direction === 'out')
      expect(output).toMatchObject({ present: true, bytes: 5 })
      expect(output.sha256).toMatch(/^[0-9a-f]{64}$/)
    })
  })

  it('refreshes task state at close so a produced Phase 6 sidecar is declared', async () => {
    await withRunDir({
      'task.json': JSON.stringify({ feature_id: FEATURE, phase6_round: 1 }),
      'cost_events.jsonl': '{"kind":"start","stage":"phase6","attempt":2,"timestamp":"2026-07-31T00:00:00.000Z","lifecycle":"open"}\n',
    }, async (runDir) => {
      const ctx = await beginPhaseTrace('phase6', FEATURE, runDir)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        feature_id: FEATURE, phase6_round: 2, phase6_preservation_audit_written: true,
      }))
      writeFileSync(join(runDir, 'coverage_preservation_audit_phase6_r2.json'), '{}')
      await endPhaseTrace(ctx, null)
      const sidecar = ios(readTrace(runDir)).find((row) => row.direction === 'out'
        && row.path.endsWith('coverage_preservation_audit_phase6_r2.json'))
      expect(sidecar).toMatchObject({ declared: true, present: true })
    })
  })

  // The stage has not ended, so "the declared output is missing" is not yet a
  // fact about the run — it is just where the pipeline paused.
  it('declares no output on a spawn pause', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase4a', FEATURE, runDir)
      await endPhaseTrace(ctx, new OrchestratorSpawnSignal('/tmp/m.json'))
      expect(ios(readTrace(runDir)).filter((r) => r.direction === 'out')).toEqual([])
    })
  })

  it('DOES declare outputs on a failure — that a declared artifact is absent is the signal', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase2', FEATURE, runDir)
      await endPhaseTrace(ctx, new Error('boom'))
      const outputs = ios(readTrace(runDir)).filter((r) => r.direction === 'out')
      expect(outputs.some((row) => row.path.endsWith(`artifact_lookup_${FEATURE}.md`))).toBe(true)
    })
  })
})

describe('every record is built through events.mjs and survives validateRecord', () => {
  it('refuses nothing: no record written by phaseTrace fails validation', async () => {
    await withRunDir({ 'task.json': JSON.stringify({ feature_id: FEATURE }) }, async (runDir) => {
      for (const phaseId of ['phase0', 'phase2', 'phase2_5', 'phase4a', 'phase5b', 'phase7']) {
        const ctx = await beginPhaseTrace(phaseId, FEATURE, runDir)
        await endPhaseTrace(ctx, null)
      }
      const records = readTrace(runDir)
      expect(records.length).toBeGreaterThan(0)
      for (const record of records) expect(validateRecord(record)).toEqual([])
    })
  })

  it('stamps run_id from the run directory name', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase2', FEATURE, runDir)
      await endPhaseTrace(ctx, null)
      expect(readTrace(runDir).every((r) => typeof r.run_id === 'string' && r.run_id.length > 0)).toBe(true)
    })
  })
})

describe('the negative contract — trace never becomes the thing that breaks a run', () => {
  it('beginPhaseTrace never throws on a run directory that does not exist', async () => {
    const missing = join(tmpdir(), 'fqpo-phase-trace-absent-7c21')
    await expect(beginPhaseTrace('phase2', FEATURE, missing)).resolves.toBeDefined()
  })

  it('beginPhaseTrace degrades to generic prerequisites when a review artifact pair is partial', async () => {
    await withRunDir({
      'task.json': JSON.stringify({
        phase5a_round: 2,
        latest_draft_path: 'drafts/qa_plan_phase5a_r2.md',
      }),
      [`context/review_notes_${FEATURE}_phase5a_r2.md`]: '# notes without its delta',
    }, async (runDir) => {
      const ctx = await beginPhaseTrace('phase5b', FEATURE, runDir)
      const records = readTrace(runDir)
      expect(stages(records)).toMatchObject([{ stage: 'phase5b', lifecycle: 'open' }])
      expect(ios(records).some((row) => row.path === join(runDir, 'context', `review_notes_${FEATURE}.md`))).toBe(true)
      expect(ctx.stage).toBe('phase5b')
    })
  })

  it('endPhaseTrace never throws when the trace file cannot be written', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase2', FEATURE, runDir)
      chmodSync(join(runDir, 'trace.jsonl'), 0o444)
      try {
        await expect(endPhaseTrace(ctx, null)).resolves.toBeUndefined()
      } finally {
        chmodSync(join(runDir, 'trace.jsonl'), 0o644)
      }
    })
  })

  it('endPhaseTrace never throws on an unknown phase id', async () => {
    await withRunDir({}, async (runDir) => {
      const ctx = await beginPhaseTrace('phase-does-not-exist', FEATURE, runDir)
      await expect(endPhaseTrace(ctx, new Error('Unsupported phase'))).resolves.toBeUndefined()
    })
  })
})

describe('tracePhaseSpawnPause — the second exit site', () => {
  // handleWikiInjectionResult writes SPAWN_MANIFEST and calls process.exit(0)
  // ITSELF, inside the dispatch, so the wrapper's catch never sees it. And
  // process.exit does not flush a pending async fs write, so this path has to
  // land synchronously before the exit.
  it('writes the pause step synchronously — it is readable the instant the call returns', async () => {
    await withRunDir({}, async (runDir) => {
      await tracePhaseSpawnPause(runDir, 'phase7', '/tmp/wiki-manifest.json')
      const [pause] = steps(readTrace(runDir))
      expect(pause).toMatchObject({ name: 'spawn_pause', status: 'ok', stage: 'phase7' })
      expect(pause.reason).toContain('/tmp/wiki-manifest.json')
    })
  })

  it('writes no stage row, so the phase7 stage stays open exactly as cost_events has it', async () => {
    await withRunDir({}, async (runDir) => {
      await tracePhaseSpawnPause(runDir, 'phase7', '/tmp/wiki-manifest.json')
      expect(stages(readTrace(runDir))).toEqual([])
    })
  })

  it('never throws', async () => {
    const missing = join(tmpdir(), 'fqpo-phase-trace-absent-5b90')
    await expect(tracePhaseSpawnPause(missing, 'phase7', '/tmp/m.json')).resolves.toBeUndefined()
  })
})

// S5: the stage close is also where an LLM call this stage dispatched becomes
// knowably finished. spawnAgents' cache-hit hook is NOT on every resume path —
// resolveOrDispatchSpine returns the spine it just read and never re-enters
// runSingleAgent — so without this wiring those calls read as
// dispatched-and-never-finished forever. The wiring is pinned here, not only in
// llmSweep's own tests, because deleting the one call site would leave every
// sweep unit test green.
describe('endPhaseTrace closes the stage\'s open llm calls', () => {
  const dispatched = (stage, attempt, outputPath) => JSON.stringify({
    schema_version: 1, kind: 'llm', ts: '2026-07-24T10:18:17.913Z', run_id: 'r', stage, attempt,
    call_id: `${stage}::${attempt}::a::${outputPath.split('/').pop()}`,
    lifecycle: 'dispatched', reason: null, agent_name: null, model: null, model_source: 'unnamed',
    manifest_path: '/m.json', prompt_path: null, output_path: outputPath,
    tokens: null, token_source: null, verdict: null, stop_reason: null, retry_count: null,
  })

  it('completes a dispatched call on close when its artifact landed', async () => {
    const runDir = makeRunDir({ 'phase4a_output_r1.md': '# draft\n' })
    try {
      const outputPath = join(runDir, 'phase4a_output_r1.md')
      writeFileSync(join(runDir, 'trace.jsonl'), dispatched('phase4a', 1, outputPath) + '\n', 'utf8')

      await endPhaseTrace({ runDir, stage: 'phase4a', featureId: FEATURE, attempt: 1, task: {} })

      const llm = readTrace(runDir).filter((r) => r.kind === 'llm')
      expect(llm.map((r) => r.lifecycle)).toEqual(['dispatched', 'completed'])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('marks it failed on close when the artifact never landed', async () => {
    const runDir = makeRunDir()
    try {
      const outputPath = join(runDir, 'never_written.md')
      writeFileSync(join(runDir, 'trace.jsonl'), dispatched('phase4a', 1, outputPath) + '\n', 'utf8')

      await endPhaseTrace({ runDir, stage: 'phase4a', featureId: FEATURE, attempt: 1, task: {} }, new Error('boom'))

      const closing = readTrace(runDir).filter((r) => r.kind === 'llm').at(-1)
      expect(closing.lifecycle).toBe('failed')
      expect(closing.reason).toContain('never_written.md')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does NOT sweep on a spawn pause — the subagent has not run yet', async () => {
    const runDir = makeRunDir({ 'phase4a_output_r1.md': '# stale draft from an earlier round\n' })
    try {
      const outputPath = join(runDir, 'phase4a_output_r1.md')
      writeFileSync(join(runDir, 'trace.jsonl'), dispatched('phase4a', 1, outputPath) + '\n', 'utf8')

      await endPhaseTrace(
        { runDir, stage: 'phase4a', featureId: FEATURE, attempt: 1, task: {} },
        new OrchestratorSpawnSignal(join(runDir, '.orch-phase4a-manifest.json')),
      )

      expect(readTrace(runDir).filter((r) => r.kind === 'llm').map((r) => r.lifecycle)).toEqual(['dispatched'])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// Stage 4 / check 4.1, through the REAL bracket rather than through
// declaredPhaseIo alone: the io rows a run genuinely writes to trace.jsonl are
// what the artifact ledger counts, and `touched_by` is what the operator's P4a
// annotation was reading when coverage_spine.json showed up owned by one phase.
describe('the shared run-dir artifacts are traced by every phase that reads them', () => {
  const PIPELINE = Object.keys(PHASE_TO_GATE)

  const tracePipeline = async (runDir) => {
    for (const phaseId of PIPELINE) {
      const ctx = await beginPhaseTrace(phaseId, FEATURE, runDir)
      await endPhaseTrace(ctx, null)
    }
    return readTrace(runDir)
  }

  const readersOf = (records, name) => [...new Set(ios(records)
    .filter((r) => r.direction === 'in' && r.path.endsWith(`/${name}`))
    .map((r) => r.stage))]

  it('check 4.1 — at least 8 phases record an `in` row for coverage_spine.json', async () => {
    await withRunDir({}, async (runDir) => {
      const readers = readersOf(await tracePipeline(runDir), 'coverage_spine.json')
      expect(readers.length).toBeGreaterThanOrEqual(8)
      expect(readers).toEqual(expect.arrayContaining([
        'phase2_5', 'phase3', 'phase4a', 'phase4b', 'phase4c', 'phase5a', 'phase6', 'phase7',
      ]))
    })
  })

  it('traces xf_audit.json for both phases that read it, and objects_to_create.json for phase7', async () => {
    await withRunDir({}, async (runDir) => {
      const records = await tracePipeline(runDir)
      expect(readersOf(records, 'xf_audit.json').sort()).toEqual(['phase4_5', 'phase5b'])
      expect(readersOf(records, 'objects_to_create.json')).toEqual(['phase7'])
    })
  })

  // An absent optional read is a recorded fact, not a violation: these rows say
  // "this phase looked and found nothing", which is exactly what the empty run
  // dir above produces.
  it('records the reads as optional and absent when the run wrote no spine', async () => {
    await withRunDir({}, async (runDir) => {
      const rows = ios(await tracePipeline(runDir))
        .filter((r) => r.direction === 'in' && r.path.endsWith('/coverage_spine.json'))
      expect(rows.every((r) => r.declared === false && r.present === false)).toBe(true)
    })
  })

  it('measures the spine once it exists, so the ledger carries real bytes', async () => {
    await withRunDir({ 'coverage_spine.json': '{"platform_matrix":[]}' }, async (runDir) => {
      const rows = ios(await tracePipeline(runDir))
        .filter((r) => r.direction === 'in' && r.path.endsWith('/coverage_spine.json'))
      expect(rows.every((r) => r.present === true && r.bytes > 0)).toBe(true)
    })
  })
})

describe('producer-owned terminal reconciliation', () => {
  it('records pre-ingested local frames as Phase 0 inputs on close', async () => {
    await withRunDir({
      'task.json': JSON.stringify({ provided_figma_frames_manifest: `context/figma_frames_manifest_${FEATURE}.json` }),
      [`context/figma_frames_manifest_${FEATURE}.json`]: JSON.stringify({
        frames: [{ filename: 'frame-a.png' }, { filename: 'frame-b.png' }],
      }),
      'context/figma_frames/frame-a.png': 'a',
      'context/figma_frames/frame-b.png': 'bb',
    }, async (runDir) => {
      const ctx = await beginPhaseTrace('phase0', FEATURE, runDir)
      await endPhaseTrace(ctx, null)

      const frames = ios(readTrace(runDir)).filter((row) => row.path.includes('/context/figma_frames/'))
      expect(frames.map((row) => [row.direction, row.path.split('/').at(-1)])).toEqual([
        ['in', 'frame-a.png'],
        ['in', 'frame-b.png'],
      ])
      expect(frames.every((row) => row.stage === 'phase0' && row.declared && row.present)).toBe(true)
    })
  })

  it('restores explicit Phase 5a round ownership for artifacts present before a resumed attempt', async () => {
    await withRunDir({
      'cost_events.jsonl': '{"kind":"start","stage":"phase5a","attempt":3,"timestamp":"2026-08-05T00:00:00.000Z","lifecycle":"open"}\n',
      [`context/review_notes_${FEATURE}_phase5a_r1.md`]: '# notes',
      [`context/review_delta_${FEATURE}_phase5a_r1.md`]: '# delta',
      'drafts/qa_plan_phase5a_r1.md': '# draft',
      'phase5a_review_output_r1.md': '# review',
      'phase5a_refactor_output_r1.md': '# refactor',
      'coverage_preservation_audit_phase5a_r1.json': '{}',
      [`context/gesture_lint_${FEATURE}.md`]: '# lint',
      [`context/validator_feedback_phase5a_${FEATURE}.md`]: '# feedback',
      'context/phase5a_round_feedback.md': '# round feedback',
      'halt_phase5a.md': '# halt',
    }, async (runDir) => {
      const ctx = await beginPhaseTrace('phase5a', FEATURE, runDir)
      await endPhaseTrace(ctx, null)

      const roundOne = ios(readTrace(runDir)).filter((row) => row.path.includes('_r1.') && row.present === true)
      expect(roundOne).toHaveLength(6)
      expect(roundOne.every((row) => row.stage === 'phase5a' && row.attempt === 1 && row.declared && row.present)).toBe(true)
      const sidecars = ios(readTrace(runDir)).filter((row) => [
        `gesture_lint_${FEATURE}.md`,
        `validator_feedback_phase5a_${FEATURE}.md`,
        'phase5a_round_feedback.md',
        'halt_phase5a.md',
      ].includes(row.path.split('/').at(-1)) && row.present === true)
      expect(sidecars).toHaveLength(4)
      expect(sidecars.every((row) => row.stage === 'phase5a' && row.attempt === 3 && row.declared)).toBe(true)
    })
  })

  it('keeps every pre-existing Phase 6 internal audit under the active stage attempt', async () => {
    await withRunDir({
      'coverage_preservation_audit_phase6_r1.json': '{"round":1}',
      'coverage_preservation_audit_phase6_r2.json': '{"round":2}',
      'coverage_preservation_audit_phase6_r3.json': '{"round":3}',
    }, async (runDir) => {
      const ctx = await beginPhaseTrace('phase6', FEATURE, runDir)
      await endPhaseTrace(ctx, null)

      const audits = ios(readTrace(runDir)).filter((row) => row.path.includes('coverage_preservation_audit_phase6_'))
      expect(audits.map((row) => row.path.split('/').at(-1))).toEqual([
        'coverage_preservation_audit_phase6_r1.json',
        'coverage_preservation_audit_phase6_r2.json',
        'coverage_preservation_audit_phase6_r3.json',
      ])
      expect(audits.every((row) => row.stage === 'phase6' && row.attempt === ctx.attempt && row.declared && row.present)).toBe(true)
    })
  })

  it('declares every materialized Phase 7 companion even when a resume baseline already contains it', async () => {
    const companions = [
      'qa_plan_final.xmindmark',
      'qa_plan_final.xmind',
      'qa_execution_contract.json',
      'objects_to_create.json',
      'objects_classifier_output.md',
      '.staging/objects-to-create/classifier-output.json.dispatch-receipt.json',
      `context/final_plan_summary_${FEATURE}.md`,
      `context/finalization_record_${FEATURE}.md`,
      `context/developer_smoke_test_${FEATURE}.md`,
      'halt_phase7.md',
      'refine_evidence_manifest.json',
    ]
    await withRunDir(Object.fromEntries(companions.map((path) => [path, path.endsWith('.json') ? '{}' : '# artifact'])), async (runDir) => {
      const ctx = await beginPhaseTrace('phase7', FEATURE, runDir)
      await endPhaseTrace(ctx, null)

      const declared = new Set(ios(readTrace(runDir))
        .filter((row) => row.stage === 'phase7' && row.direction === 'out' && row.declared && row.present)
        .map((row) => row.path.slice(runDir.length + 1)))
      expect([...declared].filter((path) => companions.includes(path)).sort()).toEqual([...companions].sort())
    })
  })

  it('does not reattribute an unchanged persistent output to every resumed attempt', async () => {
    await withRunDir({
      [`context/gesture_lint_${FEATURE}.md`]: '# unchanged lint',
    }, async (runDir) => {
      const path = join(runDir, 'context', `gesture_lint_${FEATURE}.md`)
      const first = await beginPhaseTrace('phase5a', FEATURE, runDir)
      await endPhaseTrace(first, null)
      writeFileSync(join(runDir, 'cost_events.jsonl'), [
        JSON.stringify({ kind: 'start', stage: 'phase5a', attempt: 2, timestamp: '2026-08-05T01:00:00.000Z', lifecycle: 'open' }),
      ].join('\n') + '\n')
      const resumed = await beginPhaseTrace('phase5a', FEATURE, runDir)
      await endPhaseTrace(resumed, null)

      const declarations = ios(readTrace(runDir)).filter((row) => row.path === path && row.present === true)
      expect(declarations).toHaveLength(1)
      expect(declarations[0].attempt).toBe(1)
    })
  })

  it('attributes a genuinely changed persistent output to the resumed attempt', async () => {
    await withRunDir({
      [`context/gesture_lint_${FEATURE}.md`]: '# first lint',
    }, async (runDir) => {
      const path = join(runDir, 'context', `gesture_lint_${FEATURE}.md`)
      const first = await beginPhaseTrace('phase5a', FEATURE, runDir)
      await endPhaseTrace(first, null)
      writeFileSync(join(runDir, 'cost_events.jsonl'), [
        JSON.stringify({ kind: 'start', stage: 'phase5a', attempt: 2, timestamp: '2026-08-05T01:00:00.000Z', lifecycle: 'open' }),
      ].join('\n') + '\n')
      const resumed = await beginPhaseTrace('phase5a', FEATURE, runDir)
      writeFileSync(path, '# changed lint with a different size')
      await endPhaseTrace(resumed, null)

      const declarations = ios(readTrace(runDir)).filter((row) => row.path === path && row.present === true)
      expect([...new Set(declarations.map((row) => row.attempt))]).toEqual([1, 2])
      expect(declarations.at(-1).sha256).toMatch(/^[0-9a-f]{64}$/)
    })
  })

  it('attributes an output changed while paused before the resumed baseline', async () => {
    await withRunDir({
      [`context/gesture_lint_${FEATURE}.md`]: '# first lint',
    }, async (runDir) => {
      const path = join(runDir, 'context', `gesture_lint_${FEATURE}.md`)
      const first = await beginPhaseTrace('phase5a', FEATURE, runDir)
      await endPhaseTrace(first, null)
      writeFileSync(path, '# changed before resume baseline')
      writeFileSync(join(runDir, 'cost_events.jsonl'), JSON.stringify({
        kind: 'start', stage: 'phase5a', attempt: 2, timestamp: '2026-08-05T01:00:00.000Z', lifecycle: 'open',
      }) + '\n')
      const resumed = await beginPhaseTrace('phase5a', FEATURE, runDir)
      await endPhaseTrace(resumed, null)

      const declarations = ios(readTrace(runDir)).filter((row) => row.path === path && row.present === true)
      expect(declarations.at(-1)).toMatchObject({ attempt: 2, bytes: 32 })
      expect(declarations.at(-1).sha256).toMatch(/^[0-9a-f]{64}$/)
    })
  })

  it('records a canonical recreation after the latest trace observation relocated it', async () => {
    await withRunDir({
      [`context/gesture_lint_${FEATURE}.md`]: '# recreated lint',
    }, async (runDir) => {
      const path = join(runDir, 'context', `gesture_lint_${FEATURE}.md`)
      const first = await beginPhaseTrace('phase5a', FEATURE, runDir)
      await endPhaseTrace(first, null)
      const tracePath = join(runDir, 'trace.jsonl')
      const relocatedTo = `${path}.rejected-ts`
      writeFileSync(relocatedTo, '# rejected')
      writeFileSync(tracePath, readFileSync(tracePath, 'utf8') + JSON.stringify({
        schema_version: 1,
        kind: 'io',
        ts: '2026-08-05T00:30:00.000Z',
        run_id: null,
        stage: 'phase5a',
        attempt: 1,
        direction: 'out',
        path,
        sha256: null,
        bytes: null,
        declared: true,
        present: false,
        relocated_to: relocatedTo,
      }) + '\n')
      writeFileSync(join(runDir, 'cost_events.jsonl'), JSON.stringify({
        kind: 'start', stage: 'phase5a', attempt: 2, timestamp: '2026-08-05T01:00:00.000Z', lifecycle: 'open',
      }) + '\n')
      const resumed = await beginPhaseTrace('phase5a', FEATURE, runDir)
      await endPhaseTrace(resumed, null)

      const current = ios(readTrace(runDir)).filter((row) => row.path === path).at(-1)
      expect(current).toMatchObject({ attempt: 2, declared: true, present: true })
    })
  })

  it('does not reattribute unchanged Phase 6 audits to a resumed attempt', async () => {
    await withRunDir({
      'coverage_preservation_audit_phase6_r1.json': '{"round":1}',
    }, async (runDir) => {
      const path = join(runDir, 'coverage_preservation_audit_phase6_r1.json')
      const first = await beginPhaseTrace('phase6', FEATURE, runDir)
      await endPhaseTrace(first, null)
      writeFileSync(join(runDir, 'cost_events.jsonl'), JSON.stringify({
        kind: 'start', stage: 'phase6', attempt: 2, timestamp: '2026-08-05T01:00:00.000Z', lifecycle: 'open',
      }) + '\n')
      const resumed = await beginPhaseTrace('phase6', FEATURE, runDir)
      await endPhaseTrace(resumed, null)

      expect(ios(readTrace(runDir)).filter((row) => row.path === path && row.present === true))
        .toHaveLength(1)
    })
  })

  it('records malformed producer metadata as sticky trace-health loss without failing the phase', async () => {
    await withRunDir({
      'run.json': '{}',
      [`context/risk_traceability_${FEATURE}.json`]: '{ broken',
    }, async (runDir) => {
      const ctx = await beginPhaseTrace('phase5a', FEATURE, runDir)
      await expect(endPhaseTrace(ctx, null)).resolves.toBeUndefined()

      const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
      expect(run.trace_write_failures).toMatchObject({ count: 1 })
      expect(run.trace_write_failures.last_reason).toMatch(/producer artifact reconciliation failed/)
    })
  })

  it('bounds close-time producer traversal and records the cap as sticky trace-health loss', async () => {
    await withRunDir({ 'run.json': '{}' }, async (runDir) => {
      const deep = join(runDir, ...Array.from({ length: 10 }, (_, index) => `d${index}`))
      mkdirSync(deep, { recursive: true })
      writeFileSync(join(deep, 'artifact.md'), '# deep')
      const ctx = await beginPhaseTrace('phase5a', FEATURE, runDir)
      await expect(endPhaseTrace(ctx, null)).resolves.toBeUndefined()

      const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
      expect(run.trace_write_failures.last_reason).toMatch(/artifact walk exceeded depth/)
    })
  })
})
