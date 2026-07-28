# qa-browser-test runStage.mjs decomposition — progress

## Slice 0 — put qa-browser-test under the ratchet, and prove the gate bites

Slice 0 is structural-movement-only: no production code under
`skills/qa-browser-test/` changes. It extends the existing
`test-support/qpo-ratchet/` measurement core (already generalized across
Tasks 1–4 with a scope descriptor) to cover qa-browser-test, seeds its
baseline from the real tree, and makes the measurement enforcing via a
vitest gate — then proves, by deliberately breaking it and watching it
break, that the gate actually catches a regression.

### Seeded baseline counts (`test-support/qbt-ratchet/baseline.json`)

Measured across 153 production files under
`skills/qa-browser-test/scripts` (scope `QBT_SCOPE`, entrypoint
`skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`):

| metric | count |
|---|---|
| oversized modules | 46 |
| oversized functions | 49 |
| cycles | 3 |
| reverse dependencies | 2 |
| unresolvable dynamic imports | 0 |
| facade-routed imports | 8 |

52 total violation paths are recorded in
`test-support/qbt-ratchet/assignments.json`: `runStage.mjs` is assigned to
`slice-8`; the remaining 51 are assigned to `deferred`. With this baseline
and this assignment set, `npm run ratchet:qbt` exits 0:
`OK — no ratchet regressions, all violations assigned.`

### The bite proof

**Step 3 — mutate.** Grew a currently-compliant qa-browser-test module
(191 lines, absent from both `baseline.json` and `assignments.json`) past
the 200-line threshold with the exact command from the task brief:

```bash
node -e "
const fs=require('fs');
const p='skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs';
fs.appendFileSync(p, '\n'+Array.from({length:400},(_,i)=>'// ratchet bite probe '+i).join('\n')+'\n');
console.log('grew', p, 'to', fs.readFileSync(p,'utf8').split('\n').length, 'lines');
"
```

Output: `grew skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs to 593 lines`.

**Step 4 — observe red.**

`npx vitest run test-support/tests/qbtRatchetGate.test.mjs` — 3 of 4 tests
failed (the fourth, `validateAssignments`'s companion `staleBaselineEntries`
check, is not shown here; the three below are). Verbatim failure output:

```
 FAIL  test-support/tests/qbtRatchetGate.test.mjs > the committed qa-browser-test baseline is enforcing against the real tree > compareToBaseline reports ok:true, naming any regression concretely on failure
AssertionError: Ratchet regressions found:
{
  "newOversizedModules": [
    {
      "path": "skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs",
      "lines": 592
    }
  ],
  "grownModules": [],
  "newOversizedFunctions": [],
  "grownFunctions": [],
  "newCycles": [],
  "newReverseDeps": []
}: expected false to be true // Object.is equality

 FAIL  test-support/tests/qbtRatchetGate.test.mjs > the committed qa-browser-test baseline is enforcing against the real tree > validateAssignments passes against the committed assignments.json
AssertionError: assignments.json is out of sync:
{
  "ok": false,
  "unassigned": [
    "skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs"
  ],
  "unknownBatch": [],
  "assignedButNotAViolation": []
}: expected { ok: false, …(3) } to deeply equal ObjectContaining{…}

 FAIL  test-support/tests/qbtRatchetGate.test.mjs > the committed qa-browser-test baseline is enforcing against the real tree > exits 0 as a real subprocess against the committed tree
AssertionError: stdout:

stderr:
RATCHET REGRESSIONS:
NEW oversized module: skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs (592 lines, limit 200)
UNASSIGNED violation (edit assignments.json): skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs
: expected 1 to be +0 // Object.is equality

 Test Files  1 failed (1)
      Tests  3 failed | 1 passed (4)
```

`npm run ratchet:qbt` — exit 1, verbatim output:

```
> qa-skills@0.15.7.0 ratchet:qbt
> node test-support/qpo-ratchet/cli.mjs --scope qbt

RATCHET REGRESSIONS:
NEW oversized module: skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs (592 lines, limit 200)
UNASSIGNED violation (edit assignments.json): skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs
```

Both the vitest gate and the CLI named the correct file and the correct
violation kind (`NEW oversized module` / `newOversizedModules`, plus the
cascading `UNASSIGNED violation` because a brand-new violation path has no
entry in `assignments.json`). The line count the ratchet measured (592) is
one less than the mutation script's own `split('\n').length` count (593)
because the appended block ends with a trailing newline, which
`split('\n')` counts as one extra empty element; the ratchet's own line
counter does not. Either way the file crossed the 200-line threshold by a
wide margin, and both tools agreed on which file did it. The gate bites.

**Step 5 — revert and re-confirm green.**

```bash
git checkout -- skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs
```

`wc -l` on the reverted file: 191 lines (back to the pre-mutation state).

`npx vitest run test-support/tests/qbtRatchetGate.test.mjs`:

```
 Test Files  1 passed (1)
      Tests  4 passed (4)
```

`npm run ratchet:qbt`:

```
> qa-skills@0.15.7.0 ratchet:qbt
> node test-support/qpo-ratchet/cli.mjs --scope qbt

OK — no ratchet regressions, all violations assigned.
```

Exit code confirmed 0. `git status --porcelain` after the revert showed
only the new, intentionally-added `test-support/tests/qbtRatchetGate.test.mjs`
— no residue from the probe.

### Full-suite result (Step 7)

`npx vitest run skills/qa-browser-test lib test-support` — passed with
only the two known, pre-existing, out-of-scope failures in
`lib/tests/qaSkillDocumentationDiagrams.test.mjs` (root-caused to a
separate workstream). No other failures. See the task-5 report for the
exact tallies observed on this run.

### What's next

Slices 1–8 do the actual `runStage.mjs` decomposition, closing batches
`slice-1` through `slice-8` in `assignments.json` one at a time against
this now-enforcing gate. `deferred` remains the resting place for
violations not yet in scope of any planned slice.

## Slice 1 — break the runStage <-> prepBatch/dispatchBatch import cycle

Pure structural movement: the three exports `batch/prepBatch.mjs` and
`batch/dispatchBatch.mjs` imported back from the CLI entrypoint —
`buildEligibilityInputs`, `buildExecutionRequests`, `readProgressTextOrNull`
— plus their shared helpers, now have physical homes under
`coverage-contract/`, `scenario-execution/`, `progress-tracking/` and
`pipeline/`. `runStage.mjs` re-exports nothing; both batch modules and
`runStage.mjs` itself import from the new homes. No statement changed
(verified below).

### `runStage.mjs` line count

| | lines | oversized fns |
|---|---|---|
| before | 3744 | 14 |
| after | 3325 | 13 |

### Six new modules

| module | lines | oversized fns |
|---|---|---|
| `pipeline/stageLimits.mjs` | 8 | none |
| `progress-tracking/progressRead.mjs` | 47 | none |
| `coverage-contract/unitScheduling.mjs` | 84 | none |
| `coverage-contract/eligibilityInputs.mjs` | 185 | `buildEligibilityInputs=78` (expected — Step 9 hand-edit) |
| `coverage-contract/blockedReasons.mjs` | 63 | none |
| `scenario-execution/executionRequests.mjs` | 61 | none |

All six are under the 200-line module cap; none needed splitting.

### Baseline/assignments edits

- `test-support/qbt-ratchet/baseline.json`: hand-edited the
  `oversizedFunctions` entry for `buildEligibilityInputs` — `path` changed
  from `.../pipeline/runStage.mjs` to
  `.../coverage-contract/eligibilityInputs.mjs`, `lines: 78` unchanged
  (the move renamed its baseline key; `--update` refuses to write through
  a rename).
- Also hand-edited the `oversizedModules` `lines` values for
  `batch/dispatchBatch.mjs` (601 -> 603) and `batch/prepBatch.mjs`
  (220 -> 222): the brief's prescribed 3-line import replacement (one
  3-symbol import line -> three single-symbol import lines pointing at the
  new physical homes) grows each already-oversized, `deferred`-assigned
  module by 2 lines. Without this correction `npm run ratchet:qbt` reports
  `GROWN module` for both and `--update` refuses to run (it refuses on any
  live regression, not just stale-entry pruning). This deviates from the
  ratchet's normal "shrinks and never grows" contract; the repository owner
  ruled explicitly to keep it as a one-off. Full writeup, including why it
  cannot recur in Slices 2-8, is recorded as
  `docs/2026-07-27-qa-browser-test-runstage-decomposition/discovered-defects.md`
  D2.
- `test-support/qbt-ratchet/assignments.json`: added
  `coverage-contract/eligibilityInputs.mjs: "deferred"` — its
  `buildEligibilityInputs` function-level violation is inherited from
  `runStage.mjs`, not newly introduced, and this project does not
  undertake to fix it in this slice.
- `npm run ratchet:qbt -- --update` output: `Pruned 3 stale baseline
  entries.` (exit 0) — the `runStage <-> prepBatch <-> dispatchBatch` cycle
  plus both `batch/* -> pipeline/runStage.mjs` reverse dependencies.
  Post-update `baseline.json`: `cycles` holds 2 entries (both
  object-provisioning, out of scope), `reverseDeps: []`.

### Brief gaps found and resolved

1. Step 5's import list for `eligibilityInputs.mjs` omits `isSchedulingBlocked`
   from `./unitScheduling.mjs`, but `hasReopenableBlockedUnit` calls it
   directly. Added the import — `isSchedulingBlocked` is already
   established as a `unitScheduling.mjs` export by Step 4 and the top-level
   Interfaces section, so this is a documentation gap, not an architecture
   question.
2. `skills/qa-browser-test/scripts/test/runStageBlockedPersistence.test.mjs`
   imported `persistBlockedReasons, SCHEDULING_BLOCK_CODES,
   isSchedulingBlocked, statusForScheduling` directly from
   `../lib/pipeline/runStage.mjs`. Since `runStage.mjs` now re-exports
   nothing (by design), this import needed repointing to
   `../lib/coverage-contract/blockedReasons.mjs` and
   `../lib/coverage-contract/unitScheduling.mjs` — a mechanical import-only
   fix, required to keep the suite green, made despite the "don't touch
   `scripts/test/`" instruction (which anticipated only the "moved symbol
   loses its only test" case, not a moved symbol's existing test importing
   it from the old physical home). A repo-wide grep confirmed this was the
   only consumer of a moved symbol anywhere outside `batch/`.

### Verification

- Step 7 (`grep -n "pipeline/runStage" skills/qa-browser-test/scripts/lib/batch/*.mjs`):
  no output — cycle confirmed broken.
- Step 11 full suite (`npx vitest run skills/qa-browser-test lib test-support`):
  `Test Files 1 failed | 400 passed (401)`, `Tests 2 failed | 6185 passed |
  4 skipped (6191)` — the 2 failures are both in
  `lib/tests/qaSkillDocumentationDiagrams.test.mjs`, pre-existing and
  out of scope, matching the known-good tally exactly.
- Step 12 byte-identity: `git diff -M HEAD -- skills/qa-browser-test/scripts/lib`
  filtered per the brief, then cross-checked as a sorted-line multiset diff
  between all `+` and `-` lines. The only lines present on the removed
  side with no identical added-side counterpart are the six
  now-module-private-to-exported signature lines (`MAX_SPAWN_ATTEMPTS`,
  `buildDependencyView`, `computeSetupBlockedUnits`, `readProgressOrNull`,
  `resolveProgressPath`, plus their surrounding braces) — i.e. exactly the
  permitted `export` keyword additions, filtered out of the added side by
  the brief's own grep (`export ` lines are excluded). No statement
  changed.

### Standing rule: byte-identity outranks the birth-size rule for relocated functions

`eligibilityInputs.mjs` is born containing `buildEligibilityInputs` at 78
lines — over the "never create a new module that contains a function over
50 lines" constraint. That constraint and the byte-identity rule ("a moved
function body must be byte-identical modulo import lines") are mutually
exclusive here: `buildEligibilityInputs` was already 78 lines inside
`runStage.mjs` before this slice touched it, and no line inside it may be
split, reflowed, or otherwise edited to bring it under 50 without violating
byte-identity. The brief resolved this in favor of byte-identity, and
review confirmed it as the correct call — not a silent pass, because the
sanctioned mechanism (Step 9's baseline **rename**: `path` changes from
the old to the new physical home, `lines: 78` preserved unchanged) keeps
the violation fully visible and counted; the total number of tracked
oversized-function violations across the repo is unchanged by the move,
only the recorded location moves with the code. This is the standing rule
for Slices 2-8: when an oversized function is *relocated* rather than
newly authored, byte-identity wins over the ≤50-line birth rule, and a
baseline rename (path changes, line count preserved) — never a quiet
baseline drop, and never an in-flight split of the function to satisfy the
birth rule — is the correct and only sanctioned mechanism for carrying its
violation forward. Do not re-litigate this in a later slice.

### Standing rule: relocation-born oversized-module entries are sanctioned additions

The plan's constraint set is internally inconsistent at one specific point:
it demands byte-identical movement (a function cannot be split to shrink
it), new modules that are never oversized, and a baseline that never grows.
All three cannot hold whenever a single relocated function is, on its own,
already larger than the 200-line module cap — the module built to house it
is born oversized, with no prior baseline entry to rename from (unlike the
function-level violation, which does have a prior entry to rename, per the
Slice 1 rule above).

The repository owner ruled: a **relocation-born module entry** — a new
`oversizedModules` entry for a module that is oversized *solely* because a
byte-identically relocated function exceeds the 200-line limit on its own —
is a **sanctioned addition** to the baseline, categorically distinct from
absorbing a genuine regression. It is not the same operation as raising an
existing entry's `lines` (that remains the contested, one-off edit ruled on
separately in D2 — this rule does not reopen or extend that ruling). Each
relocation-born addition must be recorded here, at its slice, naming the
source function and its line count, so the addition stays auditable rather
than silent.

**Instances:**
- **Slice 2:** `object-provisioning/objectCreationStage.mjs`, 371 lines,
  born oversized by `runObjectCreation` (268 AST lines) relocated from
  `runStage.mjs`.
- **Slice 3:** `review/reviewStage.mjs`, 216 lines, born oversized by
  `runReview` (176 lines) relocated from `runStage.mjs`. See "## Slice 3"
  below for the full record.
- **Slice 7 (Task 12), expected:** `runExecution` is 565 AST lines on its
  own — already larger than the 200-line module cap before any surrounding
  code joins it. Whatever module houses it will be the next instance of
  this rule; expect it, do not re-litigate it when it lands.

**Widened in Slice 4 — see "## Slice 4" below.** Everything above frames the
`relocated` batch purely around the module-level birth-size conflict (a
module born over 200 lines solely because the relocated function already
is). Slice 4 added the batch's first members that never trip that
module-level threshold at all — a function-level-only shape this section
did not anticipate. The definition below is the current, superseding one;
this section's framing is kept as the historical record of why the
mechanism exists, not as the last word on what the batch holds.

## Slice 2 — extract the object-creation stage

Pure structural movement: `runObjectCreation` and its three private helpers
(`warnIncompleteObjectsAtHandoff`, `mergeProfilesTransform`,
`collectZeroFindingObjectEntries`) moved to a new
`object-provisioning/objectCreationStage.mjs`. Three findings/zero-finding
helpers that used to sit physically nearby but are actually consumed by
`runExecution` and `runFinalReport` (which stay in `runStage.mjs`) moved to
a new `unit-commit/findingsSummary.mjs` instead, beside the existing
`findingsTracker.mjs`.

### An eighth symbol: `spawnSignal`

