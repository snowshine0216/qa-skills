// S5's spawn-site hooks, and the one claim they exist to support: a call whose
// two ends are written by two DIFFERENT OS PROCESSES reads back as one record.
//
// The resume test below spawns real `node` subprocesses. It is not decoration:
// the whole difficulty of an llm record here is that node emits SPAWN_MANIFEST
// and EXITS, so an in-process test would prove the easy half of the problem and
// silently skip the hard one.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { foldLlmRecords } from '../../../../../lib/run-trace/llm.mjs'
import { dispatchReceiptPath } from '../../../../../lib/run-trace/agentRegistry.mjs'
import { isUnmeasurable, validateRecord } from '../../../../../lib/run-trace/schema.mjs'
import {
  PROMPT_SIDECAR_STEP,
  recordLlmCompletion,
  recordLlmDispatch,
  recordPromptSidecar,
} from '../../lib/trace/llmTrace.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SPAWN_AGENTS = resolve(HERE, '..', '..', 'lib', 'spawnAgents.mjs')

let runDir

function seedRun(events = [{ kind: 'start', stage: 'phase4a', attempt: 1, timestamp: '2026-07-24T10:18:17.913Z', lifecycle: 'open' }]) {
  const dir = mkdtempSync(join(tmpdir(), 'llm-trace-'))
  writeFileSync(join(dir, 'cost_events.jsonl'), events.map((e) => JSON.stringify(e)).join('\n') + '\n', 'utf8')
  return dir
}

// Tolerant of an unparseable line, exactly as a real reader has to be — one
// test below deliberately injects a crash-truncated tail.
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

const CALL = {
  phaseId: 'phase4a',
  agentId: 'phase4a',
  agentName: null,
  outputFile: '/run/phase4a_output_r1.md',
  manifestPath: '/run/.orch-phase4a-phase4a-manifest.json',
}

