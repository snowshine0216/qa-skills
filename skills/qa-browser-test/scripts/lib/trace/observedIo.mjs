// Files the run OBSERVED itself writing — the third io shape, beside the declared
// inputs and declared outputs of stageDeclaredIo.mjs.
//
// WHY IT EXISTS. BCIN-8194's trace named 5 distinct paths across 107 io records,
// and 440 of the 458 files in its run directory rendered `undeclared` on the
// dashboard: the run produced them, nothing recorded that it had, and the
// completeness gate could promise nothing about almost any of it.
//
// WHY NOT JUST DECLARE THEM. stageDeclaredIo.mjs's header states the rule this
// module obeys: A GUESSED PATH IS STRICTLY WORSE THAN NO DECLARATION. A declared
// output that is absent is a violation, so a path no branch was ever going to
// write becomes a permanent false one — and a reader who learns to ignore one
// false violation has learned to ignore the check. Most of what this pipeline
// writes has no knowable path before it runs: shard ids, unit ids,
// content-addressed staging names.
//
// SO THESE SITE-LOCAL ROWS ARE `declared: false`: the call site observed them
// but did not promise their names ahead of time. The stage-wide artifact capture
// boundary now separately declares every file actually created or changed
// between the first open and terminal close, including dynamic screenshots.
// That later row is evidence-backed rather than guessed and lets the dashboard
// classify the complete final inventory without turning absent optional paths
// into false completeness failures.
//
// For these site-local rows, `declared: false` remains the whole design.
// completenessChecks.mjs's traceEvidence promotes a row to a gate promise only on
// `declared === true`, so an observed row can never produce a
// `missing_declared_artifact`. It says "the run wrote this, here is its size and
// hash" — a fact — rather than "a stage promised this", which would be an
// invention. Coverage goes up; the gate's claims stay exactly as strong as they
// were.
//
// Callers are the sites that have JUST written the file, so no path here is
// guessed either. The measurement itself is stageIoRecords' inspectPath — one
// inspector, so `bytes: 0` cannot come to mean different things in two places.
// Never throws: the negative contract in stageTrace.mjs's header covers this too.
//
// SCREENSHOTS ARE DELIBERATELY NOT RECORDED HERE, and this is where that
// decision lives because this is the file the next person will open to reverse
// it. They are the bulk of what still renders `undeclared`, so the question
// recurs; the arithmetic is written down so it does not have to be re-derived
// from a guess. MEASURED on BCIN-8194's 20260728T100433Z-e4466533, the only real
// run there is:
//
//   257 .png files of 458 total in the run directory
//   screenshot paths run 163-232 chars (scenarios/<unit-id>/screenshots/<name>)
//   one artifact-ledger entry for one of them, pretty-printed as the durable
//     record is written: ~521 bytes (path + 64-char sha256 + touched_by row)
//   the run's durable record TODAY:      103,476 bytes
//   screenshots would add:              +133,980 bytes
//   after:                               237,456 bytes — 2.29x, ~232 KB
//
// An earlier estimate of "~300 rows at ~200 bytes, roughly double" costed the
// trace row's payload against a short path and was low by 2.6x per row. The real
// figure is worse than the one the exclusion was originally argued on, and the
// record is ALREADY at 103 KB rather than under the ~100 KB it is meant to hold
// for the life of the feature.
//
// THOSE NUMBERS ARE NO LONGER HAND-MEASURED. indexIo.mjs reads the record's byte
// size on every index build and the L1 timeline shows it per run, so the next
// person to reopen this decision reads a measurement instead of re-deriving one.
// It is REPORTED, not gated, precisely because of the 103,476 above: a ratchet
// would fail on day one. The per-run shape is what makes it useful — BCIN-8194's
// four qa-plan-orchestrator records run 20,445 -> 21,393 -> 67,691 -> 73,086
// bytes, so the budget's real risk is growth per run, which a feature total would
// have hidden.
//
// SIZE IS NOT THE STRONGEST REASON THOUGH. The durable record exists to outlive
// `output/` being cleaned and a worktree being deleted — but a screenshot's row
// is only useful while the screenshot itself exists, and it does not survive
// either event. Keeping them would file 134 KB of hashes of files that are gone,
// permanently and unfalsifiably, in the one tier that can never be regenerated.
// While `output/` is intact the dashboard's own disk walk already lists every one
// of them with its size and mtime (viewModel.mjs's `scannedRow`); the row would
// add a stage attribution and a hash, and nothing else.
//
// THE NARROW VARIANT IS THE INTERESTING ONE, AND IT IS NOW DONE — see
// recordUnitObservedOutputs at the bottom of this file. Of those 257, only the ones
// the run's own results CITE as evidence are recorded: `errors[].screenshot`,
// `verification[].screenshots`, `check_results[].screenshots`. Those are what
// `## Verification Detail` points a reader at, so a hash and a presence check on
// them is load-bearing in a way the other 249 are not — a cited screenshot that is
// missing or was overwritten makes the report's evidence unverifiable, and nothing
// noticed. MEASURED on the same run by driving traceUnitCommit against a temp copy
// of the three units that carry citations: 13 citations over 10 distinct paths, at
// the same 531 bytes per pretty-printed entry the bulk costs.
//
//   all 10 cited paths, if every one resolved:   5,673 bytes — 5.5% of the record
//   the 5 that resolve TODAY (5 are still bare): 2,655 bytes — 2.6%
//   the 257-screenshot variant, for comparison: 133,980 bytes — 2.29x the record
//
// An earlier estimate put the narrow variant at "~4 KB, 3%". The measured figure is
// somewhat higher and the conclusion is unchanged: it is a rounding error beside the
// bulk, which is the only comparison that decides anything here.
//
// ITS PREREQUISITE LANDED FIRST, and it had to. The cited paths were NOT uniform —
// some run-relative (`scenarios/<id>/screenshots/x.png`), some bare filenames
// (`002-small-viewport-1024x768.png`), because the executor contract stated two
// shapes and left `check_results[].screenshots` with no example at all. Resolving a
// bare name against a scenario's screenshot directory is precisely the guess
// stageDeclaredIo.mjs's header forbids, and here it fails QUIETLY rather than
// loudly: a `declared: false` row can never raise a violation, so a wrong
// resolution lands as `present: false` and reads as evidence LOSS that never
// happened. scenarioOutputContract.mjs now states one shape, verified against a
// real executor; citedScreenshots.mjs still refuses a bare name, because every run
// already on disk predates that fix and the trace is append-only.
import { join } from 'node:path'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { buildIoRecord } from '../../../../../lib/run-trace/events.mjs'
import { unitMetaPath, unitResultPath, unitUsagePath } from '../unit-commit/unitContainer.mjs'
import { citedScreenshotPaths } from './citedScreenshots.mjs'
import { inspectPath } from './stageIoRecords.mjs'