`runObjectCreation` throws `spawnSignal(...)` three times. `spawnSignal` is
a small, unexported, module-private helper in `runStage.mjs`. Re-verified by
grep against the pre-move file: 13 total matches (1 definition + 12 real
throw sites). 3 throw sites are inside `runObjectCreation` and left with it;
the other **9** stay behind in `runStage.mjs` — so it could not simply move
with `runObjectCreation`, and could not be imported back either:
`runStage.mjs` is the QBT ratchet's sole registered entrypoint
(`test-support/qpo-ratchet/scopes.mjs` `QBT_SCOPE`), so a domain module
importing `spawnSignal` back from it would be simultaneously a new
domain->entrypoint reverse dependency and a new two-file import cycle —
exactly the violation class Slice 1 eliminated. Flagged this before
cutting any code (per the brief's "ask rather than improvise" instruction)
rather than guessing between duplicating the helper or hoisting it.
Resolution: hoist `spawnSignal` into a new `pipeline/spawnSignal.mjs`,
mirroring the exact precedent `pipeline/stageLimits.mjs` set in Slice 1 for
the identical problem shape (`MAX_SPAWN_ATTEMPTS`). Call sites did not
change — `throw spawnSignal(manifestPath)` reads identically whether the
name is module-local or imported. Treated as the eighth authorized symbol
for this slice, moved under the same byte-identity rule as the other
seven: comment + function cut unchanged, `export` added.

**Note for the post-Slice-8 sweep:** `pipeline/spawnSignal.mjs` is now the
*second* module establishing a domain-to-`pipeline/` import direction;
`coverage-contract/eligibilityInputs.mjs` importing `MAX_SPAWN_ATTEMPTS`
from `pipeline/stageLimits.mjs` (Slice 1) was the first, already logged in
Slice 1's review as a deferred Minor noting that a neutral home would make
that direction unavailable rather than merely unused. Both instances
should be revisited together, not separately, once Slice 8 closes
`runStage.mjs`'s own violations. Not acted on in this slice.

**Second note for the same sweep — pre-existing duplication of this exact
helper.** `pipeline/spawnSignal.mjs` is a genuinely new, shared home, but it
is not the *only* copy of this helper in the tree: `pipeline/v3ApprovalStage.mjs:15`,
`pipeline/progressPlanningStage.mjs:51`, `pipeline/progressApprovalStage.mjs:134`,
and `review/shardedReviewStage.mjs:76` each already carry their own private,
unexported local definition of `spawnSignal` — duplication, not a shared
import, was the codebase's ambient pattern for this helper before this
slice touched anything. That is **4** pre-existing duplicates, not 3 (an
earlier draft of this note undercounted by missing
`review/shardedReviewStage.mjs`) — **5** definitions of the same helper
exist in the tree in total, counting the new shared one. None of the four
were touched by this slice; each is a candidate to be repointed at
`pipeline/spawnSignal.mjs` in the same post-Slice-8 sweep that resolves the
domain-to-`pipeline/` import-direction question above, since fixing the
import direction is a prerequisite for collapsing the duplicates. Not acted
on in this slice.

### `runStage.mjs` line count

| | lines | oversized fns |
|---|---|---|
| before | 3325 | 13 |
| after | 2900 | 12 |

### Two new modules (plus `spawnSignal.mjs`)

| module | lines | oversized fns |
|---|---|---|
| `object-provisioning/objectCreationStage.mjs` | 371 | `runObjectCreation=268` (relocation-born, see standing rule above; assigned batch `relocated`) |
| `unit-commit/findingsSummary.mjs` | 89 | none |
| `pipeline/spawnSignal.mjs` | 13 | none |

`objectCreationStage.mjs` is over the 200-line module cap — a
relocation-born entry per the standing rule recorded at the end of Slice 1
above, not the brief's original ("`runObjectCreation` itself stays over 200
in its own file until Slice 8 work reduces it") — the repository owner
ruled that claim false: nothing in Slices 3-8 touches `runObjectCreation`,
so parking its violation under `slice-8` would leave it there forever and
the project's terminal gate (`ratchet:qbt:close slice-8`) could never pass.
See "Post-review corrections" below for the reassignment this produced.
Not split further; no third module invented.

### Baseline/assignments edits

- `test-support/qbt-ratchet/baseline.json`: hand-edited the
  `oversizedFunctions` entry for `runObjectCreation` — `path` changed from
  `.../pipeline/runStage.mjs` to
  `.../object-provisioning/objectCreationStage.mjs`, `lines: 268`
  unchanged (sanctioned rename, per the Slice 1 standing rule).
- Also added a brand-new `oversizedModules` entry —
  `object-provisioning/objectCreationStage.mjs`, `lines: 371` — a
  relocation-born addition per the standing rule recorded at the end of
  Slice 1 above (the whole-file violation for a freshly created module has
  no prior baseline entry to rename from, unlike the function-level one).
- `test-support/qbt-ratchet/assignments.json`: originally added
  `object-provisioning/objectCreationStage.mjs: "slice-8"` on the (false)
  premise that Slice 8 work would reduce it. **Corrected in post-review —
  see below**: reassigned to a new `relocated` batch instead.
- `findingsSummary.mjs` and `spawnSignal.mjs` needed no baseline or
  assignments edits — both are fully compliant (no oversized module, no
  oversized function).

### Repointed importers

Three test files imported `runObjectCreation` from `runStage.mjs`;
repointed to `../lib/object-provisioning/objectCreationStage.mjs` in the
same commit, import-line only, no assertion or fixture touched:
`runStageFindingsPromptManifest.test.mjs`,
`runStageProfilesSnapshot.test.mjs`, `runStageObjectCreationManifest.test.mjs`.
A repo-wide grep confirmed no other file imports any of the eight moved
symbols from `runStage.mjs`.

### Post-review corrections (baseline/assignments/documentation only — no code moved)

The repository owner reviewed Slice 2 and ruled on three matters, none of
which touch executable code:

1. **New `relocated` batch; `slice-8` means `runStage.mjs` alone.**
   `npm run ratchet:qbt:close slice-8` failed against `objectCreationStage.mjs`
   (371 lines) and `runObjectCreation` (268) — proof the brief's "stays over
   200 until Slice 8 work reduces it" claim was false, since nothing in
   Slices 3-8 touches `runObjectCreation`. Added `"relocated"` to
   `assignments.json`'s `batches` array and reassigned
   `skills/qa-browser-test/scripts/lib/object-provisioning/objectCreationStage.mjs`
   from `slice-8` to `relocated` (assignments are path-keyed, so this one
   change moves both the module- and function-level violations for that
   path together). `deferred` was deliberately not used instead: the plan
   defines `deferred` as the 45 pre-existing oversized modules this project
   never touches, and putting relocated code there would blur the record
   for whoever eventually picks those up. `runStage.mjs` itself stays in
   `slice-8`, so the terminal gate now measures only what it should — the
   entrypoint's own remaining violations — and can eventually pass.
   (Slice 4 widened this batch's definition beyond the module-level case
   narrated here — see "## Slice 4" below and the amended standing rule
   above.)
2. **`runStage.mjs`'s baseline `lines` was still `3744`, four slices' worth
   of shrinkage behind the actual file.** `pruneBaseline` never lowers a
   still-present entry — it only removes entries that dropped out of
   violation entirely — so the 844 lines of headroom this project has
   already earned back sat unprotected: a regression could regrow
   `runStage.mjs` by up to 844 lines before the ratchet would notice.
   Measured the actual current count directly (`wc -l` and the ratchet's
   own `countModuleLines`, cross-checked, both `2900`) rather than trusting
   the `2900` already recorded in this doc's own line-count table above,
   and lowered `baseline.json`'s `runStage.mjs` `oversizedModules` entry
   from `3744` to `2900`. This is a hand-edit in the opposite direction
   from D2's contested one — it tightens the gate, never loosens it.
   **Standing practice for every remaining slice close**: after each
   slice's `runStage.mjs` line-count drop is confirmed, lower its baseline
   `lines` to the file's freshly measured actual count in the same commit,
   so each slice's shrink becomes a ratchet-protected floor instead of
   slack the next regression could spend.
3. **The plan document (`docs/superpowers/plans/2026-07-27-runstage-decomposition.md`)
   was stale at Task 13**, which still instructed Slice 8 to move
   `spawnSignal` out of `runStage.mjs` — it no longer lives there as of
   this slice (see "An eighth symbol" above). The repository owner is
   correcting the plan document directly; this is a record-only note, not
   an instruction to edit that file from here.
4. **No D3 discovered-defect entry for the 8 pre-Slice-1 dead imports**
   (`basename`, `beginStage`, `defaultRun`, `defaultTask`, `finishStage`,
   `isDebugMode`, `objectContainerDir`, `updateStageStatus` — see Slice 1's
   fix-report addendum above). A reviewer suggested one, but they were
   already being resolved independently and externally: **PR #433**,
   "refactor(qa-browser-test): drop 8 dead imports from runStage.mjs",
   5 additions / 6 deletions, touching only `runStage.mjs`, fixed exactly
   these on a separate branch off `main`. **Update, post-merge:** PR #433
   landed first (merged into `main` as `46e934bb`, commit `1a86f2d1`,
   before this decomposition project's final branch merge). This branch's
   merge of `main` hit exactly the predicted conflict, confined to
   `runStage.mjs`'s import block, and was resolved by keeping this
   branch's decomposed 71-line-then-64-line entrypoint shape while
   **adopting #433's eight deletions** rather than reverting them — the
   merged file carries none of the eight names. Not a defect to record
   here; a resolved, low-risk merge-order fact.

### Verification

- Full suite (`npx vitest run skills/qa-browser-test lib test-support`):
  `Test Files 1 failed | 400 passed (401)`, `Tests 2 failed | 6185 passed |
  4 skipped (6191)` — the 2 failures are both in
  `lib/tests/qaSkillDocumentationDiagrams.test.mjs`, pre-existing and
  out of scope, matching the known-good tally exactly.
- `npm run ratchet:qbt`: `OK — no ratchet regressions, all violations
  assigned.` (exit 0).
- Byte-identity: `git diff -M HEAD -- skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
  reviewed line by line — every removed block is one of the eight moved
  symbols (or the dead imports they left behind), every added line is
  either a new import statement or a pruned/narrowed existing import line.
  No surviving statement changed.

## Slice 3 — extract the review stage and gate-violation routing

Pure structural movement: `runReview` and its ten helpers
(`runCoverageGate`, `handleGateViolation`, `routeShardedGateViolation`,
`stopOnUnroutableGateViolation`, `promptReviewExhaustion`,
`grantReviewExhaustionBatch`, `grantReviewExhaustionWaiver`,
`handleReviewExhausted`, `dispatchShardedReview`,
`materializeReviewResultSnapshot`) moved out of `runStage.mjs` into five new
`review/` modules: `reviewStage.mjs` (the driver), `coverageGate.mjs` (the
deterministic v2 structural gate), `shardedGateRouting.mjs`
(ownership-routed gate-violation handling), `reviewExhaustionHandlers.mjs`
(the `review_exhausted` operator-choice flow), and `reviewArtifacts.mjs`
(the knowledge-save snapshot helper — see "A seam correction" below for why
it is not paired with `dispatchShardedReview`).

**Controller note: no task-8-brief.md existed at dispatch.** Owned error —
briefs were generated for Tasks 1-7 and Task 8's generation step was
skipped. The dispatch message carried the Slice 3 reconnaissance directly
(line ranges, call-site counts, the five-module seam correction to the
plan's stale two-module proposal) and told the implementer explicitly that
the message, not the plan document, governed. It worked only because that
dispatch was unusually detailed; a thinner one would have left the
implementer with an unusable brief path and nothing else. The implementer
independently re-verified every recon claim against the live file before
cutting anything (all 12 span boundaries, all call-site counts) rather than
trusting it, and flagged the missing file rather than silently proceeding
as if nothing were unusual. Brief generated retroactively after the fact
for the record.

### A twelfth symbol: `assertV3RolloutMode`

`runReview` calls `assertV3RolloutMode`, an unexported, module-private
9-line guard in `runStage.mjs` with two further call sites (`runV3Execution`
and one more inside the execution stage) that stay behind — Slice 7
territory. Same shape as Slice 2's `spawnSignal`: it could not simply move
with `runReview` (it has live callers outside the moved code), and could
not be imported back either — `runStage.mjs` is the QBT ratchet's sole
registered entrypoint, so a domain module importing it back would be
simultaneously a new domain->entrypoint reverse dependency and a new
two-file import cycle. Pre-authorized in the dispatch message rather than
re-litigated: hoisted into a new `coverage-contract/v3RolloutGuard.mjs`,
mirroring the `pipeline/spawnSignal.mjs` / `pipeline/stageLimits.mjs`
precedent, explicitly placed in `coverage-contract/` rather than
`executionContractV3.mjs` itself (already oversized and in the baseline —
growing it would be the contested `lines`-raising edit D2 exists to flag).
Treated as the twelfth authorized symbol for this slice, moved under the
same byte-identity rule as the other eleven.

### `export { runReview }`: load-bearing, not scope creep

`runReview` was already exported directly inside `runStage.mjs` before this
slice. Two tests resolve it off `runStage.mjs`'s own module surface rather
than importing the function directly: `review/reviewExhaustion.test.mjs`
(a static import, repointed to the new `review/reviewStage.mjs` home in the
same commit — the only test-file edit in this slice, import line only, no
assertion or fixture touched) and `test/reviewExhaustionCleanup.test.mjs`
(a *dynamic* `await import('../lib/pipeline/runStage.mjs')` at lines 180
and 204, destructuring `runReview` off the returned module namespace — not
repointed, and not itself editable under a structural-movement-only slice
since it makes no import-line change, only relies on one). A plain
`import { runReview } from '../review/reviewStage.mjs'` creates a local
binding inside `runStage.mjs` but does not re-export it, so the dynamic
import would see `runReview: undefined` without an explicit re-export.
Verified directly: `node -e "import(...).then(m => console.log(typeof
m.runReview))"` prints `function` only with the `export { runReview }`
statement present. This is standing precedent for the remaining slices —
before deleting a plain `import` of a symbol that used to be an `export` at
its original declaration site, grep for a dynamic `import()` of
`runStage.mjs` itself, not just static imports of the symbol.

### `runStage.mjs` line count

| | lines | oversized fns |
|---|---|---|
| before | 2900 | 12 |
| after | 2339 | 11 |

### Six new/touched modules

| module | lines | oversized fns |
|---|---|---|
| `review/reviewStage.mjs` | 216 | `runReview=176` (relocation-born, see standing rule above; assigned batch `relocated`) |
| `review/reviewDispatch.mjs` | 63 | none |
| `review/reviewArtifacts.mjs` | 36 | none |
| `review/coverageGate.mjs` | 90 | none |
| `review/shardedGateRouting.mjs` | 158 | none |
| `review/reviewExhaustionHandlers.mjs` | 114 | none |
| `coverage-contract/v3RolloutGuard.mjs` | 21 | none |

`reviewStage.mjs` is over the 200-line module cap — a relocation-born entry
per the standing rule above, sanctioned because `runReview` (176 lines) is
byte-identity-protected and cannot be split to fit. Not split further; no
sixth module invented — the other five all landed comfortably under 200
without help.

### Baseline/assignments edits

- `test-support/qbt-ratchet/baseline.json`: the `oversizedFunctions` entry
  for `runReview` — `path` changed from `.../pipeline/runStage.mjs` to
  `.../review/reviewStage.mjs`, `lines: 176` unchanged (sanctioned rename,
  per the Slice 1 standing rule).
- Added a brand-new `oversizedModules` entry — `review/reviewStage.mjs`,
  `lines: 216` — a relocation-born addition per the standing rule above.
- Lowered `pipeline/runStage.mjs`'s own `oversizedModules` entry from
  `2900` to `2339`, per the standing practice recorded at the end of
  Slice 2: each slice's shrink becomes a ratchet-protected floor in the
  same commit, not slack left for the next regression to spend.
- `test-support/qbt-ratchet/assignments.json`: added
  `review/reviewStage.mjs: "relocated"` (assignments are path-keyed, so
  this one entry covers both the module- and function-level violations at
  that path).
- The other five new/touched modules needed no baseline or assignments
  edits — all fully compliant.

### Repointed importers

One test file imported `runReview` from `runStage.mjs` as a static import:
`review/reviewExhaustion.test.mjs`, repointed to
`../../lib/review/reviewStage.mjs` in the same commit, import-line only, no
assertion or fixture touched. `test/reviewExhaustionCleanup.test.mjs`'s
dynamic import of `runStage.mjs` itself was deliberately left unedited —
see "`export { runReview }`" above for why it needed a re-export instead of
a repoint. A repo-wide grep confirmed no other file imports any of the
twelve moved symbols from `runStage.mjs` directly.

### Post-review corrections (one seam split, two more dead imports, one placement fix, one recorded defect — no behavior changed)

The repository owner reviewed Slice 3 and directed four corrections, none
of which touch behavior:

