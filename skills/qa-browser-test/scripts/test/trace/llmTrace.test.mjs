// The llm half of qa-browser-test's trace: the record that links a stage to the
// subagent it dispatched, the prompt that subagent was handed, and the artifact
// it produced.
//
// Before this, those three sat next to each other on disk with NOTHING joining
// them. On BCIN-8194 the trace carried 25 llm records, ALL of them unit-grain, so
// five real subagent calls — the dependency classifier, the test planner, the
// reviewer, the report summarizer, the re-verification writer — appeared nowhere,
// and no prompt text existed as a readable file at all: it lived inline in a
// manifest's `args.task`, 16 KB to 80 KB of it, unreferenced by any record.
//
// Real temp dirs, not mocks. The module's whole job is to read a manifest off
// disk and write a sidecar beside a planned output, and a mocked fs would assert
// my idea of those operations rather than the ones node performs.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordManifestDispatch } from '../../lib/trace/llmTrace.mjs'
import { unitCallId } from '../../lib/trace/unitTrace.mjs'

const PROMPT = 'You are a QA dependency classifier. Read the QA plan below and identify every file.'

let runDir

const manifest = (overrides = {}) => ({
  requests: [{
    openclaw: {
      agentName: 'qa-dep-classifier',
      args: {
        label: 'dep-classifier',
        task: PROMPT,
        output_file: join(runDir, '.staging', 'classifier-output.json'),
        output_format: 'json',
        ...overrides,
      },
    },
  }],
})

const writeManifest = (name, body) => {
  const path = join(runDir, name)
  writeFileSync(path, JSON.stringify(body, null, 2), 'utf8')
  return path
}

// Same local reader the sibling trace suites use — the trace is JSONL on disk and
// reading it back is the assertion.
const llmRows = async () => {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((record) => record.kind === 'llm')
}

beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'qbt-llm-trace-'))
  mkdirSync(join(runDir, '.staging'), { recursive: true })
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

describe('recordManifestDispatch', () => {
  it('writes one dispatch record per manifest request', async () => {
    const manifestPath = writeManifest('spawn_manifest_dep_classifier.json', manifest())
    await recordManifestDispatch(runDir, { stage: 'dependency_classification', attempt: 1, manifestPath })

    const rows = await llmRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      kind: 'llm',
      stage: 'dependency_classification',
      attempt: 1,
      lifecycle: 'dispatched',
      agent_name: 'qa-dep-classifier',
      manifest_path: manifestPath,
    })
    expect(rows[0].output_path).toBe(join(runDir, '.staging', 'classifier-output.json'))
    const persisted = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(persisted.requests[0].openclaw.args.dispatch_receipt_path)
      .toBe(`${join(runDir, '.staging', 'classifier-output.json')}.dispatch-receipt.json`)
  })

  // The prompt was only ever inline in the manifest. A record whose prompt_path
  // pointed at nothing would be a link to a file that does not exist, so the
  // sidecar is WRITTEN here and the record names what was written.
  it('writes the prompt to a readable sidecar beside the planned output', async () => {
    const manifestPath = writeManifest('spawn_manifest_dep_classifier.json', manifest())
    await recordManifestDispatch(runDir, { stage: 'dependency_classification', attempt: 1, manifestPath })

    const [row] = await llmRows()
    expect(row.prompt_path).toBe(`${join(runDir, '.staging', 'classifier-output.json')}.prompt.txt`)
    expect(existsSync(row.prompt_path)).toBe(true)
    expect(readFileSync(row.prompt_path, 'utf8')).toBe(PROMPT)
  })

  it('resolves the model from the agent registry rather than from the subagent', async () => {
    const manifestPath = writeManifest('spawn_manifest_dep_classifier.json', manifest())
    await recordManifestDispatch(runDir, { stage: 'dependency_classification', attempt: 1, manifestPath })

    const [row] = await llmRows()
    expect(row.model_source).not.toBeNull()
  })

  // A dispatched call has no tokens and no verdict YET — and "not yet" must not
  // be written as zero. A count of 0 is a claim about the call; unmeasurable is a
  // claim about the instrumentation.
  it('reports tokens as unmeasurable rather than zero on a dispatch', async () => {
    const manifestPath = writeManifest('spawn_manifest_dep_classifier.json', manifest())
    await recordManifestDispatch(runDir, { stage: 'dependency_classification', attempt: 1, manifestPath })

    const [row] = await llmRows()
    expect(row.tokens.measurable).toBe(false)
    expect(row.tokens.reason).toMatch(/\S/)
  })

  it('records every request when a manifest carries more than one', async () => {
    const two = manifest()
    two.requests = [
      two.requests[0],
      { openclaw: { agentName: 'qa-test-planner', args: { label: 'planner', task: 'plan it', output_file: join(runDir, 'plan.md') } } },
    ]
    const manifestPath = writeManifest('spawn_manifest_two.json', two)
    await recordManifestDispatch(runDir, { stage: 'test_plan', attempt: 1, manifestPath })

    const rows = await llmRows()
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.agent_name)).toEqual(['qa-dep-classifier', 'qa-test-planner'])
  })

  it('gives the two requests of one manifest distinct call ids', async () => {
    const two = manifest()
    two.requests = [
      two.requests[0],
      { openclaw: { agentName: 'qa-test-planner', args: { label: 'planner', task: 'plan it', output_file: join(runDir, 'plan.md') } } },
    ]
    await recordManifestDispatch(runDir, { stage: 'test_plan', attempt: 1, manifestPath: writeManifest('m.json', two) })

    const ids = (await llmRows()).map((row) => row.call_id)
    expect(new Set(ids).size).toBe(2)
  })

  it.each([
    ['execution', 'qa-scenario-executor', 'campaign_a:master'],
    ['object_creation', 'qa-object-creator', 'Dashboard A'],
  ])('uses the unit completion identity for %s fan-out', async (stage, agentName, unit) => {
    const output = join(runDir, stage === 'execution' ? 'scenarios' : 'objects', unit, 'result.json')
    mkdirSync(join(output, '..'), { recursive: true })
    const manifestPath = writeManifest(`${stage}.json`, {
      requests: [{
        generation: 3,
        openclaw: {
          agentName,
          args: { label: `run-${unit}`, task: 'do it', output_file: output },
          env: { QA_BROWSER_UNIT_ID: unit },
        },
      }],
    })

    await recordManifestDispatch(runDir, { stage, attempt: 2, manifestPath })

    expect((await llmRows())[0].call_id).toBe(unitCallId({
      stage, attempt: 2, unit, generation: 3,
    }))
  })

  it('keeps non-unit file creation on its manifest-derived identity', async () => {
    const output = join(runDir, 'fixtures', 'data.csv')
    mkdirSync(join(output, '..'), { recursive: true })
    const manifestPath = writeManifest('standalone.json', {
      requests: [{
        openclaw: {
          agentName: 'qa-standalone-file-creator',
          args: { label: 'create-data', task: 'make data', output_file: output },
          env: { QA_BROWSER_UNIT_ID: 'data.csv' },
        },
      }],
    })

    await recordManifestDispatch(runDir, { stage: 'object_creation', attempt: 1, manifestPath })

    expect((await llmRows())[0].call_id).not.toContain('::unit::')
  })
})

