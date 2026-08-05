// The close-time sweep. See lib/trace/llmSweep.mjs for why it exists at all:
// spawnAgents' cache-hit hook is NOT on every resume path, because several
// callers hold their own "the artifact is already there" guard ABOVE the
// dispatch. The live end-to-end is what surfaced it — phase2_5's spine
// dispatched, resumed, produced its artifact, and the call still read as
// never-finished, because resolveOrDispatchSpine returned the spine it had just
// read and never re-entered runSingleAgent.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { foldLlmRecords } from '../../../../../lib/run-trace/llm.mjs'
import { dispatchReceiptPath } from '../../../../../lib/run-trace/agentRegistry.mjs'
import { isUnmeasurable } from '../../../../../lib/run-trace/schema.mjs'
import { recordLlmCompletion, recordLlmDispatch } from '../../lib/trace/llmTrace.mjs'
import { closeOpenLlmCalls } from '../../lib/trace/llmSweep.mjs'
import { OrchestratorSpawnSignal, runSingleAgent } from '../../lib/spawnAgents.mjs'

let runDir

function seedRun() {
  const dir = mkdtempSync(join(tmpdir(), 'llm-sweep-'))
  writeFileSync(join(dir, 'cost_events.jsonl'),
    JSON.stringify({ kind: 'start', stage: 'phase4a', attempt: 1, timestamp: '2026-07-24T10:18:17.913Z', lifecycle: 'open' }) + '\n', 'utf8')
  return dir
}

const traceOf = (dir) => {
  const path = join(dir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)] } catch { return [] }
  })
}
const llmOf = (dir) => traceOf(dir).filter((record) => record.kind === 'llm')

beforeEach(() => { runDir = seedRun() })
afterEach(() => rmSync(runDir, { recursive: true, force: true }))


