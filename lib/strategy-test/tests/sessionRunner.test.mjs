// lib/strategy-test/tests/sessionRunner.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, readFile, mkdir, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beginRun, exitCodeFor, captureFinding } from '../sessionRunner.mjs'

describe('beginRun', () => {
  let repoRoot, runsRoot
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-repo-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-runs-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('creates the run dir, seeds state, seeds usage, and writes usage_instruction', async () => {
    const result = await beginRun({
      runId: 'abc-run',
      runsRoot, repoRoot,
      now: () => '2026-04-23T10:00:00Z',
    })
    expect(result.runId).toBe('abc-run')
    expect(result.runDir).toBe(join(runsRoot, 'abc-run'))
    expect(result.usageInstruction).toContain('<usage>')

    const state = JSON.parse(await readFile(join(result.runDir, 'run_state.json'), 'utf8'))
    expect(state.status).toBe('active')
    expect(state.run_id).toBe('abc-run')

    const usage = JSON.parse(await readFile(join(result.runDir, 'run_usage.json'), 'utf8'))
    expect(usage.requested).toBe(true)

    const events = await readFile(join(result.runDir, 'cost_events.jsonl'), 'utf8')
    expect(events).toContain('"stage":"strategy-test session"')

    const instruction = await readFile(join(result.runDir, 'usage_instruction.txt'), 'utf8')
    expect(instruction).toBe(result.usageInstruction)
  })

  it('blocks when drafts/inbox.md has non-whitespace content', async () => {
    await writeFile(join(repoRoot, 'skills/strategy-test/drafts/inbox.md'), '- something\n', 'utf8')
    await expect(beginRun({ runId: 'x', runsRoot, repoRoot }))
      .rejects.toMatchObject({ code: 'LEFTOVER_INBOX' })
    // Run dir should not have been created
    await expect(stat(join(runsRoot, 'x'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('accepts empty inbox.md', async () => {
    await writeFile(join(repoRoot, 'skills/strategy-test/drafts/inbox.md'), '   \n', 'utf8')
    const result = await beginRun({ runId: 'x', runsRoot, repoRoot })
    expect(result.runDir).toBe(join(runsRoot, 'x'))
  })

  it('rejects RUN_DIR_EXISTS when target dir is non-empty', async () => {
    const runDir = join(runsRoot, 'x')
    await mkdir(runDir, { recursive: true })
    await writeFile(join(runDir, 'leftover.txt'), 'stuff', 'utf8')
    await expect(beginRun({ runId: 'x', runsRoot, repoRoot }))
      .rejects.toMatchObject({ code: 'RUN_DIR_EXISTS' })
  })

  it('rejects INVALID_RUN_ID before touching disk', async () => {
    await expect(beginRun({ runId: '', runsRoot, repoRoot }))
      .rejects.toMatchObject({ code: 'INVALID_RUN_ID' })
  })
})

describe('exitCodeFor', () => {
  it.each([
    [undefined, 0],
    ['INVALID_RUN_ID', 1],
    ['RUN_DIR_EXISTS', 2],
    ['LEFTOVER_INBOX', 2],
    ['RUN_NOT_ACTIVE', 2],
    ['RUN_STATE_CORRUPT', 3],
    ['FINALIZE_INCOMPLETE', 3],
    ['DOC_CONFLICT', 2],
  ])('maps %s -> %s', (code, expected) => {
    expect(exitCodeFor(code)).toBe(expected)
  })
})

describe('captureFinding', () => {
  let repoRoot, runsRoot, runDir
  const validPayload = () => ({
    captured_at: '2026-04-23T10:42:00Z',
    type: 'workflow',
    surface: 'bi-web',
    proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
    evidence: 'run',
    finding: 'Qualification tab uses Allow element import',
    snippet: 'click(x,y)',
    why: 'label differs',
  })

  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-repo-cf-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-runs-cf-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
    const { runDir: dir } = await beginRun({ runId: 'cf', runsRoot, repoRoot })
    runDir = dir
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('appends the finding as JSONL', async () => {
    const result = await captureFinding({ runDir, payload: validPayload(), now: () => 't' })
    expect(result.ok).toBe(true)
    const raw = await readFile(join(runDir, 'findings.jsonl'), 'utf8')
    const line = JSON.parse(raw.trim())
    expect(line.finding).toBe('Qualification tab uses Allow element import')
    expect(line.recorded_at).toBe('t')
  })

  it('returns MISSING_REQUIRED_FIELD with field when missing', async () => {
    const payload = validPayload()
    delete payload.snippet
    await expect(captureFinding({ runDir, payload }))
      .rejects.toMatchObject({ code: 'MISSING_REQUIRED_FIELD', field: 'snippet' })
  })

  it('returns INVALID_DESTINATION on bad path', async () => {
    const payload = { ...validPayload(), proposed_destination: '/abs/path.md' }
    await expect(captureFinding({ runDir, payload }))
      .rejects.toMatchObject({ code: 'INVALID_DESTINATION' })
  })

  it('returns RUN_NOT_ACTIVE when run dir does not exist', async () => {
    await expect(captureFinding({ runDir: join(runsRoot, 'missing'), payload: validPayload() }))
      .rejects.toMatchObject({ code: 'RUN_NOT_ACTIVE' })
  })

  it('returns RUN_ALREADY_FINALIZED when state is finalized', async () => {
    const statePath = join(runDir, 'run_state.json')
    const state = JSON.parse(await readFile(statePath, 'utf8'))
    state.status = 'finalized'
    await writeFile(statePath, JSON.stringify(state), 'utf8')
    await expect(captureFinding({ runDir, payload: validPayload() }))
      .rejects.toMatchObject({ code: 'RUN_ALREADY_FINALIZED' })
  })
})
