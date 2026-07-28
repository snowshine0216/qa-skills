// skills/qa-browser-test/scripts/lib/pipeline/strategyTestBegin.mjs
// Beginning the strategy-test run that owns knowledge capture for a qa-browser-test
// run — extracted from initStage.mjs's runInit, where it was the largest single block
// and the only place Stage 1 shells out.
//
// Split three ways so the classification is testable apart from the spawn:
// buildBeginArgs and interpretBeginResult are PURE, and between them cover all four
// ways the child can fail. Only a non-zero exit is arrangeable from a subprocess test,
// so the other three had no coverage while this lived inline.
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { bindStrategyTestRun } from '../../../../../lib/strategy-test/runBinding.mjs'

// Stage 1 has no reason to outlive a `begin`, but the child can hang on a wedged
// filesystem. 30 minutes is long enough that a slow-but-live begin is never killed.
// The SIGTERM message below quotes this figure in prose; the two move together.
export const BEGIN_TIMEOUT_MS = 30 * 60 * 1000

// Pure: the argv for `strategy-test-run begin`. --runs-root is appended only when a
// runs root is supplied, and is RESOLVED to an absolute path because the child runs
// with its own cwd.
export function buildBeginArgs({ runId, repoRoot, runsRoot }) {
  const args = ['begin', runId, '--repo-root', repoRoot, '--json']
  if (runsRoot) args.push('--runs-root', resolve(runsRoot))
  return args
}

// Pure: the run dir a completed spawnSync result reports, or a throw naming which of
// the four failure modes happened. Stage 1 fails HARD on every one — no subagent
// prompt is buildable without strategy_test_run_dir, so degrading here resurfaces much
// later as knowledge capture silently recording nothing.
//
// SIGTERM is tested FIRST on purpose: a killed child also has a non-zero status, so
// reversing the two would report every timeout as a generic failure and lose the
// "still running" warning that tells the operator a process was left behind.
export function interpretBeginResult(result, { stCli, args }) {
  const command = `${stCli} ${args.join(' ')}`
  if (result.signal === 'SIGTERM') {
    throw new Error(
      `strategy-test-run begin timed out after 30 minutes. The strategy-test-run process is still running.\n` +
      `  Check status manually: ${command}`
    )
  }
  if (result.status !== 0) {
    const errOut = [result.error?.message, result.stderr, result.stdout].filter(Boolean).join('\n')
    throw new Error(`strategy-test-run begin failed: ${errOut}\n  retry: ${command}`)
  }
  let payload
  try { payload = JSON.parse(result.stdout) } catch {
    throw new Error(`strategy-test-run begin returned non-JSON output: ${result.stdout}`)
  }
  if (!payload?.ok || typeof payload.run_dir !== 'string') {
    throw new Error(`strategy-test-run begin payload missing ok/run_dir: ${result.stdout}`)
  }
  return payload.run_dir
}

// Begin the strategy-test run and return `run` bound to it. Never mutates `run`.
//
// Phase 1c: store the ABSOLUTE run dir plus the checkout it was created in. Storing it
// repo-root-relative is what stranded BCIN-8194 — resolveRepoRoot() returns the WORKTREE
// root inside a worktree, so when that worktree was deleted every later stage resolved
// the same relative path against the main repo, where it had never existed.
export function beginStrategyTestRun(run, { runId }) {
  const repoRoot = resolveRepoRoot()
  const stCli = join(repoRoot, 'bin', 'strategy-test-run')
  const args = buildBeginArgs({ runId, repoRoot, runsRoot: process.env.QA_STRATEGY_TEST_RUNS_ROOT })
  const result = spawnSync(process.execPath, [stCli, ...args], { encoding: 'utf8', timeout: BEGIN_TIMEOUT_MS })
  return bindStrategyTestRun(run, { runDir: interpretBeginResult(result, { stCli, args }), repoRoot })
}
