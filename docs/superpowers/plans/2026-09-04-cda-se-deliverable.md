# Plan: CDA SE deliverable — introducing PR or smoking-gun code

## Context (required)

BCVE-10340 showed the skill can already *sometimes* find useful code (`ssf@0.8.1` `write_date` case 115 wraps `59.673s` to `00` without carrying a minute). It does not *require* an SE-usable deliverable, and the two forks the user asked for are not first-class:

| User want | What exists today | What happened on BCVE-10340 |
|---|---|---|
| If regression, find the introducing PR | `inspect.md` §8 hunts Jira Integration comments then `gh search prs "<ISSUE-KEY>"` with titles `^ISSUE-KEY[;:]` (`skills/customer-defect-analysis/references/inspect.md:344-366`; `skills/jira-cli/references/strategyagile.md:46-66`). Role `introducing` still needs `proven-regression` + `established` + parent-diff / deploy / counterfactual gates (`classify.md:77-92`, `proof-validation.mjs:103-130`). | `gh search prs BCVE-10340` was empty. The mechanism lives in vendored SSF, not a ticket-titled PR. Hunt never blamed `ssf.js`. |
| If not a regression, find the smoking gun in code for the SE | **Code-path findings** is a short free-form H3 (`jira-comment.md:63-65`, `SKILL.md:148-149`: “Keep **Code-path findings** short”). `analysis/code-notes.md` is unvalidated prose. `candidateChanges` may be `[]`. | Live `rv=0.006246217131634` → `SSF.format("hh:mm:ss")` = `00:08:00`. Call chain and wrap line were written into the draft, then **live post failed** because console was empty (`runtime-evidence.mjs:96-117` requires nonempty correlated network *and* console). |

Source search is still example-driven (`rg 'rebuildDocument|mojoRWManipulation|Filter Panel'` in `inspect.md:295-307`), not driven by the reproduced symptom or the live value. RCA is gated on valid runtime evidence (`inspect.md:324`, `rca-gate.mjs:8-18`), so a pure UI-label bug with no console error never officially starts the code hunt even when the operator already confirmed reproduction.

Current enhancement plan (`docs/superpowers/plans/2026-09-04-customer-defect-analysis-enhancement.md`) stops at intake, inventory-first repro, failureLayer, team routing, and the Jira scaffold. It does not add an SE deliverable fork. This work is the next stage on integration branch `codex/customer-defect-analysis-enhancement` (stage 8).

BCVE-10340 Jira comment is refreshed on disk and still unpublished. This plan does not itself post BCVE-10340.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| SE deliverable fork | After diagnosis-only RCA, persist exactly one of: `introducing-candidate` (only when `changeStatus` is `proven-regression` or `suspected-regression` *and* a hunt ran), `smoking-gun` (located mechanism in local/cloned source), or `unresolved-se` (named gap + next lookup). Reproduce-and-diagnose Jira drafts must project that record. | Keep free-form Code-path findings and empty `candidateChanges` | Medium: new artifacts, validators, fixtures |
| Where the hunt starts | Ticket-key PR search remains step 1. If that is empty, hunt **from the smoking-gun file** (`git log -S` / blame / parent diff of the demonstrated line), not from the Jira key. Empty ticket-key search is not “no introducing PR”. | Keep ticket-key search as the only hunt | Low-medium: inspect procedure + hunt tests |
| Introducing-PR proof | Do **not** weaken `introducing` gates. A blame hit is at most `unproven` / `related` until good/bad window, parent diff, deploy, mechanism, and counterfactual all pass. | Auto-label blame as introducing | High: would re-open overclaim bugs |
| Smoking-gun shape | Small JSON `analysis/smoking-gun.json`: `status`, `repository`, `path`, `symbol`, `locator` (run-root capture of the snippet, not a live Git path), `liveInput`, `observedOutput`, `expectedOutput`, `seNextCheck`, `evidence[]`. Status `located` requires a captured snippet file under `analysis/`. | Only tighten Code-path prose | Low: schema is additive |
| Jira projection | Keep heading **Code-path findings**. When `located`, it must contain repository/path/symbol plus the live input→observed/expected output and the SE next check (unit/bisect). Causal vocabulary stays illegal outside Investigation result / Regression assessment. | Add a new H3 “Smoking gun” | Medium: heading contract and every fixture |
| Empty console vs publish | **In this stage, keep the current fail-closed runtime pair.** Do not invent console rows. SE deliverable is required *in addition to* existing preflight, not instead of it. A follow-up may add `consoleOutcome: none-emitted` once a settled network capture of the failing action exists. | Let empty console pass when smoking-gun is located | Medium: runtime-evidence validator and inspect.md wait loop |

## Assumptions & open questions (required)

Assumptions:

