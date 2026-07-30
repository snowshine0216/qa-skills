// Run-tree layout — PURE. Path algebra only; no I/O, no cwd, no env.
//
//   <main-root>/output/<skill>/<feature>/runs/<run-id>/
//   <main-root>/output/<skill>/<feature>/latest      <- pointer file
//
// `latest` deliberately sits BESIDE runs/ rather than inside it, so directory
// enumeration of runs/ never has to special-case it.
import { isAbsolute, join } from 'node:path'

const SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

// The message names the CALLER'S MISTAKE, not just the bad value. `"."` on its
// own is what a relative run directory decomposes to, and reading only that told
// an operator who typed `--run-dir output/...` nothing about which input to
// change — the derived root is three frames from the path that produced it. The
// two functions that decompose a run directory now resolve first
// (reportIo.collectRunInputs, stampProvenance.pointLatestAtRun), so this guard
// should be unreachable from that route; it stays for callers that build a root
// some other way, and it says what to do about it.
function assertAbsolute(mainRoot) {
  if (!isAbsolute(String(mainRoot ?? ''))) {
    throw new Error(
      `INVALID_LAYOUT_ROOT: main root must be absolute, got ${JSON.stringify(mainRoot)}. `
      + 'A relative run directory decomposes to "." — resolve the path before deriving a root from it.',
    )
  }
}

// A path segment reaching this module comes from a Jira key, a skill name or a
// minted run id — all of which match SEGMENT_RE. Anything else is rejected
// rather than sanitized, so a traversal attempt surfaces instead of silently
// resolving somewhere adjacent.
function assertSegment(value, label) {
  if (!SEGMENT_RE.test(String(value ?? ''))) {
    throw new Error(`INVALID_LAYOUT_SEGMENT: ${label} segment is not a safe directory name: ${JSON.stringify(value)}`)
  }
  return value
}

/**
 * Pure: is this a safe path segment by the same rule assertSegment enforces?
 *
 * Exported so a CLI can reject `--skill ../../etc` up front, as a usage error
 * with the usage text, instead of letting it walk a nonexistent path and report
 * an empty index — or die on a raw stack trace from three frames down.
 */
export function isSafeSegment(value) {
  return SEGMENT_RE.test(String(value ?? ''))
}

export function outputRootFor(mainRoot, skill) {
  assertAbsolute(mainRoot)
  return join(mainRoot, 'output', assertSegment(skill, 'skill'))
}

export function featureRootFor(mainRoot, skill, feature) {
  return join(outputRootFor(mainRoot, skill), assertSegment(feature, 'feature'))
}

export function runsRootFor(mainRoot, skill, feature) {
  return join(featureRootFor(mainRoot, skill, feature), 'runs')
}

export function runDirFor(mainRoot, skill, feature, runId) {
  return join(runsRootFor(mainRoot, skill, feature), assertSegment(runId, 'run id'))
}

export function latestPointerFor(mainRoot, skill, feature) {
  return join(featureRootFor(mainRoot, skill, feature), 'latest')
}

// The DURABLE tier, and the reason it is a sibling of output/ rather than a file
// inside it: <main-root>/runs/<skill>/<feature>/<run-id>.json has to survive
// `output/` being cleaned up and a worktree being deleted, which is exactly what
// stranded three runs before S0. Resolved against the MAIN root, never a
// worktree root, for the same reason.
export function durableRunsRootFor(mainRoot) {
  assertAbsolute(mainRoot)
  return join(mainRoot, 'runs')
}

export function durableFeatureRootFor(mainRoot, skill, feature) {
  return join(durableRunsRootFor(mainRoot), assertSegment(skill, 'skill'), assertSegment(feature, 'feature'))
}

export function durableRecordFor(mainRoot, skill, feature, runId) {
  return join(durableFeatureRootFor(mainRoot, skill, feature), `${assertSegment(runId, 'run id')}.json`)
}
