# Fragile guards — enumerated-file governance tests at risk from decomposition

## The defect class

Several regression guards in this skill identify the production file(s) they
police by a **hardcoded path or filename literal** (a `SOURCES`/`ENTRY_POINTS`-
style map or array, or a one-off `readFileSync(join(LIB, 'someFile.mjs'))`)
instead of by walking a directory. When a decomposition batch moves the exact
code the guard exists to police out of the named file and into a new leaf
module — leaving only a summary comment or thin wrapper behind — the named
file still satisfies the guard's assertions (because the thing being checked
for is no longer there to trip a "must not contain X" check, or a stray
mention of an identifier satisfies a "must contain X" check). The guard stays
**green**, but it has stopped watching the code that matters. This is worse
than no guard: it reads as protection.

This has now happened twice:

- **Batch 5** hollowed `promptDrafting/promptBuilders.mjs` into a 29-line
  re-export facade. `scripts/test/uxEvidence/noSilentFigmaDegrade.test.mjs`
  scanned that one enumerated file for the banned string
  `BROWSER_CAPTURE_UNAVAILABLE`; once the prose moved to the new leaves under
  `promptDrafting/`, the old file trivially passed and the guard silently
  stopped checking anything real. **Already fixed** — see below.
- **Batch 6** moved the capability-fetch default-on policy comment out of
  `runPhase2_5.mjs:304` and into the new leaf
  `capability/prepareCapabilityEvidence.mjs` (lines 78–83), leaving only a
  pointer comment in `runPhase2_5.mjs`.
  `scripts/test/skillGovernance/activeSourceContract.test.mjs` hardcoded a
  `SOURCES` map naming `runPhase2_5.mjs` but not the new leaf, so it kept
  asserting on a file that no longer carried the risky wording and went
  silently blind to the leaf that now does. **Fixed in this session** — see
  below.

Batches 7 and 8 are next, decomposing the two largest modules in the
codebase — `refine.mjs` (1018 lines) and `runPhase.mjs` (2848 lines). Any
guard that names either file by hardcoded path is a candidate for the exact
same failure the moment either batch extracts the policed code into a leaf.

## How to check a guard is still live: mutation-test it

Static reading is not enough — a guard can look like it covers the right code
and still be vacuous. Prove it the way this session's Job 1 fix was proven:

1. **Plant the thing the guard forbids** (or remove the thing it requires) in
   the file/leaf you believe it actually polices, edit it directly.
2. **Run the guard.** It must go RED.
3. **Revert the plant** (`git checkout -- <file>`) and confirm `git status` is
   clean of the probe.
4. **Run the guard again.** It must go GREEN.

If step 2 stays green, the guard is not watching what you think it is —
exactly the failure mode this document exists to catch before it recurs a
third time.

---

## Inventory

### 1. `scripts/test/skillGovernance/activeSourceContract.test.mjs` — FIXED twice now (batch-6 session, batch-7)

- **Asserts:** the capability-fetch default-on policy comment does not use
  the retired "explicit opt-in" / "inert by default" wording (present tense)
  in each named production source, and that each source states the opt-out /
  default-on behavior positively. A second, unrelated `describe` block checks
  that `describeCapabilityFetchFailure` never tells an operator to "wire the
  summarizer."
- **Hardcoded paths (`SOURCES` map), current as of batch-7:**
  `capability/ensureCapabilityEvidence.mjs`, `runPhase2_5.mjs`,
  `capability/prepareCapabilityEvidence.mjs`,
  `refine/prepareRefineCapabilityEvidence.mjs`,
  `refine/resolveRefineRoundDecision.mjs`. **`refine.mjs` is no longer in the
  map** — batch-7 step 8 moved the last capability-fetch call site out of it
  entirely (see below), so keeping a `refine.mjs` entry with no real site
  behind it would itself have been a decoy of the exact kind this guard
  exists to catch.
