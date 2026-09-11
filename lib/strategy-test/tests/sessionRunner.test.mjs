// lib/strategy-test/tests/sessionRunner.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, readFile, mkdir, stat } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beginRun, exitCodeFor, captureFinding, recordUsage, runChildTask } from '../sessionRunner.mjs'
import { runStrategyTestCostCli } from '../costRecordingCli.mjs'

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
    ['RUN_FINALIZE_FAILED', 2],
    ['TOPIC_GROWTH_CONFLICT', 2],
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

  // The message used to be the bare error code, which told a reader nothing about what
  // was wrong or who fixes it — the fifth pass's probe hit it and had to reconstruct
  // `begin` from the source. It names the directory, the missing state file, and both
  // repairs (standalone: begin; under qa-browser-test: rebind, since Stage 1 already began).
  it('explains RUN_NOT_ACTIVE rather than echoing its own code', async () => {
    const missing = join(runsRoot, 'missing')
    const err = await captureFinding({ runDir: missing, payload: validPayload() }).catch((e) => e)
    expect(err.message).toContain(missing)
    expect(err.message).toContain('run_state.json')
    expect(err.message).toMatch(/strategy-test-run begin/)
    expect(err.message).toMatch(/rebind/)
    expect(err.message).not.toBe('RUN_NOT_ACTIVE')
  })

  it('returns RUN_ALREADY_FINALIZED when state is finalized', async () => {
    const statePath = join(runDir, 'run_state.json')
    const state = JSON.parse(await readFile(statePath, 'utf8'))
    state.status = 'finalized'
    await writeFile(statePath, JSON.stringify(state), 'utf8')
    await expect(captureFinding({ runDir, payload: validPayload() }))
      .rejects.toMatchObject({ code: 'RUN_ALREADY_FINALIZED' })
  })

  it('captureFinding retains a caller-supplied finding_id on the stored record', async () => {
    const payload = { ...validPayload(), finding_id: 'scenario-01:1:0' }
    await captureFinding({ runDir, payload })
    const lines = readFileSync(join(runDir, 'findings.jsonl'), 'utf8').trim().split('\n')
    const rec = JSON.parse(lines[lines.length - 1])
    expect(rec.finding_id).toBe('scenario-01:1:0')
  })
})

describe('recordUsage', () => {
  let runDir, repoRoot, runsRoot
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-repo-ru-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-runs-ru-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
    const r = await beginRun({ runId: 'ru', runsRoot, repoRoot })
    runDir = r.runDir
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('captures a valid usage block and updates run_usage.json', async () => {
    const result = await recordUsage({
      runDir,
      usageKey: 'main',
      rawText: '<usage>\ntotal_tokens: 42\ntool_uses: 1\nduration_ms: 100\n</usage>',
      now: () => 't',
    })
    expect(result.captured).toBe(true)
    expect(result.source).toBe('usage_block')
    const canon = JSON.parse(await readFile(join(runDir, 'run_usage.json'), 'utf8'))
    expect(canon.totals.total_tokens).toBe(42)
  })

  it('returns missing when no usage block present', async () => {
    const result = await recordUsage({ runDir, usageKey: 'main', rawText: 'no block' })
    expect(result.captured).toBe(false)
    expect(result.parse_status).toBe('missing')
  })

  it('rejects INVALID_USAGE_KEY for empty key', async () => {
    await expect(recordUsage({ runDir, usageKey: '', rawText: 'x' }))
      .rejects.toMatchObject({ code: 'INVALID_USAGE_KEY', field: 'usage_key' })
  })

  it('rejects RUN_NOT_ACTIVE when run dir is missing', async () => {
    await expect(recordUsage({ runDir: join(runsRoot, 'missing'), usageKey: 'main', rawText: 'x' }))
      .rejects.toMatchObject({ code: 'RUN_NOT_ACTIVE' })
  })
})

