// Session stamp boundary (Stage 2 §4.1): the stamp CLI runs through execFile with an argument
// array and a timeout, never a shell; a failure is a warning, never a throw.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FILE_SKILL, FIX_SKILL, HAND_SKILL, SKILL, STAMP_CLI, STAMP_TIMEOUT_MS, createStampIo, stampArgs } from '../../lib/io/stampIo.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ar-stamp-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const recorder = (result) => {
  const calls = []
  const execFile = async (file, args, options) => {
    calls.push({ file, args, options })
    if (result instanceof Error) throw result
    return result
  }
  return { calls, execFile }
}

describe('stamp constants', () => {
  it('names the run, hand, file and fix skills (T17 hand; D5 file and fix)', () => {
    expect(SKILL).toBe('automation-review')
    expect(HAND_SKILL).toBe('automation-review-hand')
    expect(FILE_SKILL).toBe('automation-review-file')
    expect(FIX_SKILL).toBe('automation-review-fix')
    expect(STAMP_CLI).toMatch(/lib\/run-receipt\/stamp\.mjs$/)
  })
})

describe('stampArgs', () => {
  it('is the CLI path then --skill, --run-dir and --phase as separate array items', () => {
    expect(stampArgs({ cliPath: '/r/stamp.mjs', skill: SKILL, runDir: '/d/run dir; rm -rf', phase: 'start' }))
      .toEqual(['/r/stamp.mjs', '--skill', 'automation-review', '--run-dir', '/d/run dir; rm -rf', '--phase', 'start'])
  })
})

describe('createStampIo().stamp', () => {
  it('runs node with the argument array, a timeout and the given env; returns the stamp path', async () => {
    const { calls, execFile } = recorder({ stdout: `${dir}/receipts/session-claude-s1.json\n`, stderr: '' })
    const io = createStampIo({ env: { CLAUDE_CODE_SESSION_ID: 's1' }, execFile, nodePath: '/bin/node' })
    const out = await io.stamp({ skill: SKILL, runDir: dir, phase: 'start' })
    expect(out).toEqual({ ok: true, path: `${dir}/receipts/session-claude-s1.json` })
    expect(calls).toHaveLength(1)
    expect(calls[0].file).toBe('/bin/node')
    expect(calls[0].args).toEqual([STAMP_CLI, '--skill', 'automation-review', '--run-dir', dir, '--phase', 'start'])
    expect(calls[0].options).toMatchObject({ timeout: STAMP_TIMEOUT_MS, env: { CLAUDE_CODE_SESSION_ID: 's1' } })
    expect(calls[0].options.shell).toBeUndefined()
  })

  it('a CLI failure is a warning naming the phase and the CLI error, never a throw', async () => {
    const error = Object.assign(new Error('Command failed'), { code: 2, stderr: '{"error":"run-dir must be an existing directory"}\n' })
    const io = createStampIo({ env: {}, execFile: recorder(error).execFile })
    const out = await io.stamp({ skill: SKILL, runDir: dir, phase: 'end' })
    expect(out).toEqual({ ok: false, warning: 'stamp end: run-dir must be an existing directory' })
  })

  it('a timeout is a warning that says so', async () => {
    const error = Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM', stderr: '' })
    const io = createStampIo({ env: {}, execFile: recorder(error).execFile, timeoutMs: 5 })
    expect(await io.stamp({ skill: SKILL, runDir: dir, phase: 'start' })).toEqual({ ok: false, warning: 'stamp start: timed out after 5 ms' })
  })

  it('writes a real stamp through the CLI (temp run folder, Claude session)', async () => {
    const io = createStampIo({ env: { CLAUDE_CODE_SESSION_ID: 'sess-1' } })
    const out = await io.stamp({ skill: SKILL, runDir: dir, phase: 'start' })
    expect(out).toEqual({ ok: true, path: join(dir, 'receipts', 'session-claude-sess-1.json') })
    expect(JSON.parse(readFileSync(out.path, 'utf8'))).toMatchObject({ schema: 1, skill: 'automation-review', runtime: 'claude', sessionId: 'sess-1', endedAt: null })
  })

  it('the real CLI refusing a missing folder is a warning', async () => {
    const io = createStampIo({ env: {} })
    const out = await io.stamp({ skill: SKILL, runDir: join(dir, 'missing'), phase: 'start' })
    expect(out).toEqual({ ok: false, warning: 'stamp start: run-dir must be an existing directory' })
  })
})

describe('createStampIo().hasSessionStamp', () => {
  it('is true only when this session already has its stamp file in receipts/', async () => {
    const io = createStampIo({ env: { CODEX_THREAD_ID: 'thread-9' } })
    expect(io.hasSessionStamp(dir)).toBe(false)
    await io.stamp({ skill: SKILL, runDir: dir, phase: 'start' })
    expect(existsSync(join(dir, 'receipts', 'session-codex-thread-9.json'))).toBe(true)
    expect(io.hasSessionStamp(dir)).toBe(true)
    expect(createStampIo({ env: { CODEX_THREAD_ID: 'other' } }).hasSessionStamp(dir)).toBe(false)
  })

  it('with a skill: true only when this session stamped that skill here (default or skill-specific file)', async () => {
    const io = createStampIo({ env: { CODEX_THREAD_ID: 'thread-9' } })
    await io.stamp({ skill: SKILL, runDir: dir, phase: 'start' })
    expect(io.hasSessionStamp(dir, SKILL)).toBe(true)
    expect(io.hasSessionStamp(dir, HAND_SKILL)).toBe(false)
    await io.stamp({ skill: HAND_SKILL, runDir: dir, phase: 'start' })
    expect(existsSync(join(dir, 'receipts', 'session-codex-thread-9-automation-review-hand.json'))).toBe(true)
    expect(io.hasSessionStamp(dir, HAND_SKILL)).toBe(true)
    expect(io.hasSessionStamp(dir, FILE_SKILL)).toBe(false)
  })
  it('ignores a symlinked stamp file or receipts folder (read like run-receipt: no links, 64 KB cap)', async () => {
    const io = createStampIo({ env: { CODEX_THREAD_ID: 'thread-9' } })
    const real = join(dir, 'real')
    mkdirSync(real)
    await io.stamp({ skill: SKILL, runDir: real, phase: 'start' })
    await io.stamp({ skill: HAND_SKILL, runDir: real, phase: 'start' })
    const linked = join(dir, 'linked')
    mkdirSync(join(linked, 'receipts'), { recursive: true })
    for (const name of ['session-codex-thread-9.json', 'session-codex-thread-9-automation-review-hand.json']) {
      symlinkSync(join(real, 'receipts', name), join(linked, 'receipts', name))
    }
    expect(io.hasSessionStamp(linked)).toBe(false)
    expect(io.hasSessionStamp(linked, SKILL)).toBe(false)
    expect(io.hasSessionStamp(linked, HAND_SKILL)).toBe(false)
    const linkedFolder = join(dir, 'linked-folder')
    mkdirSync(linkedFolder)
    symlinkSync(join(real, 'receipts'), join(linkedFolder, 'receipts'))
    expect(io.hasSessionStamp(linkedFolder)).toBe(false)
    expect(io.hasSessionStamp(linkedFolder, HAND_SKILL)).toBe(false)
    expect(io.hasSessionStamp(real, HAND_SKILL)).toBe(true)
  })
})
