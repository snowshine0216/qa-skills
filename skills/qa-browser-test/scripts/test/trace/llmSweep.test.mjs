// Closing the calls this run dispatched.
//
// A dispatch record with no completion is the S6 completeness signal "llm call
// with no output", and it is TRUE only when the artifact never landed. On the
// ordinary path it always would read that way: node writes the manifest and exits,
// so the process that dispatched a call is never the process that sees its result.
// Something has to go back and close them, and the stage close is the one point
// every resumed process passes through.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordManifestDispatch } from '../../lib/trace/llmTrace.mjs'
import { closeOpenLlmCalls } from '../../lib/trace/llmSweep.mjs'
import { classifierArchivedOutputPath } from '../../lib/object-provisioning/classifierPromotion.mjs'
import { foldLlmRecords } from '../../../../../lib/run-trace/llm.mjs'
import { dispatchReceiptPath } from '../../../../../lib/run-trace/agentRegistry.mjs'

let runDir

const OUTPUT = () => join(runDir, '.staging', 'classifier-output.json')

// Skips an unparsable line, because one test deliberately truncates the tail and
// the assertion there is about what the sweep does — a reader that throws on the
// same bytes the module tolerates would only be testing itself.
const records = () => {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
    try {
      return [JSON.parse(line)]
    } catch {
      return []
    }
  })
}
const folded = () => foldLlmRecords(records())

const dispatch = async ({
  stage = 'dependency_classification',
  attempt = 1,
  output = null,
  agentName = 'qa-dep-classifier',
  label = 'dep-classifier',
} = {}) => {
  const manifestPath = join(runDir, `spawn_manifest_${stage}.json`)
  writeFileSync(manifestPath, JSON.stringify({
    requests: [{
      openclaw: {
        agentName,
        args: { label, task: 'classify it', output_file: output ?? OUTPUT() },
      },
    }],
  }), 'utf8')
  await recordManifestDispatch(runDir, { stage, attempt, manifestPath })
}

beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'qbt-llm-sweep-'))
  mkdirSync(join(runDir, '.staging'), { recursive: true })
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

