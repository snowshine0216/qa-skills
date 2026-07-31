// PURE: resolve the two backtest switches, and stamp them ONCE per run.
//
// Mirrors exhaustiveDraftEnv.mjs's shape, and for the same reason: mode must
// not be decided by re-reading live env at every mode-sensitive site. It is
// stamped into `task.backtest` the first time phase 1 asks, and every other
// site reads the sticky stamp. A `--resume` after the operator's shell lost
// `FQPO_AS_OF` would otherwise silently finish a backtest as a normal run —
// with the cutoff already applied to phase 1's key set, so the artifacts and
// the mode would disagree and nothing would say so.
//
// NEITHER switch is on by default, and that is load-bearing. A normal run must
// keep seeing defects: they are legitimate evidence about a live feature. This
// is a backtest mode, not a policy change.
import { parseAsOf } from './backtestCutoff.mjs'

const trimmed = (value) => String(value ?? '').trim()

/**
 * Pure: the switches as the operator's environment states them.
 *
 * A malformed `--as-of` reports `error` while STAYING enabled. Degrading a
 * typo'd cutoff to "no cutoff" would run a normal run under a backtest command
 * line and bake post-release knowledge into a baseline nobody re-checks.
 */
export function resolveBacktestSwitches(env = process.env) {
  const asOfRaw = trimmed(env?.FQPO_AS_OF)
  const excludeDefects = trimmed(env?.FQPO_EXCLUDE_DEFECTS) === '1'
  const parsed = parseAsOf(asOfRaw)
  return {
    asOf: parsed.ok ? parsed.iso : (asOfRaw === '' ? null : asOfRaw),
    excludeDefects,
    enabled: asOfRaw !== '' || excludeDefects,
    error: parsed.reason,
  }
}

const stampOf = (backtest) => ({
  as_of: backtest?.as_of ?? null,
  exclude_defects: Boolean(backtest?.exclude_defects),
})

const hasStamp = (task) => task?.backtest !== undefined && task?.backtest !== null

/**
 * Pure: the value to persist into `task.backtest` on THIS call. An existing
 * stamp wins unconditionally — the mode is sticky for the life of the run.
 * An OFF run is stamped explicitly too, so a later resume cannot turn the mode
 * on halfway through a run whose phase-1 evidence was gathered without it.
 */
export function nextBacktestStamp(task, env = process.env) {
  if (hasStamp(task)) return stampOf(task.backtest)
  const { asOf, excludeDefects } = resolveBacktestSwitches(env)
  return { as_of: asOf, exclude_defects: excludeDefects }
}

/** Pure: the active mode, read off the STAMP and never off the environment. */
export function resolveBacktestMode(task) {
  const stamp = stampOf(task?.backtest)
  return {
    asOf: stamp.as_of,
    excludeDefects: stamp.exclude_defects,
    enabled: Boolean(stamp.as_of) || stamp.exclude_defects,
  }
}

/** Pure: is this run a backtest at all. */
export const isBacktestRun = (task) => resolveBacktestMode(task).enabled

/**
 * Pure: true when an EXISTING stamp disagrees with the current environment —
 * the resume-time loud-warning trigger. No prior stamp means there is nothing
 * yet to contradict.
 */
export function backtestStampContradictsEnv(task, env = process.env) {
  if (!hasStamp(task)) return false
  const stamp = stampOf(task.backtest)
  const live = resolveBacktestSwitches(env)
  return stamp.as_of !== live.asOf || stamp.exclude_defects !== live.excludeDefects
}
