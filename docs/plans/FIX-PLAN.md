# Plan: fix the three qa-plan-orchestrator pipeline defects recorded in HANDOFF.md

Source: `HANDOFF.md` — Gotcha 9 (`--refine` orphan-append), Gap A (sibling citations don't
stick), Gap B (equivalence-collapse evidence laundering), plus Gotchas 1, 2 and 7 (the three
self-contained code defects from "Gotchas & landmines"; scope confirmed with the operator).
All six were worked around by hand for BCIN-8194; none is fixed in the pipeline.

Triage of the remaining gotchas, deliberately excluded: **#3** (fixture gate rejecting
free-text evidence) and **#5** (phase-6 no-op ban) are working as designed — the friction is
prompt/error-message quality, not logic; **#4** (risk-oracle leaf isolation) and **#6**
(sidecar forced emission) are real defects held back because each carries a design decision
and a wider blast radius; **#8** (git ops on the main checkout) is operator discipline with
no code surface.

## Context

### D1 — section placement is markdown-grammar-blind (Gotcha 9 + the 2026-07-24 XF bug)

Real drafts use a **mixed grammar**, measured on this run's own artifacts:

| Shape | Used for | Example |
|---|---|---|
| `## H2` / `### H3` | Pre-Requisites, Common Setup, Journey Synthesis Table, XF audit | `qa_plan_final.md:21` `## Pre-Requisites`, `:23` `### Test Users` |
| indent-0 bullet | canonical category layers | `qa_plan_final.md:82` `- Core Functional Flows` |
| indent-4 bullet | subcategories | 35 `-` + 6 `*` |
| indent-8 bullet | scenario lines | **40 `*`, 0 `-`** |
| indent ≥12 bullet | steps / oracles | `-` |

Two independent placement engines each assume a *single* grammar, so both fall through to
an EOF append:

**D1a — `--refine` apply.** `findSectionInsertionPoint`
([applyRefineBlocks.mjs:51-69](../../skills/qa-plan-orchestrator/scripts/lib/refine/applyRefineBlocks.mjs:51))
scans `BULLET_RE` lines only. A disposition targeting `Pre-Requisites` / `Test Users` can
never match a heading-shaped section → `null` → `insertAddBlock` appends a duplicate bullet
section at EOF ([:78](../../skills/qa-plan-orchestrator/scripts/lib/refine/applyRefineBlocks.mjs:78)).

**D1b — partial match also EOF-appends.** Category found at indent 0 but subcategory absent
still returns `null`, so a whole **duplicate category** lands at EOF instead of a new
subcategory under the existing one. This is what produced the second orphan
(`- Out of Scope / Assumptions`, whose real home is the bullet at `qa_plan_final.md:429`).

**D1c — marker hardcoded.** `buildScenarioLines` / `buildAddBlock`
([:34](../../skills/qa-plan-orchestrator/scripts/lib/refine/applyRefineBlocks.mjs:34),
[:44](../../skills/qa-plan-orchestrator/scripts/lib/refine/applyRefineBlocks.mjs:44)) always emit
`- `. Every refine-added scenario therefore lands as `- <P#>` in a document where all 40
scenario lines are `* <P#>`.

**D1d — added scenarios have no steps or oracles.** `buildScenarioLines` renders only the
title plus an optional `Applies to:` line, and the disposition schema
([refineDispositions.mjs:26-41](../../skills/qa-plan-orchestrator/scripts/lib/refine/refineDispositions.mjs:26))
has no steps field at all — the agent has nowhere to put them. A refine-added scenario is
structurally unexecutable by construction.

**D1e — nothing lints the output.** `parseLintBaseline`
([:12-23](../../skills/qa-plan-orchestrator/scripts/lib/refine/parseLintBaseline.mjs:12)) checks
only `indent % 4`, and runs only on the **baseline** at step 0
([refine.mjs:44-48](../../skills/qa-plan-orchestrator/scripts/lib/refine.mjs:44)) — never on the
assembled plan before `commitRefinedRound` writes it. `- <P1>` at indent 8 is `8 % 4 === 0`,
so the corruption passes both `REFINE_APPLIED` and the next run's `REFINE_NOOP`.