- **What happened in batch 7 (both predicted risks materialized, both fixed
  in the same commit as the extraction that caused them):**
  1. Step 4 extracted `prepareRefineCapabilityEvidence` out of `refine.mjs`
     into `refine/prepareRefineCapabilityEvidence.mjs`, carrying the policy
     comment with it — exactly as this document warned. Fixed by adding the
     new leaf to `SOURCES` and leaving a pointer comment at `refine.mjs`'s
     (then-still-direct) call site. Mutation-proved: planted the retired
     wording in the new leaf, 2 failed / 16 passed; reverted, 18 passed.
  2. Step 8 then moved that SAME call site one level deeper again — out of
     `refine.mjs` and into `refine/resolveRefineRoundDecision.mjs` (part of
     shrinking `runRefine` under the 50-line limit) — a move this document
     did not anticipate, because it was not one of the named 9 extraction
     steps. This was caught proactively (not by the guard going red — by
     noticing during the extraction that the call site had moved) and fixed
     in the same commit: removed the now-decoy `refine.mjs` entry, added
     `refine/resolveRefineRoundDecision.mjs`, moved the pointer comment.
  3. `runPhase.mjs` was never touched by batch 7 (batch 8's target) and
     remains correctly absent from `SOURCES`.
- **Batch 8/9 risk:** none of the currently-named files (`runPhase2_5.mjs`,
  `capability/prepareCapabilityEvidence.mjs`,
  `refine/prepareRefineCapabilityEvidence.mjs`,
  `refine/resolveRefineRoundDecision.mjs`) are inside `runPhase.mjs`'s own
  decomposition scope, so batch 8 does not put this guard at risk on its own
  — but the pattern in batch 7 point 2 above generalizes: **any decomposition
  that moves a call site referencing an already-named file — not just a
  policy-comment-carrying function's OWN extraction — can re-stale this map.**
  Re-verify after touching any named file, not only when moving the comment
  itself.
- **Discovery-based instead?** No — considered and rejected. The guard's
  assertions are per-file, content-specific (present-tense wording bans,
  positive-statement requirements) tied to two named historical regressions,
  not a blanket repository-wide word ban. The file's own header states this
  explicitly: "a repository-wide word ban would be both wrong and
  unmaintainable," because ADR history and test descriptions legitimately
  quote the retired terminology. A recursive sweep over all of `scripts/lib`
  would either have to apply the same historical-terminology exemption
  everywhere (weakening the check to the same shape it already has, just
  auto-scoped) or would produce false positives on legitimate historical/ADR
  references. Keeping the enumerated map and updating it whenever a batch
  moves the policed code is correct; the fix here is discipline (mutation-test
  after every batch that touches a named file), not architecture.

### 2. `scripts/test/uxEvidence/noSilentFigmaDegrade.test.mjs` — already fixed (batch 5 follow-up)

- **Asserts:** no module under `scripts/lib/` tells the agent to write
  `BROWSER_CAPTURE_UNAVAILABLE` and silently continue.
- **Hardcoded paths:** none any more. The file's own comment records the
  history: it used to enumerate specific files, went silently blind when
  `promptBuilders.mjs` was hollowed into a facade in batch 5, and was
  rewritten to `readdirSync(LIB, { recursive: true })` filtered to `*.mjs`,
  scanning every module in the tree for the banned string.
- **Batch 7/8 risk:** none — it is already discovery-based and will keep
  covering whatever `refine.mjs`/`runPhase.mjs` code moves to.
- **Note:** this is the reference pattern for fixing a hollowed guard of this
  shape — cite it when converting another one.

### 3. `test-support/tests/mainGuardSymlink.test.mjs`

- **Asserts:** every CLI entry point in its list actually runs (prints
  output, doesn't crash on import, exits appropriately) when reached through
  a symlink — regression coverage for the `import.meta.url` vs
  `process.argv[1]` symlink bug class.
- **Hardcoded paths (`ENTRY_POINTS` array):** ~35 explicit `{ path, args?,
  exitsZero? }` entries, e.g. `skills/qa-plan-orchestrator/scripts/lib/notify/notify.mjs`,
  `skills/qa-plan-orchestrator/scripts/lib/workflowState/phaseLifecycle.mjs`,
  `skills/qa-plan-orchestrator/scripts/checkFixtureStaleness.mjs`, plus
  several other skills' CLI entry points.
- **Batch 7/8 risk:** **Not currently — verified neither `scripts/lib/runPhase.mjs`
  nor `scripts/lib/refine.mjs` appears in the list**, and correctly so: both
  already use the symlink-safe `lib/isMainModule.mjs` helper
  (`if (isMainModule(import.meta.url)) { ... }`), which this guard exists to
  make sure everything else *also* uses. The residual risk is generic, not
  batch-7/8-specific: if either batch extracts a new leaf that becomes its
  own directly-invocable script with a hand-rolled (non-`isMainModule`) main
  guard, that new script is silently uncovered until someone remembers to add
  it here. Given batch 6's precedent (leaves are plain library modules
  imported by the phase driver, not new CLI entry points), this is unlikely
  for batch 7/8 specifically, but worth a one-line check when reviewing
  either batch's diff: does it add a new top-level `if (isMainModule(...))`
  block anywhere? If yes, add it to `ENTRY_POINTS`.
- **Discovery-based instead?** Partially feasible and worth doing
  eventually, but out of scope here: the list mixes discovery (which files
  have a main guard) with hand-verified behavioral metadata (`args`,
  `exitsZero` — each entry's comment says it was checked BY HAND that driving
  it bare is read-only and prints a usage/validation line). A hybrid would
  help most: grep the repo for the known main-guard call shapes
  (`isMainModule(import.meta.url)` and the older vulnerable forms this file's
  header documents) and assert every match is represented in `ENTRY_POINTS`,
  while keeping the curated `args`/`exitsZero` metadata per entry. That closes
  the "forgot to onboard a new entry point" gap without pretending the
  behavioral verification can be automated away. Recorded here as a
  follow-up, not required for batch 7/8.

### 4. `scripts/test/promptDrafting/promptBuilders.figmaSentinel.test.mjs`

- **Asserts (three separate checks in one file — mixed risk):**
  1. The raw `'DEFERRED EVIDENCE'` string literal is defined exactly once, in
     `uxEvidence/uxEvidenceSentinel.mjs`.
  2. `promptDrafting/phase1ArtifactRequirements.mjs` uses the
     `DEFERRED_EVIDENCE_SENTINEL` identifier (not a second raw literal).
  3. (Separately, discovery-based) no `.mjs` file anywhere under
     `scripts/lib/` (except the sentinel's own source) contains the bare
     `'DEFERRED EVIDENCE'` substring.
- **Hardcoded paths:** `uxEvidence/uxEvidenceSentinel.mjs` and
  `promptDrafting/phase1ArtifactRequirements.mjs` for checks 1–2.
- **Batch 7/8 risk:** none directly — neither named file is `refine.mjs` or
  `runPhase.mjs`, and neither is in scope for batches 7/8. **Same defect
  class, different subsystem, flagged for whoever later decomposes
  `promptDrafting/`:** check 2 is a *positive* assertion
  (`promptSrc.toContain('DEFERRED_EVIDENCE_SENTINEL')`) against one hardcoded
  path. If the figma-provisional branch that consumes the sentinel is moved
  out of `phase1ArtifactRequirements.mjs` into a new leaf, and a pointer
  comment mentioning the identifier name is left behind (exactly the pattern
  that hollowed `runPhase2_5.mjs` in batch 6), check 2 would keep passing on
  the comment text alone. Check 3's discovery-based sweep provides a partial
  backstop for the *negative* half of the invariant (no second raw literal
  anywhere), but nothing backstops the *positive* half (the real consumer
  still imports and uses the identifier) once the file moves.
- **Discovery-based instead?** Check 3 already is, and should stay the
  primary guard. Checks 1–2 are cheap to leave as-is (they exist to make a
  *first* failure legible — "here's which two files to look at" — rather
  than to be the last line of defense); the real backstop is check 3. No
  action needed unless/until `phase1ArtifactRequirements.mjs` is decomposed.

### 5. `scripts/test/runPhase.phase4aAssemblyLog.test.mjs` (the `writePhase4aAssemblyLog` source-pin, lines ~219–227)

- **Asserts:** `writePhase4aAssemblyLog` inside `runPhase.mjs` uses
  `writeJsonAtomic(...)`, never the plain, non-atomic `writeJson(...)` —
  regression coverage for a fix-round finding about crash-safe writes.
- **Hardcoded path:** `join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')`,
  read as text; the function body is located with
  `source.indexOf('async function writePhase4aAssemblyLog')` and sliced to
  its closing brace.
- **Batch 7/8 risk:** **Yes, directly — `runPhase.mjs` is batch 8's target,**
  but this one is a different failure shape than the hollowing pattern above,
  and lower priority for that reason. It is a **single-file, single-function
  source-pin**, not a multi-file enumeration with a silently-satisfiable
  negative assertion. If batch 8 extracts `writePhase4aAssemblyLog` into a
  leaf module, `source.indexOf(...)` returns `-1` and
  `expect(fnStart).toBeGreaterThan(-1)` **fails loudly** — unless a
  same-named wrapper function is left behind in `runPhase.mjs` that still
  textually contains `writeJsonAtomic(` (in which case it would coincidentally
  still pass, correctly, since the wrapper genuinely does call the atomic
  writer). Either way this guard forces batch 8 to notice and either update
  the hardcoded path/function name or confirm the extracted function still
  satisfies the same contract — it does not silently rot the way
  `activeSourceContract.test.mjs` did. Listed here so batch 8's implementer
  isn't surprised by the RED, not because it needs a pre-emptive fix.
- **Discovery-based instead?** Not worth it. This is a narrow, one-off
  regression pin for one function's implementation detail; a repo-wide sweep
  for "uses `writeJsonAtomic` not `writeJson`" would be a reasonable future
  guard on its own merits, but converting this specific test would just move
  the same hardcoded function name into a different hardcoded place.

### 6. `test-support/tests/qpoRatchetGraphAnalysis.test.mjs` (line ~104) — not a real risk, included for completeness

- **Asserts:** the ratchet's own pure `findReverseDependencies` graph
  function (no filesystem I/O) behaves correctly against **inline synthetic
  fixture data**.
- **"Hardcoded paths":** `const entrypoints = ['lib/runPhase.mjs', 'lib/refine.mjs']`
  — but these are fixture *strings* standing in for graph node IDs in a unit
  test of pure graph math, not real paths read from disk.
- **Batch 7/8 risk:** none. This test doesn't read `refine.mjs` or
  `runPhase.mjs` from disk at all, so renaming, moving, or gutting either
  file on disk has zero effect on it. Flagged only because it superficially
  matches the search pattern the task asked for; verified and ruled out.

### 7. `test-support/qpo-ratchet/graphAnalysis.mjs` → `CENTRAL_ENTRYPOINTS` — production infrastructure, not a test, included for context

- **What it is:** a small hardcoded list (`runPhase.mjs`, `refine.mjs`, plus
  four top-level CLI scripts) used as the *roots* for a real reverse-dependency
  check the ratchet CLI runs over the actual, discovered import graph
  (`buildImportGraph` walks the filesystem; `CENTRAL_ENTRYPOINTS` only seeds
  which nodes must have zero incoming edges from production code).
- **Why this enumeration is fine, not fragile:** the assertion being made —
  "nothing else in production scope may import `runPhase.mjs` or `refine.mjs`"
  — is inherently about those two specific files' *identity* as the
  dispatcher roots. There is nothing to discover here; the graph edges
  themselves are discovered by walking the tree, and only the root set is
  named. This is the correct shape for this kind of check, unlike a
  content-scan enumeration.
- **Limitation worth knowing:** this protects the two files' role as
  *import roots* (nothing imports them), not their *content* (what policy
  comments or logic they contain). It would not have caught, and does not
  substitute for, the `activeSourceContract.test.mjs` class of bug.

---

## Already-safe patterns worth reusing

These were checked and found to already use directory-walking discovery
rather than enumeration — cite them as the template when fixing something in
this document, or when adding a new guard:

- **`scripts/test/skillGovernance/noFeatureCoupling.test.mjs`** +
  **`noFeatureCoupling.guard.test.mjs`** — `scanForForbiddenTokens(LIB_DIR,
  TOKENS_FILE)` recursively scans all of `scripts/lib/**/*.{mjs,sh}` for a
  token list; immune to any file being moved or renamed within `lib/`.
- **`test-support/tests/qpoRatchetFacadeImports.test.mjs`** (plus the ratchet
  CLI it backs, `test-support/qpo-ratchet/*`) — builds the real import graph
  from the committed tree and flags any consumer importing a name through a
  re-export facade rather than its physical home, baselined like every other
  ratchet finding. This is general decomposition-drift infrastructure and
  will keep working across batches 7–9 without modification — but it catches
  *structural* facade-routing drift, not *prose/policy-comment* drift, so it
  is a complement to (not a substitute for) mutation-testing guards like
  `activeSourceContract.test.mjs`.
- **`test-support/tests/testPathResolution.test.mjs`** and
  **`testFixtureIsolation.test.mjs`** — both discover the test files they
  scan via `git ls-files '*.test.mjs'` rather than a hardcoded list.

## Recommendation for batch 7 — DONE

Batch 7 landed. `prepareRefineCapabilityEvidence`'s extraction (step 4) and
its call site's further move (step 8) both updated `SOURCES` and were both
mutation-proved in the same commit as the code move, per the recipe above.
See item 1's inventory entry for the full account, including the
step-8 case this document did not originally anticipate.

No other guard in this inventory required a pre-emptive change for batch 7 —
items 3–5 (as numbered before batch 7) were flagged as things to watch during
review, not things to fix now, and remain accurate for batch 8/9.
