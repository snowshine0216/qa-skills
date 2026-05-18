import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadState, saveState } from '../lib/workflowState.mjs'
import { closeSharedSession } from '../lib/runStage.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = join(__dirname, '..', 'lib', 'runStage.mjs')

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

describe('runFinalReport — cleanup wiring (regression for early-return path)', () => {
  // Static source-level sentinel: runFinalReport must invoke closeSharedSession on BOTH
  // its exit paths (already-completed early return AND resume-after-subagent).
  // Without this regression test, a future refactor could silently remove the early-return
  // cleanup and leak the shared browser session across consumer re-invocations.
  it('calls closeSharedSession at least twice inside runFinalReport', () => {
    const source = readFileSync(RUNSTAGE_PATH, 'utf8')
    const runFinalReportStart = source.indexOf('async function runFinalReport')
    expect(runFinalReportStart).toBeGreaterThan(-1)
    // Slice until the next top-level `async function` or `function ` declaration.
    const after = source.slice(runFinalReportStart)
    const nextFnIdx = after.slice(20).search(/\n(async )?function /)
    const body = nextFnIdx === -1 ? after : after.slice(0, 20 + nextFnIdx)
    const closeCalls = body.match(/closeSharedSession\s*\(/g) || []
    expect(closeCalls.length).toBeGreaterThanOrEqual(2)
  })
})