**Same defect, second engine (verified live, not inferred).** `mergeInjections`
([mergeXfInjections.mjs:29-39](../../skills/qa-plan-orchestrator/scripts/lib/xfAudit/mergeXfInjections.mjs:29))
matches `^## <category>` only, and `insertCanonicalSection`
([:46,:69](../../skills/qa-plan-orchestrator/scripts/lib/xfAudit/mergeXfInjections.mjs:46)) hunts
for `##`-shaped anchors before appending at EOF. Evidence from this run:
`drafts/qa_plan_phase4_5_r1.md` contains **both** `- Core Functional Flows` (line 67, the
real category) **and** `## Core Functional Flows` (line 429 of a 444-line file, appended
after `## Journey Synthesis Table`). That is the 2026-07-24 hand-fixed bug, still live.

### D2 — Gap A: sibling citations are instructed but never enforced

`siblingPlansBlock`
([spineResolverPromptBlocks.mjs:41](../../skills/qa-plan-orchestrator/scripts/lib/spine/spineResolverPromptBlocks.mjs:41))
tells the resolver a sibling-justified row MUST carry `sibling:<page-id>#page`. Nothing
checks that it did. The detection half already works correctly:
`deriveSiblingSourceAccounting`
([provenance.mjs:122-129](../../skills/qa-plan-orchestrator/scripts/lib/sibling/provenance.mjs:122))
emits `outcome: "empty"` when zero rows cite a selected artifact — and it did, for 5 fetched
and selected Confluence pages. But `empty` is inert: only the *capability* source has a
"required means consumed" gate (`validateRequiredCapabilityConsumption`,
[spineCompletenessContract.mjs:55-66](../../skills/qa-plan-orchestrator/scripts/lib/spine/spineCompletenessContract.mjs:55)).
Invalid sibling tokens hard-fail; *absent* ones cost nothing.

### D3 — Gap B: the collapse rubric checks citation resolvability, not topical support

`review-rubric-phase5a.md:496-530` requires every `evidence_ids` entry on a `collapsed`
value to "resolve against the frozen inventory". Resolution is all that is checked, and
resolution is exactly what a misattributed citation passes: `review_notes_BCIN-8194.md:394`
cited PR-23871 (the *privilege* PR) as evidence for a *content-type default* equivalence
claim, and `:396` cited `confluence §3.1.1.3` — the section that proves Document is **not**
equivalent — as if it supported the collapse. Both resolve; both are about something else.
The primitive for a stronger check already exists: `fixtureFeasibilityGate.mjs:41-44` splits
`artifact.md#fragment` and asserts `content.includes(fragment)`.

### D4 — Gotcha 1: phase 2.5 cannot converge under `SPAWN_BRIDGE=orchestrator`

`dispatchAttempt`
([siblingSpineGate.mjs:122-134](../../skills/qa-plan-orchestrator/scripts/lib/spine/siblingSpineGate.mjs:122))
calls `attemptIdFactory()` — defaulted to `randomUUID`
([:168](../../skills/qa-plan-orchestrator/scripts/lib/spine/siblingSpineGate.mjs:168)) — on **every
invocation**, and the resulting `attemptId` is baked into `paths.path`, which is
`runSingleAgent`'s cache key. So each `--resume` asks for a file at a brand-new UUID path,
misses the cache, re-dispatches, and re-throws `OrchestratorSpawnSignal`. The attempt the
previous round actually wrote is orphaned at its old path and never read again. The loop only
ends when `decideSiblingSpineGate` returns `reuse`/`grandfather`
([:173,:182](../../skills/qa-plan-orchestrator/scripts/lib/spine/siblingSpineGate.mjs:173)), which
is why hand-stamping `sibling_manifest_digest` — the field `dispatchAttempt` itself injects at
[:156](../../skills/qa-plan-orchestrator/scripts/lib/spine/siblingSpineGate.mjs:156) — was the only
exit.

Note the rejection path already renames a bad attempt to `<id>.invalid.json`
(`markAttemptInvalid`,
[:108-111](../../skills/qa-plan-orchestrator/scripts/lib/spine/siblingSpineGate.mjs:108)). That
rename is a durable, monotonic record of "this attempt was rejected" — the exact signal a
deterministic id needs in order to advance only when it should.

### D5 — Gotcha 2: spine value-form flip between phases