describe('closeOpenLlmCalls — the sweep at stage close', () => {
  const dispatchInto = async (dir, outputFile) => {
    await recordLlmDispatch(dir, {
      phaseId: 'phase4a', agentId: 'phase4a', agentName: 'qa-spine-resolver',
      outputFile, manifestPath: join(dir, '.orch-phase4a-phase4a-manifest.json'), promptWritten: true,
    })
  }

  const writeReceiptManifest = (outputFile) => {
    writeFileSync(join(runDir, '.orch-phase4a-phase4a-manifest.json'), JSON.stringify({ requests: [{
      openclaw: {
        agentName: 'qa-spine-resolver',
        args: {
          label: 'phase4a', output_file: outputFile,
          dispatch_receipt_path: dispatchReceiptPath(outputFile),
        },
      },
    }] }), 'utf8')
  }

  const writeReceipt = (outputFile) => {
    writeFileSync(dispatchReceiptPath(outputFile), JSON.stringify({
      schema_version: 1,
      runtime: 'codex',
      agent_id: 'phase4a',
      agent_type: 'qa-spine-resolver',
      model: 'gpt-5.6-sol',
      model_source: 'parent_attested_runtime',
      profile_digest: '',
      dispatched_at: '2026-08-05T00:00:00.000Z',
      output_path: outputFile,
    }), 'utf8')
  }

  it('completes a dispatched call whose artifact landed without re-entering the spawn hook', async () => {
    const outputFile = join(runDir, 'phase4a_output_r1.md')
    await dispatchInto(runDir, outputFile)
    writeFileSync(outputFile, '# the subagent output\n', 'utf8')

    await closeOpenLlmCalls(runDir, { phaseId: 'phase4a', attempt: 1 })

    const folded = foldLlmRecords(llmOf(runDir))
    expect(folded).toHaveLength(1)
    expect(folded[0].lifecycle).toBe('completed')
    expect(folded[0].halves).toEqual(['dispatched', 'completed'])
    expect(folded[0].token_source).toBe('estimated')
  })

  it('records a dispatched call whose artifact NEVER landed as failed, with a reason', async () => {
    await dispatchInto(runDir, join(runDir, 'never_written.md'))
    await closeOpenLlmCalls(runDir, { phaseId: 'phase4a', attempt: 1, stageFailed: true })

    const [folded] = foldLlmRecords(llmOf(runDir))
    expect(folded.lifecycle).toBe('failed')
    expect(folded.reason).toContain('never_written.md')
    expect(isUnmeasurable(folded.tokens)).toBe(true)
  })

  it('completes from a traced relocation and exposes the real archived output path', async () => {
    const outputFile = join(runDir, 'ux_access_probe_BCIN-8194.json')
    const archived = join(runDir, 'ux_access_probe_pre-decision_20260801.json')
    writeReceiptManifest(outputFile)
    await dispatchInto(runDir, outputFile)
    writeReceipt(outputFile)
    writeFileSync(outputFile, '{"reached":true}', 'utf8')
    renameSync(outputFile, archived)
    appendFileSync(join(runDir, 'trace.jsonl'), JSON.stringify({
      schema_version: 1,
      kind: 'io',
      ts: '2026-08-01T00:00:00.000Z',
      stage: 'phase4a',
      attempt: 1,
      direction: 'out',
      path: outputFile,
      declared: true,
      present: false,
      relocated_to: archived,
    }) + '\n')

    await closeOpenLlmCalls(runDir, { phaseId: 'phase4a', attempt: 1 })

    const [folded] = foldLlmRecords(llmOf(runDir))
    expect(folded.lifecycle).toBe('completed')
    expect(folded.output_path).toBe(archived)
    expect(folded.reason).toContain('relocated from')
    expect(folded.agent_id).toBe('phase4a')
    expect(folded.receipt_status).toBe('validated')
    expect(folded.model_source).toBe('dispatch_receipt')
    expect(folded.model).toMatchObject({ measurable: true, value: 'gpt-5.6-sol' })
  })

  it('keeps a relocated receipt-aware completion explicitly unvalidated when the receipt is missing', async () => {
    const outputFile = join(runDir, 'review.md')
    const archived = join(runDir, 'review.md.rejected-20260805')
    writeReceiptManifest(outputFile)
    await dispatchInto(runDir, outputFile)
    writeFileSync(archived, 'review', 'utf8')
    appendFileSync(join(runDir, 'trace.jsonl'), `${JSON.stringify({
      schema_version: 1, kind: 'io', ts: '2026-08-05T00:00:01.000Z',
      stage: 'phase4a', attempt: 1, direction: 'out', path: outputFile,
      declared: true, present: false, relocated_to: archived,
    })}\n`)

    await closeOpenLlmCalls(runDir, { phaseId: 'phase4a', attempt: 1 })

    const [folded] = foldLlmRecords(llmOf(runDir))
    expect(folded.lifecycle).toBe('completed')
    expect(folded.output_path).toBe(archived)
    expect(folded.receipt_status).toBe('missing')
    expect(folded.model_source).toBe('unknown_runtime')
    expect(folded.model).toMatchObject({ measurable: false, value: null })
  })

  it('is idempotent — a call already completed by the spawn hook is not swept again', async () => {
    const outputFile = join(runDir, 'phase4a_output_r1.md')
    await dispatchInto(runDir, outputFile)
    writeFileSync(outputFile, 'body', 'utf8')
    await recordLlmCompletion(runDir, {
      phaseId: 'phase4a', agentId: 'phase4a', agentName: 'qa-spine-resolver',
      outputFile, manifestPath: join(runDir, '.orch-phase4a-phase4a-manifest.json'), output: 'body',
    })
    const before = llmOf(runDir).length

    await closeOpenLlmCalls(runDir, { phaseId: 'phase4a', attempt: 1 })
    await closeOpenLlmCalls(runDir, { phaseId: 'phase4a', attempt: 1 })

    expect(llmOf(runDir)).toHaveLength(before)
    expect(foldLlmRecords(llmOf(runDir))).toHaveLength(1)
  })

  it('only sweeps its OWN stage and attempt — another phase\'s open call is not its business', async () => {
    await recordLlmDispatch(runDir, {
      phaseId: 'phase4a', agentId: 'phase4a', agentName: null,
      outputFile: join(runDir, 'other.md'), manifestPath: '/m.json', promptWritten: true,
    })
    await closeOpenLlmCalls(runDir, { phaseId: 'phase4b', attempt: 1 })
    expect(llmOf(runDir)).toHaveLength(1)
  })

  it('survives a truncated trailing line — a crashed run must still close what it can', async () => {
    const outputFile = join(runDir, 'phase4a_output_r1.md')
    await dispatchInto(runDir, outputFile)
    writeFileSync(outputFile, 'body', 'utf8')
    // A crash mid-append leaves a partial line with NO trailing newline. That
    // is the shape the sweep is most likely to meet, because the sweep is what
    // runs after things went wrong.
    appendFileSync(join(runDir, 'trace.jsonl'), '{"kind":"llm","call_i', 'utf8')

    await closeOpenLlmCalls(runDir, { phaseId: 'phase4a', attempt: 1 })

    expect(foldLlmRecords(llmOf(runDir))[0].lifecycle).toBe('completed')
    // ...and the record it wrote is READABLE — it must not have been glued onto
    // the partial line, which would lose a good record to a bad one.
    const lines = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean)
    expect(lines.filter((line) => { try { JSON.parse(line); return false } catch { return true } })).toHaveLength(1)
  })

  it('never throws with no trace file, no run dir, or a dead channel', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'llm-sweep-'))
    try {
      await expect(closeOpenLlmCalls(empty, { phaseId: 'phase4a', attempt: 1 })).resolves.toBeUndefined()
      await expect(closeOpenLlmCalls('/nope', { phaseId: 'phase4a', attempt: 1 })).resolves.toBeUndefined()
      await expect(closeOpenLlmCalls(null, { phaseId: 'phase4a', attempt: 1 })).resolves.toBeUndefined()
    } finally {
      rmSync(empty, { recursive: true, force: true })
    }
  })
})