1. **Controller seam error, owned.** The original five-module split paired
   `materializeReviewResultSnapshot` (consumed only by `runStage.mjs`'s
   knowledge-save stage) with `dispatchShardedReview` (called only from
   `reviewStage.mjs`'s `runReview`) inside one `reviewDispatch.mjs`. They
   share no caller and no purpose, and the file's name describes only the
   second — the one file a *non-review* stage imports from was named
   `reviewDispatch`. The implementer's reviewer judged this not worth a
   further byte-identity-risking move; the repository owner disagreed and
   directed the split, on the reasoning that a 20-line function is cheap to
   move, the movement process is by now well-proven across three slices,
   and a wrong module boundary shipped for convenience is exactly the kind
   of thing that survives forever. `materializeReviewResultSnapshot` moved
   to a new `review/reviewArtifacts.mjs` (36 lines, byte-identical,
   verified by diff against the pre-move extraction); `reviewDispatch.mjs`
   now holds `dispatchShardedReview` alone (63 lines) and its name is
   accurate. `runStage.mjs`'s import repointed in the same commit. Both
   modules landed comfortably compliant — no baseline change beyond what
   item 2 below already recorded.
2. **Two more dead imports, both created by this slice, both missed on the
   first sweep.** `unlink` (`node:fs/promises`) had exactly one live use in
   the base file, inside `handleReviewExhausted` — moved out with it.
   `resetStage` (`../run-context/workflowState.mjs`) had ten live
   use-lines, every one of them inside a moved span. Both sat on
   multi-name import lines shared with symbols that stayed live
   (`readFile`/`writeFile`/`cp`/`mkdir` alongside `unlink`;
   `beginStageWithEvent`/`finishStageWithEvent` alongside `resetStage`),
   which is exactly why the first dead-import sweep missed them — it is
   the wholly-review-domain import lines that are easy to spot dead,
   not the shared ones. Re-derived independently rather than trusted:
   grepped both names against the post-move file and confirmed each had
   exactly one remaining occurrence (its own import) before removing it.
   `resetStage` going dead is itself a meaningful signal, not just
   bookkeeping: `runStage.mjs` no longer resets any stage anywhere in the
   file — every reset path left with the review code that used it.
3. **Cosmetic: `export { runReview }` moved below the import block.**
   It previously sat between two `import` statements. ESM hoists both
   imports and exports regardless of source order, so this was never a
   correctness issue — moved purely so the import block reads as one
   contiguous unit.
4. **D3 filed, not fixed in place.** `test/reviewExhaustionCleanup.test.mjs`'s
   docblock (lines 21-22) cites "the unlink at runStage.mjs:1088" and a
   "guard at ... line 1102" — both already stale before this slice, and
   after this slice neither construct exists in `runStage.mjs` at all (the
   `unlink` is now in `reviewExhaustionHandlers.mjs`, the guard is now in
   `reviewStage.mjs`). Correctly left unedited — Slice 3 is
   structural-movement-only and this is prose inside a test file, not an
   import line. Recorded as D3 in `discovered-defects.md`.

### Verification

- Full suite (`npx vitest run skills/qa-browser-test lib test-support`):
  `Test Files 1 failed | 400 passed (401)`, `Tests 2 failed | 6185 passed |
  4 skipped (6191)` — the 2 failures are both in
  `lib/tests/qaSkillDocumentationDiagrams.test.mjs`, pre-existing and
  out of scope, matching the known-good tally exactly. Re-run after the
  post-review fixes with the identical result.
- `npm run ratchet:qbt`: `OK — no ratchet regressions, all violations
  assigned.` (exit 0), both before and after the post-review fixes.
- Byte-identity: `git diff -M HEAD` on `runStage.mjs` reviewed line by
  line — every removed block is one of the twelve moved symbols, every
  added line is a new/narrowed import statement, the `export { runReview }`
  block, or its relocation. Independently strengthened by diffing all
  twelve moved fragments (extracted from the pre-edit file before any
  edit) against their new homes, function by function — all twelve
  returned empty diffs, including after the `reviewArtifacts.mjs` split.

## Slice 4 — extract init and dependency classification

Pure structural movement, with one seam correction over the brief: the
brief grouped `buildStage2SeedAwarePrompt` and `assertSeedEntriesPreserved`
into the same module as `runInit`, on declaration proximity. Neither is
reachable from `runInit` — both are called only from
`runDependencyClassification` (`assertSeedEntriesPreserved` at its old line
486, `buildStage2SeedAwarePrompt` at its old line 548). This is the third
slice in a row where the plan's grouping came from proximity rather than a
call graph and was wrong (see Slice 3's own note on the same pattern). Four
symbols moved to three new modules, not two:

| module | contents |
| --- | --- |
| `pipeline/initStage.mjs` | `runInit` |
| `object-provisioning/dependencyClassificationStage.mjs` | `runDependencyClassification` |
| `object-provisioning/seedAwarePrompt.mjs` | `buildStage2SeedAwarePrompt`, `assertSeedEntriesPreserved` |

The `NOTE:` comment at the old `runStage.mjs:32-34` (explaining why
`inventoryQuery.mjs` is imported lazily inside `buildStage2SeedAwarePrompt`,
so partial test fixtures like `knowledge_save` don't need to ship the
strategy-object-inventory skill) sat above an unrelated import line in the
original file, not above the function it documents. It moved verbatim to
`seedAwarePrompt.mjs`, placed directly above `buildStage2SeedAwarePrompt`'s
own leading comment — outside the function body, so the move added no line
to a body the byte-identity rule protects. The lazy import's specifier
changed from `'../object-provisioning/inventoryQuery.mjs'` to
`'./inventoryQuery.mjs'` (now a sibling); the import itself stayed lazy.

### `runStage.mjs` line count

| | lines |
| --- | ---: |
| before | 2339 |
| after | 1969 |

### Three new modules

| module | lines | oversized functions |
| --- | ---: | --- |
| `pipeline/initStage.mjs` | 185 | `runInit=169` (relocation-born function-level violation; baseline renamed, not new; assigned batch `relocated`) |
| `object-provisioning/dependencyClassificationStage.mjs` | 148 | `runDependencyClassification=125` (relocation-born function-level violation; baseline renamed, not new; assigned batch `relocated`) |
| `object-provisioning/seedAwarePrompt.mjs` | 83 | none |

**All three land under the 200-line module cap — the first slice where this
holds for every new module.** No `oversizedModules` baseline addition was
needed for any of the three.

### The `relocated` batch definition widens

Every prior instance of the `relocated` batch (Slice 2's
`objectCreationStage.mjs`, Slice 3's `reviewStage.mjs`) was a **module-level**
relocation-born entry: the module itself crossed 200 lines solely because
the byte-identity-protected function it was built to house already had.
This slice's two `relocated` members are a different shape neither earlier
section anticipated: `initStage.mjs` (185) and
`dependencyClassificationStage.mjs` (148) are both **module-level
compliant**. They're in the batch purely because the *function* they house
(`runInit`=169, `runDependencyClassification=125`) was already an
`oversizedFunctions` baseline violation before this slice touched it, and
per the Slice 1 standing rule that violation travels with the function —
renamed to its new path, not dropped — regardless of whether the new home
is itself oversized. `computeViolationPaths` counts a function-level
violation toward its containing path exactly the same as a module-level
one, so both new paths still needed a batch assignment even though neither
tripped `oversizedModules`.

`relocated`, not `deferred` or a `slice-N`, is still the only fit: `deferred`
is reserved for the 45 pre-existing violations this project never touches
(these two are both touched, by this slice, moving code that used to be
`runStage.mjs`'s own violation), and no `slice-N` batch names anything but
`runStage.mjs` itself. By elimination, `relocated` is correct — but its
definition needed to widen to admit it.

**Current definition, superseding the module-level framing in the standing
rule above:** the `relocated` batch holds every path whose only ratchet
violation is a byte-identically relocated function — whether or not that
function is large enough to also make its containing module oversized on
its own. A module-level relocation-born entry (Slices 2-3) and a
function-level-only one (Slice 4) are the same thing at the ratchet's level
of description: a violation that predates this project, carried forward
by a structural move, neither introduced nor absolved by the move itself.

### Baseline/assignments edits

- `test-support/qbt-ratchet/baseline.json`: lowered `pipeline/runStage.mjs`'s
  `oversizedModules` entry from `2339` to `1969` (measured, not computed),
  per the standing practice from Slice 2 onward.
- Renamed the `oversizedFunctions` entry for `runInit` — `path` changed from
  `.../pipeline/runStage.mjs` to `.../pipeline/initStage.mjs`, `lines: 169`
  unchanged (sanctioned rename, per the Slice 1 standing rule).
- Renamed the `oversizedFunctions` entry for `runDependencyClassification` —
  `path` changed from `.../pipeline/runStage.mjs` to
  `.../object-provisioning/dependencyClassificationStage.mjs`, `lines: 125`
  unchanged (same rule).
- `test-support/qbt-ratchet/assignments.json`: added
  `pipeline/initStage.mjs: "relocated"` and
  `object-provisioning/dependencyClassificationStage.mjs: "relocated"` — see
  "The `relocated` batch definition widens" above for why. Did **not** add
  an entry for `seedAwarePrompt.mjs` — it is fully compliant (83 lines, zero
  oversized functions). This is a **discipline**, not something the ratchet
  machinery enforces: `validateAssignments` computes `assignedButNotAViolation`
  (`ratchet.mjs:196-198`) but deliberately excludes it from `ok`,
  `formatComparison`/`reportFormat.mjs:24-29` never prints it, and
  `qpoRatchetRatchet.test.mjs:327-332` pins this exact behavior in a test
  titled "reports (but does not fail on) an assignment for a path that is
  not currently a violation" — the qbt gate opts out of that check entirely
  at `qbtRatchetGate.test.mjs:54`. Assigning a non-violating path would
  therefore pass silently, not fail; the reason to avoid it is craft, not
  a gate that would catch it.

### Repointed importers

One test file imported the two seed-aware helpers directly from
`runStage.mjs`: `skills/qa-browser-test/scripts/test/stage2SeedBranch.test.mjs:5`,
repointed to `../lib/object-provisioning/seedAwarePrompt.mjs` in the same
commit, import-line only, no assertion or fixture touched. A repo-wide grep
(including dynamic `import()` of `runStage.mjs`, per the precedent Slice 3
established) confirmed no other file imports any of the four moved symbols
— `runInit` and `runDependencyClassification` are consumed only through
`STAGE_HANDLERS` inside `runStage.mjs` itself and are not re-exported (no
dynamic importer destructures either name, unlike Slice 3's `runReview`).

### Two Minors recorded for the post-decomposition pass (not fixed here)

1. **`seedAwarePrompt.mjs`'s name covers only one of its two exports.**
   `buildStage2SeedAwarePrompt` builds a prompt; `assertSeedEntriesPreserved`
   builds nothing — it's a pure seed-vs-output validator. Not split into a
   fourth module: the call-graph seam only calls for the two functions to
   move together (both are `runDependencyClassification`'s dependencies),
   and the pairing already matches
   `stage2SeedBranch.test.mjs`'s own `describe('Stage 2 seed-aware helpers')`
   grouping.
2. **The traveled `NOTE:` at `seedAwarePrompt.mjs`'s top still reads "so
   runStage's other stages don't eagerly pull in…"** — stale now that the
   module is not `runStage.mjs`. Left verbatim, correctly, under the
   no-comment-improvement rule; the wording did not change even though the
   module did. Needs the post-decomposition comment pass; nothing else will
   record it if not noted here.

### Verification

- `npm run ratchet:qbt`: `OK — no ratchet regressions, all violations
  assigned.` (exit 0).
- Full suite (`npx vitest run skills/qa-browser-test lib test-support`):
  `Test Files 1 failed | 400 passed (401)`, `Tests 2 failed | 6185 passed |
  4 skipped (6191)` — the 2 failures are both in
  `lib/tests/qaSkillDocumentationDiagrams.test.mjs`, pre-existing and out of
  scope, matching the known-good tally exactly.
- Byte-identity: reconstruction diff (base file minus the four moved spans,
  compared against the post-move file) plus four per-function diffs
  (extracted from the pre-edit file before any edit, diffed against each
  new home) — see the task-9 report for the full diff output. Every
  difference is an import-line change, a sanctioned `export` keyword
  addition, the one sanctioned lazy-import specifier rewrite, or the
  collapse of four now-adjacent separator blank lines into the single
  blank line the surrounding code already had (reviewed and confirmed:
  the one rule governs moved function *bodies*, all four of which are
  byte-identical; the collapsed lines are top-level separators belonging
  to no body, and the base file has never contained a run of 2+ consecutive
  blank lines anywhere, including after three prior slices of the same
  kind of removal).

## Slice 5 — test plan stage and coverage-contract manifest generation

Pure structural movement. Six symbols moved to two new modules — the first
slice where the mover set is **not contiguous** in the source file: three
Slice-7 functions (`isUnitEligibleInRun`, `emitExpansionForTerminalFailures`,
`applyV2SchedulerSideEffects`, old lines 471-529) sit physically between
`assertManifestNotStale` and `loadPendingRewriteRequests`. All three were
left untouched, in place, in `runStage.mjs`; the cut was made around them.

| module | contents |
| --- | --- |
| `coverage-contract/manifestGeneration.mjs` | `isCoverageContractV2`, `resolveExecutionContractForRun`, `generateCoverageExecutionManifest`, `assertManifestNotStale` |
| `test-plan/testPlanStage.mjs` | `loadPendingRewriteRequests`, `runTestPlan` |

One additional nuance beyond the six function bodies: a section-level
overview comment ("--- Coverage-contract v2: immutable manifest generation
(Task 3, ADR 0024) ---", old lines 276-295) sits directly above
`isCoverageContractV2` but introduces the *whole section* (it explicitly
says "see assertManifestNotStale below", four functions ahead) rather than
being any single function's own contiguous leading comment block. It was
**not** moved — it stays behind in `runStage.mjs`, immediately above the
three Slice-7 functions it no longer directly precedes-with-content. This
mirrors Slice 4's `seedAwarePrompt.mjs` NOTE: comment precedent (a
section/context comment that documents something now physically distant
is left exactly where it was, under the no-comment-improvement rule).
Recorded as (one site of) **D4** in `discovered-defects.md` — see
"Post-review corrections" below, where D4 was extended to five more sites
the same review pass found.

### `runStage.mjs` line count

| | lines |
| --- | ---: |
| before | 1969 |
| after | 1638 |

### Two new modules

| module | lines | oversized functions |
| --- | ---: | --- |
| `coverage-contract/manifestGeneration.mjs` | 198 | `generateCoverageExecutionManifest=119` (relocation-born function-level violation; baseline renamed, not new; assigned batch `relocated`) |
| `test-plan/testPlanStage.mjs` | 170 | `runTestPlan=119` (relocation-born function-level violation; baseline renamed, not new; assigned batch `relocated`) |

**Both new modules land under the 200-line module cap.** No
`oversizedModules` baseline addition was needed for either — both are the
same function-level-only shape Slice 4 established (see "The `relocated`
batch definition widens" above): the module itself is compliant, but the
byte-identity-protected function it houses (119 lines each) was already an
`oversizedFunctions` baseline violation before this slice touched it, so
both new paths still needed a batch assignment even though neither tripped
`oversizedModules`.

**The margin on `manifestGeneration.mjs` is tight: 198 lines, 2 under the
200-line cap** (`testPlanStage.mjs` has more room, at 170/200 even before
the post-review fix below). Recorded rather than left for the next editor
to discover by tripping it. Not split further now: 174 of its 198 lines
are byte-frozen relocated content (the four moved functions plus their
comments), and every available split separates a function from its sole
caller (`resolveExecutionContractForRun` is called only by
`generateCoverageExecutionManifest`; `assertManifestNotStale` likewise)
without touching the actual size driver, the already-tracked 119-line
`generateCoverageExecutionManifest` `oversizedFunctions` entry. The tight
margin is self-correcting: the next edit that adds a line here trips the
ratchet at 201 and is forced to shrink the function itself, which is the
intended end state, not a symptom to route around with a cosmetic split.

`isCoverageContractV2` and `resolveExecutionContractForRun` were already
declared `export` at their original locations — no `export` keyword needed
adding for either. `generateCoverageExecutionManifest` was likewise already
exported. `assertManifestNotStale` and `loadPendingRewriteRequests` were
plain (non-exported) at their original locations and stayed that way — both
are used only internally within their new module, by
`generateCoverageExecutionManifest` and `runTestPlan` respectively.
`runTestPlan` was the one bare (non-exported) declaration among the six —
it gained the sanctioned `export` keyword, the only one added this slice,
because `runStage.mjs`'s `STAGE_HANDLERS` dispatch table (`test_plan:
runTestPlan`) still calls it directly and must import it back.

### Baseline/assignments edits

- `test-support/qbt-ratchet/baseline.json`: lowered `pipeline/runStage.mjs`'s
  `oversizedModules` entry from `1969` to `1638` (measured via
  `ratchet:qbt -- --report`, not computed).
- Renamed the `oversizedFunctions` entry for `generateCoverageExecutionManifest`
  — `path` changed from `.../pipeline/runStage.mjs` to
  `.../coverage-contract/manifestGeneration.mjs`, `lines: 119` unchanged
  (sanctioned rename, per the Slice 1 standing rule).
- Renamed the `oversizedFunctions` entry for `runTestPlan` — `path` changed
  from `.../pipeline/runStage.mjs` to `.../test-plan/testPlanStage.mjs`,
  `lines: 119` unchanged (same rule).
- `test-support/qbt-ratchet/assignments.json`: added
  `coverage-contract/manifestGeneration.mjs: "relocated"` and
  `test-plan/testPlanStage.mjs: "relocated"` (alphabetical insertion,
  matching the file's existing ordering) — both are function-level-only
  relocated entries, the same shape as Slice 4's two, not the
  module-level-oversized shape of Slices 2-3.

### Dead imports pruned

Ten import lines in `runStage.mjs` became fully dead once the six functions
left (every usage of the imported name was inside a moved span, confirmed
by a whole-file grep before removal): `parseQaPlan`, `buildTestPlanPrompt`
+ `buildTestPlanManifest` + `buildRewritePrompt` (one line),
`runProgressPlanningStage`, `validateFixtureCoverage`, `resolveRolloutMode`
+ `consumeExecutionContract` + `buildV3Manifest` (one line),
`assertV3ManifestIntegrity`, `projectV3Scenarios`, `buildManifest` +
`buildManifestLegacy` (one line), `resolveManifestSchemaVersion`,
`freezeManifest` + `carryForwardResults` (one line) — ten names across
seven import statements, all removed.

One import hid on a multi-name line shared with still-live symbols, exactly
the shape flagged as the main risk for this slice: `formatProblemEntry`
(used only inside the moved `runTestPlan`) shared
`import { isDebugMode, debugAppend, formatDebugEntry, formatProblemEntry }
from '../run-context/debugLog.mjs'` with `debugAppend` and
`formatDebugEntry`, both still heavily used elsewhere in `runStage.mjs`.
Removed only `formatProblemEntry` from that line. `isDebugMode` on the same
line is one of the 8 pre-existing dead imports tracked on a separate
branch — left untouched, per the standing instruction.

`readObjectsManifest`, `parseQaPlan`'s sibling-in-spirit imports
(`assertStrategyTestRunUsable`, `resolveRepoRoot`, `readProgressTextOrNull`,
`readEvents`, `materializeAndQuarantine`) all have surviving call sites
elsewhere in `runStage.mjs` (`runProfileCollection`, `runExecution`,
`runFinalReport`, etc.) — none were touched; each was additionally imported
fresh into whichever of the two new modules needed it.

New import added: `import { runTestPlan } from '../test-plan/testPlanStage.mjs'`,
placed alongside the other stage-driver imports (`runInit`,
`runDependencyClassification`, `runObjectCreation`).

### Repointed importers

Five test files imported one or more of the four `manifestGeneration.mjs`
symbols directly from `runStage.mjs`; all five repointed to
`coverage-contract/manifestGeneration.mjs` in the same commit, import-line
only, no assertion or fixture touched:

- `test/bcin8194Compat.e2e.test.mjs` — `generateCoverageExecutionManifest`
- `test/coverage-contract/manifestWiring.test.mjs` — `isCoverageContractV2`, `generateCoverageExecutionManifest`
- `test/coverage-contract/manifestSchemaCompat.test.mjs` — `generateCoverageExecutionManifest`
- `test/coverage-contract/executionContractV3.test.mjs` — `resolveExecutionContractForRun`, `generateCoverageExecutionManifest`
- `test/coverageContractE2E.test.mjs` — `generateCoverageExecutionManifest`, `isCoverageContractV2`

`bcin8194Compat.e2e.test.mjs` runs against a real, permanently-aged
production fixture with a documented history of confusing fixture drift
with code bugs — its import line was the only line touched, and it passed
unmodified (10 tests, see Verification below).

A repo-wide grep for import statements (not just name mentions) pulling
any of the six moved symbols from `runStage.mjs` — including dynamic
`import()`, per the precedent Slice 3 established for `runReview` —
confirmed no sixth importer exists. Several other files (`manifestBuilder.mjs`,
`manifestSchemaVersion.mjs`, `v2ManifestGuard.mjs`, `progressPlanningStage.mjs`,
`progressApprovalStage.mjs`, `reviewDispatch.mjs`, `coverageGate.mjs`,
`shardedGateRouting.mjs`, `runStageRetry.test.mjs`,
`runStageReviewLoop.test.mjs`, `runStageTestPlanV2Dispatch.test.mjs`,
`reviewExhaustion.test.mjs`, `frozenFixtureDrift.mjs`) *mention* one or more
of the six symbol names in comments or drive `runStage.mjs` as a subprocess
via `spawnSync` — none of them `import` any of the six names from
`runStage.mjs`'s ES module namespace. No re-export like Slice 3's
`export { runReview }` was needed for `runTestPlan`: nothing dynamically
resolves it off `runStage.mjs`'s own namespace, unlike `runReview`.

### Post-review corrections (one more dead import, D4 widened to five more sites, two recorded-only observations — no behavior changed)

The repository owner reviewed Slice 5 and directed one correction plus
three record-only items:

1. **A ninth dead import, missed on the first sweep.**
   `import { readFile } from 'node:fs/promises'` at `runStage.mjs:13`
   had exactly four live use-lines in the base file (324, 355, 631, 643)
   and all four sat inside the six moved spans. The first-pass sweep
   checked every name that appeared *on a removed line*, which missed
   this one because its only surviving trace was the import declaration
   itself, on a line that was never touched. `readFile` is not one of the
   8 pre-existing dead imports tracked on the separate PR #433 branch —
   leaving it would have made this slice silently create a ninth, against
   that branch's inventory of exactly eight. Deleted (whole-line — no
   other name shared it), re-measured (`runStage.mjs`: 1638 -> **1637**
   lines), `oversizedModules` baseline entry lowered to match. **Corrected
   the review process, not just the file**: re-ran a generalized
   whole-file audit — every remaining imported binding in `runStage.mjs`
   (115 names via `ratchet:qbt --report`'s `importedBindings`, multi-line
   `import {...}` statements handled as full spans, not just their first
   line) checked for at least one non-import occurrence. Exactly nine
   names returned zero: the 8 already-known cross-branch dead imports
   (`basename`, `beginStage`, `defaultRun`, `defaultTask`, `finishStage`,
   `isDebugMode`, `objectContainerDir`, `updateStageStatus`) plus this
   one. No further slice-5-caused dead imports exist.
2. **D4 widened from one site to six.** The same review pass found four
   more stale references to the moved coverage-contract-v2 functions —
   `runStage.mjs:275` ("through the `validateFixtureCoverage` gate
   below"), `runStage.mjs:595` ("`generateCoverageExecutionManifest`,
   above" — inside a *different*, untouched function, outside the
   section-overview comment block entirely, so fixing that comment alone
   would not have covered this site), and three **production** modules
   misattributing the moved functions' home to `runStage.mjs`:
   `coverage-contract/manifestBuilder.mjs:207`,
   `coverage-contract/v2ManifestGuard.mjs:82`,
   `coverage-contract/manifestSchemaVersion.mjs:8`. None fixed — same
   comment-only-edit-is-out-of-scope reasoning as the original D4 site.
   All six enumerated together in `discovered-defects.md` so a follow-up
   PR fixes the whole set in one pass instead of rediscovering them one at
   a time.
3. **Cross-domain observation, recorded, not fixed (out of scope).**
   `testPlanStage.mjs` reaches back into `../pipeline/` three times
   (`progressPlanningStage.mjs`, `stageLimits.mjs`, `spawnSignal.mjs`) —
   most notably its direct delegate, `runProgressPlanningStage`, is itself
   a stage driver that still lives in `pipeline/`. The two halves of the
   test-plan stage (the dispatcher and the v2 planner-wave state machine
   it delegates to) now sit in different domain directories. Inherited
   from earlier slices' placement of `progressPlanningStage.mjs`, not
   introduced here, and `progressPlanningStage.mjs` itself is out of this
   slice's scope (it was never a `runStage.mjs` mover — it already lived
   in `pipeline/` before Slice 5 touched anything).
4. **Margin recorded, not treated as a defect.** See "The margin on
   `manifestGeneration.mjs` is tight" above.

### Verification

- `npm run ratchet:qbt`: `OK — no ratchet regressions, all violations
  assigned.` (exit 0), both before and after the post-review fix.
- Full suite (`npx vitest run skills/qa-browser-test lib test-support`):
  `Test Files 1 failed | 400 passed (401)`, `Tests 2 failed | 6185 passed |
  4 skipped (6191)` — the 2 failures are both in
  `lib/tests/qaSkillDocumentationDiagrams.test.mjs`, pre-existing and out of
  scope, matching the known-good tally exactly. Re-run after the
  post-review fix with the identical result.
- The five repointed test files plus the two subprocess `runTestPlan`
  drivers run green in isolation:
  `npx vitest run test/bcin8194Compat.e2e.test.mjs
  test/coverage-contract/manifestWiring.test.mjs
  test/coverage-contract/manifestSchemaCompat.test.mjs
  test/coverage-contract/executionContractV3.test.mjs
  test/coverageContractE2E.test.mjs test/runStageTestPlanV2Dispatch.test.mjs
  test/runStageRetry.test.mjs` → `Test Files 7 passed (7)`, `Tests 149
  passed | 4 skipped (153)`.
- `node --input-type=module -e "import('.../runStage.mjs')"` resolves with
  no import errors (STAGE_HANDLERS' `test_plan: runTestPlan` still wires
  correctly to the newly-imported symbol), both before and after the
  post-review fix.
- Byte-identity: reconstruction diff (the base `HEAD` file minus the six
  moved spans, collapsing consecutive blank-line separators, compared
  against the post-move file) shows **only** import-line differences — the
  ten dead-import removals, the one `formatProblemEntry` partial-line
  removal, the one new `runTestPlan` import line, and (after the
  post-review fix) the eleventh removal, `readFile`. Nothing else differs
  anywhere in the file, before or after the fix. Confirmed by script (not
  by eye): a scan of the final `runStage.mjs` for two-or-more consecutive
  blank lines returns zero matches, both before and after the fix. Two
  collapse points occurred, both predicted before editing from the gap
  structure: the removal of `isCoverageContractV2` through
  `assertManifestNotStale` (four adjacent spans separated only by
  single-blank-line separators) left five blank lines in a row where the
  section-overview comment (kept) meets the three kept Slice-7 functions —
  collapsed to one; the removal of `loadPendingRewriteRequests` and
  `runTestPlan` left three blank lines in a row where the kept
  `applyV2SchedulerSideEffects` meets the kept `user_plan_approval` comment
  — collapsed to one. Both collapses are top-level separators belonging to
  no function body, the same sanctioned shape Slice 4 established. Each new
  module's own body was separately diffed against its original span(s) in
  the base file: both differ by exactly the intentional single blank-line
  separator inserted between their two housed functions (absent from the
  raw concatenation used for the diff) plus, for `testPlanStage.mjs` only,
  the one sanctioned `export` keyword on `runTestPlan` — nothing else.

## Slice 6 — knowledge-save, final-report, and post-completion stages

Pure structural movement. Eight symbols moved to four new modules. Unlike
Slice 5, the mover set is **contiguous** in the source file — all eight sat
back-to-back, old lines 1028-1298, separated only by single blank lines.

| module | contents |
| --- | --- |
| `pipeline/knowledgeSaveStage.mjs` | `runKnowledgeSave` |
| `run-reporting/finalReportStage.mjs` | `runFinalReport`, `maybeWriteDerivedRunUsage` |
| `run-reporting/postCompletionStages.mjs` | `runSuggestionGeneration`, `runReproReport`, `runGithubIssues` |
| `browser-session/sharedSession.mjs` | `closeSharedSession`, `closeOnceIfNeeded` |

### The two session-closer functions, pulled forward from Slice 8

`closeSharedSession` and `closeOnceIfNeeded` were not in this slice's
original mover list — the plan schedules them for Slice 8. They move now
instead, for one reason: `runFinalReport` calls `closeOnceIfNeeded` three
times (the early-return-on-already-completed path and both post-write
completion paths). Leaving the two closers in `runStage.mjs` while
`runFinalReport` moves out would force `finalReportStage.mjs` to import
`closeOnceIfNeeded` back from `runStage.mjs` — a domain module reaching
back into the CLI entrypoint it is supposed to be extracted out of, exactly
the reverse-dependency shape every other slice in this decomposition has
been structured to avoid. Both closers have zero surviving callers outside
this slice's own mover set (confirmed by symbol-name grep across
`skills/`, `lib/`, `test-support/` before moving), so pulling them forward
closes the set cleanly rather than creating a new cycle for Slice 8 to
re-open. `runStageKnowledgeSave.test.mjs`'s ordering-hazard proof and the
`closeOnceIfNeeded` unit tests (`runStage.session.test.mjs`) are unaffected
by which slice does the move — both test the function's behavior, not its
file location.

### `runStage.mjs` line count

| | lines |
| --- | ---: |
| before | 1637 |
| after | 1362 |

### Four new modules

| module | lines | oversized functions |
| --- | ---: | --- |
| `pipeline/knowledgeSaveStage.mjs` | 64 | `runKnowledgeSave=52` (relocation-born function-level violation; baseline renamed, not new; assigned batch `relocated`) |
| `run-reporting/finalReportStage.mjs` | 186 | `runFinalReport=154` (relocation-born function-level violation; baseline renamed, not new; assigned batch `relocated`) |
| `run-reporting/postCompletionStages.mjs` | 31 | none |
| `browser-session/sharedSession.mjs` | 42 | none |

**All four land under the 200-line module cap.** `finalReportStage.mjs` is
the tight one: **186/200, 14 lines of margin.** 154 of those 186 lines are
byte-frozen relocated content (`runFinalReport` itself); the remaining 32
break down as a 5-line header comment, 19 import lines the function's
dependency set genuinely needs (it reaches into nine different sibling
domains — `unit-commit`, `progress-tracking`, `run-context`,
`scenario-execution`, `coverage-contract`, `object-provisioning`, `review`,
`browser-session`, and `pipeline` (twice, for `stageLimits` and
`spawnSignal`) — plus `node:fs`, `node:path`, top-level `lib/json-io.mjs`,
and one same-directory import), the 5-line `maybeWriteDerivedRunUsage`
helper, and 3 blank-line separators. Not split further now, for the same reason
Slice 5 gave for `manifestGeneration.mjs`: every available split separates
`maybeWriteDerivedRunUsage` from its sole caller, without touching the
actual size driver (the already-tracked 154-line
`oversizedFunctions` entry). The next edit that adds a line here trips the
ratchet at 201 and is forced to shrink `runFinalReport` itself — the same
self-correcting margin Slice 5 recorded.

`postCompletionStages.mjs` and `sharedSession.mjs` contain no oversized
function (`runSuggestionGeneration`, `runReproReport`, and `runGithubIssues`
are 8, 6, and 8 lines respectively; `closeSharedSession` and
`closeOnceIfNeeded` are 10 and 21 lines including their own comments) — no
`assignments.json` entry was added for either path, per the rule that a
path which is not a ratchet violation must not appear in `assignments.json`.

Five of the eight moved symbols gained the sanctioned `export` keyword —
`runKnowledgeSave`, `runFinalReport`, `runReproReport`,
`runSuggestionGeneration`, `runGithubIssues` — all purely so
`runStage.mjs`'s `STAGE_HANDLERS` dispatch table can import them back.
`maybeWriteDerivedRunUsage` stayed plain (non-exported): it is used only
internally by `runFinalReport`, in the same module, and needs no
import-back. `closeSharedSession` and `closeOnceIfNeeded` were **already**
declared `export` at their original location in `runStage.mjs` — carried
over unchanged, no new `export` keyword needed for either, and neither is
imported back into `runStage.mjs` (nothing in the remaining file calls
either of them).

No dynamic `import()` call inside any moved function needed rewriting.
Every relative dynamic-import string that survived the move already
resolves to the same physical file from its new location — a consequence
of the specific paths involved: `runFinalReport`'s
`await import('../run-reporting/finalReportBuilder.mjs')` and
`postCompletionStages.mjs`'s two run-reporting imports go "up out of, then
back into, the same named directory" now that the function lives inside
that directory (`../run-reporting/X.mjs` from within `run-reporting/`
still means `run-reporting/X.mjs`) — the identical coincidence Slice 2
already relied on for `objectCreationStage.mjs`'s
`await import('../object-provisioning/objectCreatorBuilder.mjs')`.
`runGithubIssues`'s `await import('../defect-detection/githubIssuesStage.mjs')`
needed no adjustment for an unrelated reason: `defect-detection/` and
`run-reporting/` are both direct children of `lib/`, so the path is valid
from either location. All three dynamic-import strings are therefore
byte-identical to their original text, left untouched rather than
"corrected" into a no-op change.

### Baseline/assignments edits

- `test-support/qbt-ratchet/baseline.json`: lowered `pipeline/runStage.mjs`'s
  `oversizedModules` entry from `1637` to `1362` (measured via
  `ratchet:qbt -- --report`, not computed).
- Renamed the `oversizedFunctions` entry for `runKnowledgeSave` — `path`
  changed from `.../pipeline/runStage.mjs` to
  `.../pipeline/knowledgeSaveStage.mjs`, `lines: 52` unchanged (sanctioned
  rename, per the Slice 1 standing rule; position in the array left
  as-is, matching Slice 5's precedent of renaming in place rather than
  re-sorting).
- Renamed the `oversizedFunctions` entry for `runFinalReport` — `path`
  changed from `.../pipeline/runStage.mjs` to
  `.../run-reporting/finalReportStage.mjs`, `lines: 154` unchanged (same
  rule).
- `test-support/qbt-ratchet/assignments.json`: added
  `pipeline/knowledgeSaveStage.mjs: "relocated"` and
  `run-reporting/finalReportStage.mjs: "relocated"` (alphabetical
  insertion, matching the file's existing ordering) — both are
  function-level-only relocated entries, the same shape as Slices 4-5's
  four. `run-reporting/postCompletionStages.mjs` and
  `browser-session/sharedSession.mjs` were **not** added — neither trips
  any ratchet check (module size or function size), and an unassigned,
  non-violating path has no reason to appear in `assignments.json`.

### Dead imports pruned

Twelve import names in `runStage.mjs` became fully dead once the eight
functions left. Found by an automated whole-file audit over **all** 114
imported bindings (not just names on touched lines — the Slice 5 lesson
this slice's brief called out by name): every multi-line `import {...}`
statement parsed as one span, then every bound name checked for at least
one non-import occurrence anywhere else in the file.

Six whole import lines removed outright, covering seven names (no other
name shared any of them, except one line with two): `existsSync`
(`node:fs`), `spawnSync` (`node:child_process`), `aggregateRunUsage`
(`../run-reporting/runUsageAggregator.mjs`), `materializeObjectsSnapshot`
(`../object-provisioning/objectsRepository.mjs`), `materializeReviewResultSnapshot`
(`../review/reviewArtifacts.mjs`), and `buildCoverageSummary` +
`buildSetupStepsCounts` together (`../run-context/showStatus.mjs`, both
names dead on the same line).

The remaining five names were peeled off multi-name lines shared with
still-live symbols — each shapes exactly the risk this slice's brief
flagged as the main hazard:

- `deriveSessionName` removed from
  `import { deriveSessionName, laneSessionNames } from '../browser-session/sessionName.mjs'`
  — `laneSessionNames` is still called twice, once in `emitV3ExecutionManifest`
  and once in `runExecution`.
- `listUnitDirNames` removed from the seven-name
  `unit-commit/unitContainer.mjs` import — `scenarioContainerDir`,
  `unitResultPath`, and `unitMetaPath` on the same line are all still live
  in `runExecution`; `unitCheckJournalPath` is live in
  `applyV2SchedulerSideEffects` and `assertSafeUnitName` in
  `writeObjectMeta`, both untouched by this slice; `objectContainerDir` on
  the same line is one of the 8 pre-existing dead imports tracked on the
  separate branch and was left untouched.
- `materializeProgressSnapshot` removed from
  `import { readProgress, writeLegacyProgress, materializeProgressSnapshot } from '../progress-tracking/progressRepository.mjs'`
  — `readProgress` and `writeLegacyProgress` are both still live in
  `runExecution`.
- `resolveStrategyTestRunDir` removed from
  `import { assertStrategyTestRunUsable, resolveStrategyTestRunDir } from '../../../../../lib/strategy-test/runBinding.mjs'`
  — `assertStrategyTestRunUsable` is still called directly in
  `runV3Execution`, alongside `resolveRepoRoot()`.
- `buildFindingsSectionForReport` removed from
  `import { buildFindingsSectionForReport, hasAnyScenarioResult, findJustCompletedZeroFindingsScenario } from '../unit-commit/findingsSummary.mjs'`
  — `hasAnyScenarioResult` and `findJustCompletedZeroFindingsScenario` are
  both still live in `runExecution`.

The post-removal audit re-ran clean: exactly the 8 pre-existing
cross-branch dead imports remain (`basename`, `beginStage`, `defaultRun`,
`defaultTask`, `finishStage`, `isDebugMode`, `objectContainerDir`,
`updateStageStatus`) — no ninth, no Slice-6-caused dead import survives.

New imports added, placed alongside the other stage-driver imports
(`runInit`, `runDependencyClassification`, `runObjectCreation`,
`runTestPlan`):

```
import { runKnowledgeSave } from './knowledgeSaveStage.mjs'
import { runFinalReport } from '../run-reporting/finalReportStage.mjs'
import { runReproReport, runSuggestionGeneration, runGithubIssues } from '../run-reporting/postCompletionStages.mjs'
```

### Repointed importers

One test file imported two of the eight moved symbols directly from
`runStage.mjs`'s ES module namespace:
`test/runStage.session.test.mjs` — `closeSharedSession`, `closeOnceIfNeeded`
— repointed to `../lib/browser-session/sharedSession.mjs` in the same
commit, import-line only, no assertion or fixture touched.

A repo-wide grep for import statements (not just name mentions) pulling
any of the eight moved symbols from `runStage.mjs` — including dynamic
`import()` — confirmed no second importer exists. Every other test file
that mentions `runFinalReport`, `runKnowledgeSave`, `runReproReport`,
`runSuggestionGeneration`, or `runGithubIssues`
(`runStageFinalReport.test.mjs`, `runStageKnowledgeSave.test.mjs`,
`suggestionAgent.test.mjs`, `reproReportBuilder.test.mjs`, and others)
drives `runStage.mjs` as a subprocess via `spawnSync` against the CLI, or
imports the symbol from its already-correct home
(`run-reporting/suggestionAgent.mjs`, `run-reporting/reproReportBuilder.mjs`)
— none resolve any of the eight off `runStage.mjs`'s own namespace.

### Discovered defect (D5)

The same symbol-name grep that drove the import audit surfaced two stale
Slice-2 module-header comments claiming `runFinalReport` "stays in
`runStage.mjs`" — `unit-commit/findingsSummary.mjs:4-5` and
`object-provisioning/objectCreationStage.mjs:8`. Both were true when Slice 2
wrote them and are false now. Not fixed here (comment-only edit outside
this slice's permitted class); recorded as **D5** in
`discovered-defects.md`, the same class D4 already established for Slice 5's
equivalent finding, with a note that it should be fixed in the same
follow-up pass as D4.

### Verification

- `npm run ratchet:qbt`: `OK — no ratchet regressions, all violations
  assigned.` (exit 0).
- Full suite (`npx vitest run skills/qa-browser-test lib test-support`):
  `Test Files 1 failed | 400 passed (401)`, `Tests 2 failed | 6185 passed |
  4 skipped (6191)` — the 2 failures are both in
  `lib/tests/qaSkillDocumentationDiagrams.test.mjs`, pre-existing and out of
  scope, matching the known-good tally exactly.
- Targeted run of the five most relevant files —
  `runStageKnowledgeSave.test.mjs`, `runStageFinalReport.test.mjs`,
  `runStage.session.test.mjs`, `run-reporting/suggestionAgent.test.mjs`,
  `run-reporting/reproReportBuilder.test.mjs` — `Test Files 5 passed (5)`,
  `Tests 82 passed (82)`. **`runStageKnowledgeSave.test.mjs` passing is the
  specific proof that the idempotent-resume-before-usability-check ordering
  survived the move** — the test that would fail first if the two checks
  were ever swapped.
- `node --input-type=module -e "import('.../runStage.mjs')"` resolves with
  no import errors (`STAGE_HANDLERS`' five newly-imported symbols all wire
  correctly).
- Byte-identity: reconstruction diff (the base `HEAD` file minus the eight
  moved spans, collapsing the one resulting blank-line-separator run, compared
  against the post-move file) shows **only** import-line differences — the
  twelve dead-import removals (six whole lines, covering seven names, plus
  five single-name peels off still-live multi-name lines) and the three
  new stage-driver import lines. Nothing else differs anywhere in the
  file. Confirmed by script (not by eye): a scan of the final
  `runStage.mjs` for two-or-more consecutive blank lines returns zero
  matches. Exactly one collapse point, predicted before editing from the
  gap structure: removing the single contiguous block of eight functions
  (old lines 1028-1298) left the blank line after
  `runUserPlanApprovalStage`'s closing brace adjacent to the blank line
  before the `--- Main dispatch ---` comment — two blank lines in a row,
  collapsed to one by removing both original spans' shared boundary blank
  in the same edit that removed the functions, rather than as a separate
  pass. Each new module's own body was separately diffed against its
  original span in the base file: all four differ from their source span
  by nothing but the sanctioned `export` additions (five functions
  gained it; `closeSharedSession`/`closeOnceIfNeeded` already had it;
  `maybeWriteDerivedRunUsage` never needed it) — no reordering, no comment
  edits, no logic changes.

## Slice 7a (Task 12a) — the v3 execution-dispatch cluster, part A of two

`runExecution` is 565 AST lines — the largest single function in this
project, and the most entangled (13 test files drive it through a real
subprocess). The plan anticipated it needing two steps; this slice is part
A: move the six-symbol v3 cluster `runExecution` depends on, without moving
`runExecution` itself. Part B (Task 12b), dispatched separately after this
is reviewed, moves `runExecution` into whatever module ends up housing it.

Pure structural movement. Six symbols moved to one new module:

| module | contents |
| --- | --- |
| `coverage-contract/v3ExecutionDispatch.mjs` | `isUnitEligibleInRun`, `emitExpansionForTerminalFailures`, `applyV2SchedulerSideEffects`, `v3DispatchEntries`, `emitV3ExecutionManifest`, `runV3Execution` |

### The 341-351 gap: a comment, not a declaration — confirmed, left in place

The mover set is **not contiguous**: `isUnitEligibleInRun`,
`emitExpansionForTerminalFailures`, and `applyV2SchedulerSideEffects` (old
lines 283-341) sit immediately above a 7-line "user_plan_approval" comment
(old lines 343-349, surrounded by blank lines at 342 and 350) that
documents `runProgressApprovalStage`'s `STAGE_HANDLERS` wiring — unrelated
to any of the six movers. `v3DispatchEntries`, `emitV3ExecutionManifest`,
and `runV3Execution` (old lines 351-447) resume immediately after it.
Verified directly (no declaration hides in the gap, matching the dispatch
message's own scan) and left exactly where it was, per the
no-comment-improvement rule and the same shape Slice 4's `seedAwarePrompt.mjs`
NOTE: comment and Slice 5's section-overview comment already established
for a comment that documents something not physically adjacent to it
anymore. This is now the *second* stale-adjacency case in the file: the
"Coverage-contract v2" section-overview comment (old lines 263-281,
already the subject of D4 item 1) sits directly above the removed
`isUnitEligibleInRun`, so after this slice it introduces the
"user_plan_approval" comment instead — even further from the section it
actually describes. Not a new defect: D4 item 1 already covers this
comment's staleness; this slice just moves what happens to sit below it.
No new D-numbered entry filed.

### `runStage.mjs` line count

| | lines |
| --- | ---: |
| before | 1362 |
| after | 1188 |

### One new module

| module | lines | oversized functions |
| --- | ---: | --- |
| `coverage-contract/v3ExecutionDispatch.mjs` | 198 | `runV3Execution=59` (relocation-born function-level violation; baseline renamed, not new; assigned batch `relocated`) |

**198/200 — 2 lines of margin, the tightest of any module in this
decomposition so far** (matching `manifestGeneration.mjs`'s Slice-5 margin
exactly). 152 of the 198 lines are byte-frozen relocated content (the six
moved functions plus their comments); the remaining 46 break down as an
11-line header comment, **28** import lines (this cluster's dependency set is
wide — `node:path`; `lib/json-io.mjs`; `unit-commit/eventsLogger.mjs` and
`unitContainer.mjs`; `run-context/repoRoot.mjs` and `workflowState.mjs`;
`coverage-contract/v3ExecutionRuntime.mjs`, `gateWaiver.mjs`,
`feedbackRecorder.mjs`, `scheduler.mjs`, `scratchLifecycle.mjs`, and
`unitScheduling.mjs`; `pipeline/stageLimits.mjs` and `spawnSignal.mjs`;
`scenario-execution/scenarioRunner.mjs`; `environment/envParser.mjs`;
`browser-session/sessionName.mjs` and `manifestPreflight.mjs`; and
`lib/strategy-test/runBinding.mjs`), and **7** blank-line separators (one
after the header, **one after the import block**, and **five** between the
six functions — no separator was needed at the old 341/351 boundary beyond
the one already budgeted, since the excluded gap comment left no residue
inside this module).

**Correction (Task 12b post-review):** 11 + 27 + 5 = 43, not 46 — the
paragraph above originally undercounted the import lines by one (27
instead of 28) and the blank-line separators by two (5 instead of 7: the
"one after the header" term was correct, but "four between the six
functions" should have been five, and the separator between the import
block and the first function's comment was omitted entirely). 152 + 11 +
28 + 7 = 198, matching the module's actual measured size; the paragraph
above has been corrected in place (the bolded `28` and `7` figures) to
match, rather than left wrong with the fix recorded only here.

The more consequential error was the claim that used to justify accepting
this margin instead of splitting further: "every available split separates
one of the six functions from a sibling it calls internally." That was
false, and it was the *sole stated basis* for stopping here. A clean split
point existed the whole time: `isUnitEligibleInRun`,
`emitExpansionForTerminalFailures`, and `applyV2SchedulerSideEffects` (the
coverage-contract v2 trio) share zero call edges with `v3DispatchEntries`,
`emitV3ExecutionManifest`, and `runV3Execution` (the v3 trio) — each trio
calls only within itself, never across. The six functions were grouped by
a property of their *caller* (`runExecution` reaches into all six), not of
the callees, so "no split avoids breaking a call edge" was never actually
tested against the callees' own graph — it was asserted from the caller's
vantage point and not verified. The split was correctly available in this
slice; it was deferred to Slice 7b instead of taken here, because
`runExecution` itself was leaving this module in that very next slice and
would dissolve the "everything it reaches into" rationale that justified a
six-function module in the first place — taking the v2/v3 split here and
the `runExecution` move in the next slice would have meant re-deriving the
same module boundaries twice. Slice 7b took the split; see that section
below for the result, including why it cost nothing (zero crossed call
edges) and retired this 198/200 margin entirely.

Two of the six symbols gained the sanctioned `export` keyword —
`applyV2SchedulerSideEffects` and `runV3Execution` — because `runExecution`
(staying in `runStage.mjs` for this slice) calls both directly and must
import them back. `isUnitEligibleInRun` was **already** declared `export`
at its original location in `runStage.mjs` (needed for
`runStageArtifactReady.test.mjs`'s direct-function proof) — carried over
unchanged, no new `export` keyword needed. `emitExpansionForTerminalFailures`,
`v3DispatchEntries`, and `emitV3ExecutionManifest` stayed plain
(non-exported): each is called only internally, by another function in
this same module, and none has an external caller.

### Baseline/assignments edits

- `test-support/qbt-ratchet/baseline.json`: lowered `pipeline/runStage.mjs`'s
  `oversizedModules` entry from `1362` to `1188` (measured via
  `ratchet:qbt -- --report`, cross-checked against `wc -l`), per the
  standing practice from Slice 2 onward.
- Renamed the `oversizedFunctions` entry for `runV3Execution` — `path`
  changed from `.../pipeline/runStage.mjs` to
  `.../coverage-contract/v3ExecutionDispatch.mjs`, `lines: 59` unchanged
  (sanctioned rename, per the Slice 1 standing rule). Checked whether any
  of the other five movers also exceeded 50 lines before renaming anything
  — none did (none appeared in the pre-move baseline's
  `oversizedFunctions` list, and the pre-fix `ratchet:qbt` run flagged
  exactly one new violation, `runV3Execution`) — so this is the only
  function-level baseline entry this slice touches.
- `test-support/qbt-ratchet/assignments.json`: added
  `coverage-contract/v3ExecutionDispatch.mjs: "relocated"` (alphabetical
  insertion between `manifestGeneration.mjs` and `v3ExecutionRuntime.mjs`,
  matching the file's existing ordering) — a function-level-only relocated
  entry, the same shape as Slices 4-6's members (the module itself is
  compliant at 198/200; only the byte-identity-protected `runV3Execution`
  trips the ratchet).

### Dead imports pruned

Twenty-five import names in `runStage.mjs` became fully dead once the six
functions left — the largest single-slice removal so far, because this
cluster's imports (the entire v2/v3 coverage-contract execution machinery)
had almost no use outside it. Found by the same automated whole-file audit
Slice 6 established: every remaining imported binding (84 after this
slice, down from 107 before it) checked for at least one non-import
occurrence anywhere else in the file; the post-removal audit returned
exactly the 8 pre-existing cross-branch dead imports
(`basename`, `beginStage`, `defaultRun`, `defaultTask`, `finishStage`,
`isDebugMode`, `objectContainerDir`, `updateStageStatus`) and no ninth.

Eight whole import statements removed outright, covering nineteen names:
`resolveRepoRoot` (`../run-context/repoRoot.mjs`); the eight-name
`../coverage-contract/v3ExecutionRuntime.mjs` block (`loadV3Runtime`,
`ingestV3Results`, `collectV3FeedbackAttempts`, `syncV3TaskScenarios`,
`runnableV3Scenarios`, `stateCompatibleV3Scenarios`, `v3Completion`,
`appliedGateWaivers`); `readGateWaiver`
(`../coverage-contract/gateWaiver.mjs`); `assertStrategyTestRunUsable`
(`../../../../../lib/strategy-test/runBinding.mjs`); `buildFeedbackResults`
+ `writeFeedbackResults` together
(`../coverage-contract/feedbackRecorder.mjs`); `isUnitEligible` +
`activateAfterFailure` + `isCheckTerminal` together
(`../coverage-contract/scheduler.mjs`); `computeScratchFingerprint` +
`producedArtifact` together (`../coverage-contract/scratchLifecycle.mjs`);
and `MAX_SPAWN_ATTEMPTS` (`./stageLimits.mjs`).

Six more names were peeled off multi-name lines shared with still-live
symbols — the shape both this slice's brief and Slice 6's flagged as the
main hazard:

- `buildScenarioPrompt` removed from the `scenario-execution/scenarioRunner.mjs`
  import — `buildExecutionPlan` and `filterByIds` are still live in
  `runExecution`; `buildScenarioManifest` and `buildScenarioBatchManifest`
  are each live in **both** the moved cluster (old lines 379, 375) and
  `runExecution` (old lines 989, 972), so both stayed on the shared import
  line. Only `buildScenarioPrompt` had zero surviving occurrences outside
  the moved `v3DispatchEntries`.
- `writeJsonAtomic` removed from the `lib/json-io.mjs` import —
  `readJson`, `writeJson`, `fileExists`, `nowIso` on the same line are all
  still heavily used elsewhere in `runStage.mjs`.
- `appendArtifactReadyEvent` and `appendChecksActivatedEvent` removed
  together from the `unit-commit/eventsLogger.mjs` import —
  `appendScenarioEndEvent`, `appendProgressEvent`, `appendSpawnEvent`, and
  `readEvents` on the same line are all still live in `runExecution`.
- `unitCheckJournalPath` removed from the `unit-commit/unitContainer.mjs`
  import — `assertSafeUnitName`, `scenarioContainerDir`, `unitResultPath`,
  and `unitMetaPath` on the same line are all still live elsewhere;
  `objectContainerDir` on the same line is one of the 8 pre-existing dead
  imports tracked on the separate branch and was left untouched.
- `buildDependencyView` removed from the
  `coverage-contract/unitScheduling.mjs` import — `isSchedulingBlocked`
  and `isObjectEntryReady` on the same line are both still live in
  `runExecution`.

New import added, placed alongside the other stage-driver/moved-symbol
re-imports (`runInit` through `assertV3RolloutMode`):

```
import { applyV2SchedulerSideEffects, runV3Execution } from '../coverage-contract/v3ExecutionDispatch.mjs'
```

### Repointed importers

One test file imported one of the six moved symbols directly from
`runStage.mjs`: `skills/qa-browser-test/scripts/test/runStageArtifactReady.test.mjs:16`
— `isUnitEligibleInRun` — repointed to
`../lib/coverage-contract/v3ExecutionDispatch.mjs` in the same commit,
import-line only, no assertion or fixture touched. A repo-wide grep for
import statements (not just name mentions) pulling any of the six moved
symbols from `runStage.mjs` — including dynamic `import()` — confirmed no
second importer exists; the only dynamic `import()` of `runStage.mjs`
anywhere in the tree (`test/reviewExhaustionCleanup.test.mjs`, twice)
destructures `runReview`, not any of these six.

### Observation, recorded, not acted on

`docs/superpowers/plans/2026-07-27-runstage-decomposition.md`'s own Slice-7
"Move" list (line 1213) still names `assertV3RolloutMode` as a mover for
this slice. It already moved — in Slice 3, into
`coverage-contract/v3RolloutGuard.mjs` — and is not one of the six symbols
this dispatch message named. Same class as Slice 2's post-review item 3
(a stale plan-document reference, corrected by the repository owner
directly, not by this project's own edits): confirmed `assertV3RolloutMode`
is not part of this slice's mover set and both its call sites (inside
`runExecution`, which stays) resolve correctly through the existing
Slice-3 import. No action taken here.

### Verification

- `npm run ratchet:qbt`: `OK — no ratchet regressions, all violations
  assigned.` (exit 0). Pre-fix (before the baseline/assignments edits
  above), the same command failed with exactly one regression: `NEW
  oversized function: .../v3ExecutionDispatch.mjs :: runV3Execution (59
  lines, limit 50)` plus the cascading `UNASSIGNED violation` — confirming
  the ratchet caught precisely the one expected relocation-born violation
  and nothing else.
- Full suite (`npx vitest run skills/qa-browser-test lib test-support`):
  `Test Files 1 failed | 400 passed (401)`, `Tests 2 failed | 6185 passed |
  4 skipped (6191)` — the 2 failures are both in
  `lib/tests/qaSkillDocumentationDiagrams.test.mjs`, pre-existing and out
  of scope, matching the known-good tally exactly.
- Targeted run of the most relevant files —
  `runStageArtifactReady.test.mjs`, `runStageExecutionInterimEnd.test.mjs`,
  `runStageExecutionLegacyResume.test.mjs`,
  `runStageExecutionParallel.test.mjs`,
  `runStageExecutionUsesTestProgress.test.mjs`,
  `runExecutionStepTick.test.mjs`, `runStageBlockedPersistence.test.mjs`,
  `runStageRetry.test.mjs`, `runStageRetrySkipped.test.mjs`,
  `runStageDispatchPreflight.test.mjs`, `runStageEndToEnd.test.mjs`,
  `coverage-contract/v3ExecutionRuntime.test.mjs`,
  `coverage-contract/gateWaiver.test.mjs`,
  `pipeline/enforceDispatchGate.test.mjs`, `pipeline/gateWaiverStage.test.mjs`,
  `pipeline/reingestUnitCli.test.mjs` — `Test Files 16 passed (16)`,
  `Tests 142 passed (142)`.
- `node --input-type=module -e "import('.../runStage.mjs')"` and the same
  for `.../v3ExecutionDispatch.mjs` both resolve with no import errors;
  the latter reports exactly the three expected exports
  (`applyV2SchedulerSideEffects`, `isUnitEligibleInRun`, `runV3Execution`).
- Byte-identity: reconstruction diff (the base `HEAD` file minus the six
  moved spans — old lines 283-342 and 351-448, each collapsed-blank range
  computed from the gap structure before editing — compared against the
  post-move file) shows **only** import-line differences: the eight
  whole-line removals, the six single/double-name peels off still-live
  lines, and the one new `v3ExecutionDispatch.mjs` import line. Nothing
  else differs anywhere in the file — independently confirmed by
  diffing `runStage.mjs` from `runExecution`'s first line (old 449, new
  275) through end-of-file against the pre-move file's identical range:
  the two are **byte-for-byte identical**, proving `runExecution` itself
  was not touched. Confirmed by script (not by eye): a scan of the final
  `runStage.mjs` for two-or-more consecutive blank lines returns zero
  matches. Exactly two collapse points, both predicted before editing from
  the gap structure: removing `isUnitEligibleInRun` through
  `applyV2SchedulerSideEffects` (old lines 283-341, three spans separated
  only by single-blank-line separators) left the pre-existing blank line
  before them (282) adjacent to the pre-existing blank line before the
  kept "user_plan_approval" comment (342) — two originally-unrelated
  single blanks now touching, collapsed to the one blank line the file's
  own single-blank convention already used everywhere else, by deleting
  old lines 283-342 as one range rather than 283-341 plus a separate
  342-deletion pass; removing `v3DispatchEntries` through `runV3Execution`
  (old lines 351-447) similarly left the blank line after the comment
  (350) adjacent to the blank line before `runExecution` (448), collapsed
  the same way by deleting old lines 351-448 as one range. Each new
  module's own body was separately diffed against its original span(s) in
  the base file: differs from the raw concatenation by nothing but the two
  sanctioned `export` additions (`applyV2SchedulerSideEffects`,
  `runV3Execution`) and the five intentional single-blank-line separators
  between the six housed functions — no reordering, no comment edits, no
  logic changes.

### What Slice 7b (Task 12b) moves next

`runExecution` itself (565 AST lines) stays in `runStage.mjs`, importing
`applyV2SchedulerSideEffects` and `runV3Execution` from
`coverage-contract/v3ExecutionDispatch.mjs` exactly as it already imports
every other moved stage driver. Task 12b's job is to move `runExecution`
into its own module (or split it further, if a call-graph seam supports
that — none of the prior slices' "plan groups by proximity, not call
graph" surprises are known to apply here, but Task 12b should verify
rather than assume). Whatever module receives it will be another instance
of the relocation-born `oversizedModules` standing rule from Slice 1
("Slice 7 (Task 12), expected" above) — `runExecution` alone is already
larger than the 200-line module cap, so its new home is born oversized
regardless of what else joins it. That slice will also be the point where
`runStage.mjs`'s own remaining size and function-count violations are
re-measured against the `slice-8` assignment.

## Slice 7b (Task 12b) — the largest single move, part B of two

Part B of Slice 7a: moves `runExecution` itself (565 AST lines — the
largest single function in this project) out of `runStage.mjs`, and splits
Slice 7a's `v3ExecutionDispatch.mjs` at the v2/v3 seam that slice's own
review found but did not take.

### Move 1 — `runExecution` to its own module

Pure structural movement, one function:

| module | contents |
| --- | --- |
| `pipeline/executionStage.mjs` *(new)* | `runExecution` |

`runExecution`'s only surviving caller is `runStage.mjs`'s `STAGE_HANDLERS`
dispatch table (`execution: runExecution`), which now imports it back from
`./executionStage.mjs` exactly as it already imports every other relocated
stage driver. No leading comment moved with it: the two comment blocks
immediately above its old location (the "Coverage-contract v2" section
overview and the "user_plan_approval" comment, both already the subject of
D4/Slice-7a staleness notes) are each separated from `runExecution`'s
declaration by a blank line, so neither is a *contiguous* leading comment
under this project's move rule — both stayed exactly where they were.

### `runStage.mjs` line count

| | lines |
| --- | ---: |
| before | 1188 |
| after | 603 |

### New module, relocation-born

| module | lines | oversized functions |
| --- | ---: | --- |
| `pipeline/executionStage.mjs` | 612 | `runExecution=565` (relocation-born function-level violation; baseline renamed from `pipeline/runStage.mjs`, not new; assigned batch `relocated`) |

612/200 is unavoidable and was flagged as such when this slice was
dispatched: byte-identity forbids splitting a 565-line function, and 565
alone is already 2.8x the module cap. The other 47 lines are the 12-line
header comment, 33 import lines across 30 import statements (this
function's dependency set is the widest of any module in the project —
one of the 30, the `workflowState.mjs` import, spans 4 physical lines;
see the import audit below for the full 53-name list), and 2 blank-line
separators (one after the header, one after the import block):
12 + 33 + 2 = 47, 47 + 565 = 612. No further decomposition inside
`executionStage.mjs` was attempted: the function is the entire module by
design, and further internal splitting of `runExecution` itself is
explicitly out of scope for a
structural-movement slice (it would require the review this project has
not requested and this slice was not asked to perform).

### Move 2 — the coverage-contract v2/v3 seam Slice 7a found but did not take

Slice 7a grouped `v3ExecutionDispatch.mjs`'s six symbols by "everything
`runExecution` reaches into" — a property of the caller, not of the
callees — and its own retrospective (corrected in this slice; see the
Slice 7a section above) wrongly stated that every available split inside
that module broke a call edge. It does not: the six functions are two
disjoint call-graph islands with zero edges between them —
`isUnitEligibleInRun` (no in-module caller at all; its only consumer is
`runStageArtifactReady.test.mjs`), `emitExpansionForTerminalFailures`, and
`applyV2SchedulerSideEffects` on the v2 side; `v3DispatchEntries`,
`emitV3ExecutionManifest`, and `runV3Execution` on the v3 side. The split
was deferred to this slice rather than taken in Slice 7a specifically
because `runExecution` leaving `v3ExecutionDispatch.mjs`'s caller set in
*this* slice dissolves the "everything the caller reaches into" grouping
that was the only thing making the six-function module cohere as a unit —
taking the split in 7a and the `runExecution` move in 7b would have meant
re-deriving the same module boundary twice.

| module | contents | lines | oversized functions |
| --- | --- | ---: | --- |
| `coverage-contract/v2SchedulerSideEffects.mjs` *(new)* | `isUnitEligibleInRun`, `emitExpansionForTerminalFailures`, `applyV2SchedulerSideEffects` | 83 | none (largest is `applyV2SchedulerSideEffects` at 18 lines) |
| `coverage-contract/v3ExecutionDispatch.mjs` *(kept)* | `v3DispatchEntries`, `emitV3ExecutionManifest`, `runV3Execution` | 135 | `runV3Execution=59` (unchanged from Slice 7a; already relocation-born, already assigned `relocated`) |

Both modules land comfortably under the 200-line cap — 135 lines retires
the 198/200 margin Slice 7a called "the tightest of any module in this
decomposition so far" entirely, and 83 lines is not close. Because the
split crosses no call edge, this is pure movement like every other slice
in this project: each function's whole body, including its leading
comment where it had one, moved verbatim (`isUnitEligibleInRun`,
`emitExpansionForTerminalFailures`, and `applyV2SchedulerSideEffects`,
old lines 42-100 of the Slice-7a `v3ExecutionDispatch.mjs`) or stayed
verbatim (`v3DispatchEntries` through `runV3Execution`, old lines
102-198). `isUnitEligibleInRun` and `applyV2SchedulerSideEffects` were
already `export`ed at their Slice-7a location (needed by
`runStageArtifactReady.test.mjs` and by `runExecution` respectively) —
carried over unchanged, no new `export` keyword added anywhere in this
split. `emitExpansionForTerminalFailures` stayed plain (non-exported): its
only caller, `applyV2SchedulerSideEffects`, moved into the same module.

`v2SchedulerSideEffects.mjs` contains no function over 50 lines (its
largest, `applyV2SchedulerSideEffects`, is 18), so per the ratchet's own
`validateAssignments` rule — an assigned path that is not a current
violation fails the gate — it must **not** appear in `assignments.json`,
and does not. `v3ExecutionDispatch.mjs` keeps its existing `relocated`
entry unchanged: it still holds the 59-line `runV3Execution`
function-level violation Slice 7a already recorded there, at the same
path, same line count — nothing about that entry needed touching.

**`isUnitEligibleInRun`'s home in `v2SchedulerSideEffects.mjs` is
provisional, recorded here rather than acted on.** It performs no side
effect — it is a pure-ish read returning a boolean — has no in-module
caller at all (unlike the other two v2 functions, which call each other),
and its only consumer anywhere is `runStageArtifactReady.test.mjs`'s
direct-function proof. It rides along in this module only because it was
part of the six-symbol cluster Slice 7a moved wholesale; grouped here by
"what Slice 7a moved together," not by call graph, it is the same
"grouped by something other than the call graph" shape this very slice
existed to correct one level up. `coverage-contract/eligibility.mjs` —
which already documents itself as the "ONE shared eligibility predicate"
module and is `isUnitEligibleInRun`'s natural sibling by function, not
by history — is the better home for a future slice. Not worth another
byte-identity round-trip for a 6-line function (12 with its leading
comment) in this slice; recorded as provisional, not fixed.

### Repointed importers

Two symbols crossed modules and needed their importers repointed; one
stayed put. Verified by matching on the import *statement* (not just the
name), the same audit standard Slice 7a used, confirming no unlisted
importer exists for any of the three:

- `applyV2SchedulerSideEffects`: previously imported into `runStage.mjs`
  from `v3ExecutionDispatch.mjs` (Slice 7a's re-import for `runExecution`'s
  benefit). Now imported into `pipeline/executionStage.mjs` from
  `../coverage-contract/v2SchedulerSideEffects.mjs` — `runExecution`'s new
  home picks up the symbol at its new address. `runStage.mjs` itself no
  longer imports this symbol at all (its only use was inside `runExecution`,
  which left).
- `isUnitEligibleInRun`: `skills/qa-browser-test/scripts/test/runStageArtifactReady.test.mjs:16`
  repointed from `../lib/coverage-contract/v3ExecutionDispatch.mjs` to
  `../lib/coverage-contract/v2SchedulerSideEffects.mjs` — import-line only,
  no assertion or fixture touched.
- `runV3Execution`: stayed in `v3ExecutionDispatch.mjs`. `executionStage.mjs`
  imports it from there (unchanged path) for the same reason `runStage.mjs`
  used to.

### The import audit — both directions

`runStage.mjs` carried **84** bound import names at this slice's start
(the Slice 7a end state). First measured at 83 by parsing only the top
import block (lines 13 through `export { runReview }`) — reviewer-caught
before this section's numbers were finalized: `runStage.mjs` has a
*second*, late `import { realpathSync } from 'node:fs'` statement (old
line 1065, current-file line 480), sitting immediately above the main
guard's `_realArgv1` IIFE, well below every function body and outside the
top import block entirely. Noted explicitly here so the next audit script
over this file does not repeat the omission: **`runStage.mjs` has an
import statement below the function bodies, not just the top block.**
Every one of the corrected 84 names was checked against every line of the
file outside both import sites, split into "inside `runExecution`'s span
(old lines 275-839)" and "outside it," with each hit additionally checked
for comment-vs-real-code before being counted (a name mentioned only in a
comment does not, by itself, justify an import):

- **40 names were exec-only** — real code usage inside `runExecution`,
  zero real-code usage anywhere else in `runStage.mjs`. All 40 moved to
  `executionStage.mjs`'s own import block and were removed from
  `runStage.mjs` entirely: `updateScenarioStatus`, `parseTestProgress`,
  `reconcileScenariosWithTask`, `partitionExecutableScenarios`,
  `buildExecutionPlan`, `buildScenarioManifest`, `buildScenarioBatchManifest`,
  `filterByIds`, `loadExecBriefing`, `assertRequiredEnv`,
  `planEndOfRunScratchGc`, `laneSessionNames`, `resolveLaneCount`,
  `initProgressFile`, `updateProgressFile`, `readProgressTextOrNull`,
  `resolveProgressPath`, `appendScenarioEndEvent`, `appendProgressEvent`,
  `readEvents`, `scenarioContainerDir`, `unitResultPath`, `unitMetaPath`,
  `readProgress`, `writeLegacyProgress`, `resolveScenarioStatus`,
  `selectEligibleUnits`, `isSchedulingBlocked`, `isObjectEntryReady`,
  `buildEligibilityInputs`, `hasReopenableBlockedUnit`,
  `persistBlockedReasons`, `buildExecutionRequests`,
  `assertV2ManifestPresence`, `hasV2Signal`, `materializeAndQuarantine`,
  `hasAnyScenarioResult`, `findJustCompletedZeroFindingsScenario`,
  `applyV2SchedulerSideEffects`, `runV3Execution`.
- **13 names were used both inside `runExecution` and elsewhere in
  `runStage.mjs`** — stayed imported in `runStage.mjs` (unchanged) *and*
  were added to `executionStage.mjs`'s own import block: `join`,
  `saveState`, `beginStageWithEvent`, `finishStageWithEvent`, `readJson`,
  `writeJson`, `fileExists`, `nowIso`, `debugAppend`, `formatDebugEntry`,
  `readObjectsManifest`, `spawnSignal`, `assertV3RolloutMode`. One
  near-miss checked and excluded: `runTestPlan` appears once inside
  `runExecution`'s old span, but only in a comment ("v3 projection that
  `runTestPlan` just seeded") — no real-code call — so it was **not**
  added to `executionStage.mjs`; it stays in `runStage.mjs` for its one
  genuine caller, the `STAGE_HANDLERS` table.
- **23 names were outside-only** (real usage elsewhere in `runStage.mjs`,
  none inside `runExecution`'s real code) — untouched: `dirname`,
  `homedir`, `fileURLToPath`, `loadState`, `isRunCompleted`, `loadRegistry`,
  `deleteProfile`, `saveRegistry`, `buildProfilesManifest`,
  `appendSpawnEvent`, `assertSafeUnitName`, `runProgressApprovalStage`,
  `runInit`, `runDependencyClassification`, `runObjectCreation`,
  `runTestPlan`, `runKnowledgeSave`, `runFinalReport`, `runReproReport`,
  `runSuggestionGeneration`, `runGithubIssues`, `runReview`, and
  `realpathSync` (the late import — used only by the main guard's
  `_realArgv1` line, nowhere near `runExecution`).
- **8 names were the pre-existing dead carve-outs** named in this task's
  dispatch — `basename`, `beginStage`, `defaultRun`, `defaultTask`,
  `finishStage`, `isDebugMode`, `objectContainerDir`,
  `updateStageStatus` — left exactly as instructed.

8 + 40 + 13 + 23 = 84, accounting for every name including the late
import. A post-edit re-run of the same script against the final
`runStage.mjs` (45 bound names: 8 dead + 13 both + 23 outside-only + 1
new `runExecution` import) confirmed the dead set is *exactly* the 8
carve-outs — no ninth, matching the standing practice Slice 5 established
and every slice since has repeated.
`executionStage.mjs` itself carries 53 bound names (the 40 exec-only plus
the 13 both), the largest single-module import count in the project,
because `runExecution` is the largest single function in the project.

Twenty whole import lines were removed from `runStage.mjs` outright
because every name on each was exec-only: the `parseTestProgress.mjs`,
`executableScenarios.mjs`, `scenarioRunner.mjs` (5 names),
`manifestPreflight.mjs`, `phase2Wiring.mjs`, `sessionName.mjs`,
`envParser.mjs`, `progressTracker.mjs`, `progressRead.mjs`,
`progressRepository.mjs`, `scenarioStatus.mjs`, `eligibility.mjs`,
`unitScheduling.mjs`, `eligibilityInputs.mjs`, `blockedReasons.mjs`,
`executionRequests.mjs`, `v2ManifestGuard.mjs`, `quarantineStore.mjs`, and
`findingsSummary.mjs` import lines, plus the Slice-7a re-import `{
applyV2SchedulerSideEffects, runV3Execution } from
'../coverage-contract/v3ExecutionDispatch.mjs'` — the last one dead in
`runStage.mjs` for the first time this slice, since its only use was
inside the function that just left. Seven names were peeled off three
multi-name lines shared with still-live symbols, rather than the whole
line being removed: `updateScenarioStatus` off the `workflowState.mjs`
block (`saveState`/`beginStageWithEvent`/`finishStageWithEvent` on the
same block are all still live), `appendScenarioEndEvent` +
`appendProgressEvent` + `readEvents` off the `eventsLogger.mjs` line
(`appendSpawnEvent` on the same line is still live, in
`runProfileCollection`), and `scenarioContainerDir` + `unitResultPath` +
`unitMetaPath` off the `unitContainer.mjs` line (`assertSafeUnitName` and
the dead `objectContainerDir` on the same line are both still live/carved
out respectively). The 20 removed lines carried 33 names between them;
33 + 7 peeled = 40, matching the exec-only count above exactly. One new
import line was added: `import { runExecution } from
'./executionStage.mjs'`, placed in the same slot the removed
`v3ExecutionDispatch.mjs` re-import used to occupy.

### Documentation corrections

Both required by this task, made directly in the Slice 7a section above
(not here) since they correct text Slice 7a wrote:

1. **The false "every split breaks a call edge" claim** (old lines
   1470-1476) — replaced with an accurate account: a clean split point
   existed at the v2/v3 seam, the claim that no such split existed was
   never actually checked against the callees' own call graph, and the
   split was deferred to this slice rather than taken in Slice 7a because
   `runExecution`'s planned departure in this same slice would have
   required re-deriving the same module boundary a second time anyway.
2. **The 195-vs-198 arithmetic error** (old lines 1457-1468) — the
   breakdown undercounted import lines by one (27 instead of 28) and
   blank-line separators by two (5 instead of 7: the "four between the
   six functions" should have been five, and the separator between the
   import block and the first function's comment was omitted entirely).
   Fixed in place rather than dropped, since the underlying arithmetic
   (152 + 11 + 28 + 7 = 198) is still informative about that module's
   Slice-7a-era shape.

### Defects discovered, not fixed

Two new entries in `discovered-defects.md`, both comment-only staleness
this slice's moves caused or escalated — the same class D3-D5 already
established, out of scope for a structural-movement slice:

- **D6** — escalates D5: the two comments D5 recorded as "half wrong"
  (`runFinalReport` had left `runStage.mjs`, `runExecution` genuinely
  hadn't yet) are now wrong on **both** halves, since `runExecution` has
  left too.
- **D7** — seven more production comments (in `reconciler.mjs`,
  `eligibility.mjs`, `v2ManifestGuard.mjs` x2, `quarantineStore.mjs`,
  `scenarioRunner.mjs`, and `prepBatch.mjs`) that attributed `runExecution`
  or "the execution seam" to `runStage.mjs` and no longer should, plus one
  pre-existing stale line-number citation in `prepBatch.mjs` that this
  slice compounds (wrong line number before, now the wrong file too).

### Verification

- `npm run ratchet:qbt`: `OK — no ratchet regressions, all violations
  assigned.` (exit 0), after the baseline/assignments edits above. Before
  those edits, the same command failed with exactly the expected
  regressions: a new oversized module and a new oversized function for
  `executionStage.mjs` (both relocation-born, both anticipated by this
  task's dispatch), and nothing else.
- Full suite (`npx vitest run skills/qa-browser-test lib test-support`):
  **2 failed | 6185 passed | 4 skipped** — matching the known-good tally
  exactly, both failures in `lib/tests/qaSkillDocumentationDiagrams.test.mjs`
  (pre-existing, unrelated). Getting there required one non-production
  fix: `test-support/tests/qpoRatchetScopeThreading.test.mjs` asserted
  `runStage.mjs`'s line count is `> 1000` as a crude "the scope actually
  measured real content, not zero" check; that arbitrary four-digit floor
  was always going to break as this project shrinks `runStage.mjs` slice
  by slice, and this slice's 1188 → 603 move is what finally crossed it.
  First retargeted to `> 200` (the ratchet's own `OVERSIZED_MODULE_LINES`
  constant) and rejected on review: this project's stated success
  criterion is `runStage.mjs` finishing **under** 200 lines, proven by
  `npm run ratchet:qbt:close slice-8` — the very next task — so a `> 200`
  floor is a tripwire on that goal, not a guard against anything.
  Retargeted a second time to a deliberately small `> 20`, with a comment
  explaining why: the two sibling assertions in the same `it` block
  already carry the real weight (`inventory.totals.files > 100` proves
  the scope resolved a real tree; `runStage` being `.toBeDefined()`
  proves this specific module was *found* in it, not that its `lines`
  value was *computed*) — so the line-count floor's only remaining job is
  catching `measureModule` silently returning `0` (or some other
  near-zero non-value) for a file that plainly is not empty, which is
  exactly what the `it` block's own name ("...rather than reporting zero
  files") promises. 20 is comfortably below any plausible post-Slice-8
  size for `runStage.mjs` while remaining unreachable by that class of
  counting bug.
- The execution stage is the heaviest-covered surface in this skill — a
  targeted run of the same 16 test files / 142 tests Slice 7a used as its
  most-relevant subset (`runStageArtifactReady.test.mjs`,
  `runStageExecutionInterimEnd.test.mjs`,
  `runStageExecutionLegacyResume.test.mjs`,
  `runStageExecutionParallel.test.mjs`,
  `runStageExecutionUsesTestProgress.test.mjs`,
  `runExecutionStepTick.test.mjs`, `runStageBlockedPersistence.test.mjs`,
  `runStageRetry.test.mjs`, `runStageRetrySkipped.test.mjs`,
  `runStageDispatchPreflight.test.mjs`, `runStageEndToEnd.test.mjs`,
  `coverage-contract/v3ExecutionRuntime.test.mjs`,
  `coverage-contract/gateWaiver.test.mjs`,
  `pipeline/enforceDispatchGate.test.mjs`, `pipeline/gateWaiverStage.test.mjs`,
  `pipeline/reingestUnitCli.test.mjs`) — **16 passed (16)**, **142 passed
  (142)**, all driving `runExecution` through a real subprocess against
  its new address.
- `node --input-type=module -e "import(...)"` against all four touched
  modules resolves with no import errors and exactly the expected export
  sets: `runStage.mjs` → `runProfileCollection`, `runReview`,
  `verifyScenarioMeta`, `writeObjectMeta`, `writeScenarioMeta` (no
  `runExecution`); `executionStage.mjs` → `runExecution`;
  `v3ExecutionDispatch.mjs` → `runV3Execution`;
  `v2SchedulerSideEffects.mjs` → `applyV2SchedulerSideEffects`,
  `isUnitEligibleInRun`.
- Byte-identity by reconstruction: deleting `runExecution`'s old span (old
  lines 275-840, including the trailing blank line, from the Slice-7a
  `runStage.mjs`) and diffing the remainder against the actual post-move
  file shows **only** import-line differences — the same shape every
  prior slice's reconstruction check found. A scan of the final
  `runStage.mjs`, `executionStage.mjs`, `v3ExecutionDispatch.mjs`, and
  `v2SchedulerSideEffects.mjs` for two-or-more consecutive blank lines
  returns zero matches in all four files. `runExecution`'s own span (old
  `runStage.mjs` lines 275-839, new `executionStage.mjs` lines 48-612)
  diffs as identical apart from the one sanctioned `export` addition. The
  v2 trio's span (old `v3ExecutionDispatch.mjs` lines 42-100, new
  `v2SchedulerSideEffects.mjs` lines 25-83) and the v3 trio's span (old
  lines 102-198, new lines 39-135) both diff as byte-for-byte identical —
  no `export` changes needed on either side of that split, since
  `isUnitEligibleInRun` and `applyV2SchedulerSideEffects` were already
  exported and the v3 trio's exports were untouched.

## Slice 8 (Task 13) — the entrypoint itself

The final slice. Empties `runStage.mjs` down to its header comment, its
imports, and the main guard — the file's whole remaining identity — by
moving out the last ten symbols: the CLI-argument parser, the
resume/retry-skipped policy pair, the `profile_collection` stage driver,
the `user_plan_approval` stage driver, the stage-handler table, `main`
itself, and the three deprecated legacy metadata helpers.

### The moves

| span (old lines) | symbol | → module |
| --- | --- | --- |
| 53-129 | `parseArgs` | `pipeline/cliArgs.mjs` *(new)* |
| 134-136 | `shouldRetrySkipped` | `pipeline/resumePolicy.mjs` *(new)* |
| 141-151 | `liftSkippedToPending` | `pipeline/resumePolicy.mjs` *(new)* |
| 155-226 | `runProfileCollection` | `environment/profileCollectionStage.mjs` *(new)* |
| 256-264 | `runUserPlanApprovalStage` | `pipeline/userPlanApprovalStage.mjs` *(new)* |
| 268-282 | `STAGE_HANDLERS` | `pipeline/stageDispatch.mjs` *(new)* |
| 284-478 | `main` | `pipeline/stageDispatch.mjs` *(new)* |
| 538-553 | `writeScenarioMeta` | `unit-commit/legacyMeta.mjs` *(new)* |
| 560-574 | `writeObjectMeta` | `unit-commit/legacyMeta.mjs` *(new)* |
| 588-603 | `verifyScenarioMeta` | `unit-commit/legacyMeta.mjs` *(new)* |

`main` moved **wholesale**, not split. The plan's original Task 13 proposed
extracting the verb-dispatch chain out of `main`'s body and leaving a thin
`main` behind; the dispatch that actually governed this slice overrode
that explicitly — splitting a function body is a refactor, not
byte-identical movement, and this project held that line for seven prior
slices. `main` and `STAGE_HANDLERS` moved together into one new module,
`pipeline/stageDispatch.mjs`, adjacent in their original relative order
with the same single blank line between them.

`runUserPlanApprovalStage`, `main`, `parseArgs`, `shouldRetrySkipped`, and
`liftSkippedToPending` were not previously `export`ed (they were private
to `runStage.mjs`); each gained the sanctioned `export` keyword at its new
home because something outside its own file now calls it. `STAGE_HANDLERS`
needed no `export` — its only consumer, `main`, now lives in the same
module. The three legacy-meta functions were already exported and needed
no change.

### The project's contiguous-comment rule, applied to a file with no room left to leave anything behind

Every prior slice's leading-comment moves followed the rule Slice 7b
stated explicitly: a comment travels with its function only if no blank
line separates them; otherwise it stays exactly where it was. Six
comments in this slice's spans were contiguous and moved: `// Parse CLI
args` (→ `cliArgs.mjs`), the two comments above `shouldRetrySkipped` and
`liftSkippedToPending` (→ `resumePolicy.mjs`), and the three JSDoc blocks
above `writeScenarioMeta`/`writeObjectMeta`/`verifyScenarioMeta` (→
`legacyMeta.mjs`, moved as a contiguous trio in their original order).

Five more were **not** contiguous with any of the ten movers — separated
by a blank line on at least one side, the same shape Slice 7b found for
the two comment blocks it left behind. Every prior slice could leave a
non-contiguous loser exactly where it was, because `runStage.mjs` still
had a body for it to sit in. This slice cannot: the mandated end state is
header + imports + guard, nothing else, so a comment with nothing left to
attach to in this file has no "stay" option.

The first pass through this slice treated "cannot stay" as meaning
"therefore delete" for all five, and deleted the `user_plan_approval`
design-rationale comment along with four content-free banners on a false
consistency argument. Review caught this: when a rule's consequent
(stay in place) becomes impossible, the rule falls silent rather than
silently re-targeting to deletion, and deletion was exactly as much an
invented disposition as relocation — it only looked like the null
action because the other four genuinely lose nothing. Authoring a
destination module's header is a different act from moving a function
body and does not touch the one rule (every new module in this slice
has one); the `user_plan_approval` comment was moved into
`pipeline/userPlanApprovalStage.mjs`'s header instead, corrected in the
process (its original wording contained two inaccuracies predating this
slice — see D8's corrected text). `runUserPlanApprovalStage`'s function
body remains byte-identical apart from the sanctioned `export`
addition, confirmed by diff after the header edit. The other four
comments — bare section banners, or in one case already-stale text D4
had previously flagged as orphaned — remain deleted, correctly, since
none had surviving content to relocate. Recorded as **D8** in
`discovered-defects.md`, now a pointer to the relocated text rather than
a tombstone.

### One dead declaration removed

`MODULE_DIR` (old line 50, `const MODULE_DIR =
dirname(fileURLToPath(import.meta.url))`) had zero references anywhere in
the file — its only remaining occurrence was its own declaration,
confirmed by grep before removal. It went dead when an earlier slice
relocated its last consumer. Removed outright, the same class of edit as
the dead-import pruning every prior slice performed; `dirname` and
`fileURLToPath` (node:path / node:url) consequently became dead too and
were dropped from the import block along with it.

### `runStage.mjs` line count

| | lines |
| --- | ---: |
| before | 603 |
| after | **71** |

71 is under the 200-line absolute limit this project's success criterion
names. `runStage.mjs` now contains exactly three things: the header
comment (lines 1-11), the import block (13-29, ending with
`export { runReview }`), and the main guard including its late
`import { realpathSync } from 'node:fs'` (31-71) — nothing else.

### New modules

| module | lines | oversized functions |
| --- | ---: | --- |
| `pipeline/cliArgs.mjs` | 83 | `parseArgs=77` (relocation-born; assigned batch `relocated`) |
| `pipeline/resumePolicy.mjs` | 27 | none |
| `environment/profileCollectionStage.mjs` | 87 | `runProfileCollection=72` (relocation-born; assigned batch `relocated`) |
| `pipeline/userPlanApprovalStage.mjs` | 20 | none |
| `pipeline/stageDispatch.mjs` | 239 | `main=195` (relocation-born; assigned batch `relocated`) |
| `unit-commit/legacyMeta.mjs` | 88 | none |

`stageDispatch.mjs` is both a module-level violation (239 > 200) and a
function-level one (`main` at 195 > 50) — the sanctioned, anticipated
outcome of moving a 195-AST-line function wholesale into a fresh file that
also needs 19 import lines and a header. `resumePolicy.mjs`,
`userPlanApprovalStage.mjs`, and `legacyMeta.mjs` are all comfortably
compliant and carry no baseline entry or assignment, per
`validateAssignments`'s own rule that an assigned-but-not-a-violation path
must not appear in `assignments.json`.

### Baseline and assignments changes

`baseline.json`:

- Renamed the three `oversizedFunctions` entries `runStage.mjs`'s
  `main`/`parseArgs`/`runProfileCollection` used to occupy, `lines`
  preserved exactly (195/77/72), to their new paths:
  `pipeline/stageDispatch.mjs::main`,
  `pipeline/cliArgs.mjs::parseArgs`,
  `environment/profileCollectionStage.mjs::runProfileCollection`.
- Added one new `oversizedModules` entry:
  `pipeline/stageDispatch.mjs` at 239 lines (relocation-born).
- Left the stale `oversizedModules` entry for `pipeline/runStage.mjs`
  (603 lines) untouched at first — it was genuinely resolved (the file is
  71 lines now) but pruning stale entries is `--update`'s job, not a hand
  edit — then ran `npm run ratchet:qbt -- --update`, which pruned exactly
  that one entry (`Pruned 1 stale baseline entry.`) and nothing else.

**Why the committed `baseline.json` diff is ~120 lines for 4 semantic
changes.** The hand edit above was done by a script that called
`.sort()` on the full `oversizedModules` and `oversizedFunctions` arrays
before writing the file, to keep them alphabetically ordered — a habit
carried from earlier slices' manual edits, not a requirement of the
ratchet tooling itself (`pruneBaseline` in `baselinePruning.mjs` filters
in place and never reorders; the array's pre-existing order was not
alphabetical to begin with). That full-array sort repositioned **39**
`oversizedFunctions` entries whose content is byte-identical
before/after — confirmed by comparing the two commits' arrays as sets:
46 entries have identical content in both versions, and 39 of those 46
sit at a different array index after the sort. `oversizedModules`
happened to reposition zero entries (its pre-existing order was already
close enough to alphabetical that the new/removed entries didn't
displace anything). Set-comparison confirms the actual content change is
exactly what the two bullets above describe: 1 module removed + 1 module
added, 3 functions removed + 3 functions added (the renames) — nothing
else changed value, only position.

`assignments.json`:

- Removed `pipeline/runStage.mjs: "slice-8"` — a path that is no longer a
  violation must not be assigned, per the plan's own
  `assignedButNotAViolation` rule.
- Assigned all three new violation paths to `relocated` (alphabetical
  insertion): `pipeline/cliArgs.mjs`, `environment/profileCollectionStage.mjs`,
  `pipeline/stageDispatch.mjs`.

`skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` now appears
**nowhere** in either file — not in `oversizedModules`, not in
`oversizedFunctions`, not in `assignments.json`. That is this project's
actual, machine-checkable success condition (see "The terminal gate"
below for why `--close-batch slice-8` alone cannot prove it).

### Repointed importers

Two test files imported symbols directly off `runStage.mjs` by name
(found via `grep -rn "from '.*runStage\.mjs'"` across `skills/`, `lib/`,
and `test-support/` — the same audit standard every prior slice used):

- `skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs:6` —
  `import { runProfileCollection } from '../lib/pipeline/runStage.mjs'`
  repointed to `'../lib/environment/profileCollectionStage.mjs'`.
- `skills/qa-browser-test/scripts/test/runStageScenarioMeta.test.mjs:18` —
  `import { writeScenarioMeta, verifyScenarioMeta } from
  '../lib/pipeline/runStage.mjs'` repointed to
  `'../lib/unit-commit/legacyMeta.mjs'`.

Both files' `spawnSync(...)`-driven subprocess paths that reference
`.../lib/pipeline/runStage.mjs` literally (as a path string, to launch the
real CLI) were left untouched — `runStage.mjs` itself never moves, so
those are still correct. `runStageScenarioMeta.test.mjs:2`'s docblock
("Unit tests for writeScenarioMeta and verifyScenarioMeta helpers in
`runStage.mjs`") is now stale, the same D3-class issue as
`reviewExhaustionCleanup.test.mjs` — not fixed, for the same reason: a
comment-only correction in a test file is outside this slice's one
permitted edit class. Not added as a new discovered-defects entry because
it is the exact same shape D3 already names, not a new instance of
anything.

No other importer exists anywhere in the repo for any of the ten moved
symbols — confirmed by grepping every `.mjs` file under `skills/`, `lib/`,
and `test-support/` for `from '.*runStage\.mjs'` and `import(.*runStage\.mjs`
(the dynamic-import form), which also turned up the two subprocess-path
citations above and the two `reviewExhaustionCleanup.test.mjs` dynamic
imports of `runReview` that the file's own top-of-file comment already
documents and this slice does not touch.

### The import audit — both directions, both statements

`runStage.mjs` carried exactly **45** bound import names at this slice's
start, across its two import statements (the top block, lines 13-42, and
the late `import { realpathSync } from 'node:fs'` at old line 480, sitting
below every function body — the same statement Slice 7b's audit flagged
as easy to miss). Every name was checked against the guard block (the
only code remaining once the ten movers leave) for a surviving non-import
reference:

- **8 names are the pre-existing dead carve-outs** named in this task's
  dispatch — `basename`, `beginStage`, `defaultRun`, `defaultTask`,
  `finishStage`, `isDebugMode`, `objectContainerDir`,
  `updateStageStatus` — left exactly as instructed, still dead, still
  present.
- **3 names were already live in the guard and needed no change** —
  `loadState` (calls `loadState(runDir, ...)` in the `run-stage
  profile_collection` subprocess branch), `runReview` (kept solely for
  `export { runReview }`, itself a non-import reference satisfying the
  audit), and `realpathSync` (builds `_realArgv1`).
- **The remaining 34 names had real-code use only inside one of the ten
  moved spans, or inside the now-removed `MODULE_DIR` declaration** —
  `join`, `dirname`, `homedir`, `fileURLToPath`, `saveState`,
  `isRunCompleted`, `beginStageWithEvent`, `finishStageWithEvent`,
  `runProgressApprovalStage`, `readJson`, `writeJson`, `fileExists`,
  `nowIso`, `debugAppend`, `formatDebugEntry`, `loadRegistry`,
  `deleteProfile`, `saveRegistry`, `buildProfilesManifest`,
  `appendSpawnEvent`, `assertSafeUnitName`, `readObjectsManifest`,
  `spawnSignal`, `runInit`, `runDependencyClassification`,
  `runObjectCreation`, `runTestPlan`, `runExecution`, `runKnowledgeSave`,
  `runFinalReport`, `runReproReport`, `runSuggestionGeneration`,
  `runGithubIssues`, `assertV3RolloutMode` — none needed by the guard, so
  all 34 left `runStage.mjs`'s import block entirely. Two of the 34 —
  `dirname` and `fileURLToPath` — had no real-code use anywhere in the
  file *except* `MODULE_DIR`; with that declaration gone, both are simply
  gone from the codebase, not relocated. The other 32 each reappear in at
  least one of the six new modules' own import blocks (several —
  `nowIso`, `join`, `saveState`, `loadRegistry` — appear in more than
  one, since more than one moved function needed them): every real
  dependency travelled with the code that uses it.

8 (carve-outs) + 3 (still live) + 34 (left entirely, 2 of which are gone
outright and 32 of which relocated) = 45, matching the starting count
exactly.

Separately, and not part of the 45 above, the final file's import
statements gain **2 genuinely new entries** that were never imports
before this slice — `runProfileCollection` and `main` were local
declarations in the original file, not imported names. The guard calls
both, so both are now imported back from their new homes
(`../environment/profileCollectionStage.mjs` and `./stageDispatch.mjs`
respectively) — the two symbols the dispatch flagged as needing to be
"imported back."

The final `runStage.mjs` carries exactly **13** bound names across its two
import statements: the 8 carve-outs, the 3 already-live names
(`loadState`, `runReview`, `realpathSync`), and the 2 newly-added ones
(`runProfileCollection`, `main`) — confirmed by direct inspection of the
finished file: no ninth non-carve-out dead name exists, matching the
standing practice every slice since Slice 5 has maintained.

### The terminal gate — read honestly

`npm run ratchet:qbt -- --update` was run after the baseline rename edits
above and pruned exactly one stale entry (`pipeline/runStage.mjs`'s
603-line `oversizedModules` record) — nothing else, confirming the file
is genuinely, not just nominally, compliant. `runStage.mjs` is now absent
from `baseline.json` in every section and absent from `assignments.json`
entirely. That is the project's real, machine-checkable success
condition.

`npm run ratchet:qbt:close slice-8` was then run anyway, as the plan's own
terminal-gate instruction requires, and reports:

```
OK — batch slice-8 is fully compliant (absolute limits) and no ratchet regressions elsewhere.
```

Exit 0. But this is the outcome the dispatch predicted would happen
**because** the slice succeeded, and warned against reporting as proof:
`--close-batch` enforces the absolute limits over every path currently
assigned to the named batch, `slice-8`'s only ever member was
`runStage.mjs`, and this slice's own baseline/assignments edits removed
that assignment in the same breath that made it stop being a violation.
`assignments.json` now has **zero** paths assigned to `slice-8` — checked
directly (`[k for k,v in assignments.items() if v=='slice-8']` → `[]`) —
so `checkBatchClosure` iterated an empty set and trivially reported
success having measured nothing. The exit-0 above is real and expected,
but it is not evidence of anything; the plain `npm run ratchet:qbt`
result and the direct baseline/assignments absence checks in the section
above are what actually prove the file is compliant.

### Verification

- Full suite (`npx vitest run skills/qa-browser-test lib test-support`):
  **2 failed | 6185 passed | 4 skipped** — exact match to the known-good
  tally, both failures in `lib/tests/qaSkillDocumentationDiagrams.test.mjs`
  (pre-existing, unrelated to this slice).
- `npm run ratchet:qbt` (before the baseline/assignments edits): failed
  with exactly the anticipated regressions — a new oversized module
  (`stageDispatch.mjs`, 239 lines) and two new oversized functions
  (`cliArgs.mjs::parseArgs`, `profileCollectionStage.mjs::runProfileCollection`)
  plus three unassigned-violation errors — and nothing else. After the
  edits: `OK — no ratchet regressions, all violations assigned.` (exit 0).
- `npm run ratchet:qbt -- --update`: `Pruned 1 stale baseline entry.`
  (exit 0) — the resolved `runStage.mjs` module entry, and only that one.
- `npm run ratchet:qbt:close slice-8`: exit 0, vacuous batch (see above).
- Subprocess proof: `node
  skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` with no
  arguments prints `Usage: runStage.mjs <stage|write-meta|write-object-meta|update-meta>
  <runDir> [options]` to stderr and exits 1 — the entrypoint still works
  as a subprocess, which is what all 8 `run.sh` call sites and every
  subprocess test in the skill depend on.
- `node --input-type=module` dynamic `import()` against all seven touched
  modules resolves with no errors and exactly the expected export sets:
  `runStage.mjs` → `runReview`; `cliArgs.mjs` → `parseArgs`;
  `resumePolicy.mjs` → `shouldRetrySkipped`, `liftSkippedToPending`;
  `profileCollectionStage.mjs` → `runProfileCollection`;
  `userPlanApprovalStage.mjs` → `runUserPlanApprovalStage`;
  `stageDispatch.mjs` → `main`; `legacyMeta.mjs` → `writeScenarioMeta`,
  `writeObjectMeta`, `verifyScenarioMeta`.
- Byte-identity by reconstruction: deleting the ten mover spans from the
  base file and diffing the remainder against the final file shows import
  lines plus five now-absent comment blocks and the removed `MODULE_DIR`
  line as the only residual — extending the deleted span to also cover
  `MODULE_DIR` and those five comment blocks (four organizational banners
  or already-stale text with nothing left to introduce, plus one —
  `user_plan_approval` — relocated into `userPlanApprovalStage.mjs`'s
  header rather than deleted; see D8) reduces the diff to **exactly**
  import-line changes and blank-line-separator collapse, the same shape
  every prior slice's reconstruction check found. Each of the ten moved
  spans was additionally
  diffed individually against its new home and matches byte-for-byte
  apart from the sanctioned `export` additions (5 of the 10 symbols
  needed one; the other 5 — `runProfileCollection` and the three legacy
  meta functions were already exported, `STAGE_HANDLERS` needs none). A
  scan of all seven touched files for two-or-more consecutive blank lines
  returns zero matches.

### Defects discovered, not fixed

Two new entries in `discovered-defects.md`, one of them corrected after
review:

- **D8** — of the five non-contiguous comment blocks with no "stay in
  place" option left in the gutted file, four are deleted (bare
  organizational banners, or in one case already-stale text D4 had
  flagged) and one — the `user_plan_approval` design-rationale comment —
  is **relocated**, into `pipeline/userPlanApprovalStage.mjs`'s header,
  not deleted. The relocated text was also corrected, not reproduced
  verbatim: its original wording contained two inaccuracies that predate
  this slice (a wrong `STAGE_HANDLERS` entry name, and an "ENTIRE state
  machine" claim that ignores the v3 branch to `v3ApprovalStage.mjs`).
  D8's first version deleted this comment too and called it "still fully
  accurate" — both of those calls were wrong, and D8 now says why. See
  D8's full text for the correction and the corrected rationale's exact
  new location.
- **D9** — the same D4/D5/D6/D7-class staleness, six sites now: two
  production comments found by this slice's own audit
  (`pipeline/executionStage.mjs:7`'s "`runStage.mjs`'s `STAGE_HANDLERS`",
  `batch/prepBatch.mjs:16`'s "`runStage.mjs`'s `main()`"), two test-file
  citations (`runStageInitStrategyTest.test.mjs:79`,
  `runStageUserPlanApproval.test.mjs:2`), plus two more added on review:
  `coverage-contract/manifestGeneration.mjs:5-9`, which now affirmatively
  claims the deleted D8-item-2 comment "stayed behind" in `runStage.mjs`
  (missed originally because the audit's own grep hit this file and the
  first matching sentence read fine, so the second sentence in the same
  block went unchecked — noted in D9 so the eventual reconciliation pass
  does not repeat it), and `runStage.mjs:25-26`'s pre-existing (Slice 3)
  re-export comment, which overclaims that **two** tests resolve
  `runReview` off the entrypoint's namespace when only one does.

### Project-completion summary

`runStage.mjs`'s line count across all nine tasks (Slice 0 was
infrastructure — the ratchet itself — and did not touch the file):

| slice | before → after |
| --- | ---: |
| 1 | 3744 → 3325 |
| 2 | 3325 → 2900 |
| 3 | 2900 → 2339 |
| 4 | 2339 → 1969 |
| 5 | 1969 → 1638 |
| 6 | 1638 → 1362 |
| 7a | 1362 → 1188 |
| 7b | 1188 → 603 |
| 8 | 603 → **71** |

3,744 → 71 lines, a 98.1% reduction, landing comfortably under the
200-line absolute limit this project's success criterion names.

**Modules created:** 28 new modules across Slices 1-7b (counted via `git
diff --diff-filter=A` between the pre-project base commit and Slice 7b's
end state, over `skills/qa-browser-test/scripts/lib/**/*.mjs`), plus 6 new
in this slice (`pipeline/cliArgs.mjs`, `pipeline/resumePolicy.mjs`,
`environment/profileCollectionStage.mjs`,
`pipeline/userPlanApprovalStage.mjs`, `pipeline/stageDispatch.mjs`,
`unit-commit/legacyMeta.mjs`) — **34 new modules total** extracted from
one 3,744-line file over the whole project.

**Terminal gate, stated honestly:** the plan's designated terminal proof,
`npm run ratchet:qbt:close slice-8`, exits 0 but is vacuous — it measures
a batch with zero assigned paths, because succeeding at this slice is
exactly what empties that batch. The actual, machine-checkable success
condition — `runStage.mjs` absent from `baseline.json` in both
`oversizedModules` and `oversizedFunctions`, absent from
`assignments.json`, and the plain `npm run ratchet:qbt` (no flags)
reporting `OK — no ratchet regressions, all violations assigned.` — is
met. `runStage.mjs` measures 71 lines, under the 200-line absolute limit,
with its only remaining function (the main guard's IIFE) far under the
50-line function limit. Nine tasks, eight slices, thirty-four new
modules, and one file that went from the largest production module in
this skill (3,744 lines) to a small, ordinary one — not the smallest in
the skill (`pipeline/stageLimits.mjs` is 8 lines), but no longer
distinguished from any other compliant module by size at all.