`spineCoverageValidator.mjs` builds `new Set(d.values || [])`
([:8](../../skills/qa-plan-orchestrator/scripts/lib/spine/spineCoverageValidator.mjs:8)) and
compares members directly against scenario strings
([:89,:125](../../skills/qa-plan-orchestrator/scripts/lib/spine/spineCoverageValidator.mjs:89)). Fed
Task-4B object-form values (`{value, role, feasibility, observability}`) every membership test
fails — the Set holds objects, stringifying to `[object Object]`. Phase 5a's fixture gate and
phase 7's emission need that same object form, so the two consumers genuinely disagree about
the shape, and the run had to be hand-normalized between 5b and 6.

`spineValueString(entry)`
([spineValueNormalizers.mjs:31](../../skills/qa-plan-orchestrator/scripts/lib/spine/spineValueNormalizers.mjs:31))
already accepts both forms. Nothing calls it at this boundary.

### D6 — Gotcha 7: the classifier handshake is a three-way path disagreement

| Side | Path it believes in |
|---|---|
| Prompt ([objectsManifestPrompt.mjs:11,24](../../skills/qa-plan-orchestrator/scripts/lib/objectsManifestPrompt.mjs:11)) | run-root `objects_to_create.json` |
| Agent role doc ([qa-dep-classifier.agent.md:17-19](../../.claude/agents/qa-dep-classifier.agent.md:17)) | `.staging/objects-to-create/classifier-output.json`, "**never** … at the run root" |
| Emitter ([objectsManifestEmitter.mjs:164,170](../../skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs:164)) | waits on run-root; `runSingleAgent`'s cache key is a *third* path, `objects_classifier_output.md` |

The role doc is the agent's system prompt, so it wins over the task prompt: the agent writes
staging, the emitter's `existsSync(outputPath)` check at
[:170](../../skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs:170) fails, and the
inline text fallback at [:173](../../skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs:173)
has no output to parse on the orchestrator path — so the emitter reports
`produced no objects_to_create.json` while a perfectly good manifest sits in `.staging/`.
Hence the hand-copy plus hand-writing `objects_classifier_output.md`.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Section placement | One shared grammar-aware locator in `scenarioOps/`, consumed by both `--refine` and XF injection | Fix each engine separately | Low — locator is pure; a caller can revert to its own logic |
| Placement fallback | 3-tier: exact cat+subcat → category-only (new subcat inside it) → new section appended. EOF append kept as last resort | Hard-fail when no section matches | Low; but hard-fail would halt runs the current code silently corrupts — revisit if the lint proves noisy |
| Marker/indent | Derived from the **destination section's** existing children, falling back to a document-wide per-depth majority | Pin `* ` at depth 8 as a constant | Low — swap one pure fn |
| D1d steps | Extend the disposition schema with a **required** `steps[]` on `add` rows (breaking for in-flight `refine_dispositions.json`) | Optional field; render what's there | Medium — a required field invalidates cached disposition files mid-run; mitigate by treating a legacy row with no `steps` as a lint warning for one release |
| D2 enforcement | **Bounded** redo: one feedback round, then downgrade to a recorded warning | Hard gate mirroring `CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED` | Medium — but **D4 lands first and removes the reason for the bound**. Re-evaluate after D4: with a convergent resolver a hard gate becomes viable |
| D3 enforcement | Mechanical **term-overlap advisory** + rubric change demanding a verbatim quote | Full LLM "does this citation support this claim?" judge | Low for the advisory; the judge is the escalation if overlap proves too weak |
| D4 attempt id | Deterministic: `sha256(manifest digest + generation id)` truncated, suffixed with the count of `*.invalid.json` already in the generation dir | Reuse a single fixed id per generation; or persist the id in a sidecar file | Low — `attemptIdFactory` stays injectable, so reverting is a one-line default swap. The rejected-count suffix is the load-bearing part: it advances the id **only** on rejection, so a resume reuses the cached attempt while a rejected attempt is never re-offered |
| D5 normalization site | Normalize **on read**, inside `spineCoverageValidator` via the existing `spineValueString` | A destructive normalize step between phases 5b and 6 (what was done by hand) | Low — read-side normalization leaves `coverage_spine.json` untouched, so phases 5a/7 keep object-form and no phase-ordering constraint is created. A destructive step would have to be undone before phase 7 |
| D6 source of truth | `.staging/…/classifier-output.json` — emitter reads staging, validates, then atomically writes run-root itself | Change the role doc to write run-root and delete staging | Low—medium. Staging chosen because the role doc's prohibition is explicit and staging keeps the agent's raw output separable from the emitter's validated deliverable. Reversing means editing the role doc, the prompt, and the emitter together |

