// The plan's S5 acceptance fixture, over BCIN-8194's REAL artifacts:
//
//   lib/run-trace/tests/fixtures/bcin8194-phase4a/
//     orch-phase4a-phase4a-manifest.json   the manifest the run actually emitted
//     phase4a_output_r1.md                 what the subagent actually wrote back
//     phase4a_output_r1.md.prompt.txt      the sidecar the dispatch actually left
//
// Copied verbatim out of
// output/qa-plan-orchestrator/BCIN-8194/runs/20260724T084616Z-bd9fc994/ (which
// is gitignored and worktree-local, so the committed copy is what makes this
// test portable). These three files sit next to each other on disk today with
// NOTHING linking them; the point of the record is to be that link.
//
// It also pins the two facts this particular triple is inconvenient about, both
// of which a hand-written fixture would have smoothed over:
//   - the manifest carries NO agentName, so the model is not derivable
//   - the output's `## Usage` block reports every counter as 0
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { foldLlmRecords, llmCallsFromManifest } from '../../../../../lib/run-trace/llm.mjs'
import { isUnmeasurable, validateRecord } from '../../../../../lib/run-trace/schema.mjs'
import { recordLlmCompletion, recordLlmDispatch } from '../../lib/trace/llmTrace.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURES = resolve(HERE, '..', '..', '..', '..', '..', 'lib', 'run-trace', 'tests', 'fixtures', 'bcin8194-phase4a')

const MANIFEST_NAME = 'orch-phase4a-phase4a-manifest.json'
const OUTPUT_NAME = 'phase4a_output_r1.md'

// The real cost_events.jsonl rows for phase4a in that run: one open at 10:18,
// one close at 10:39 — 21 minutes and one process boundary apart.
const COST_EVENTS = [
  { kind: 'start', stage: 'phase4a', attempt: 1, timestamp: '2026-07-24T10:18:17.913Z', lifecycle: 'open' },
]

let runDir

beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'bcin8194-phase4a-'))
  writeFileSync(join(runDir, 'cost_events.jsonl'), COST_EVENTS.map((e) => JSON.stringify(e)).join('\n') + '\n', 'utf8')
  for (const name of [MANIFEST_NAME, OUTPUT_NAME, `${OUTPUT_NAME}.prompt.txt`]) {
    copyFileSync(join(FIXTURES, name), join(runDir, name))
  }
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