describe('recordLlmDispatch', () => {
  it('writes one valid llm record naming the manifest it just emitted', async () => {
    await recordLlmDispatch(runDir, { ...CALL, promptWritten: true })
    const [record] = llmOf(runDir)
    expect(validateRecord(record)).toEqual([])
    expect(record).toMatchObject({
      kind: 'llm',
      lifecycle: 'dispatched',
      stage: 'phase4a',
      manifest_path: CALL.manifestPath,
      prompt_path: '/run/phase4a_output_r1.md.prompt.txt',
    })
  })

  it('carries the PLANNED output path, while saying nothing came back yet', async () => {
    await recordLlmDispatch(runDir, { ...CALL, promptWritten: true })
    const [record] = llmOf(runDir)
    // The path is a fact the manifest already states. Whether the artifact
    // landed is carried by lifecycle + tokens, not by blanking the path —
    // blanking it would leave the close-time sweep nothing to look for.
    expect(record.output_path).toBe(CALL.outputFile)
    expect(record.lifecycle).toBe('dispatched')
    expect(isUnmeasurable(record.tokens)).toBe(true)
  })

  it('adopts the attempt the stage rows already opened — never a hard-coded 1', async () => {
    const dir = seedRun([
      { kind: 'start', stage: 'phase5a', attempt: 1, timestamp: '2026-07-24T11:08:21.993Z', lifecycle: 'open' },
      { kind: 'end', stage: 'phase5a', attempt: 1, timestamp: '2026-07-24T11:23:15.571Z', lifecycle: 'fail' },
      { kind: 'start', stage: 'phase5a', attempt: 3, timestamp: '2026-07-24T12:40:38.482Z', lifecycle: 'open' },
    ])
    try {
      await recordLlmDispatch(dir, { ...CALL, phaseId: 'phase5a', promptWritten: true })
      expect(llmOf(dir)[0].attempt).toBe(3)
      expect(llmOf(dir)[0].call_id.startsWith('phase5a::3::')).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('does NOT claim a prompt_path when the sidecar write failed', async () => {
    await recordLlmDispatch(runDir, { ...CALL, promptWritten: false })
    expect(llmOf(runDir)[0].prompt_path).toBeNull()
  })

  it('carries the DECLARED model verbatim for an agent that names one', async () => {
    // Was "claude-sonnet-4-6". Stage 5 of the BCIN-8194 annotation plan rewrote
    // every dated pin to a family alias; the registry still reports the string
    // verbatim, so what changed is the file, not the behavior.
    await recordLlmDispatch(runDir, { ...CALL, agentName: 'qa-xf-auditor', promptWritten: true })
    expect(llmOf(runDir)[0]).toMatchObject({
      agent_name: 'qa-xf-auditor',
      model: { value: 'sonnet', measurable: true, reason: null },
      model_source: 'declared',
    })
  })

  it('no agent in this repo resolves INHERITED any more — qa-reviewer declares opus', async () => {
    // This used to be the `inherited` case, qa-reviewer being the one definition
    // that declared no model. Stage 5 gave every definition an explicit alias, so
    // `inherited` is no longer producible from this repo's own files. The tag is
    // still a reachable registry outcome and is covered against a sandbox in
    // lib/run-trace/tests/agentRegistry.test.mjs.
    await recordLlmDispatch(runDir, { ...CALL, agentName: 'qa-reviewer', promptWritten: true })
    const [record] = llmOf(runDir)
    expect(record.model_source).toBe('declared')
    expect(isUnmeasurable(record.model)).toBe(false)
    expect(record.model.value).toBe('opus')
  })

  it('a manifest with no agentName says so — it does not silently pick a model', async () => {
    await recordLlmDispatch(runDir, { ...CALL, promptWritten: true })
    const [record] = llmOf(runDir)
    expect(record.model_source).toBe('unnamed')
    expect(isUnmeasurable(record.model)).toBe(true)
    expect(record.model.value).toBeNull()
  })

  it('never throws when the trace channel is dead — trace loss must not break a run', async () => {
    await expect(recordLlmDispatch('/definitely/not/a/dir', { ...CALL, promptWritten: true })).resolves.toBeUndefined()
    await expect(recordLlmDispatch(null, { ...CALL, promptWritten: true })).resolves.toBeUndefined()
  })
})

describe('recordLlmCompletion', () => {
  it('accepts a receipt with unavailable profile digest without recording a failed validation step', async () => {
    const outputFile = join(runDir, 'phase5b_refactor_output_r1.md')
    const manifestPath = join(runDir, '.orch-phase5b-refactor-manifest.json')
    const call = { ...CALL, phaseId: 'phase5b', agentId: 'refactor', agentName: 'qa-refactor', outputFile, manifestPath }
    writeFileSync(manifestPath, JSON.stringify({ requests: [{ openclaw: { args: {
      output_file: outputFile, dispatch_receipt_path: dispatchReceiptPath(outputFile),
    } } }] }), 'utf8')
    writeFileSync(dispatchReceiptPath(outputFile), JSON.stringify({
      schema_version: 1, runtime: 'codex', agent_id: 'refactor', agent_type: 'qa-refactor',
      model: 'gpt-5.6-sol', model_source: 'parent_attested_runtime', profile_digest: '',
      dispatched_at: '2026-08-04T08:22:48.000Z', output_path: outputFile,
    }), 'utf8')

    await recordLlmCompletion(runDir, { ...call, output: '# refactored' })

    expect(llmOf(runDir)[0]).toMatchObject({
      model: { measurable: true, value: 'gpt-5.6-sol' }, model_source: 'dispatch_receipt',
      runtime: 'codex',
      receipt_required: true,
      receipt_status: 'validated',
    })
    expect(traceOf(runDir).filter((row) => row.kind === 'step' && row.name === 'dispatch_receipt_validation')).toEqual([])
  })

  it('does not persist a malformed receipt declaration as a legacy exemption', async () => {
    const outputFile = join(runDir, 'malformed.md')
    const manifestPath = join(runDir, 'malformed-manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ requests: [{ openclaw: { args: {
      output_file: outputFile, dispatch_receipt_path: '',
    } } }] }))

    await recordLlmCompletion(runDir, { ...CALL, outputFile, manifestPath, output: 'body' })

    expect(llmOf(runDir)[0].receipt_required).toBeNull()
    expect(traceOf(runDir).find((row) => row.kind === 'step' && row.name === 'dispatch_receipt_validation')?.status)
      .toBe('failed')
  })

  it('requires a receipt when any duplicate matching declaration requests one', async () => {
    const outputFile = join(runDir, 'duplicate.md')
    const manifestPath = join(runDir, 'duplicate-manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ requests: [
      { openclaw: { args: { output_file: outputFile } } },
      { openclaw: { args: { output_file: outputFile, dispatch_receipt_path: dispatchReceiptPath(outputFile) } } },
    ] }))

    await recordLlmCompletion(runDir, { ...CALL, outputFile, manifestPath, output: 'body' })

    expect(llmOf(runDir)[0]).toMatchObject({ receipt_required: true, receipt_status: 'missing' })
  })

  it('measures tokens from the real output and marks the estimate as estimated', async () => {
    const output = 'x'.repeat(4000)
    await recordLlmCompletion(runDir, { ...CALL, output })
    const [record] = llmOf(runDir)
    expect(record.lifecycle).toBe('completed')
    expect(record.token_source).toBe('estimated')
    expect(record.tokens.value.output).toBe(1000)
  })

  it('estimates input from the .prompt.txt sidecar when it is on disk', async () => {
    const outputFile = join(runDir, 'phase4a_output_r1.md')
    writeFileSync(`${outputFile}.prompt.txt`, 'p'.repeat(8000), 'utf8')
    await recordLlmCompletion(runDir, { ...CALL, outputFile, output: 'body' })
    const [record] = llmOf(runDir)
    expect(record.tokens.value.input).toBe(2000)
    expect(record.prompt_path).toBe(`${outputFile}.prompt.txt`)
  })

  it('reports a MISSING sidecar as a null prompt_path and a zero input estimate, not a fake one', async () => {
    await recordLlmCompletion(runDir, { ...CALL, output: 'body' })
    const [record] = llmOf(runDir)
    expect(record.prompt_path).toBeNull()
    expect(record.tokens.value.input).toBe(0)
  })

  it('a reported all-zero usage block is NOT taken as a measurement of zero', async () => {
    const output = '# Draft\n\n## Usage\n\n- input_tokens: 0\n- output_tokens: 0\n'
    await recordLlmCompletion(runDir, { ...CALL, output })
    expect(llmOf(runDir)[0].token_source).toBe('estimated')
  })

  it('an unreadable output renders tokens UNMEASURABLE with a reason', async () => {
    await recordLlmCompletion(runDir, { ...CALL, output: null })
    const [record] = llmOf(runDir)
    expect(isUnmeasurable(record.tokens)).toBe(true)
    expect(record.token_source).toBeNull()
  })

  it('leaves the verdict unmeasurable — post-validation has not run yet', async () => {
    await recordLlmCompletion(runDir, { ...CALL, output: 'body' })
    expect(isUnmeasurable(llmOf(runDir)[0].verdict)).toBe(true)
  })
})