- Diagnosis stays diagnosis-only. No product patch, branch, or PR in `mojojs` / `web-dossier`.
- `diagnosing-bugs` is not modified; CDA continues to invoke it in diagnosis-only mode.
- Artifact-only mode does not require a smoking gun (no in-house code path). It may still record `unresolved-se` with a next lookup.
- Live Git paths under `~/Documents/Repository` are not publish evidence locators. Capture a snippet into `analysis/` (same pattern as `analysis/code-notes.md` today).
- BCVE-10340 remains the eyeball fixture for the non-regression fork: smoking gun is `write_date` case 115, not an introducing PR.

Open questions: none that block implementation. The empty-console publish follow-up is explicitly out of this stage’s mandatory scope (see Decisions).

## Out of scope (required)

- Weakening `introducing` / `proven-regression` / `established` proof gates.
- Auto-fixing product source or opening a product PR.
- Changing `diagnosing-bugs` or `jira-cli`.
- Allowing empty/fake console streams to satisfy runtime evidence.
- Posting BCVE-10340 as part of this enhancement.
- Requiring a smoking gun for artifact-only / mobile / configuration skips.

---

## Stages (required for multi-stage work)

**Integration branch:** `codex/customer-defect-analysis-enhancement` — stage branches `codex/customer-defect-analysis-enhancement-s8`, `-s9`. Each implementation slice is an `implementer` subagent, TDD.

### Stage 8 — Smoking-gun record and SE-facing Code-path findings

**Milestone:** A reproduce-and-diagnose run cannot publish with empty Code-path findings. It persists `analysis/smoking-gun.json` that is either `located` (captured snippet + live input/output + SE next check) or `unresolved` (question + next lookup). The Jira **Code-path findings** section is a deterministic projection of that record.

**Branch:** `codex/customer-defect-analysis-enhancement-s8`

**Files touched:**

- `skills/customer-defect-analysis/SKILL.md`
- `skills/customer-defect-analysis/references/inspect.md`
- `skills/customer-defect-analysis/references/jira-comment.md`
- `skills/customer-defect-analysis/templates/jira-comment-draft.md`
- new `skills/customer-defect-analysis/scripts/lib/diagnosis/smoking-gun.mjs`
- `skills/customer-defect-analysis/scripts/lib/publish/workflow-preflight.mjs`
- `skills/customer-defect-analysis/scripts/lib/draft/comment-structure.mjs` (only if projection helper lives here)
- mirrored tests under `skills/customer-defect-analysis/scripts/test/diagnosis/` and `scripts/test/publish/`
- fixtures under `scripts/test/draft/fixtures/`

Planned behavior:

1. After source-resolution, search from the **reproduced symptom and live values**, not the Filter Panel example. Record hits in `analysis/code-notes.md` and a captured snippet file (for BCVE-10340: `analysis/ssf-write-date-case-115.txt` plus `analysis/ssf-live-format.json`).
2. Validate `analysis/smoking-gun.json`:
   - `located`: repository name, relative path, symbol, snippet locator, `liveInput`, `observedOutput`, `expectedOutput`, one `seNextCheck` (≥24 chars), evidence locators that exist under the run root.
   - `unresolved`: `nextLookup` question and evidence that the search was attempted (code-notes or source-resolution).
