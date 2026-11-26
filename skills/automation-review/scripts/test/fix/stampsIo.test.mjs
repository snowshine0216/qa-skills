// The fix window's session stamps (SPEC-verify-areview-cost D5): automation-review-fix in the case's fix folder,
// handoff/fix/<slug>/receipts/ (created at the start); a stamp failure is a warning, never a throw.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixDirOf } from '../../../../../lib/qa-review/fixLayout.mjs'
import { FIX_SKILL, createStampIo } from '../../lib/io/stampIo.mjs'
import { fixStampDirOf, stampFixEndAfter, stampFixStart, stampFixStartThen } from '../../lib/fix/stampsIo.mjs'
import { plantFixable, runFolder } from './readyFixture.mjs'

let root
let caseId
let fixDir
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-fix-stamps-')))
  caseId = plantFixable(root, { date: '2026-11-18' })
  fixDir = fixDirOf(runFolder(root, 'customapp', '2026-11-18'), caseId)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const recorder = (result = { ok: true }) => {
  const calls = []
  return { calls, stampIo: { stamp: async (a) => { calls.push(a); return result }, hasSessionStamp: () => false } }
}

describe('fixStampDirOf', () => {
  it('is the case fix folder of its run, derived from the caseId; null for a malformed caseId', () => {
    expect(fixStampDirOf(root, caseId)).toBe(fixDir)
    expect(fixStampDirOf(root, 'not-a-case')).toBeNull()
  })
})

describe('stampFixStart', () => {
  it('creates the fix folder receipts/ and stamps automation-review-fix start there', async () => {
    const { calls, stampIo } = recorder()
    expect(await stampFixStart(stampIo, root, caseId)).toEqual([])
    expect(existsSync(join(fixDir, 'receipts'))).toBe(true)
    expect(calls).toEqual([{ skill: FIX_SKILL, runDir: fixDir, phase: 'start' }])
  })

  it('a folder it cannot create is a warning and no stamp call', async () => {
    writeFileSync(join(runFolder(root, 'customapp', '2026-11-18'), 'handoff'), 'a file, not a folder')
    const { calls, stampIo } = recorder()
    expect(await stampFixStart(stampIo, root, caseId)).toEqual([expect.stringMatching(/^stamp start: /)])
    expect(calls).toEqual([])
  })

  it('a malformed caseId is a warning, never a throw', async () => {
    const { calls, stampIo } = recorder()
    expect(await stampFixStart(stampIo, root, 'not-a-case')).toEqual(['stamp start: no fix folder for not-a-case'])
    expect(calls).toEqual([])
  })
})

describe('stampFixEndAfter', () => {
  it('runs the work, then stamps automation-review-fix end in the fix folder', async () => {
    const { calls, stampIo } = recorder()
    expect(await stampFixEndAfter(stampIo, root, caseId, async () => ({ status: 'draft-pr' }))).toEqual({ value: { status: 'draft-pr' }, warnings: [] })
    expect(calls).toEqual([{ skill: FIX_SKILL, runDir: fixDir, phase: 'end' }])
  })

  it('a malformed caseId still runs the work, with a warning', async () => {
    const { stampIo } = recorder()
    expect(await stampFixEndAfter(stampIo, root, 'not-a-case', async () => 1)).toEqual({ value: 1, warnings: ['stamp end: no fix folder for not-a-case'] })
  })

  it('writes one real stamp file through the CLI: start then end, the whole fix window', async () => {
    const stampIo = createStampIo({ env: { CLAUDE_CODE_SESSION_ID: 'sess-fix' } })
    expect(await stampFixStart(stampIo, root, caseId)).toEqual([])
    expect((await stampFixEndAfter(stampIo, root, caseId, async () => 0)).warnings).toEqual([])
    const stamp = JSON.parse(readFileSync(join(fixDir, 'receipts', 'session-claude-sess-fix.json'), 'utf8'))
    expect(stamp).toMatchObject({ skill: 'automation-review-fix', sessionId: 'sess-fix', startedAt: expect.any(String), endedAt: expect.any(String) })
  })
})

describe('stampFixStartThen (prepare-fix, run.sh fix)', () => {
  const start = { skill: FIX_SKILL, runDir: fixDir, phase: 'start' }

  it('stamps start (receipts/ created before the work) and leaves the window open when the work succeeds', async () => {
    const { calls, stampIo } = recorder()
    const seen = []
    const out = await stampFixStartThen(stampIo, root, caseId, async () => {
      seen.push(existsSync(join(fixDir, 'receipts')))
      return { exitCode: 0, status: 'ready' }
    })
    expect(out).toEqual({ value: { exitCode: 0, status: 'ready' }, warnings: [] })
    expect(seen).toEqual([true])
    expect(calls).toEqual([{ ...start, runDir: fixDir }])
  })

  it('a failed work (exit code not 0) stamps the end too, so the window closes', async () => {
    const { calls, stampIo } = recorder()
    const out = await stampFixStartThen(stampIo, root, caseId, async () => ({ exitCode: 1, status: 'failed' }))
    expect(out.value).toEqual({ exitCode: 1, status: 'failed' })
    expect(calls.map((c) => [c.phase, c.runDir])).toEqual([['start', fixDir], ['end', fixDir]])
  })

  it('a throwing work stamps the end too, and the error is rethrown', async () => {
    const { calls, stampIo } = recorder()
    await expect(stampFixStartThen(stampIo, root, caseId, async () => { throw new Error('worktree crashed') })).rejects.toThrow('worktree crashed')
    expect(calls.map((c) => c.phase)).toEqual(['start', 'end'])
  })

  it('stamp failures are warnings, start and end', async () => {
    const { stampIo } = recorder({ ok: false, warning: 'stamp x: timed out after 10000 ms' })
    const out = await stampFixStartThen(stampIo, root, caseId, async () => ({ exitCode: 1 }))
    expect(out.warnings).toEqual(['stamp x: timed out after 10000 ms', 'stamp x: timed out after 10000 ms'])
  })

  it('a malformed caseId still runs the work, with warnings', async () => {
    const { calls, stampIo } = recorder()
    const out = await stampFixStartThen(stampIo, root, 'not-a-case', async () => ({ exitCode: 1 }))
    expect(out).toEqual({ value: { exitCode: 1 }, warnings: ['stamp start: no fix folder for not-a-case', 'stamp end: no fix folder for not-a-case'] })
    expect(calls).toEqual([])
  })
})
