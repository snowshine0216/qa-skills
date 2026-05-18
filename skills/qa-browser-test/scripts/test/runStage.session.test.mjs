import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadState, saveState } from '../lib/workflowState.mjs'
import { closeSharedSession } from '../lib/runStage.mjs'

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

describe('closeSharedSession', () => {
  it('invokes the injected spawn with playwright-cli and the derived session name', () => {
    const calls = []
    const fakeSpawn = (...args) => {
      calls.push(args)
      return { status: 0 }
    }
    closeSharedSession('/runs/BCIN-2681', fakeSpawn)
    expect(calls).toHaveLength(1)
    expect(calls[0][0]).toBe('playwright-cli')
    expect(calls[0][1]).toEqual(['-s=qa-BCIN-2681', 'close'])
    expect(calls[0][2]).toMatchObject({ stdio: 'ignore' })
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
