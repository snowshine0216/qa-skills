// Static boundary scan (Task 5, Increment 1 of run-dir-sharding): every production
// .mjs file under skills/qa-browser-test/scripts/lib/, plus scripts/run.sh, is scanned
// for literal legacy-artifact-name references — `test_progress.md`,
// `objects_to_create.json`, root `review_result.md` — used as an actual path directive
// (a direct `join()` argument, a template interpolation immediately after a path
// separator, a bare quoted/backtick literal, or the value of a JSON manifest field).
// A match classified as a path directive must live in the allowlist below
// (compared verbatim against the plan); every other match is a violation.
//
// Purely descriptive mentions — a `//`/`/** */` comment, or a human-readable label like
// "## Test Plan (test_progress.md)" that merely names the artifact without directing a
// caller to read/write it — are not path directives and are never flagged, in any file.
// See plan-shared-context.md Global Constraints: "Legacy monoliths remain readable. Any
// workflow that would mutate a legacy artifact must require explicit migration."
//
// The allowlisted migrator files (Tasks 9/18) do not exist yet in Increment 1 — the
// directory walk below simply never encounters them, so their absence is tolerated
// without any special-casing.

import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const LIB_ROOT = resolve(HERE, '..', '..', 'lib')
const RUN_SH_PATH = resolve(HERE, '..', '..', 'run.sh')

const LEGACY_NAMES = ['test_progress.md', 'objects_to_create.json', 'review_result.md']

// Exact sets from the plan (.superpowers/sdd/task-5-brief.md Step 1), plus
// progress-tracking/progressStore.mjs (Task 12): the canonical progress
// store/checkout repository owns the activation flip — it must DETECT a legacy
// test_progress.md to refuse mutating it (PROGRESS_MIGRATION_REQUIRED /
// PROGRESS_V1_MONOLITH), which requires the literal legacy filename. It is
// repository code in exactly the sense this allowlist sanctions.
// progress-tracking/progressRepository.mjs additionally (Task 13) exports
// `legacyPlannerOutputFile(outputDir)` — the sole computation of the v1
// planner's output path, now the ONLY place in production code besides this
// repository module itself that constructs it.
// review/shardedReviewStage.mjs (Task 14) is the analogous repository module for
// review-result artifacts — it exports `legacyReviewResultFile(runDir)` (the v1
// root review_result.md path) AND `reviewResultSummaryFile(runDir)` (v2's derived
// reviews/test-plan/review_result.md), and is the ONLY place either literal is
// constructed; the other review/ modules call those helpers instead of embedding
// either filename, which is what let TRANSITIONAL_REVIEW_ALLOWLIST be removed entirely
// (see the removal note below) rather than merely narrowed.
const ALLOWLIST = new Set([
  'progress-tracking/progressRepository.mjs',
  'progress-tracking/progressStore.mjs',
  'object-provisioning/objectsRepository.mjs',
  'run-artifacts/migrateRunArtifacts.mjs',
  'run-artifacts/migrateObjectsArtifact.mjs',
  'run-artifacts/migrateProgressArtifact.mjs',
  'review/shardedReviewStage.mjs',
])

// Task 13 (run-dir-sharding, Increment 3) removed the LAST TRANSITIONAL_OUTPUT_ALLOWLIST
// entry (test-plan/testPlanBuilder.mjs — Task 8 already removed depClassifierBuilder.mjs's
// the same way, staging to classifier-output.json instead). testPlanBuilder.mjs's v1
// functions (buildTestPlanPrompt/buildRewritePrompt/buildTestPlanManifest — unchanged,
// still exactly what test-plan/testPlanStage.mjs's v1 branch dispatches, per
// plan-shared-context.md's "V1
// progress remains monolithic") no longer embed the literal `test_progress.md` themselves;
// they call progressRepository.mjs's exported `legacyPlannerOutputFile(outputDir)`, so the
// literal now lives ONLY inside the ALLOWLIST-ed repository module below (byte-identical
// output — see testPlanBuilder.test.mjs / coverageContractE2E.test.mjs, unchanged and
// still green). The coverage-contract v2 dispatch separately never needed an entry at all
// — test-plan/testPlanStage.mjs's v2 branch is a narrow call to runProgressPlanningStage
// (pipeline/progressPlanningStage.mjs), which builds its wave manifest entirely from
// shardContext.mjs's pure prompt renderer and progressStore.mjs's staging checkout paths
// (`.staging/test_progress/<shardId>.md`, never the legacy root literal) — proven directly
// by the "v2 dispatch never needs an allowlist entry" test below.
//
// The TRANSITIONAL_OUTPUT_ALLOWLIST/TRANSITIONAL_OUTPUT_TARGET mechanism itself is
// deliberately removed now that it is empty, rather than left as dead scaffolding —
// re-add it (mirroring this same shape) if a future transitional output path needs it.
//
// Task 14 (run-dir-sharding, Increment 3) removes TRANSITIONAL_REVIEW_ALLOWLIST the
// same way: Increment 1 permitted runStage.mjs's v1 branch to touch the root
// review_result.md literal directly (a scoped, load-bearing exception, never
// intended to be permanent — see that increment's own comment, since removed).
// Task 14 relocated every root review_result.md read/write in runStage.mjs behind
// review/shardedReviewStage.mjs's exported `legacyReviewResultFile(runDir)`
// (mirroring legacyPlannerOutputFile above), so that code no longer embeds the
// literal itself at all. The TRANSITIONAL_REVIEW_ALLOWLIST mechanism is therefore
// removed entirely now that it is empty, rather than left as dead scaffolding —
// re-add it (mirroring this same shape) if a future transitional review path needs
// it. The property that replaced it is pinned by the review/-tree case below.

