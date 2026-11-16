import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stampSession } from '../../lib/pipeline/sessionStamp.mjs'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'

const ENV = Object.freeze({ CLAUDE_CODE_SESSION_ID: 'test-session-1' })

describe('stampSession', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'qa-wdio-author-stamp-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('writes start then end into <runDir>/receipts', () => {
    expect(stampSession({ runDir: dir, phase: 'start', env: ENV })).toBe(true)
    expect(stampSession({ runDir: dir, phase: 'end', env: ENV })).toBe(true)
    const stamp = JSON.parse(readFileSync(join(dir, 'receipts', 'session-claude-test-session-1.json'), 'utf8'))
    expect(stamp).toMatchObject({ skill: 'qa-wdio-author', runtime: 'claude', sessionId: 'test-session-1' })
    expect(typeof stamp.startedAt).toBe('string')
    expect(typeof stamp.endedAt).toBe('string')
  })

  it('returns false without throwing on a refused stamp or a missing run dir', () => {
    expect(stampSession({ runDir: dir, phase: 'start', env: { CLAUDE_CODE_SESSION_ID: 'bad/id' } })).toBe(false)
    expect(stampSession({ runDir: join(dir, 'missing'), phase: 'start', env: ENV })).toBe(false)
    expect(stampSession({ runDir: '', phase: 'start', env: ENV })).toBe(false)
    expect(existsSync(join(dir, 'receipts'))).toBe(false)
  })

  it('returns false when the writer throws', () => {
    const write = () => { throw new Error('disk full') }
    expect(stampSession({ runDir: dir, phase: 'end', env: ENV, write })).toBe(false)
  })
})

describe('runSkill session stamp hook', () => {
  let mainRoot
  beforeEach(() => { mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-author-hook-')) })
  afterEach(() => { rmSync(mainRoot, { recursive: true, force: true }) })

  it('calls stamp(runDir, start) once the run dir exists and stamp(runDir, end) after', async () => {
    const calls = []
    const stamp = (runDir, phase) => { calls.push({ phase, exists: existsSync(join(runDir, 'run.json')), runDir }) }
    const result = await runSkill({ argv: ['BCED-5250'], env: { ...process.env, QA_SKILLS_MAIN_ROOT: mainRoot }, stamp })
    expect(result.exitCode).toBe(5)
    expect(calls.map(({ phase, exists }) => `${phase}:${exists}`)).toEqual(['start:true', 'end:true'])
    expect(calls.every(({ runDir }) => runDir === result.runDir)).toBe(true)
  })

  it('does not stamp a usage error or write receipts by default', async () => {
    const calls = []
    const result = await runSkill({ argv: ['BCED-5250', '--nope'], stamp: (...args) => { calls.push(args) } })
    expect(result.exitCode).toBe(1)
    expect(calls).toEqual([])
    const plain = await runSkill({ argv: ['BCED-5250'], env: { ...process.env, QA_SKILLS_MAIN_ROOT: mainRoot } })
    expect(readdirSync(plain.runDir)).not.toContain('receipts')
  })
})