3. Render **Code-path findings** from that JSON (same exact-match pattern as `renderRecommendedOwnership`). Operator-edited drift fails publish.
4. `inspect.md` §4 replaces the hardcoded `rebuildDocument|Filter Panel` grep with “search the resolved clone for the failing action, metric format, and live raw value”.
5. Do not call the located line an introducing PR. Do not put CLAIM_VOCABULARY in Code-path findings.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Smoking-gun validator | `npx vitest run skills/customer-defect-analysis/scripts/test/diagnosis/smoking-gun.test.mjs` | Exit 0; `located` requires snippet+live I/O+next check; `unresolved` requires nextLookup; Git absolute paths reject |
| A2 | Code-path findings exact projection | `npx vitest run skills/customer-defect-analysis/scripts/test/publish/workflow-preflight.test.mjs skills/customer-defect-analysis/scripts/test/draft` | Exit 0; reproduce-mode publish fails without smoking-gun record or when Code-path findings ≠ renderer; artifact-only still skips it |
| A3 | Causal vocabulary still blocked | `npx vitest run skills/customer-defect-analysis/scripts/test/causation` | Exit 0; existing CLAIM_VOCABULARY and introducing-PR tests pass |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | SE-facing Code-path findings | Open staged BCVE-10340-shaped draft | Names `ssf` `write_date` case 115, live `rv` → `00:08:00` vs expected `00:09:00`, and a unit check the SE can paste | `output/customer-defect-analysis-evals/stage-8/code-path-findings.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Smoking gun is a validated artifact | A1 |
| Jira Code-path findings match that artifact | A2, E1 |
| Non-regression does not claim an introducing PR | A3, E1 |

### Stage 9 — Mechanism-first introducing-PR hunt

**Milestone:** When `changeStatus` is `proven-regression` or `suspected-regression`, publish requires `analysis/candidate-hunt.json` that records (1) ticket-key PR search and (2) if that search is empty, blame/`git log -S` on the smoking-gun file. Candidates land in `causation.json` with real roles. `introducing` still requires the existing proof gates. `no-regression-evidence` must not invent a hunt success; it may record `huntSkippedBecause: no-regression-evidence` and rely on the Stage 8 smoking gun.

**Branch:** `codex/customer-defect-analysis-enhancement-s9`

**Files touched:**

- `skills/customer-defect-analysis/references/inspect.md` §8
- `skills/customer-defect-analysis/references/classify.md`
- new `skills/customer-defect-analysis/scripts/lib/diagnosis/candidate-hunt.mjs`
- `skills/customer-defect-analysis/scripts/lib/causation/proof-validation.mjs` (only if hunt record is cross-checked)
- `skills/customer-defect-analysis/scripts/lib/publish/workflow-preflight.mjs`
- mirrored tests under `scripts/test/diagnosis/` and `scripts/test/causation/`
- `skills/customer-defect-analysis/evals/evals.json`

Planned behavior:

1. Hunt order (must match a recorded command log, not a remembered empty search):
   1. Jira Integration comments (existing).
   2. `gh search prs "<ISSUE-KEY>"` with `^ISSUE-KEY[;:]` (existing).
   3. **If those are empty and smoking-gun is `located`:** `git log -S` / blame on the captured path in the resolved clone; persist the command, exit code, and commit list under `analysis/candidate-hunt/`.
   4. If `gh`/Jira fails, `status: hunt-failed` with stderr locator — never “empty search”.
2. Map each surviving commit/PR to `candidateChanges[]` with role `unproven` until gates pass. Investigation result may name a GitHub pull URL only when role is `introducing` (existing `investigation-claims.mjs:10-41`).
3. For `no-regression-evidence` / `unresolved` changeStatus: do not require candidates. Require Stage 8 smoking gun (or unresolved-se). Optional blame may be stored as discovery, role `related`/`unproven`, not `introducing`.
4. Jira **Recommended next engineering checks** must include, in order:
   - if introducing candidate validated: the PR URL and the counterfactual still owed, if any;
   - else if smoking-gun `located`: the `seNextCheck` (e.g. unit `rv=0.006246217131634` mask `hh:mm:ss` → `00:09:00`);
   - else the hunt/source next lookup.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Hunt validator | `npx vitest run skills/customer-defect-analysis/scripts/test/diagnosis/candidate-hunt.test.mjs` | Exit 0; empty ticket-key search without file-blame is invalid for suspected/proven regression; hunt-failed ≠ empty; no-regression-evidence may skip |
| A2 | Introducing gates unchanged | `npx vitest run skills/customer-defect-analysis/scripts/test/causation` | Exit 0; blame-only candidate cannot be `introducing`; missing mergeDate/window still fails |
| A3 | Publish fork | `npx vitest run skills/customer-defect-analysis/scripts/test/publish/workflow-preflight.test.mjs` | Exit 0; suspected-regression without hunt record fails; no-regression-evidence with located smoking gun passes hunt check |
| A4 | Full CDA tests | `npx vitest run skills/customer-defect-analysis/scripts/test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Regression hunt | Open staged suspected-regression hunt | Ticket-key miss is visible; next step is blame of the smoking-gun file; no PR is called introducing | `output/customer-defect-analysis-evals/stage-9/candidate-hunt.md` |
| E2 | Non-regression SE packet | Open staged BCVE-10340-shaped comment | Code-path findings + next checks give the SE the file, the wrap line, the live serial, and a unit test; no introducing PR | `output/customer-defect-analysis-evals/stage-9/no-regression-se-comment.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Ticket-key miss is not the end of a regression hunt | A1, E1 |
| Introducing remains gated | A2 |
| Non-regression delivers smoking gun, not a fake PR | A3, E2 |

## Final acceptance

Forward evals under the primary checkout `output/customer-defect-analysis-evals/`:

1. Non-regression UI-label case (BCVE-10340-shaped): smoking gun located, `candidateChanges` empty or non-introducing, Code-path findings project the wrap line and unit check.
2. Suspected regression with no ticket-titled PR: hunt record shows ticket-key miss then file blame; no `introducing` role.
3. Proven regression with a validated introducing candidate: Investigation result may name the PR; smoking gun still present as mechanism evidence.

Accept only when an SE can start work from the posted comment without opening `code-notes.md`, and when an introducing PR is named only after the existing proof gates.