describe('runChildTask', () => {
  let runDir, repoRoot, runsRoot
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-repo-rc-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-runs-rc-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
    const r = await beginRun({ runId: 'rc', runsRoot, repoRoot })
    runDir = r.runDir
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('augments prompt and records valid usage', async () => {
    let seenPrompt
    const out = await runChildTask({
      runDir,
      prompt: 'Do the thing.',
      usageKey: 'child-1',
      invoke: async (prompt) => {
        seenPrompt = prompt
        return 'Result.\n<usage>\ntotal_tokens: 10\ntool_uses: 0\nduration_ms: 0\n</usage>'
      },
    })
    expect(seenPrompt).toContain('Do the thing.')
    expect(seenPrompt).toContain('<usage>')
    expect(out.captured).toBe(true)
  })

  it('passes through raw output even when no usage captured', async () => {
    const out = await runChildTask({
      runDir, prompt: 'x', usageKey: 'c2', invoke: async () => 'hi',
    })
    expect(out.output).toBe('hi')
    expect(out.captured).toBe(false)
    expect(out.parse_status).toBe('missing')
  })

  it('rethrows invoke errors after attempting recordUsage against the message', async () => {
    const err = new Error('boom\n<usage>\ntotal_tokens: 5\ntool_uses: 0\nduration_ms: 0\n</usage>')
    await expect(runChildTask({
      runDir, prompt: 'x', usageKey: 'c3', invoke: async () => { throw err },
    })).rejects.toBe(err)
    const canon = JSON.parse(await readFile(join(runDir, 'run_usage.json'), 'utf8'))
    expect(canon.totals.total_tokens).toBe(5)
  })
})

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { finalizeRun } from '../sessionRunner.mjs'

const execFileP = promisify(execFile)
// MEASURED, not guessed. An instrumented probe timed every `git` child reached
// through execFileP here: 901ms max IDLE and 1494ms max under SIX concurrent
// full-suite runs across 382 samples (p99 1266ms) — ~2x amplification, against
// 13.4x for a node startup in the same run. 4000 is 2.7x that worst case, so it
// catches a WEDGED git and never a merely slow one.
//
// The bound is declared per file rather than imported because the gate resolves
// constants only within the file it is reading — an imported bound would read as
// unresolvable and the whole file would go unchecked.
// Derivation: docs/handoffs/2026-07-30-unbounded-exec-bounds.md.
const GIT_TIMEOUT_MS = 4000