const llmRows = () => readFileSync(join(runDir, 'trace.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map((line) => JSON.parse(line))
  .filter((record) => record.kind === 'llm')

describe('BCIN-8194 phase4a — the real manifest/prompt/output triple', () => {
  it('yields ONE complete llm record joining all three files', async () => {
    const manifestPath = join(runDir, MANIFEST_NAME)
    const outputFile = join(runDir, OUTPUT_NAME)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

    // The manifest is the only thing the resumed process has that names the
    // call, so the record is derived from it and nothing else.
    const [call] = llmCallsFromManifest(manifest, { stage: 'phase4a', attempt: 1 })
    expect(call.agentId).toBe('phase4a')

    const shared = { phaseId: 'phase4a', agentId: call.agentId, agentName: call.agentName, outputFile, manifestPath }
    await recordLlmDispatch(runDir, { ...shared, promptWritten: true })
    await recordLlmCompletion(runDir, { ...shared, output: readFileSync(outputFile, 'utf8') })

    const [record] = foldLlmRecords(llmRows())
    expect(foldLlmRecords(llmRows())).toHaveLength(1)
    expect(record).toMatchObject({
      kind: 'llm',
      stage: 'phase4a',
      attempt: 1,
      call_id: 'phase4a::1::phase4a::phase4a_output_r1.md',
      lifecycle: 'completed',
      manifest_path: manifestPath,
      prompt_path: `${outputFile}.prompt.txt`,
      output_path: outputFile,
      token_source: 'estimated',
    })
    expect(record.halves).toEqual(['dispatched', 'completed'])
  })

  it('both rows on disk are schema-valid records', async () => {
    const outputFile = join(runDir, OUTPUT_NAME)
    const shared = { phaseId: 'phase4a', agentId: 'phase4a', agentName: null, outputFile, manifestPath: join(runDir, MANIFEST_NAME) }
    await recordLlmDispatch(runDir, { ...shared, promptWritten: true })
    await recordLlmCompletion(runDir, { ...shared, output: readFileSync(outputFile, 'utf8') })
    for (const row of llmRows()) expect(validateRecord(row)).toEqual([])
  })

  it('tokens are ESTIMATED, because this output really does report all zeros', async () => {
    const outputFile = join(runDir, OUTPUT_NAME)
    const outputText = readFileSync(outputFile, 'utf8')
    const promptText = readFileSync(`${outputFile}.prompt.txt`, 'utf8')
    expect(outputText).toMatch(/- output_tokens: 0/)

    await recordLlmCompletion(runDir, {
      phaseId: 'phase4a', agentId: 'phase4a', agentName: null, outputFile,
      manifestPath: join(runDir, MANIFEST_NAME), output: outputText,
    })
    const [record] = llmRows()
    expect(record.token_source).toBe('estimated')
    // ~4 chars per token, over the artifacts on disk. Asserted against the
    // files this test just read, not a number transcribed from the run.
    expect(record.tokens.value.output).toBe(Math.round(outputText.length / 4))
    expect(record.tokens.value.input).toBe(Math.round(promptText.length / 4))
    expect(record.tokens.value.input).toBeGreaterThan(9000)
  })

  it('the model is UNMEASURABLE, because this manifest carries no agentName', async () => {
    // Not a defect in the instrumentation — phase4a genuinely dispatches
    // without naming an agent, so no `.agent.md` exists to derive a model from.
    // The record has to say that rather than leave a blank a reader fills in.
    await recordLlmDispatch(runDir, {
      phaseId: 'phase4a', agentId: 'phase4a', agentName: null,
      outputFile: join(runDir, OUTPUT_NAME), manifestPath: join(runDir, MANIFEST_NAME), promptWritten: true,
    })
    const [record] = llmRows()
    expect(record.agent_name).toBeNull()
    expect(record.model_source).toBe('unnamed')
    expect(isUnmeasurable(record.model)).toBe(true)
    expect(record.model.reason).toMatch(/no agentName/)
  })

  it('stop_reason and retry_count stay unmeasurable — no receipt, by decision 7', async () => {
    await recordLlmDispatch(runDir, {
      phaseId: 'phase4a', agentId: 'phase4a', agentName: null,
      outputFile: join(runDir, OUTPUT_NAME), manifestPath: join(runDir, MANIFEST_NAME), promptWritten: true,
    })
    const [record] = llmRows()
    expect(isUnmeasurable(record.stop_reason)).toBe(true)
    expect(isUnmeasurable(record.retry_count)).toBe(true)
  })

  it('the same three files, read twice, produce the same call_id', () => {
    const manifest = JSON.parse(readFileSync(join(runDir, MANIFEST_NAME), 'utf8'))
    const once = llmCallsFromManifest(manifest, { stage: 'phase4a', attempt: 1 })
    const twice = llmCallsFromManifest(manifest, { stage: 'phase4a', attempt: 1 })
    expect(once[0].callId).toBe(twice[0].callId)
  })
})

describe('BCIN-8194 phase1 — the four-request fan-out manifest shape', () => {
  it('recovers one call per source family, each with its own id', () => {
    // Same run, phase1: jira / confluence / figma / github in ONE manifest.
    const manifest = { requests: ['jira', 'confluence', 'figma', 'github'].map((label) => ({
      openclaw: { args: { label, output_file: `/run/phase1_${label}_output.md`, task: '...' } },
    })) }
    const calls = llmCallsFromManifest(manifest, { stage: 'phase1', attempt: 1 })
    expect(calls).toHaveLength(4)
    expect(new Set(calls.map((c) => c.callId)).size).toBe(4)
  })
})
