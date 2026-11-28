import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { parseStamp, readStamps } from '../../../lib/readers/usage/stamps.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..', '..')

const REL = 'qa-wdio-fix-jobs/LibraryHome_X-20261027/receipts/session-claude-abc.json'
const stamp = (overrides = {}) => ({
  schema: 1, skill: 'qa-wdio-fix-jobs', runtime: 'claude', sessionId: 'abc',
  startedAt: '2026-10-27T03:00:00.000Z', endedAt: '2026-10-27T04:00:00.000Z', ...overrides,
})
const parse = (value, rel = REL) => parseStamp({ rel, text: typeof value === 'string' ? value : JSON.stringify(value) })

describe('parseStamp (pure)', () => {
  it('turns a valid stamp into { skill, runtime, sessionId, startedAt, endedAt, runDir }', () => {
    expect(parse(stamp())).toEqual({
      stamp: {
        skill: 'qa-wdio-fix-jobs', runtime: 'claude', sessionId: 'abc',
        startedAt: '2026-10-27T03:00:00.000Z', endedAt: '2026-10-27T04:00:00.000Z', runDir: 'qa-wdio-fix-jobs/LibraryHome_X-20261027',
      },
    })
  })

  it('keeps a nested run dir and an unknown runtime with no session id', () => {
    const rel = 'qa-wdio-author/BCIN-1/runs/r1/receipts/session-unknown-unknown.json'
    expect(parse(stamp({ skill: 'qa-wdio-author', runtime: 'unknown', sessionId: null, endedAt: null }), rel).stamp)
      .toMatchObject({ runtime: 'unknown', sessionId: null, endedAt: null, runDir: 'qa-wdio-author/BCIN-1/runs/r1' })
  })

  it('accepts a 128-character session id and a time without milliseconds', () => {
    expect(parse(stamp({ sessionId: 'a'.repeat(128), startedAt: '2026-10-27T03:00:00Z' })).stamp).toMatchObject({ sessionId: 'a'.repeat(128), startedAt: '2026-10-27T03:00:00Z' })
  })

  it('an unparseable stamp is quarantined without echoing its text', () => {
    const out = parse('{"secret prompt text": oops')
    expect(out.quarantine).toMatchObject({ ref: REL, reason: 'STAMP_UNPARSEABLE' })
    expect(out.quarantine.detail).not.toContain('secret')
  })

  it.each([
    ['wrong schema', stamp({ schema: 2 }), 'SCHEMA'],
    ['not an object', [1], 'NOT_OBJECT'],
    ['skill outside the four', stamp({ skill: 'qa-other' }), 'SKILL'],
    ['skill not matching its top folder', stamp({ skill: 'qa-test-plan' }), 'SKILL_FOLDER_MISMATCH'],
    ['unsafe runtime', stamp({ runtime: '../x' }), 'RUNTIME'],
    ['unsafe session id', stamp({ sessionId: '../../etc' }), 'SESSION_ID'],
    ['missing session id on a known runtime', stamp({ sessionId: null }), 'SESSION_ID'],
    ['a time that is not an instant', stamp({ startedAt: 'yesterday' }), 'TIME'],
    ['free text that Date.parse accepts', stamp({ startedAt: 'secret note T 2026-01-01' }), 'TIME'],
    ['a time with an offset instead of Z', stamp({ endedAt: '2026-10-27T12:00:00+08:00' }), 'TIME'],
    ['a time without a zone', stamp({ startedAt: '2026-10-27T03:00:00' }), 'TIME'],
    ['a session id longer than 128', stamp({ sessionId: 'a'.repeat(129) }), 'SESSION_ID'],
  ])('%s → STAMP_INVALID', (_, value, detail) => {
    expect(parse(value)).toEqual({ quarantine: { ref: REL, reason: 'STAMP_INVALID', detail } })
  })
})