// THE NEGATIVE CONTRACT. stageTrace.mjs's header states it for the whole channel:
// nothing here may change what a stage computes or how it fails. A trace hook that
// throws converts an instrumentation defect into a dead pipeline, so every input
// below must produce silence-plus-a-warning rather than an exception.
describe('recordManifestDispatch — never throws, whatever it is handed', () => {
  it.each([
    ['a manifest that is not on disk', () => join('/nonexistent', 'spawn_manifest.json')],
    ['a manifest that is not JSON', () => {
      const path = join(runDir, 'broken.json')
      writeFileSync(path, '{ not json', 'utf8')
      return path
    }],
    ['a manifest with no requests array', () => writeManifest('empty.json', { requests: null })],
    ['a manifest whose request has no output_file', () => writeManifest('no-out.json', {
      requests: [{ openclaw: { agentName: 'a', args: { label: 'l', task: 't' } } }],
    })],
    ['a null manifest path', () => null],
  ])('%s', async (_label, makePath) => {
    await expect(recordManifestDispatch(runDir, {
      stage: 'dependency_classification', attempt: 1, manifestPath: makePath(),
    })).resolves.toBeUndefined()
  })

  it('records no llm row for a request it could not identify', async () => {
    const manifestPath = writeManifest('no-out.json', {
      requests: [{ openclaw: { agentName: 'a', args: { label: 'l', task: 't' } } }],
    })
    await recordManifestDispatch(runDir, { stage: 'test_plan', attempt: 1, manifestPath })
    expect(await llmRows()).toHaveLength(0)
  })

  // Object/scenario manifests intentionally point at per-unit result directories
  // that do not exist until the subagent starts. Trace capture happens before
  // that spawn, so it owns creation of the prompt sidecar's parent directory.
  it('creates a missing unit directory before writing the prompt sidecar', async () => {
    const unwritable = join(runDir, 'not-created-yet', 'output.json')
    const manifestPath = writeManifest('m.json', {
      requests: [{ openclaw: { agentName: 'qa-dep-classifier', args: { label: 'l', task: PROMPT, output_file: unwritable } } }],
    })
    await recordManifestDispatch(runDir, { stage: 'test_plan', attempt: 1, manifestPath })

    const [row] = await llmRows()
    expect(row.output_path).toBe(unwritable)
    expect(row.prompt_path).toBe(`${unwritable}.prompt.txt`)
    expect(readFileSync(row.prompt_path, 'utf8')).toBe(PROMPT)
  })

  it('sets the sticky trace-loss flag when a prompt sidecar still cannot be written', async () => {
    const blocker = join(runDir, 'parent-is-a-file')
    writeFileSync(blocker, 'not a directory', 'utf8')
    writeFileSync(join(runDir, 'run.json'), '{}\n', 'utf8')
    const output = join(blocker, 'output.json')
    const manifestPath = writeManifest('m.json', {
      requests: [{ openclaw: { agentName: 'qa-dep-classifier', args: { label: 'l', task: PROMPT, output_file: output } } }],
    })

    await recordManifestDispatch(runDir, { stage: 'test_plan', attempt: 1, manifestPath })

    expect((await llmRows())[0].prompt_path).toBeNull()
    const state = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(state.trace_write_failures.count).toBe(1)
    expect(state.trace_write_failures.last_reason).toMatch(/prompt sidecar/i)
  })
})