describe('recordPromptSidecar — the converted spawnAgents.mjs:26 swallow', () => {
  it('records a successful sidecar write as an ok step', async () => {
    await recordPromptSidecar(runDir, { phaseId: 'phase4a', outputFile: '/run/o.md', written: true, reason: null })
    const [step] = traceOf(runDir).filter((r) => r.kind === 'step')
    expect(step).toMatchObject({ name: PROMPT_SIDECAR_STEP, status: 'ok' })
  })

  it('records a FAILED sidecar write with a reason naming the path — the old catch said nothing', async () => {
    await recordPromptSidecar(runDir, { phaseId: 'phase4a', outputFile: '/run/o.md', written: false, reason: 'EACCES: permission denied' })
    const [step] = traceOf(runDir).filter((r) => r.kind === 'step')
    expect(step.status).toBe('failed')
    expect(step.reason).toContain('EACCES')
    expect(step.reason).toContain('/run/o.md.prompt.txt')
  })
})

// ---------------------------------------------------------------------------
// The headline: two OS processes, one record.
// ---------------------------------------------------------------------------

const DRIVER = (runDirLiteral, outFile) => `
import { runSingleAgent, OrchestratorSpawnSignal } from ${JSON.stringify(SPAWN_AGENTS)}
process.env.SPAWN_BRIDGE = 'orchestrator'
try {
  const result = await runSingleAgent('phase4a', 'THE PROMPT BODY', ${JSON.stringify(outFile)}, {
    phaseId: 'phase4a',
    runDir: ${JSON.stringify(runDirLiteral)},
    agentName: 'qa-spine-resolver',
  })
  console.log('COMPLETED:' + result.status)
  process.exit(0)
} catch (error) {
  if (!(error instanceof OrchestratorSpawnSignal)) throw error
  console.log('PAUSED:' + error.manifestPath)
  process.exit(0)
}
`