describe('readStamps (real temp output root)', () => {
  let root
  const put = (rel, value) => {
    mkdirSync(join(root, rel, '..'), { recursive: true })
    writeFileSync(join(root, rel), typeof value === 'string' ? value : JSON.stringify(value))
  }

  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'hs-stamps-')) })
  afterEach(() => { rmSync(root, { recursive: true, force: true }) })

  it('does not pick up review stamps through a relocated output folder', () => {
    put('automation-review/afternoon/2026-11-20/receipts/session-codex-s1.json', stamp({ skill: 'automation-review', runtime: 'codex' }))
    const alias = join(root, 'linked-output')
    symlinkSync(root, alias)
    expect(readStamps(alias).stamps).toEqual([])
  })

  it('finds receipts/session-*.json under the four skill folders only', () => {
    put(REL, stamp())
    put('qa-test-plan/BCIN-2/receipts/session-claude-p1.json', stamp({ skill: 'qa-test-plan', sessionId: 'p1' }))
    put('qa-test-plan/BCIN-2/receipts/other.json', stamp({ skill: 'qa-test-plan' }))
    put('qa-other/X/receipts/session-claude-z.json', stamp({ skill: 'qa-other' }))
    const out = readStamps(root)
    expect(out.stamps.map((s) => s.runDir)).toEqual(['qa-test-plan/BCIN-2', 'qa-wdio-fix-jobs/LibraryHome_X-20261027'])
    expect(out.quarantine).toEqual([])
  })

  it('quarantines bad stamps and keeps the good ones', () => {
    put(REL, stamp())
    put('qa-test-run/BCIN-3/runs/r1/receipts/session-claude-q.json', 'not json')
    const out = readStamps(root)
    expect(out.stamps).toHaveLength(1)
    expect(out.quarantine).toEqual([expect.objectContaining({ ref: 'qa-test-run/BCIN-3/runs/r1/receipts/session-claude-q.json', reason: 'STAMP_UNPARSEABLE' })])
  })

  it('stops at depth 6 and never follows symlinks', () => {
    put('qa-wdio-author/a/b/c/d/e/receipts/session-claude-deep6.json', stamp({ skill: 'qa-wdio-author', sessionId: 'deep6' }))
    put('qa-wdio-author/a/b/c/d/e/f/receipts/session-claude-deep7.json', stamp({ skill: 'qa-wdio-author', sessionId: 'deep7' }))
    put('elsewhere/X/receipts/session-claude-link.json', stamp({ skill: 'qa-wdio-author', sessionId: 'link' }))
    symlinkSync(join(root, 'elsewhere', 'X'), join(root, 'qa-wdio-author', 'linked'))
    expect(readStamps(root).stamps.map((s) => s.sessionId)).toEqual(['deep6'])
  })

  it('automation-review run folders stamp automation-review and automation-review-hand (T21); another skill there is a mismatch', () => {
    put('automation-review/afternoon/2026-11-20/receipts/session-claude-a1.json', stamp({ skill: 'automation-review', sessionId: 'a1' }))
    put('automation-review/afternoon/2026-11-20/receipts/session-claude-h1.json', stamp({ skill: 'automation-review-hand', sessionId: 'h1' }))
    put('automation-review/afternoon/2026-11-20/receipts/session-claude-x1.json', stamp({ skill: 'qa-test-run', sessionId: 'x1' }))
    put('automation-review/registry/outcomes.jsonl', '{}')
    put('qa-test-run/BCIN-3/runs/r1/receipts/session-claude-y1.json', stamp({ skill: 'automation-review', sessionId: 'y1' }))
    const out = readStamps(root)
    expect(out.stamps.map((s) => [s.skill, s.sessionId, s.runDir])).toEqual([
      ['automation-review', 'a1', 'automation-review/afternoon/2026-11-20'],
      ['automation-review-hand', 'h1', 'automation-review/afternoon/2026-11-20'],
    ])
    expect(out.quarantine.map((q) => [q.ref.split('/').at(-1), q.detail])).toEqual([['session-claude-x1.json', 'SKILL_FOLDER_MISMATCH'], ['session-claude-y1.json', 'SKILL_FOLDER_MISMATCH']])
  })

  it('one session stamping two skills in one run folder: the default and the skill-specific file, each its own window', () => {
    const dir = 'automation-review/afternoon/2026-11-20/receipts'
    put(`${dir}/session-claude-s1.json`, stamp({ skill: 'automation-review', sessionId: 's1', startedAt: '2026-11-20T01:00:00.000Z', endedAt: '2026-11-20T02:00:00.000Z' }))
    put(`${dir}/session-claude-s1-automation-review-hand.json`, stamp({ skill: 'automation-review-hand', sessionId: 's1', startedAt: '2026-11-20T03:00:00.000Z', endedAt: '2026-11-20T04:00:00.000Z' }))
    const out = readStamps(root)
    expect(out.quarantine).toEqual([])
    expect(out.stamps.map((s) => [s.skill, s.sessionId, s.startedAt, s.endedAt]).sort()).toEqual([
      ['automation-review', 's1', '2026-11-20T01:00:00.000Z', '2026-11-20T02:00:00.000Z'],
      ['automation-review-hand', 's1', '2026-11-20T03:00:00.000Z', '2026-11-20T04:00:00.000Z'],
    ])
  })

  it('automation-review-file stamps a run folder, in its default or skill-specific stamp file (D5)', () => {
    const dir = 'automation-review/afternoon/2026-11-20/receipts'
    put(`${dir}/session-claude-f1.json`, stamp({ skill: 'automation-review-file', sessionId: 'f1' }))
    put(`${dir}/session-claude-s1-automation-review-file.json`, stamp({ skill: 'automation-review-file', sessionId: 's1' }))
    const out = readStamps(root)
    expect(out.quarantine).toEqual([])
    expect(out.stamps.map((s) => [s.skill, s.sessionId, s.runDir])).toEqual([
      ['automation-review-file', 'f1', 'automation-review/afternoon/2026-11-20'],
      ['automation-review-file', 's1', 'automation-review/afternoon/2026-11-20'],
    ])
  })

  it('a fix folder handoff/fix/<slug>/ holds automation-review-fix and qa-wdio-fix-jobs (--case) stamps, nothing else; they stamp only fix folders', () => {
    const fix = 'automation-review/afternoon/2026-11-20/handoff/fix/tc-1'
    put(`${fix}/receipts/session-claude-x1.json`, stamp({ skill: 'automation-review-fix', sessionId: 'x1' }))
    put(`${fix}/receipts/session-claude-x1-qa-wdio-fix-jobs.json`, stamp({ skill: 'qa-wdio-fix-jobs', sessionId: 'x1' }))
    put(`${fix}/receipts/session-claude-h2.json`, stamp({ skill: 'automation-review-hand', sessionId: 'h2' }))
    put('automation-review/afternoon/2026-11-20/receipts/session-claude-x2.json', stamp({ skill: 'automation-review-fix', sessionId: 'x2' }))
    put('automation-review/afternoon/2026-11-20/receipts/session-claude-x3.json', stamp({ skill: 'qa-wdio-fix-jobs', sessionId: 'x3' }))
    const out = readStamps(root)
    expect(out.stamps.map((s) => [s.skill, s.sessionId, s.runDir])).toEqual([
      ['qa-wdio-fix-jobs', 'x1', fix],
      ['automation-review-fix', 'x1', fix],
    ])
    expect(out.quarantine.map((q) => [q.ref.split('/').at(-1), q.detail])).toEqual([
      ['session-claude-h2.json', 'SKILL_FOLDER_MISMATCH'], ['session-claude-x2.json', 'SKILL_FOLDER_MISMATCH'], ['session-claude-x3.json', 'SKILL_FOLDER_MISMATCH'],
    ])
  })

  it('a migrated stamp under defect-verify/ that still says skill rtt-verify is read as defect-verify, not quarantined', () => {
    const uuid = '0f9e2c4a-1b2c-4d5e-8f90-123456789abc'
    put(`defect-verify/BCIN-1/20261119T0107Z-claude/receipts/session-claude-${uuid}.json`, stamp({ skill: 'rtt-verify', sessionId: uuid }))
    put('defect-verify/BCIN-2/20261121T0900Z-claude/receipts/session-claude-n1.json', stamp({ skill: 'defect-verify', sessionId: 'n1' }))
    const out = readStamps(root)
    expect(out.quarantine).toEqual([])
    expect(out.stamps.map((s) => [s.skill, s.sessionId, s.runDir])).toEqual([
      ['defect-verify', uuid, 'defect-verify/BCIN-1/20261119T0107Z-claude'],
      ['defect-verify', 'n1', 'defect-verify/BCIN-2/20261121T0900Z-claude'],
    ])
  })

  it('the retired rtt-verify/ folder is no longer read', () => {
    put('rtt-verify/BCIN-1/20261117T0900Z-claude/receipts/session-claude-o1.json', stamp({ skill: 'rtt-verify', sessionId: 'o1' }))
    expect(readStamps(root)).toEqual({ stamps: [], quarantine: [] })
  })

  it('a missing output root reads nothing', () => {
    expect(readStamps(join(root, 'nope'))).toEqual({ stamps: [], quarantine: [] })
  })
})

