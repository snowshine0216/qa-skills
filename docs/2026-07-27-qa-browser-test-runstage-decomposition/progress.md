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
- **Slice 7 (Task 12), expected:** `runExecution` is 565 AST lines on its
  own — already larger than the 200-line module cap before any surrounding
  code joins it. Whatever module houses it will be the next instance of
  this rule; expect it, do not re-litigate it when it lands.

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
   fix-report addendum above). A reviewer suggested one, but they are
   already being resolved independently and externally: **PR #433**,
   "refactor(qa-browser-test): drop 8 dead imports from runStage.mjs" (open,
   5 additions / 6 deletions, touching only `runStage.mjs`), fixes exactly
   these on a separate branch off `main`. Whichever of that PR and this
   decomposition project lands second will meet a small, expected merge
   conflict confined to `runStage.mjs`'s import block — both branches edit
   the same handful of lines for the same reason. Not a defect to record
   here; a known, low-risk merge-order fact.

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
