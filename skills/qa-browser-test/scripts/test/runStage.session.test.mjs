import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadState, saveState } from '../lib/run-context/workflowState.mjs'
import { closeSharedSession, closeOnceIfNeeded } from '../lib/browser-session/sharedSession.mjs'

describe('workflowState.loadState — pw_session_name persistence', () => {
  let tmpRun

  beforeEach(() => {
    tmpRun = mkdtempSync(join(tmpdir(), 'qa-pw-session-'))
  })

  afterEach(() => {
    rmSync(tmpRun, { recursive: true, force: true })
  })

  it('writes pw_session_name = qa-<basename(runDir)> into run.json on first load', async () => {
    const { run } = await loadState(tmpRun, { runId: 'TEST-RUN', qaPlanPath: '/p.md', envs: null, flags: {} })
    expect(run.pw_session_name).toBe(`qa-${tmpRun.split('/').pop()}`)
  })

  it('persists pw_session_name across reload (loadState is idempotent on this field)', async () => {
    const first = await loadState(tmpRun, { runId: 'TEST-RUN', qaPlanPath: '/p.md', envs: null, flags: {} })
    await saveState(first)
    const second = await loadState(tmpRun, { runId: 'TEST-RUN', qaPlanPath: '/p.md', envs: null, flags: {} })
    expect(second.run.pw_session_name).toBe(first.run.pw_session_name)
  })
})

const OWNED_QA_BCIN_2681_CLOSES = [
  ['-s=qa-BCIN-2681', 'close'],
  ['-s=qa-BCIN-2681-w1', 'close'],
  ['-s=qa-BCIN-2681-w2', 'close'],
  ['-s=qa-BCIN-2681-w3', 'close'],
  ['-s=qa-BCIN-2681-w4', 'close'],
  ['-s=qa-BCIN-2681-w5', 'close'],
]

const OPEN_OWNED_QA_BCIN_2681_LIST = [
  '### Browsers',
  '- qa-BCIN-2681:',
  '  - status: open',
  '- qa-BCIN-2681-w1:',
  '  - status: open',
  '- qa-BCIN-2681-w2:',
  '  - status: open',
  '- qa-BCIN-2681-w3:',
  '  - status: open',
  '- qa-BCIN-2681-w4:',
  '  - status: open',
  '- qa-BCIN-2681-w5:',
  '  - status: open',
].join('\n')

function closeArgLists(calls) {
  return calls
    .filter((call) => Array.isArray(call[1]) && call[1].includes('close'))
    .map((call) => call[1])
}

function spawnRecorder(listResult) {
  const calls = []
  const fakeSpawn = (...args) => {
    calls.push(args)
    if (Array.isArray(args[1]) && args[1].includes('list')) return listResult
    return { status: 0 }
  }
  return { calls, fakeSpawn }
}

describe('closeSharedSession', () => {
  it('invokes the injected spawn with playwright-cli and the derived session name', () => {
    const calls = []
    const fakeSpawn = (...args) => {
      calls.push(args)
      if (Array.isArray(args[1]) && args[1].includes('list')) {
        return { status: 0, stdout: '### Browsers\n- qa-BCIN-2681:\n  - status: open' }
      }
      return { status: 0 }
    }
    closeSharedSession('/runs/BCIN-2681', fakeSpawn)
    expect(calls[0][0]).toBe('playwright-cli')
    expect(calls[0][1]).toEqual(['list'])
    const closeCall = calls.find((call) => Array.isArray(call[1]) && call[1].includes('close'))
    expect(closeCall[1]).toEqual(['-s=qa-BCIN-2681', 'close'])
    expect(calls.flatMap((call) => call[1])).not.toContain('close-all')
    expect(calls.flatMap((call) => call[1])).not.toContain('kill-all')
    expect(calls.filter((call) => String(call[1]).includes('-w'))).toHaveLength(0)
  })

  it('closes the base and every open owned lane, never close-all', () => {
    const { calls, fakeSpawn } = spawnRecorder({
      status: 0,
      stdout: OPEN_OWNED_QA_BCIN_2681_LIST,
    })
    closeSharedSession('/runs/BCIN-2681', fakeSpawn)
    expect(closeArgLists(calls)).toEqual(OWNED_QA_BCIN_2681_CLOSES)
    expect(calls.flatMap((call) => call[1])).not.toContain('close-all')
    expect(calls.flatMap((call) => call[1])).not.toContain('kill-all')
  })

  it('falls back to named close of every owned session when list fails', () => {
    const { calls, fakeSpawn } = spawnRecorder({ status: 1, stdout: 'error' })
    closeSharedSession('/runs/BCIN-2681', fakeSpawn)
    expect(closeArgLists(calls)).toEqual(OWNED_QA_BCIN_2681_CLOSES)
    expect(calls.flatMap((call) => call[1])).not.toContain('close-all')
    expect(calls.flatMap((call) => call[1])).not.toContain('kill-all')
  })

  it('never throws even if spawn rejects', () => {
    const fakeSpawn = () => {
      throw new Error('boom')
    }
    expect(() => closeSharedSession('/runs/X', fakeSpawn)).not.toThrow()
  })

  it('never throws even if runDir is invalid', () => {
    expect(() => closeSharedSession('', () => ({ status: 0 }))).not.toThrow()
    expect(() => closeSharedSession(undefined, () => ({ status: 0 }))).not.toThrow()
  })
})

describe('closeOnceIfNeeded — one-shot cleanup', () => {
  it('closes + sets pw_session_closed_at + saves on first call', async () => {
    const calls = { close: 0, save: 0 }
    const fakeClose = () => { calls.close += 1 }
    const fakeSave = async () => { calls.save += 1 }
    const initial = { run: { run_id: 'X' }, task: {}, runPath: '/x/run.json', taskPath: '/x/task.json' }
    const next = await closeOnceIfNeeded(initial, { runDir: '/runs/X' }, { close: fakeClose, save: fakeSave })
    expect(calls.close).toBe(1)
    expect(calls.save).toBe(1)
    expect(next.run.pw_session_closed_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('is a no-op on subsequent calls (marker present → skip close + save)', async () => {
    const calls = { close: 0, save: 0 }
    const fakeClose = () => { calls.close += 1 }
    const fakeSave = async () => { calls.save += 1 }
    const stateWithMarker = { run: { run_id: 'X', pw_session_closed_at: '2026-05-18T10:00:00Z' }, task: {} }
    const next = await closeOnceIfNeeded(stateWithMarker, { runDir: '/runs/X' }, { close: fakeClose, save: fakeSave })
    expect(calls.close).toBe(0)
    expect(calls.save).toBe(0)
    expect(next).toBe(stateWithMarker)
  })

  it('still returns updated state with marker even when save fails', async () => {
    const fakeClose = () => {}
    const fakeSave = async () => { throw new Error('disk full') }
    const initial = { run: { run_id: 'X' }, task: {} }
    const next = await closeOnceIfNeeded(initial, { runDir: '/runs/X' }, { close: fakeClose, save: fakeSave })
    expect(next.run.pw_session_closed_at).toBeTruthy()
  })
})