describe('a defect-verify run stamped by the real stamp CLI (strategy-test receipt topic)', () => {
  let primary
  beforeEach(() => { primary = mkdtempSync(join(tmpdir(), 'hs-rtt-stamp-')) })
  afterEach(() => { rmSync(primary, { recursive: true, force: true }) })

  // Only the Claude Code session variable, so no other runtime variable leaks in from the host.
  const stampCli = (runDir, phase) => spawnSync(process.execPath, [
    'lib/run-receipt/stamp.mjs', '--skill', 'defect-verify', '--run-dir', runDir, '--phase', phase,
  ], { cwd: REPO_ROOT, env: { PATH: process.env.PATH, CLAUDE_CODE_SESSION_ID: 'rtt-sess-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

  it('readStamps returns the stamp as skill defect-verify with its run dir', () => {
    const runDir = join(primary, 'output', 'defect-verify', 'BCIN-1', '20261117T0900Z-claude')
    mkdirSync(runDir, { recursive: true })
    expect(stampCli(runDir, 'start').status).toBe(0)
    expect(stampCli(runDir, 'end').status).toBe(0)
    const out = readStamps(join(primary, 'output'))
    expect(out.quarantine).toEqual([])
    expect(out.stamps).toEqual([expect.objectContaining({
      skill: 'defect-verify', runtime: 'claude', sessionId: 'rtt-sess-1', runDir: 'defect-verify/BCIN-1/20261117T0900Z-claude',
      startedAt: expect.stringMatching(/Z$/), endedAt: expect.stringMatching(/Z$/),
    })])
  }, NODE_TIMEOUT_MS * 2 + 5000)
})