// The S4-deferred conversion of spawnAgents.mjs:26, exercised through the REAL
// writePromptSidecars rather than by calling the recorder directly — otherwise
// re-introducing the empty `catch {}` leaves every test green. The failure is
// forced at a true filesystem boundary (a directory sitting where the sidecar
// must go), not by mocking the module under test.
describe('a real .prompt.txt write failure is reported, not swallowed', () => {
  it('records a failed prompt_sidecar step naming the path, and still dispatches', async () => {
    const outputFile = join(runDir, 'phase4a_output_r1.md')
    mkdirSync(`${outputFile}.prompt.txt`, { recursive: true })   // EISDIR on write

    const prev = process.env.SPAWN_BRIDGE
    process.env.SPAWN_BRIDGE = 'orchestrator'
    let signalled = false
    try {
      await runSingleAgent('phase4a', 'THE PROMPT', outputFile, { phaseId: 'phase4a', runDir, agentName: 'qa-subcategory-drafter' })
    } catch (error) {
      signalled = error instanceof OrchestratorSpawnSignal
    } finally {
      if (prev === undefined) delete process.env.SPAWN_BRIDGE
      else process.env.SPAWN_BRIDGE = prev
    }

    // Dispatch is unaffected — the sidecar is informational and must stay non-fatal.
    expect(signalled).toBe(true)

    const step = traceOf(runDir).find((r) => r.kind === 'step' && r.name === 'prompt_sidecar')
    expect(step.status).toBe('failed')
    expect(step.reason).toContain('phase4a_output_r1.md.prompt.txt')
    expect(step.reason).toMatch(/EISDIR|illegal operation|directory/i)

    // ...and the llm record does not claim a prompt_path that is not a prompt.
    expect(llmOf(runDir)[0].prompt_path).toBeNull()
  })
})