describe('a resumed run produces ONE joined record, not two halves', () => {
  let dir
  let outputFile

  beforeEach(() => {
    dir = seedRun()
    outputFile = join(dir, 'phase4a_output_r1.md')
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  const drive = () => {
    const script = join(dir, `driver-${llmOf(dir).length}.mjs`)
    writeFileSync(script, DRIVER(dir, outputFile), 'utf8')
    const result = spawnSync(process.execPath, [script], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' })
    expect(result.status, result.stderr).toBe(0)
    return result.stdout.trim()
  }

  it('process A pauses, the agent writes the output, process B completes — one call', () => {
    // ---- process A: no output on disk yet -> manifest + SPAWN_MANIFEST + exit
    const paused = drive()
    expect(paused.startsWith('PAUSED:')).toBe(true)

    const halfway = llmOf(dir)
    expect(halfway).toHaveLength(1)
    expect(halfway[0].lifecycle).toBe('dispatched')

    // ---- the subagent runs OUTSIDE node and leaves its output behind
    writeFileSync(outputFile, '# phase4a draft\n\nscenarios...\n', 'utf8')

    // ---- process B: a genuinely different OS process, resuming
    expect(drive()).toBe('COMPLETED:completed')

    // Two rows on disk, because an append-only file cannot be rewritten...
    const rows = llmOf(dir)
    expect(rows.map((r) => r.lifecycle)).toEqual(['dispatched', 'completed'])
    expect(new Set(rows.map((r) => r.call_id)).size).toBe(1)

    // ...and ONE record after the fold, carrying both ends.
    const folded = foldLlmRecords(rows)
    expect(folded).toHaveLength(1)
    expect(folded[0].halves).toEqual(['dispatched', 'completed'])
    expect(folded[0].lifecycle).toBe('completed')
    expect(folded[0].manifest_path).toContain('.orch-phase4a-phase4a-manifest.json')
    expect(folded[0].output_path).toBe(outputFile)
    expect(folded[0].prompt_path).toBe(`${outputFile}.prompt.txt`)
    expect(folded[0].model).toMatchObject({ value: null, measurable: false })
    expect(folded[0].model.reason).toMatch(/runtime was not attested/)
    expect(folded[0].model_source).toBe('unknown_runtime')
    expect(folded[0].receipt_status).toBe('missing')
    expect(folded[0].token_source).toBe('estimated')
    expect(folded[0].duration_ms).not.toBeNull()
  }, 45000)

  it('the dispatching process really did write the prompt sidecar the record points at', () => {
    drive()
    const [dispatched] = llmOf(dir)
    expect(readFileSync(dispatched.prompt_path, 'utf8')).toBe('THE PROMPT BODY')
  })

  it('a run that never resumes leaves ONE record saying the output was never observed', () => {
    drive()
    const [folded] = foldLlmRecords(llmOf(dir))
    expect(folded.lifecycle).toBe('dispatched')
    expect(folded.output_path).toBe(outputFile)
    expect(existsSync(outputFile)).toBe(false)
    expect(isUnmeasurable(folded.tokens)).toBe(true)
    expect(folded.tokens.reason).toMatch(/no completion record/)
  })

  it('re-entering a completed call does not fork it — a cached-output resume is the same call', () => {
    drive()
    writeFileSync(outputFile, '# draft\n', 'utf8')
    drive()
    drive()
    drive()
    expect(llmOf(dir).length).toBeGreaterThan(2)
    expect(foldLlmRecords(llmOf(dir))).toHaveLength(1)
  }, 85000)

  it('the spawn hooks change nothing when no runDir is threaded through', () => {
    // Every pre-S5 caller passes no runDir. Their behaviour must be byte-identical.
    const script = join(dir, 'no-run-dir.mjs')
    writeFileSync(script, DRIVER(undefined, outputFile).replace(/runDir: undefined,\n/, ''), 'utf8')
    const result = spawnSync(process.execPath, [script], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' })
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout.trim().startsWith('PAUSED:')).toBe(true)
    expect(llmOf(dir)).toEqual([])
  })
})

describe('cost_events.jsonl stays byte-stable — it is the gate\'s independent oracle', () => {
  it('no hook writes to it', async () => {
    const before = readFileSync(join(runDir, 'cost_events.jsonl'))
    await recordLlmDispatch(runDir, { ...CALL, promptWritten: true })
    await recordLlmCompletion(runDir, { ...CALL, output: 'body' })
    await recordPromptSidecar(runDir, { phaseId: 'phase4a', outputFile: '/run/o.md', written: true })
    expect(readFileSync(join(runDir, 'cost_events.jsonl')).equals(before)).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// The absence test. The plan's whole premise is that a field with no source
// renders as unmeasurable CARRYING A REASON — never as a blank a reader fills
// in, never as a plausible guess, and never as zero. `tokens: 0` is a claim
// about the call; "nobody looked" is a claim about the instrumentation, and
// collapsing them is the same mistake buildIoRecord documents for `bytes`.
// ---------------------------------------------------------------------------

describe('absence renders as unmeasurable-with-a-reason, never as a guess', () => {
  // Maximal absence: no agentName, no manifest, no sidecar, no output.
  const NOTHING = { phaseId: 'phase4a', agentId: 'phase4a', agentName: null, outputFile: '/run/never.md', manifestPath: null }

  it('every unsourced field on a completion carries a non-empty reason', async () => {
    await recordLlmCompletion(runDir, { ...NOTHING, output: null })
    const [record] = llmOf(runDir)

    for (const field of ['model', 'tokens', 'verdict', 'stop_reason', 'retry_count']) {
      expect(isUnmeasurable(record[field]), `${field} should be unmeasurable`).toBe(true)
      expect(String(record[field].reason).trim(), `${field} needs a reason`).not.toBe('')
      expect(record[field].value, `${field} must not be guessed`).toBeNull()
    }
  })

  it('no unsourced field is reported as zero', async () => {
    await recordLlmCompletion(runDir, { ...NOTHING, output: null })
    const [record] = llmOf(runDir)
    expect(record.tokens.value).not.toBe(0)
    expect(record.tokens.value).toBeNull()
    expect(record.token_source).toBeNull()
  })

  it('a MEASURED zero is still available and is a different thing', async () => {
    // An output that genuinely contains nothing estimates to 0 output tokens.
    // That is a measurement, and it must not be confused with the row above.
    await recordLlmCompletion(runDir, { ...NOTHING, output: '' })
    const [record] = llmOf(runDir)
    expect(record.tokens.measurable).toBe(true)
    expect(record.tokens.value.output).toBe(0)
    expect(record.token_source).toBe('estimated')
  })

  it('the reasons are DISTINCT — a generic "unknown" everywhere would be no better than silence', async () => {
    await recordLlmCompletion(runDir, { ...NOTHING, output: null })
    const [record] = llmOf(runDir)
    const reasons = ['model', 'tokens', 'verdict'].map((field) => record[field].reason)
    expect(new Set(reasons).size).toBe(3)
  })

  it('every model_source tag is a computed value, never a blank', async () => {
    const cases = [
      [null, 'unnamed'],
      // `inherited` is absent by design: every definition in this repo now
      // declares a family alias (lib/tests/agentDefinitions.test.mjs is the
      // gate). Its tag is exercised against a sandbox in agentRegistry.test.mjs.
      ['qa-reviewer', 'declared'],
      ['qa-spine-resolver', 'declared'],
      ['qa-agent-that-does-not-exist', 'unresolved'],
    ]
    for (const [agentName, expected] of cases) {
      const dir = seedRun()
      try {
        await recordLlmDispatch(dir, { ...NOTHING, agentName, promptWritten: false })
        const [record] = llmOf(dir)
        expect(record.model_source).toBe(expected)
        if (expected !== 'declared') expect(isUnmeasurable(record.model)).toBe(true)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }
  })
})
