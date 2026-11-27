// T31 stamp.sh verbs through run.sh: `begin` stamps the session start at the very start of a direct run (so the
// work before the first stamped verb is inside the session window), and `plan-review open|close` traces the
// gate from the plan/assertion approval halt to the recorded approval (the wdio_fix_run gate clock).
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { S1, cleanup, envOf, newRoot, runFolder, runSh } from './metrics/ioFixtures.mjs'

const roots = []
afterEach(() => cleanup(roots))
const SLOW = 4 * BASH_TIMEOUT_MS + 5000

const stampOf = (dir) => JSON.parse(readFileSync(join(dir, 'receipts', `session-claude-${S1}.json`), 'utf8'))
const traceOf = (dir) => readFileSync(join(dir, 'trace.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
const oneJsonLine = (stdout) => {
  const out = stdout.trim().split('\n')
  expect(out).toHaveLength(1)
  return JSON.parse(out[0])
}

describe('run.sh begin', () => {
  it('stamps the session start of qa-wdio-fix-jobs and prints one JSON line, with no trace stage', { timeout: SLOW }, () => {
    const folder = runFolder(newRoot(roots))
    const r = runSh(['begin', '--run-dir', folder.dir], envOf(folder))
    expect(r.status, r.stderr).toBe(0)
    expect(oneJsonLine(r.stdout)).toEqual({ ok: true, runDir: folder.dir })
    expect(stampOf(folder.dir)).toMatchObject({ skill: 'qa-wdio-fix-jobs', runtime: 'claude', sessionId: S1, endedAt: null })
    expect(Number.isNaN(Date.parse(stampOf(folder.dir).startedAt))).toBe(false)
    expect(existsSync(join(folder.dir, 'trace.jsonl'))).toBe(false)
  })

  it('refuses a missing --run-dir or a folder that does not exist (exit 1, one JSON line)', { timeout: SLOW }, () => {
    const folder = runFolder(newRoot(roots))
    const usage = runSh(['begin'], envOf(folder))
    expect(usage.status).toBe(1)
    expect(oneJsonLine(usage.stdout)).toMatchObject({ ok: false })
    const missing = runSh(['begin', '--run-dir', join(folder.dir, 'nope')], envOf(folder))
    expect(missing.status).toBe(1)
    expect(oneJsonLine(missing.stdout).errors[0]).toMatch(/run dir not found/)
    expect(existsSync(join(folder.dir, 'nope'))).toBe(false)
  })
})

describe('run.sh plan-review', () => {
  it('open then close appends the plan-review gate stage and stamps the session', { timeout: SLOW }, () => {
    const folder = runFolder(newRoot(roots))
    const open = runSh(['plan-review', 'open', '--run-dir', folder.dir], envOf(folder))
    expect(open.status, open.stderr).toBe(0)
    expect(oneJsonLine(open.stdout)).toEqual({ ok: true, stage: 'plan-review', lifecycle: 'open' })
    const close = runSh(['plan-review', 'close', '--run-dir', folder.dir], envOf(folder))
    expect(close.status, close.stderr).toBe(0)
    expect(oneJsonLine(close.stdout)).toEqual({ ok: true, stage: 'plan-review', lifecycle: 'close' })
    expect(traceOf(folder.dir).map((t) => [t.kind, t.stage, t.lifecycle])).toEqual([['stage', 'plan-review', 'open'], ['stage', 'plan-review', 'close']])
    const stamp = stampOf(folder.dir)
    expect(Date.parse(stamp.endedAt)).toBeGreaterThanOrEqual(Date.parse(stamp.startedAt))
  })

  it('refuses another lifecycle, a missing --run-dir or a missing folder (exit 1) and traces nothing', { timeout: SLOW }, () => {
    const folder = runFolder(newRoot(roots))
    for (const args of [['plan-review', 'fail', '--run-dir', folder.dir], ['plan-review', 'open'], ['plan-review', 'open', '--run-dir', join(folder.dir, 'nope')]]) {
      const r = runSh(args, envOf(folder))
      expect(r.status).toBe(1)
      expect(oneJsonLine(r.stdout)).toMatchObject({ ok: false })
    }
    expect(existsSync(join(folder.dir, 'trace.jsonl'))).toBe(false)
  })
})