/**
 * Record every path in `paths` as an observed output of `stage`. Never throws.
 *
 * `attempt` is the STAGE attempt the caller already resolved — never counted here,
 * or these rows would not join the stage rows they belong to.
 *
 * A null or empty path is skipped rather than recorded: a row for `""` would put a
 * nameless artifact in the ledger, and one nameless row looks exactly like a
 * hundred of them merged.
 */
export async function recordObservedOutputs(runDir, { stage, attempt, paths } = {}) {
  if (!runDir || !stage) return
  try {
    for (const path of Array.isArray(paths) ? paths : []) {
      if (typeof path !== 'string' || path.length === 0) continue
      const { present, bytes, sha256 } = inspectPath(path)
      await appendTrace(runDir, buildIoRecord({
        stage,
        attempt,
        timestamp: nowIso(),
        direction: 'out',
        path,
        declared: false,
        present,
        bytes,
        sha256,
      }))
    }
  } catch (error) {
    console.log(`WARN [run-trace] ${runDir}: observed io not recorded (${error.message})`)
  }
}

/**
 * Record everything a just-committed unit container observably wrote: its three files,
 * plus the screenshots its result.json CITES. Never throws.
 *
 * This lives HERE rather than in unitTrace.mjs for two reasons. The screenshot
 * exclusion is argued in this file's header, so the one narrow exception to it belongs
 * beside the argument it qualifies — a reader who comes to reverse the decision finds
 * both. And unitTrace.mjs was at 186 of its 200-line ratchet, which permits no growth
 * in an already-sized module and has no accept path.
 *
 * THE CITED PATHS ARE JOINED ONTO runDir, never onto the container. They are
 * run-relative by contract (scenarioOutputContract.mjs), and an attempt directory's
 * screenshots sit at a different depth than the canonical container's — so joining onto
 * the container would silently mis-resolve exactly the parallel-lane case.
 *
 * AN UNRESOLVABLE CITATION IS SAID OUT LOUD, not dropped. A pre-contract run's bare
 * filenames are a fact about the executor that wrote them, and silence would make them
 * indistinguishable from a result that cited nothing — opposite findings with opposite
 * next actions. It is a log line rather than a violation because nothing recorded here
 * is a promise; see this module's `declared: false` argument above.
 */
export async function recordUnitObservedOutputs(runDir, { stage, attempt, unitId, dir, result } = {}) {
  const { runRelative, unresolvable } = citedScreenshotPaths(result)
  if (unresolvable.length > 0) {
    console.log(`WARN [run-trace] ${unitId}: ${unresolvable.length} cited screenshot(s) name no location, so no `
      + `observed-io row was recorded for them (${unresolvable.join(', ')})`)
  }
  await recordObservedOutputs(runDir, {
    stage,
    attempt,
    paths: [
      unitMetaPath(dir), unitUsagePath(dir), unitResultPath(dir),
      ...runRelative.map((path) => join(runDir, path)),
    ],
  })
}
