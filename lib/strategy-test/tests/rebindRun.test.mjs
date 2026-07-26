// Phase 1c (BCIN-8194) — `strategy-test-run rebind`, the repair for a stranded run.
//
// When a qa-browser-test run's strategy-test binding points somewhere that no longer exists
// (BCIN-8194: the originating git worktree was deleted), the run is not doomed — a live
// strategy-test run dir just has to be re-pointed at. Before this verb the only options were
// hand-editing run.json or losing every subsequent finding.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runStrategyTestRunCli } from '../runnerCli.mjs'

let root
let out
let err

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'rebind-'))
  out = []
  err = []
})
afterEach(() => { rmSync(root, { recursive: true, force: true }) })

const streams = () => ({
  stdout: { write: (s) => out.push(s) },
  stderr: { write: (s) => err.push(s) },
})

function seedStrategyRun(dir, status = 'active') {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'run_state.json'), JSON.stringify({ run_id: 'R', status, finalize_checkpoint: {} }))
  return dir
}

function seedQaRun(strategyDir) {
  const qaRunDir = join(root, 'qa-run')
  mkdirSync(qaRunDir, { recursive: true })
  writeFileSync(join(qaRunDir, 'run.json'), JSON.stringify({
    run_id: 'BCIN-8194',
    strategy_test_run_dir: strategyDir,
  }))
  return qaRunDir
}

const readRunJson = (qaRunDir) => JSON.parse(readFileSync(join(qaRunDir, 'run.json'), 'utf8'))

describe('strategy-test-run rebind', () => {
  it('re-points a stranded qa run at a live strategy-test run dir', async () => {
    const qaRunDir = seedQaRun('/repo/.claude/worktrees/deleted-worktree/output/strategy-test/runs/BCIN-8194')
    const live = seedStrategyRun(join(root, 'live-run'))

    const code = await runStrategyTestRunCli(['rebind', qaRunDir, '--run-dir', live], streams())

    expect(code).toBe(0)
    expect(readRunJson(qaRunDir).strategy_test_run_dir).toBe(live)
  })

  it('records the checkout the rebind was performed from', async () => {
    const qaRunDir = seedQaRun('/gone')
    const live = seedStrategyRun(join(root, 'live-run'))

    await runStrategyTestRunCli(['rebind', qaRunDir, '--run-dir', live, '--repo-root', root], streams())

    expect(readRunJson(qaRunDir).strategy_test_run_checkout).toBe(root)
  })

  it('preserves every other field in run.json', async () => {
    const qaRunDir = seedQaRun('/gone')
    const live = seedStrategyRun(join(root, 'live-run'))

    await runStrategyTestRunCli(['rebind', qaRunDir, '--run-dir', live], streams())

    expect(readRunJson(qaRunDir).run_id).toBe('BCIN-8194')
  })

  it('refuses a target directory that does not exist — never binds to another dead path', async () => {
    const qaRunDir = seedQaRun('/gone')
    const code = await runStrategyTestRunCli(['rebind', qaRunDir, '--run-dir', join(root, 'nope')], streams())

    expect(code).not.toBe(0)
    expect(readRunJson(qaRunDir).strategy_test_run_dir).toBe('/gone')
  })

  it('refuses a target that is not an active strategy-test run', async () => {
    const qaRunDir = seedQaRun('/gone')
    const finalized = seedStrategyRun(join(root, 'finalized-run'), 'finalized')

    const code = await runStrategyTestRunCli(['rebind', qaRunDir, '--run-dir', finalized], streams())

    expect(code).not.toBe(0)
    expect(readRunJson(qaRunDir).strategy_test_run_dir).toBe('/gone')
  })

  it('refuses a qa run dir with no run.json', async () => {
    const live = seedStrategyRun(join(root, 'live-run'))
    const code = await runStrategyTestRunCli(['rebind', join(root, 'not-a-run'), '--run-dir', live], streams())
    expect(code).not.toBe(0)
  })

  it('requires --run-dir', async () => {
    const qaRunDir = seedQaRun('/gone')
    const code = await runStrategyTestRunCli(['rebind', qaRunDir], streams())
    expect(code).not.toBe(0)
  })

  // The plan's Phase 1c verification, end to end: a stranded run captures NOTHING (this is
  // the BCIN-8194 silent degradation), and after a rebind capture-finding writes a real line
  // to findings.jsonl. Asserts on the file, not on a return value.
  it('restores real finding capture: stranded captures nothing, rebound writes a findings.jsonl line', async () => {
    const qaRunDir = seedQaRun(join(root, 'deleted-worktree', 'runs', 'BCIN-8194'))
    const finding = {
      captured_at: '2026-07-27T10:00:00Z',
      type: 'workflow',
      surface: 'library',
      proposed_destination: 'domain-skills/library/subscriptions.md',
      evidence: 'run',
      finding: 'Bursting config is dropped on an Email->Snapshot->Email round trip',
      snippet: 'click(x,y)',
      why: 'data loss risk',
    }
    const findingFile = join(root, 'finding.json')
    writeFileSync(findingFile, JSON.stringify(finding))

    // Stranded: capture-finding cannot record anything.
    const stranded = readRunJson(qaRunDir).strategy_test_run_dir
    const strandedCode = await runStrategyTestRunCli(
      ['capture-finding', stranded, '--from-file', findingFile], streams(),
    )
    expect(strandedCode).not.toBe(0)

    // Repair, then capture for real.
    const live = seedStrategyRun(join(root, 'live-run'))
    expect(await runStrategyTestRunCli(['rebind', qaRunDir, '--run-dir', live], streams())).toBe(0)

    const reboundDir = readRunJson(qaRunDir).strategy_test_run_dir
    expect(reboundDir).toBe(live)
    expect(await runStrategyTestRunCli(
      ['capture-finding', reboundDir, '--from-file', findingFile], streams(),
    )).toBe(0)

    const lines = readFileSync(join(live, 'findings.jsonl'), 'utf8').trim().split('\n')
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0]).finding).toMatch(/Bursting config is dropped/)
  })
})
