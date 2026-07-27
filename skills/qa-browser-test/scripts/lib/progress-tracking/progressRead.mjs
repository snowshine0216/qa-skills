import { readProgress } from './progressRepository.mjs'

// I/O: the full progress repository read (format/shards included, via
// progress-tracking/progressRepository.mjs) — null when no progress artifact
// exists yet for this run. Never hardcodes the legacy filename here; the
// repository owns that. Propagates PROGRESS_LAYOUT_AMBIGUOUS (a genuine
// fail-closed condition) rather than swallowing it alongside the missing
// case. Task 15: surfaces `.format`/`.shards` too — not just `.assembledText`
// — so the v2 gate's typed-routing step (runCoverageGate/
// routeShardedGateViolation) does not need a second, redundant read to learn
// whether progress is canonical/sharded.
export async function readProgressOrNull(runDir) {
  try {
    return await readProgress(runDir)
  } catch (err) {
    if (err.code === 'PROGRESS_MISSING') return null
    throw err
  }
}

// I/O: the progress artifact's assembled text alone — null when no progress
// artifact exists yet. Thin wrapper over readProgressOrNull for the many
// callers that only ever need the text.
//
// Exported (Task 6, checklist 3, A5/A8): prepBatch.mjs reuses this exact read — never a
// re-derived readProgress+PROGRESS_MISSING dance — so it sees the identical hasProgress
// signal runExecution does.
export async function readProgressTextOrNull(runDir) {
  return (await readProgressOrNull(runDir))?.assembledText ?? null
}

// I/O: the on-disk path test_progress.md lives at (or would be created at) for
// `runDir`, resolved via the progress repository instead of a hardcoded literal —
// used only where a caller must hand a concrete path to a legacy I/O helper
// (progress-tracking/progressTracker.mjs) that reads/writes it directly, or as
// a monolith-presence guard (undefined for canonical sharded runs, whose
// sourcePaths carry canonicalDir instead). PROGRESS_MISSING still carries the
// prospective legacy path the repository would resolve to, so this never needs
// to guess.
export async function resolveProgressPath(runDir) {
  try {
    return (await readProgress(runDir)).sourcePaths.legacyPath
  } catch (err) {
    if (err.code === 'PROGRESS_MISSING') return err.legacyPath
    throw err
  }
}
