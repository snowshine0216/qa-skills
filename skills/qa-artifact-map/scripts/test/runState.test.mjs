// skills/qa-artifact-map/scripts/test/runState.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  RUN_STATE_FILENAME,
  initRunState,
  readRunState,
  writeRunState,
  ensureRunState,
  markPhase,
} from '../lib/runState.mjs'

let dir

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'qa-artifact-map-runstate-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('RUN_STATE_FILENAME', () => {
  it('matches walk.mjs\'s RUN_STATE_SIDECAR exclusion literal', () => {
    expect(RUN_STATE_FILENAME).toBe('.qa-artifact-map-run.json')
  })
})

describe('initRunState', () => {
  it('builds a fresh state object with phases.narrative pending', () => {
    const state = initRunState({ target: { id: 'qa-plan-orchestrator' }, issueKey: 'KEY-1', inputDigest: 'digest-1' })
    expect(state.schema_version).toBe(2)
    expect(state.issue_key).toBe('KEY-1')
    expect(state.target).toBe('qa-plan-orchestrator')
    expect(state.input_digest).toBe('digest-1')
    expect(state.phases).toEqual({ narrative: 'pending' })
    expect(typeof state.started_at).toBe('string')
    expect(new Date(state.started_at).toISOString()).toBe(state.started_at)
  })
})

describe('writeRunState / readRunState', () => {
  it('round-trips through the sidecar file at <folder>/.qa-artifact-map-run.json', () => {
    const state = initRunState({ target: { id: 't' }, issueKey: 'K', inputDigest: 'digest-1' })
    writeRunState(dir, state)
    expect(existsSync(join(dir, RUN_STATE_FILENAME))).toBe(true)
    expect(readRunState(dir)).toEqual(state)
  })
})

describe('ensureRunState', () => {
  it('creates + writes a fresh state when none exists yet', () => {
    const state = ensureRunState({ outputFolderAbsPath: dir, target: { id: 't' }, issueKey: 'K', inputDigest: 'digest-1' })
    expect(state.phases).toEqual({ narrative: 'pending' })
    expect(readRunState(dir)).toEqual(state)
  })

  it('returns the existing state unchanged when its digest matches', () => {
    const state = initRunState({ target: { id: 't' }, issueKey: 'K', inputDigest: 'digest-1' })
    writeRunState(dir, { ...state, phases: { narrative: 'complete' } })
    const out = ensureRunState({ outputFolderAbsPath: dir, target: { id: 't' }, issueKey: 'K', inputDigest: 'digest-1' })
    expect(out.phases.narrative).toBe('complete')
  })

  it('resets a completed narrative when the artifact snapshot digest changes', () => {
    const state = initRunState({ target: { id: 't' }, issueKey: 'K', inputDigest: 'digest-1' })
    writeRunState(dir, { ...state, phases: { narrative: 'complete' } })
    const out = ensureRunState({ outputFolderAbsPath: dir, target: { id: 't' }, issueKey: 'K', inputDigest: 'digest-2' })
    expect(out.input_digest).toBe('digest-2')
    expect(out.phases.narrative).toBe('pending')
    expect(readRunState(dir)).toEqual(out)
  })

  it('replaces a truncated legacy sidecar with a fresh pending state', () => {
    writeFileSync(join(dir, RUN_STATE_FILENAME), '{')
    const originalWarn = console.warn
    console.warn = () => {}
    try {
      const out = ensureRunState({ outputFolderAbsPath: dir, target: { id: 't' }, issueKey: 'K', inputDigest: 'digest-2' })
      expect(out.input_digest).toBe('digest-2')
      expect(out.phases.narrative).toBe('pending')
      expect(readRunState(dir)).toEqual(out)
    } finally {
      console.warn = originalWarn
    }
  })
})

describe('markPhase', () => {
  it('updates one phase key while preserving the rest of the state', () => {
    const state = initRunState({ target: { id: 't' }, issueKey: 'K', inputDigest: 'digest-1' })
    writeRunState(dir, state)
    const updated = markPhase(dir, 'narrative', 'manifest_emitted')
    expect(updated.phases.narrative).toBe('manifest_emitted')
    expect(updated.issue_key).toBe('K')
    expect(readRunState(dir).phases.narrative).toBe('manifest_emitted')
  })

  it('is idempotent — marking the same value twice does not throw or change other fields', () => {
    const state = initRunState({ target: { id: 't' }, issueKey: 'K', inputDigest: 'digest-1' })
    writeRunState(dir, state)
    markPhase(dir, 'narrative', 'complete')
    const twice = markPhase(dir, 'narrative', 'complete')
    expect(twice.phases.narrative).toBe('complete')
  })
})
