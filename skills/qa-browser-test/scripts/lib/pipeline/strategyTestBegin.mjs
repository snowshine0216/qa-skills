// skills/qa-browser-test/scripts/lib/pipeline/strategyTestBegin.mjs
// Beginning the strategy-test run that owns knowledge capture for one qa-browser-test run.
// Extracted from initStage.mjs's runInit: the qbt ratchet caps runInit at its recorded
// baseline, and the fold-in below pushed it over.
//
// Split so the decisions are testable apart from the spawn: resolveStrategyTestRunsRoot,
// buildBeginArgs and interpretBeginResult are all PURE, and between them cover where the
// tree lands and all four ways the child can fail. Only a non-zero exit is arrangeable from
// a subprocess test, so the other three had no coverage while this logic was inline.
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'

// Stage 1 has no reason to outlive a `begin`, but the child can hang on a wedged
// filesystem. 30 minutes is long enough that a slow-but-live begin is never killed. The
// SIGTERM message below quotes this figure in prose; the two move together.
export const BEGIN_TIMEOUT_MS = 30 * 60 * 1000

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

// Pure: the argv for `strategy-test-run begin`. --runs-root is ALWAYS passed: after the
// fold-in there is no "let the CLI pick its own default" case left, and falling back to the
// child's own default is exactly the shared-flat-tree bug described above.
export function buildBeginArgs({ runDir, featureKey, repoRoot, env }) {
  return [
    'begin', featureKey,
    '--repo-root', repoRoot,
    '--runs-root', resolveStrategyTestRunsRoot(runDir, env),
    '--json',
  ]
}

// Pure: the run dir a completed spawnSync result reports, or a throw naming which of the
// four failure modes happened. Stage 1 fails HARD on every one — no subagent prompt is
// buildable without strategy_test_run_dir, so degrading here is knowledge capture failing
// invisibly, which resurfaces much later as capture recording nothing.
//
// SIGTERM is tested FIRST on purpose: a killed child also has a non-zero status, so
// reversing the two would report every timeout as a generic failure and lose the
// "still running" warning that tells the operator a process was left behind.
export function interpretBeginResult(result, { cli, args }) {
  const command = `${cli} ${args.join(' ')}`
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
  // '' is rejected explicitly: a bare typeof check let it through, and bindStrategyTestRun
  // resolves a non-absolute path against the repo root before storing it, so '' became
  // repoRoot — truthy, existing, and past every downstream guard — while init was persisted
  // as completed and the child's real run tree was orphaned. Unreachable from the shipped
  // CLI (validateRunId already rejects an empty runId), so this is a regression guard.
  if (!payload?.ok || typeof payload.run_dir !== 'string' || payload.run_dir === '') {
    throw new Error(`strategy-test-run begin payload missing ok/run_dir: ${result.stdout}`)
  }
  return payload.run_dir
}

// I/O: run `strategy-test-run begin`, returning the created run dir and the checkout it was
// created in.
export function beginStrategyTestRun({ runDir, featureKey, env = process.env }) {
  // CODE root, deliberately worktree-local — NOT a data root. It locates this checkout's
  // CLI, and it is passed as --repo-root, which sessionRunner.mjs treats as the GIT CHECKOUT
  // to write and `git add` knowledge articles into (stageFile({ cwd: repoRoot })). Resolving
  // it to the main worktree would make a worktree's knowledge_save stage stage files onto
  // whatever branch the main checkout happens to have out.
  const repoRoot = resolveRepoRoot()
  const cli = join(repoRoot, 'bin', 'strategy-test-run')
  const args = buildBeginArgs({ runDir, featureKey, repoRoot, env })
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: BEGIN_TIMEOUT_MS })
  return { runDir: interpretBeginResult(result, { cli, args }), repoRoot }
}
