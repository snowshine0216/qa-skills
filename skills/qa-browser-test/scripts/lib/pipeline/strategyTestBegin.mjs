// skills/qa-browser-test/scripts/lib/pipeline/strategyTestBegin.mjs
// Beginning the strategy-test run that owns knowledge capture for one qa-browser-test run.
// Extracted from initStage.mjs's runInit: the qbt ratchet caps runInit at its recorded
// baseline, and the fold-in below pushed it over.
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'

const BEGIN_TIMEOUT_MS = 30 * 60 * 1000

// Pure: which directory holds this run's strategy-test tree.
//
// Decision 5 (plans/2026-07-28-run-trace-qa-browser-test.md): it folds UNDER the
// qa-browser-test run dir, so a run is ONE directory and "persist a backtest" means copying
// one path. Two bugs die with the old `output/strategy-test/runs` default:
//   - `begin` is keyed on the FEATURE key, so that flat tree was SHARED by every run of a
//     feature — a second run inherited the first's knowledge or died on RUN_DIR_EXISTS.
//   - it was a RELATIVE string, so mkdir created it at the process cwd while
//     bindStrategyTestRun recorded it against repoRoot. The two silently disagreed whenever
//     cwd and repoRoot differed, which is how BCIN-8194's run went missing.
// The qa-browser-test run dir is already main-root-resolved, so folding in puts this tree on
// the main root without adding a second resolver.
export function resolveStrategyTestRunsRoot(runDir, env = process.env) {
  const override = env.QA_STRATEGY_TEST_RUNS_ROOT
  // Empty reads as unset: resolve('') answers cwd, scattering runs wherever we started.
  return override ? resolve(override) : resolve(runDir, 'strategy-test')
}

function beginArgs({ runDir, featureKey, repoRoot, env }) {
  return [
    'begin', featureKey,
    '--repo-root', repoRoot,
    '--runs-root', resolveStrategyTestRunsRoot(runDir, env),
    '--json',
  ]
}

// I/O: run `strategy-test-run begin`, returning the created run dir and the checkout it was
// created in. Throws on every failure — no subagent prompt is buildable without
// strategy_test_run_dir, so degrading here is knowledge capture failing invisibly.
export function beginStrategyTestRun({ runDir, featureKey, env = process.env }) {
  // CODE root, deliberately worktree-local — NOT a data root. It locates this checkout's
  // CLI, and it is passed as --repo-root, which sessionRunner.mjs treats as the GIT CHECKOUT
  // to write and `git add` knowledge articles into (stageFile({ cwd: repoRoot })). Resolving
  // it to the main worktree would make a worktree's knowledge_save stage stage files onto
  // whatever branch the main checkout happens to have out.
  const repoRoot = resolveRepoRoot()
  const cli = join(repoRoot, 'bin', 'strategy-test-run')
  const args = beginArgs({ runDir, featureKey, repoRoot, env })
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: BEGIN_TIMEOUT_MS })
  if (result.signal === 'SIGTERM') {
    throw new Error(
      `strategy-test-run begin timed out after 30 minutes. The strategy-test-run process is still running.\n` +
      `  Check status manually: ${cli} ${args.join(' ')}`
    )
  }
  if (result.status !== 0) {
    const errOut = [result.error?.message, result.stderr, result.stdout].filter(Boolean).join('\n')
    throw new Error(`strategy-test-run begin failed: ${errOut}\n  retry: ${cli} ${args.join(' ')}`)
  }
  let payload
  try { payload = JSON.parse(result.stdout) } catch {
    throw new Error(`strategy-test-run begin returned non-JSON output: ${result.stdout}`)
  }
  if (!payload?.ok || typeof payload.run_dir !== 'string') {
    throw new Error(`strategy-test-run begin payload missing ok/run_dir: ${result.stdout}`)
  }
  return { runDir: payload.run_dir, repoRoot }
}