## Assumptions & open questions

1. **Assumed:** all six defects are to be fixed in the skill, not re-worked around for
   BCIN-8194 — the plan's own output is already hand-corrected and promoted.
2. **Assumed:** no regeneration of `output/qa-plan-orchestrator/BCIN-8194/` is wanted as part
   of this; the run dir is gitignored and its plan is final. D1's fix is validated on
   fixtures plus a replay of the recorded corruption, not by re-running BCIN-8194.
3. **Open (non-blocking, D1d):** whether to make `steps[]` required immediately or warn for
   one release. Plan assumes required + a one-release grace warning; say the word to flip it.
4. **Open (non-blocking, D2):** whether a sibling-citation miss should also annotate
   `qa_plan_final.md` (so a reader knows 5 sibling plans were fetched and unused), or stay in
   `coverage_spine.json`'s `source_accounting` only. Plan assumes spine-only.
5. **Assumed (D4):** existing attempt files under
   `coverage_spine_resolution_attempts/<generation>/` are disposable. A deterministic id
   scheme will not find UUID-named leftovers from prior runs, so those become inert
   (harmless) rather than migrated. If any run must resume *across* this change, its
   in-flight attempt has to be renamed by hand once — flagged rather than engineered around,
   since BCIN-8194 is finalized and no other run is mid-flight.
6. **Assumed (D6):** no consumer outside the orchestrator reads
   `.staging/objects-to-create/classifier-output.json` directly. Verified for
   `qa-browser-test`, which consumes run-root `objects_to_create.json`; re-check before
   merge if another skill has since taken a dependency.

## Steps

TDD throughout (repo CLAUDE.md): each step writes the failing test first.

### D1 — grammar-aware section placement (highest priority: silent corruption, struck twice)

1. **New pure module** `scripts/lib/scenarioOps/sectionLocator.mjs` +
   `scripts/test/scenarioOps/sectionLocator.test.mjs`:
   - `parseSectionTree(lines)` → nodes `{ kind: 'heading'|'bullet', depth, title, start, end, childIndent, childMarker }`,
     recognising ATX headings and indent-based bullets in one pass.
   - `locateSection(tree, { category, subcategory })` → `{ tier: 'exact'|'category'|'none', insertAt, childIndent, childMarker }`.
   - `detectMarkerByDepth(lines)` → per-depth majority marker, the fallback when a
     destination section has no existing children.
   Test fixtures taken verbatim from the real mixed grammar (`## Pre-Requisites` /
   `### Test Users`; `- Core Functional Flows` / `    - Edit-Mode Delivery Constraints`).
2. **Rewire `--refine`.** `applyRefineBlocks.mjs`: replace `findSectionInsertionPoint` with
   `locateSection`; render via the returned `childIndent`/`childMarker`; add the tier-2
   branch that inserts a new subcategory *inside* a matched category. Regression test that
   replays the BCIN-8194 corruption: given the pre-refine baseline plus the two `add`
   dispositions, assert zero duplicate top-level sections and `* <P1>` at indent 8.
3. **Rewire XF injection.** `mergeXfInjections.mjs`: `mergeInjections` /
   `insertCanonicalSection` locate through the same tree instead of `^##` regexes. Test
   pinned on the live artifact shape — a draft whose canonical layers are indent-0 bullets
   must receive the XF scenario *inside* `- Core Functional Flows`, and must not grow a
   `## Core Functional Flows` at EOF.
4. **D1d — steps on `add` rows.** Extend `validateDispositionRowShape`
   (`refineDispositions.mjs`) with `steps[]` (`{ action, expected }`, ≥1 for `add`); render
   them nested at `childIndent + 4`. Update `.claude/agents/qa-refine-diff.agent.md` **and**
   its `.github/agents/` mirror with the new schema + an explicit "an `add` with no steps is
   rejected" rule.
5. **D1e — output-side lint.** New `scripts/lib/refine/lintRefinedPlan.mjs`, called from
   `assembleRefinedPlan.mjs` *before* the preservation validators, failing
   `REFINE_VALIDATION_FAILED` on: (a) a section title appearing at top level more than once,
   (b) a scenario line whose marker disagrees with its depth's majority, (c) a scenario line
   with no step children. Add the same duplicate-section check to
   `parseLintBaseline` so a hand-edit that introduces one is caught at step 0 too.