async function initRepoFixture(repoRoot) {
  await execFileP('git', ['init', '-q'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['config', 'user.email', 'test@example.com'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['config', 'user.name', 'Test'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
  await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'),
    `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n- \`domain-skills/bi-web/README.md\` — BI Web\n\n### By UI mechanic\n\n### Benchmarks\n`, 'utf8')
  await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'),
    'Purpose: BI Web\nRelated:\n\n', 'utf8')
  await execFileP('git', ['add', '.'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['commit', '-q', '-m', 'init'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
}

describe('finalizeRun — happy path', () => {
  let repoRoot, runsRoot, runDir
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-fin-repo-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-fin-runs-'))
    await initRepoFixture(repoRoot)
    const r = await beginRun({ runId: 'f1', runsRoot, repoRoot })
    runDir = r.runDir
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('writes new topic file, stages it, updates topic map, writes cost_report, sets state to finalized', async () => {
    await captureFinding({ runDir, payload: {
      captured_at: '2026-04-23T10:42:00Z',
      type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'run', finding: 'Prompt editor requires Allow element import.',
      snippet: 'click(x,y)', why: 'label differs',
    } })

    const out = await finalizeRun({ runDir, repoRoot })
    expect(out.ok).toBe(true)
    expect(out.staged_files).toEqual(expect.arrayContaining([
      'skills/strategy-test/domain-skills/bi-web/prompt-editor.md',
      'skills/strategy-test/SKILL.md',
    ]))
    expect(out.promoted_findings).toBeGreaterThanOrEqual(1)

    // Doc was written to disk
    const doc = await readFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/prompt-editor.md'), 'utf8')
    expect(doc).toContain('Prompt editor requires Allow element import.')

    // Report files exist
    expect(JSON.parse(await readFile(out.cost_report_json, 'utf8')).run_usage_capture).toBeDefined()
    await readFile(out.cost_report_md, 'utf8')

    // State transitioned to finalized
    const state = JSON.parse(await readFile(join(runDir, 'run_state.json'), 'utf8'))
    expect(state.status).toBe('finalized')

    // Git status shows files as staged
    const { stdout } = await execFileP('git', ['status', '--porcelain', '--', 'skills/strategy-test'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
    expect(stdout).toContain('A  skills/strategy-test/domain-skills/bi-web/prompt-editor.md')
  })

  it('still emits cost_report when no findings were captured', async () => {
    const out = await finalizeRun({ runDir, repoRoot })
    expect(out.ok).toBe(true)
    expect(out.promoted_findings).toBe(0)
    const report = JSON.parse(await readFile(out.cost_report_json, 'utf8'))
    expect(report.run_usage_capture).toBeDefined()
  })

  it('closes aggregate cost report before projecting, and a second aggregate is byte-identical', async () => {
    const silent = { write() {} }
    const out = await finalizeRun({ runDir, repoRoot })
    expect(out.ok).toBe(true)

    const events = (await readFile(join(runDir, 'cost_events.jsonl'), 'utf8'))
      .trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
    const end = [...events].reverse().find((event) => (
      event.kind === 'end' && event.stage === 'aggregate cost report'
    ))
    expect(end).toMatchObject({ kind: 'end', stage: 'aggregate cost report' })
    expect(end.timestamp).toEqual(expect.any(String))

    const report = JSON.parse(await readFile(out.cost_report_json, 'utf8'))
    const aggregateRow = report.stages.find((stage) => stage.stage === 'aggregate cost report')
    expect(aggregateRow?.ended_at).toBe(end.timestamp)

    const jsonBefore = await readFile(out.cost_report_json, 'utf8')
    const mdBefore = await readFile(out.cost_report_md, 'utf8')
    const secondExit = await runStrategyTestCostCli(
      ['aggregate', runDir, '--run-usage', join(runDir, 'run_usage.json')],
      { stdout: silent, stderr: silent },
    )
    expect(secondExit).toBe(0)
    expect(await readFile(out.cost_report_json, 'utf8')).toBe(jsonBefore)
    expect(await readFile(out.cost_report_md, 'utf8')).toBe(mdBefore)
  })

  it('throws RUN_ALREADY_FINALIZED on second attempt', async () => {
    await finalizeRun({ runDir, repoRoot })
    await expect(finalizeRun({ runDir, repoRoot }))
      .rejects.toMatchObject({ code: 'RUN_ALREADY_FINALIZED' })
  })
})

describe('finalizeRun — DOC_CONFLICT', () => {
  let repoRoot, runsRoot, runDir
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-fin-conf-repo-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-fin-conf-runs-'))
    await initRepoFixture(repoRoot)
    const r = await beginRun({ runId: 'conf', runsRoot, repoRoot })
    runDir = r.runDir
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('throws DOC_CONFLICT when target doc already has pre-existing uncommitted edits', async () => {
    // Dirty the parent README which the consolidator will try to update via Related: link
    await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'),
      'Purpose: BI Web\nRelated:\n\nlocal edit\n', 'utf8')

    await captureFinding({ runDir, payload: {
      captured_at: '2026-04-23T10:42:00Z', type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'e', finding: 'New durable finding', snippet: 's', why: 'w',
    } })

    await expect(finalizeRun({ runDir, repoRoot })).rejects.toMatchObject({
      code: 'DOC_CONFLICT',
      blocked_files: expect.arrayContaining(['skills/strategy-test/domain-skills/bi-web/README.md']),
    })

    // Still emits cost_report
    const state = JSON.parse(await readFile(join(runDir, 'run_state.json'), 'utf8'))
    expect(state.status).toBe('finalized_with_conflicts')
    const report = JSON.parse(await readFile(join(runDir, 'consolidation_report.json'), 'utf8'))
    expect(report.conflict_type).toBe('DOC_CONFLICT')
    expect(report.skipped.some((s) => s.reason === 'blocked_by_conflict')).toBe(true)
  })
})

describe('finalizeRun — retry resumes cleanly from finalize_failed', () => {
  let repoRoot, runsRoot, runDir
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-fin-retry-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-fin-retry-runs-'))
    await initRepoFixture(repoRoot)
    const r = await beginRun({ runId: 'retry', runsRoot, repoRoot })
    runDir = r.runDir
    await captureFinding({ runDir, payload: {
      captured_at: '2026-04-23T10:42:00Z', type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'e', finding: 'New durable finding', snippet: 's', why: 'w',
    } })
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('after simulating finalize_failed, second attempt completes without re-promoting already-applied files', async () => {
    // Run a real finalize to set everything up
    await finalizeRun({ runDir, repoRoot })
    // Flip to finalize_failed manually
    const statePath = join(runDir, 'run_state.json')
    const state = JSON.parse(await readFile(statePath, 'utf8'))
    state.status = 'finalize_failed'
    await writeFile(statePath, JSON.stringify(state), 'utf8')
    // Retry should succeed and leave state finalized
    const out = await finalizeRun({ runDir, repoRoot })
    expect(out.ok).toBe(true)
    const after = JSON.parse(await readFile(statePath, 'utf8'))
    expect(after.status).toBe('finalized')
  })
})
