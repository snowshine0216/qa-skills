// B1 — the attempt a trace record is keyed on.
//
// It is derived from events.jsonl and NOT invented, because the completeness
// gate joins the two channels on `<stage>::<attempt>`. A trace that picked its
// own numbering would report every stage as untraced while the pipeline was
// working perfectly.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stageAttemptFrom, resolveStageAttempt } from '../../lib/trace/stageAttempt.mjs'
import { runKnowledgeSave } from '../../lib/pipeline/knowledgeSaveStage.mjs'
import { defaultTask, saveState } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { REOPENED_STAGES } from '../../lib/run-context/continuationState.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { seedRunState } from '../../../../../lib/strategy-test/runStateStore.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CLI = join(SCRIPT_DIR, '..', '..', 'lib', 'trace', 'stageAttempt.mjs')

describe('stageAttemptFrom (pure)', () => {
  it('defaults to 1 when the stage has never been seen', () => {
    expect(stageAttemptFrom([], 'init')).toBe(1)
    expect(stageAttemptFrom([{ kind: 'start', stage: 'review', attempt: 2 }], 'init')).toBe(1)
  })

  it('takes the highest lifecycle attempt recorded for the stage', () => {
    const events = [
      { kind: 'start', stage: 'review', attempt: 1 },
      { kind: 'end', stage: 'review', attempt: 1 },
      { kind: 'start', stage: 'review', attempt: 2 },
    ]
    expect(stageAttemptFrom(events, 'review')).toBe(2)
  })

  // The same trap the shared reader has: review_dispatched.attempt counts
  // dispatch rounds per digest, not stage attempts.
  it('ignores non-lifecycle kinds even when they carry a higher attempt', () => {
    const events = [
      { kind: 'start', stage: 'review', attempt: 1 },
      { kind: 'review_dispatched', stage: 'review', attempt: 4, id: 'shard-1' },
      { kind: 'progress', stage: 'review', attempt: 9, id: '9' },
    ]
    expect(stageAttemptFrom(events, 'review')).toBe(1)
  })

  it('answers 1 for a malformed or absent attempt rather than NaN', () => {
    expect(stageAttemptFrom([{ kind: 'start', stage: 'init', attempt: 'x' }], 'init')).toBe(1)
    expect(stageAttemptFrom([{ kind: 'start', stage: 'init' }], 'init')).toBe(1)
    expect(stageAttemptFrom(null, 'init')).toBe(1)
  })
})

describe('resolveStageAttempt (I/O)', () => {
  let runDir

  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-stage-attempt-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('answers 1 when the run has no events.jsonl at all', async () => {
    expect(await resolveStageAttempt(runDir, 'init')).toBe(1)
  })

  it('reads the file when it is there', async () => {
    writeFileSync(join(runDir, 'events.jsonl'), [
      JSON.stringify({ kind: 'start', stage: 'execution', attempt: 1 }),
      JSON.stringify({ kind: 'end', stage: 'execution', attempt: 1 }),
      JSON.stringify({ kind: 'start', stage: 'execution', attempt: 2 }),
    ].join('\n') + '\n')
    expect(await resolveStageAttempt(runDir, 'execution')).toBe(2)
  })

  // Instrumentation is never allowed to fail a run, so a corrupt tail answers 1
  // instead of throwing out of the dispatcher.
  it('answers 1 rather than throwing on an unreadable events file', async () => {
    writeFileSync(join(runDir, 'events.jsonl'), '{not json\n')
    expect(await resolveStageAttempt(runDir, 'execution')).toBe(1)
  })

  it('is callable as a CLI, which is how run.sh names its log file', { timeout: 45000 }, () => {
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({ kind: 'start', stage: 'review', attempt: 3 }) + '\n')
    const result = spawnResilient(process.execPath, [CLI, runDir, 'review'], { encoding: 'utf8', timeout: 20000 })
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('3')
  })

  it('the CLI still prints an attempt for a run directory that does not exist', { timeout: 45000 }, () => {
    const result = spawnResilient(process.execPath, [CLI, join(runDir, 'nope'), 'review'], { encoding: 'utf8', timeout: 20000 })
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('1')
  })
})

describe('reopened stage lifecycle attempts', () => {
  let runDir

  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-reopened-attempt-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('reopened stages record start and end lifecycle events at the segment attempt and leave attempt-1 records untouched', async () => {
    const boundDir = join(runDir, 'strategy-test', 'segment-02', 'KS')
    mkdirSync(boundDir, { recursive: true })
    await seedRunState(boundDir, { runId: 'KS' })
    writeFileSync(join(runDir, 'events.jsonl'), [
      JSON.stringify({ kind: 'start', stage: 'knowledge_save', attempt: 1, timestamp: '2026-09-16T00:00:00.000Z' }),
      JSON.stringify({ kind: 'end', stage: 'knowledge_save', attempt: 1, timestamp: '2026-09-16T00:01:00.000Z' }),
    ].join('\n') + '\n')

    const base = defaultTask('KS', '/p.md', null, {})
    const task = {
      ...base,
      continuation: { segment: 2, opened_at: '2026-09-16T18:00:00.000Z', reopened_stages: [...REOPENED_STAGES] },
      stages: { ...base.stages, knowledge_save: { ...base.stages.knowledge_save, status: 'pending' } },
    }
    const run = { ...defaultRun('KS'), strategy_test_run_dir: boundDir }
    const state = { taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'), task, run }
    await saveState(state)

    await runKnowledgeSave(state, { runDir, spawnFinalize: () => ({ status: 0 }) })

    const events = await readEvents(runDir)
    const lifecycle = events.filter((event) => (
      event.stage === 'knowledge_save' && (event.kind === 'start' || event.kind === 'end')
    ))
    expect(lifecycle.filter((event) => event.attempt === 1)).toHaveLength(2)
    expect(lifecycle.filter((event) => event.attempt === 2 && event.kind === 'start')).toHaveLength(1)
    expect(lifecycle.filter((event) => event.attempt === 2 && event.kind === 'end')).toHaveLength(1)
    expect(lifecycle.filter((event) => event.attempt === 3)).toHaveLength(0)
    expect(stageAttemptFrom(events, 'knowledge_save')).toBe(2)
    expect(stageAttemptFrom(events, 'init')).toBe(1)
  })
})