describe('closeOpenLlmCalls', () => {
  it('completes a dispatched call whose output landed', async () => {
    await dispatch()
    writeFileSync(OUTPUT(), '{"files":[]}', 'utf8')
    await closeOpenLlmCalls(runDir, { stage: 'dependency_classification' })

    const [call] = folded()
    expect(call.lifecycle).toBe('completed')
    expect(call.halves).toEqual(['dispatched', 'completed'])
  })

  it('uses the parent-attested runtime model recorded for the dispatched request', async () => {
    await dispatch({ stage: 'review' })
    writeFileSync(OUTPUT(), 'reviewed', 'utf8')
    writeFileSync(dispatchReceiptPath(OUTPUT()), JSON.stringify({
      schema_version: 1,
      runtime: 'codex',
      agent_id: 'dep-classifier',
      agent_type: 'qa-dep-classifier',
      model: 'gpt-5.6-terra',
      model_source: 'parent_attested_runtime',
      profile_digest: '',
      dispatched_at: '2026-08-03T01:00:00.000Z',
      output_path: OUTPUT(),
    }), 'utf8')

    await closeOpenLlmCalls(runDir, { stage: 'review' })

    expect(folded()[0]).toMatchObject({
      model: { measurable: true, value: 'gpt-5.6-terra' },
      model_source: 'dispatch_receipt',
    })
  })

  it('anchors relative manifest output and prompt paths inside the run directory', async () => {
    await dispatch({ stage: 'suggestion_generation', output: 'improvement_suggestions.md' })
    writeFileSync(join(runDir, 'improvement_suggestions.md'), '# Suggestions', 'utf8')
    await closeOpenLlmCalls(runDir, { stage: 'suggestion_generation' })

    const [call] = folded()
    expect(call.lifecycle).toBe('completed')
    expect(call.output_path).toBe(join(runDir, 'improvement_suggestions.md'))
    expect(call.prompt_path).toBe(join(runDir, 'improvement_suggestions.md.prompt.txt'))
    expect(existsSync(call.prompt_path)).toBe(true)
  })

  it('completes dependency classification from its preserved raw archive after promotion removes staging', async () => {
    await dispatch()
    const archive = classifierArchivedOutputPath(runDir)
    mkdirSync(join(archive, '..'), { recursive: true })
    writeFileSync(archive, '{"files":[]}', 'utf8')

    await closeOpenLlmCalls(runDir, { stage: 'dependency_classification' })

    const [call] = folded()
    expect(call.lifecycle).toBe('completed')
    expect(call.output_path).toBe(archive)
  })

  // "The stage ended and the output never arrived" is a different fact from "the
  // call is still in flight", and only the second is a reason to say nothing.
  it('fails a dispatched call whose output never landed, with a reason naming the path', async () => {
    await dispatch()
    await closeOpenLlmCalls(runDir, { stage: 'dependency_classification' })

    const [call] = folded()
    expect(call.lifecycle).toBe('failed')
    expect(call.reason).toContain(OUTPUT())
  })

  it('says the stage failed when it did, so a lost output is not blamed on the agent', async () => {
    await dispatch()
    await closeOpenLlmCalls(runDir, { stage: 'dependency_classification', stageFailed: true })
    expect(folded()[0].reason).toMatch(/the stage failed/)
  })

  // A resumed process re-enters the stage close for calls that are already closed —
  // every post-validation round does — so a second sweep must add nothing.
  it('is idempotent: sweeping twice adds no second completion', async () => {
    await dispatch()
    writeFileSync(OUTPUT(), 'done', 'utf8')
    await closeOpenLlmCalls(runDir, { stage: 'dependency_classification' })
    const after = records().length
    await closeOpenLlmCalls(runDir, { stage: 'dependency_classification' })
    expect(records()).toHaveLength(after)
  })

  it('leaves another stage\'s open call alone', async () => {
    await dispatch({ stage: 'dependency_classification' })
    await dispatch({ stage: 'test_plan', output: join(runDir, 'plan.md') })
    await closeOpenLlmCalls(runDir, { stage: 'dependency_classification' })

    const byStage = new Map(folded().map((call) => [call.stage, call.lifecycle]))
    expect(byStage.get('dependency_classification')).not.toBe('dispatched')
    expect(byStage.get('test_plan')).toBe('dispatched')
  })

  // THE DEVIATION FROM qa-plan-orchestrator's SWEEP, and the reason for it. That
  // one scopes to (stage, attempt). Here the dispatching process and the resuming
  // process each resolve the attempt from the cost-events channel independently,
  // and a resume that observes a later attempt would leave the earlier attempt's
  // call reading `dispatched` forever — a permanent false "llm call without
  // output" on a call that completed fine.
  it('closes a call dispatched under an earlier attempt of the same stage', async () => {
    await dispatch({ attempt: 1 })
    writeFileSync(OUTPUT(), 'done', 'utf8')
    await closeOpenLlmCalls(runDir, { stage: 'dependency_classification', attempt: 2 })

    expect(folded()[0].lifecycle).toBe('completed')
  })

  it('does nothing, and throws nothing, when the trace has no llm rows at all', async () => {
    await expect(closeOpenLlmCalls(runDir, { stage: 'init' })).resolves.toBeUndefined()
    expect(records()).toHaveLength(0)
  })

  it('survives a truncated trailing line — a crashed run is when this matters most', async () => {
    await dispatch()
    writeFileSync(OUTPUT(), 'done', 'utf8')
    writeFileSync(join(runDir, 'trace.jsonl'), `${readFileSync(join(runDir, 'trace.jsonl'), 'utf8')}{"kind":"llm","cal`, 'utf8')

    await expect(closeOpenLlmCalls(runDir, { stage: 'dependency_classification' })).resolves.toBeUndefined()
    expect(folded().some((call) => call.lifecycle === 'completed')).toBe(true)
  })

  it('never throws on a run directory that does not exist', async () => {
    await expect(closeOpenLlmCalls(join('/nonexistent', 'run'), { stage: 'init' })).resolves.toBeUndefined()
  })

  it('llmSweep closes promoted planner call as completed', async () => {
    const staging = join(runDir, '.staging', 'test_progress', 'library-01.md')
    const canonical = join(runDir, 'test_progress', 'shards', 'library-01.md')
    mkdirSync(join(runDir, 'test_progress', 'shards'), { recursive: true })
    writeFileSync(canonical, '<!-- unit: scenario-01--Library-Dashboard--view -->\n### scenario-01--Library-Dashboard--view — Login\n', 'utf8')
    await dispatch({
      stage: 'test_plan',
      output: staging,
      agentName: 'qa-test-planner',
      label: 'test-plan-shard-library-01',
    })

    await closeOpenLlmCalls(runDir, { stage: 'test_plan' })

    const [call] = folded()
    expect(call.lifecycle).toBe('completed')
    expect(call.output_path).toBe(canonical)
  })

  it('llmSweep closes promoted review call as completed', async () => {
    const staging = join(runDir, '.staging', 'reviews', 'test-plan', 'library-01.json')
    const canonical = join(runDir, 'reviews', 'test-plan', 'library-01.json')
    mkdirSync(join(runDir, 'reviews', 'test-plan'), { recursive: true })
    writeFileSync(canonical, '{"verdict":"PASS"}', 'utf8')
    await dispatch({
      stage: 'review',
      output: staging,
      agentName: 'qa-test-reviewer',
      label: 'test-plan-review-library-01',
    })

    await closeOpenLlmCalls(runDir, { stage: 'review' })

    const [call] = folded()
    expect(call.lifecycle).toBe('completed')
    expect(call.output_path).toBe(canonical)
  })
})