// Pure: recursively list every .mjs file under `dir`, path-relative to `dir` with '/'
// separators (stable across platforms — this repo's dev machines are POSIX, but the
// relative path is also used as a plain Set/object key, so normalize regardless).
function listMjsFilesRelative(dir, base = dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...listMjsFilesRelative(full, base))
    else if (entry.isFile() && entry.name.endsWith('.mjs')) out.push(full.slice(base.length + 1).split('\\').join('/'))
  }
  return out
}

// Pure: true when `index` in `text` falls inside a `//` or `/** ... */`-style comment
// line — i.e. the text from the start of that physical line up to `index`, trimmed,
// begins with a comment marker. Comments never construct a path, send a prompt
// instruction, or populate a manifest field, so they are inert for this scan.
function isLineComment(text, index) {
  const lineStart = text.lastIndexOf('\n', index) + 1
  const trimmed = text.slice(lineStart, index).trimStart()
  return trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/**')
}

// Pure: does the literal occurrence of `name` at `index` look like an actual path
// directive — a `join()` argument, `${dir}/NAME` template interpolation, or a bare
// quoted/backtick literal — as opposed to descriptive prose or a heading label?
// A backtick delimiter inside a JS template literal is written escaped (`` \` ``); an
// escaped closing backtick counts the same as a bare one for adjacency purposes.
function isPathDirective(text, index, name) {
  if (isLineComment(text, index)) return false
  const before = text[index - 1]
  if (before === '/') return true
  const afterRaw = text[index + name.length]
  const after = (afterRaw === '\\' && text[index + name.length + 1] === '`') ? '`' : afterRaw
  const QUOTE_CHARS = new Set(["'", '"', '`'])
  return QUOTE_CHARS.has(before) && before === after
}

// Pure: every literal occurrence of `name` in `text`, each tagged with its 1-based
// line number and whether it reads as a path directive.
function findMatches(text, name) {
  const matches = []
  let idx = text.indexOf(name)
  while (idx !== -1) {
    const line = text.slice(0, idx).split('\n').length
    matches.push({ line, name, pathDirective: isPathDirective(text, idx, name) })
    idx = text.indexOf(name, idx + name.length)
  }
  return matches
}

// Pure: classify one path-directive match for `relPath` against the allowlist.
function classify(relPath) {
  return ALLOWLIST.has(relPath) ? 'allowed' : 'violation'
}

// Pure: every unclassified (violation) path-directive finding in one file's text.
function scanFileText(relPath, text) {
  const findings = []
  for (const name of LEGACY_NAMES) {
    for (const match of findMatches(text, name)) {
      if (!match.pathDirective) continue
      if (classify(relPath) === 'violation') findings.push({ file: relPath, line: match.line, name })
    }
  }
  return findings
}

// I/O: scan every production .mjs file under LIB_ROOT plus run.sh, returning every
// unclassified path-directive finding, most-file-first for a stable, readable report.
function scanProductionFiles() {
  const findings = []
  for (const rel of listMjsFilesRelative(LIB_ROOT)) {
    findings.push(...scanFileText(rel, readFileSync(join(LIB_ROOT, rel), 'utf8')))
  }
  findings.push(...scanFileText('run.sh', readFileSync(RUN_SH_PATH, 'utf8')))
  return findings
}

function formatReport(findings) {
  return findings
    .map((f) => `  ${f.file}:${f.line} — literal "${f.name}" is not in any allowlist for this file`)
    .join('\n')
}

describe('repository boundary — legacy artifact paths', () => {
  it('has no unallowlisted literal test_progress.md / objects_to_create.json / root review_result.md path directive in production code', () => {
    const findings = scanProductionFiles()
    expect(findings, `${findings.length} unallowlisted legacy-path reference(s):\n${formatReport(findings)}`).toEqual([])
  })

  // Task 13: the whole point of replacing the v2 test_plan dispatch with
  // runProgressPlanningStage + buildShardContext was that the final planner
  // manifest contains ONLY staging checkout paths, never the legacy root
  // output target — proven directly here (independent of the allowlists
  // above) by scanning both new modules for the legacy literal at all. Since
  // neither file appears in ANY allowlist above, an empty `findings` here is
  // only possible if the scan found no path-directive occurrence whatsoever —
  // no allowlist entry is or ever should be needed for them.
  it('the new v2 planning modules (progressPlanningStage.mjs, shardContext.mjs) never construct the legacy test_progress.md literal', () => {
    const files = [
      'pipeline/progressPlanningStage.mjs',
      'test-plan/shardContext.mjs',
    ]
    const findings = files.flatMap((rel) => scanFileText(rel, readFileSync(join(LIB_ROOT, rel), 'utf8')))
    expect(findings, `${findings.length} unexpected legacy-path reference(s):\n${formatReport(findings)}`).toEqual([])
  })

  // Task 13: testPlanBuilder.mjs's v1 functions now source the legacy output
  // path from progressRepository.mjs's exported legacyPlannerOutputFile
  // instead of embedding the literal themselves — this is the property that
  // let TRANSITIONAL_OUTPUT_ALLOWLIST's last entry be removed rather than
  // merely narrowed. Proven directly (independent of the main scan, which
  // would already fail if this regressed): zero path-directive occurrences of
  // any legacy name in testPlanBuilder.mjs's own source.
  it('testPlanBuilder.mjs no longer contains any quoted legacy-artifact path directive of its own', () => {
    const findings = scanFileText('test-plan/testPlanBuilder.mjs', readFileSync(join(LIB_ROOT, 'test-plan/testPlanBuilder.mjs'), 'utf8'))
    expect(findings, `${findings.length} unexpected legacy-path reference(s):\n${formatReport(findings)}`).toEqual([])
  })

  // Task 14: the whole point of relocating the root review_result.md read/write
  // behind shardedReviewStage.mjs's legacyReviewResultFile / reviewResultSummaryFile
  // was to remove TRANSITIONAL_REVIEW_ALLOWLIST entirely rather than merely narrow it.
  // Increment 1 scanned runStage.mjs, which then held the v1 review branch. The
  // 2026-07-27 decomposition moved that branch into review/reviewStage.mjs and left
  // runStage.mjs as header + imports + main guard, which made the old single-file
  // scan VACUOUS — it passed because nothing remained to scan, not because the
  // relocation held. It is repointed here at the whole review/ tree minus
  // shardedReviewStage.mjs, the module that legitimately owns both literals, so that
  // a review module cannot reintroduce a legacy path directive merely by being new.
  //
  // Deliberately NOT routed through scanFileText: that consults ALLOWLIST, so
  // allowlisting a scanned file would silence this pin along with the main scan,
  // leaving the boundary with no independent guard. findMatches is used directly (as
  // the shardedReviewStage.mjs case below already does), which makes "independent of
  // ALLOWLIST" a property of the code rather than a claim in a comment. The explicit
  // membership assertion is the anti-vacuity guard: if a successor is renamed or
  // moved out of review/, this case fails loudly instead of quietly measuring an
  // empty set the way its predecessor did.
  //
  // The successor list is plural because runReview was itself decomposed after #441
  // wrote this case: reviewStage.mjs kept the ORDER, and the two modules that
  // actually resolve a review-result path — reviewResume.mjs (reads the reviewer's
  // output on re-entry) and reviewSpawnDispatch.mjs (targets it on dispatch) — are
  // where the v1 branch's legacy-artifact exposure now lives. Naming only the
  // original would let a later move of either one out of review/ pass unnoticed.
  it('no review/ module except the allowlist-owning shardedReviewStage.mjs contains a quoted legacy-artifact path directive of its own', () => {
    const REVIEW_DIR = join(LIB_ROOT, 'review')
    const files = listMjsFilesRelative(REVIEW_DIR).filter((rel) => rel !== 'shardedReviewStage.mjs')
    for (const successor of ['reviewStage.mjs', 'reviewResume.mjs', 'reviewSpawnDispatch.mjs']) {
      expect(files, `review/${successor} carries part of the relocated v1 review branch this case exists to pin`).toContain(successor)
    }
    const findings = files.flatMap((rel) => {
      const text = readFileSync(join(REVIEW_DIR, rel), 'utf8')
      return LEGACY_NAMES.flatMap((name) => findMatches(text, name)
        .filter((m) => m.pathDirective)
        .map((m) => ({ file: `review/${rel}`, line: m.line, name })))
    })
    expect(findings, `${findings.length} unexpected legacy-path reference(s):\n${formatReport(findings)}`).toEqual([])
  })

  // Task 14: shardedReviewStage.mjs's own v2 dispatch (staged review results, the
  // derived reviews/test-plan/review_result.md summary) never constructs a ROOT
  // review_result.md, and never touches test_progress.md / objects_to_create.json
  // at all — only its two exported path helpers legitimately embed the legacy
  // `review_result.md` literal, which the main scan above already allows via
  // ALLOWLIST.
  it('shardedReviewStage.mjs never constructs the legacy test_progress.md / objects_to_create.json literals', () => {
    const text = readFileSync(join(LIB_ROOT, 'review/shardedReviewStage.mjs'), 'utf8')
    const findings = ['test_progress.md', 'objects_to_create.json']
      .flatMap((name) => findMatches(text, name).filter((m) => m.pathDirective))
    expect(findings, `${findings.length} unexpected legacy-path reference(s) in shardedReviewStage.mjs`).toEqual([])
  })
})