### D4 — convergent phase-2.5 attempt ids (do this **before** D2)

6. `siblingSpineGate.mjs`: replace the `randomUUID` default with
   `deterministicAttemptId({ manifestDigest, generationId, rejectedCount })` — a truncated
   `sha256` of digest + generation, suffixed `-r<rejectedCount>`. `rejectedCount` is read
   from the generation dir as the number of existing `*.invalid.json` files, so the id
   advances **only** when `markAttemptInvalid` has renamed a prior attempt. `attemptIdFactory`
   stays an injectable parameter for tests.
7. Tests (`scripts/test/spine/siblingSpineGate.test.mjs`): (a) two successive
   `resolveSiblingSpine` calls with the same manifest produce the **same** attempt path — the
   regression that pins convergence; (b) after `markAttemptInvalid`, the next call produces a
   **different** path, so a rejected attempt is never re-offered; (c) a subprocess resume test
   under a stubbed orchestrator bridge reaches a resolved spine in 2 passes instead of looping.

### D5 — spine value-form tolerated on read

8. `spineCoverageValidator.mjs`: map every `d.values` read through `spineValueString` (line 8's
   Set construction and the direct comparisons at :89/:125). No spine mutation, no phase
   ordering constraint — phases 5a/7 keep object-form. Test with a spine carrying object-form
   values asserting identical results to the bare-string equivalent, plus a mixed-form spine.

### D6 — one classifier handshake path

9. `objectsManifestEmitter.mjs`: treat `.staging/objects-to-create/classifier-output.json` as
   the agent's declared output — pass it as `runSingleAgent`'s output path, then on resume
   read it, validate, and **atomically write run-root `objects_to_create.json` from the
   emitter** (not the agent). The emitter also writes `objects_classifier_output.md` itself
   rather than depending on the agent to produce the handshake file. Keep the inline
   non-orchestrator text fallback intact.
10. Align the other two sides: `objectsManifestPrompt.mjs:11,24` names the staging path; the
    role doc's existing prohibition then agrees with both. Mirror the role-doc edit into
    `.github/agents/qa-dep-classifier.agent.md`. Test: an orchestrator-path resume where the
    agent writes **only** staging ends with a valid run-root manifest and a written response
    log — today that case reports `produced no objects_to_create.json`.

### D2 — sibling-citation enforcement (bounded; revisit after D4)

11. `spineCompletenessContract.mjs`: new `validateSiblingConsumption({ manifest, accounting, attempted })`
   → `SIBLING_EVIDENCE_NOT_CITED` when the manifest selected ≥1 artifact and accounting is
   `empty`. Wire into `finalizeSpineContract`'s `buildFinalResult` as a **soft** diagnostic.
12. `runPhase2_5.mjs`: on that diagnostic and only when no sibling-feedback round has run yet,
   write `context/phase2_5_round_feedback.md` (the existing mechanism —
   `validationRunner.mjs:80`, `spawnRoundFeedback.mjs:19`) naming the selected pages and the
   exact token form, and re-dispatch once. Second occurrence → record the warning, stamp
   `source_accounting.sibling_plans.reason` with "resolver did not cite after 1 feedback
    round", and proceed. The one-shot bound is what keeps Gotcha 1 from becoming an infinite
    resolve loop — **with D4 landed, re-evaluate whether this can simply be a hard gate**;
    the bound exists only because the resolver could not converge.
13. Strengthen `siblingPlansBlock` with a worked example (a full dimension object carrying
   `"source": "sibling:123456789#page — <why>"`), matching how `capabilityBlock` states its
   rejection consequence.

### D3 — evidence-support check for collapse claims

14. New pure `scripts/lib/spine/collapseEvidenceTopicality.mjs`: for each `collapsed` value,
   resolve every `evidence_ids` entry to its artifact text (reusing the
   `artifact.md#fragment` splitter from `fixtureFeasibilityGate.mjs:41-44`) and compute
   term overlap between the cited span and the claim's dimension id + value + `reason`.
   Below threshold → advisory `COLLAPSE_EVIDENCE_OFF_TOPIC` naming dimension, value, and
   citation. Advisory, not blocking — it feeds the reviewer rather than halting a run.
