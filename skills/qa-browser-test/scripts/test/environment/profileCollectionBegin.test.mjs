// R10 / S1.4: skip and auto-complete must begin profile_collection before they
// finish it. Spawn already calls beginStageWithEvent; these two terminal paths
// used to emit events.jsonl `end` with no matching `start`, leaving
// task.stages.profile_collection.started_at null.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  autoCompleteProfileCollection,
  skipProfileCollection,
} from '../../lib/environment/profileSnapshot.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

let tmpDir
beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'profColBegin-'))
  mkdirSync(join(tmpDir, 'context'))
})
afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

const COMPLETE_PROFILE = {
  role: 'library', url: 'https://x', username: 'u', password: 'p', project: 'P', target_path: '/x/',
}
const FULL_REGISTRY = { version: 1, default_profile: 'p1', profiles: { p1: COMPLETE_PROFILE } }
const AUTO_COMPLETE_MANIFEST = {
  profiles: [{ name: 'p1', known: COMPLETE_PROFILE, missing: [], conflicts: [] }],
}

function setupRun({ flags = {} } = {}) {
  const base = defaultTask('R', '/plan.md', null, flags)
  const task = {
    ...base,
    flags: { ...base.flags, ...flags },
    stages: {
      ...base.stages,
      dependency_classification: { ...base.stages.dependency_classification, status: 'completed' },
    },
  }
  const run = defaultRun('R')
  writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))
  const taskPath = join(tmpDir, 'task.json')
  const runPath = join(tmpDir, 'run.json')
  writeFileSync(taskPath, JSON.stringify(task))
  writeFileSync(runPath, JSON.stringify(run))
  return {
    state: { taskPath, runPath, task, run, runDir: tmpDir },
    opts: { runDir: tmpDir, cliDefault: null, flagOverrides: {}, supportingOverrides: {}, runtimeProfiles: {} },
  }
}

function profileCollectionEvents(runDir) {
  const path = join(runDir, 'events.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean)
    .map(JSON.parse)
    .filter((event) => event.stage === 'profile_collection')
}

function assertStartThenEnd(events, stage) {
  expect(events.map((event) => event.kind)).toEqual(['start', 'end'])
  expect(Date.parse(events[0].timestamp)).toBeLessThanOrEqual(Date.parse(events[1].timestamp))
  expect(stage.started_at).toBe(events[0].timestamp)
  const endedAt = stage.completed_at || stage.skipped_at
  expect(endedAt).toBe(events[1].timestamp)
  expect(Date.parse(stage.started_at)).toBeLessThanOrEqual(Date.parse(endedAt))
}

describe('profile_collection skip / auto-complete lifecycle', () => {
  it('autoCompleteProfileCollection emits start before end', async () => {
    const { state, opts } = setupRun()

    const result = await autoCompleteProfileCollection(state, opts, AUTO_COMPLETE_MANIFEST, FULL_REGISTRY)

    const events = profileCollectionEvents(tmpDir)
    assertStartThenEnd(events, result.task.stages.profile_collection)
    expect(result.task.stages.profile_collection.status).toBe('completed')
  })

  it('skipProfileCollection emits start before end', async () => {
    const { state, opts } = setupRun()

    const result = await skipProfileCollection(state, opts)

    const events = profileCollectionEvents(tmpDir)
    assertStartThenEnd(events, result.task.stages.profile_collection)
    expect(result.task.stages.profile_collection.status).toBe('skipped')
  })
})