15. `review-rubric-phase5a.md` "Value Class Integrity Audit": require the `evidence` cell to
    carry a **verbatim quoted span** from the cited artifact, not just the citation id; add
    an explicit instruction to fail the row when the cited text is about a different
    mechanism than the claim, with the BCIN-8194 Document/Dashboard case as the worked
    counter-example. Surface step 9's advisories into the reviewer's input.

## Verification

| Outcome | Proving command |
|---|---|
| Every new/changed unit is red-then-green | `npx vitest run skills/qa-plan-orchestrator/scripts/test/scenarioOps/ skills/qa-plan-orchestrator/scripts/test/refine/ skills/qa-plan-orchestrator/scripts/test/xfAudit/ skills/qa-plan-orchestrator/scripts/test/spine/` |
| No regression across the skill | `npx vitest run skills/qa-plan-orchestrator/` (expect the pre-existing env-related failures noted in memory; compare against a baseline run captured before any edit) |
| D1 replay — the recorded corruption cannot recur | New test feeding the archived pre-refine baseline + the 2 real `add` dispositions through `editScenarioBlocks`; asserts 0 duplicate top-level sections, scenario rendered under `Security / Privilege-Gated Visibility` at indent 8 with `*`, steps present |
| D1 XF replay | New test feeding a bullet-category draft through `mergeInjections`; asserts no `^## Core Functional Flows` in the output and the scenario nested under the existing bullet |
| D1e tripwire actually fires | Test asserting `lintRefinedPlan` rejects the exact corrupt output shape (`- <P1>` at indent 8 + duplicate `Pre-Requisites`) that `REFINE_APPLIED` + `REFINE_NOOP` both passed |
| CLI end-to-end still green | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cliMatrix.refine.test.mjs skills/qa-plan-orchestrator/scripts/test/refine.runSmoke.test.mjs` |
| D2 gate does not loop | Test: two consecutive finalize calls with zero citations → feedback round once, warning + proceed on the second |
| **D4 converges** — the hand-stamp is no longer needed | Subprocess test: a phase-2.5 run under a stubbed orchestrator bridge, with a v2 sibling manifest and a spine lacking `sibling_manifest_digest`, reaches a written `coverage_spine.json` in 2 passes. Today's behavior (unbounded re-dispatch) is the pinned "before" |
| D4 still rejects bad attempts | Test: `markAttemptInvalid` → next attempt id differs → the invalid attempt is never re-read |
| **D5** — object-form spine passes phase 6 | Test: `validateSpineCoverage` / `validateVocabulary` return identical results for object-form, bare-string, and mixed-form spines; plus an assertion that `coverage_spine.json` bytes are unchanged by a phase-6 run |
| **D6** — staged-only agent output still yields a manifest | Test: orchestrator resume where the agent writes only `.staging/…/classifier-output.json` ends with a valid run-root `objects_to_create.json` **and** `objects_classifier_output.md`; asserts the pre-fix error string `produced no objects_to_create.json` is gone |
| D6 three-way alignment | `grep` assertion in the skill-governance test that the prompt, the role doc, and both agent mirrors name the same staging path |

Run from the **main repo** (`node_modules` and `.env` live there), Node 22+ via nvm.

## Out of scope

- Regenerating `output/qa-plan-orchestrator/BCIN-8194/` or its XMind companions.
- **Gotcha 3** (fixture gate rejects free-text evidence) and **Gotcha 5** (phase-6 no-op ban)
  — both working as designed. The friction is error-message and prompt quality; relaxing
  either weakens a gate that is currently doing its job.
- **Gotcha 4** (risk-oracle leaf isolation) — real fragility (`" | "`-joined sibling
  `expected` leaves let a pollutant flip the classification), but it touches the classifier
  all 11 risk vectors depend on. Deferred pending a decision on whether to restructure oracle
  parsing rather than patch the join.
- **Gotcha 6** (phase-7 sidecar forced emission with no deferral state,
  [executionContractEmission.mjs:143](../../skills/qa-plan-orchestrator/scripts/lib/execution/executionContractEmission.mjs:143))
  — a real defect, but the fix adds a new contract state that `qa-browser-test` must also
  understand, so it needs its own cross-skill design pass. The sidecar being unbuildable at
  planning time is *correct*; having no way to say so is the bug.
- **Gotcha 8** (git ops on the main checkout) — operator discipline, no code surface.
- The Feishu notification (HANDOFF Remaining 1) and the wiki ingest advisory (Remaining 3).
