# Handoff — QPO frozen backtest Stage 5

## Goal

Recover the deleted Stage 4 frozen corpus durably, then run the single
BCVE-6124 `cutoff_clean` canary with valid receipts, exact checks, terminal
Phase 7 knowledge work, and zero live retrieval.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`
- Just closed: **Replacement Stage 4 — Freeze all three cases durably** (PR
  [#695](https://github.com/xuyin_mstr/qa-skills/pull/695), squash-merged
  into `codex/golden-backtest-handoff` as
  `ae901151a9a0c8deff3279a8ccc2a57a58ea7a42`).
- Next: **Stage 5 — BCVE-6124 canary**.
  - Milestone: "BCVE-6124 `cutoff_clean` trial 1 completes ordinary QPO with
    frozen evidence, valid receipts, exact checks, terminal Phase 7 knowledge
    work, and zero live retrieval."
- Remaining after that: Stages 6–9 — complete BCVE-6124, BCFR-4963,
  BCED-5432, then cross-case reconciliation and enhancement proposals.
- Integration branch: `codex/golden-backtest-handoff` (worktree kept at
  `/Users/xuyin/.codex/worktrees/b1af/qa-skills`).
- No measured Stage 5 trial or live retrieval has started.
- Durable-storage gate: **approved** by the user with
  `DURABLE-STORAGE-PLAN-APPROVAL + RECAPTURE-AUTHORIZATION`.
- Replacement input lock: **approved** for commit
  `3d17447a7f0ebe684d6d074abc507dbf24cb8185` and corpus tree digest
  `634859814abf054ef094785e9d22fc6e887b9eb4fbbbdeebb99242a9da6ca284`.

## Branch + PR

- Branch: `codex/golden-backtest-handoff`.
- PR [#695](https://github.com/xuyin_mstr/qa-skills/pull/695): merged.
- Final integration PR [#696](https://github.com/xuyin_mstr/qa-skills/pull/696):
  merged into `main` as
  `ee6ba05cf4a7c3a2c2fe6170b4d01d6c48959948`.
- Approval ancestry anchor:
  `bd63bc2501e4d9078f1d464345d9ca61df1b5c69` records approved input commit
  `3d17447a7f0ebe684d6d074abc507dbf24cb8185` as a parent without changing the
  reviewed tree.
- Next Stage 5 branch: create `codex/golden-backtest-handoff-s5` fresh from the
  integration branch before starting the canary.

## Environment & paths

- Main worktree: `/Users/xuyin/Documents/Repository/qa-skills`.
- Managed task worktree:
  `/Users/xuyin/.codex/worktrees/b1af/qa-skills`.
- Required production output root:
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`.
- Credentials remain in the main repository `.env`; never print, copy, or commit
  them.
- No service or port is required.

## Incident and confirmed cause

The first Stage 5 input-only verification returned `INPUTS_VALID`. Codex Desktop
then deleted the managed worktree through its archive-cleanup path with
`force=true`; the log does not identify what initiated the archive. The local app
log records the deletion at `2026-08-11T00:42:53.414Z` (`08:42:53` Asia/Shanghai):

- `reason=archive-cleanup`
- `source=worktree_archive_cleanup`
- deleted worktree: `/Users/xuyin/.codex/worktrees/b1af/qa-skills`
- snapshot ref:
  `refs/codex/snapshots/4897b3fc2c729d0c1fd2732f82ec1a5845f1e0c0`
- snapshot commit: `e4d2f3ef26917f16e8bcc190a162273590f47a1b`

The Git snapshot preserved tracked repository changes but not the gitignored
campaign bytes. After the branch worktree was restored, the verifier failed
closed with `ENOENT` for
`output/plan-quality/golden-backtest-v1/inputs.lock.json`.

The tracked compact lock survived, but it contains absolute pointers into the
deleted managed worktree. Its 39 primary frozen family files total about
52.6 MB; the full frozen corpus also included lane locks, manifests, provider
artifacts, receipts, projections, and review ledgers. No complete local, CI,
deleted-handle, or filesystem-snapshot copy exists, so the exact Stage 4 bytes
cannot be restored. A new evidence capture and a new input approval are required.

## Done (with evidence)

- [x] Restored the tracked branch worktree from
  `codex/golden-backtest-handoff-s5`.
- [x] Confirmed the deletion source and timestamp from the Codex Desktop log.
- [x] Confirmed the compact tracked lock survived but its absolute frozen paths
  resolve into the deleted managed worktree.
- [x] Confirmed the original frozen corpus has no trusted recoverable copy.
- [x] Confirmed the main worktree and its gitignored `output/` directory still
  exist.
- [x] Wrote the proposed durable-storage and tracked-corpus plan below.
- [x] Implemented the primary-checkout output boundary, schema-v2 portable
  corpus, case-preparation CLI, clean-checkout verifier, and QPO tracked-input
  materializer using TDD.
- [x] Updated repository artifact-location guidance and campaign operator docs.
- [x] Changed Figma access priority to authenticated Codex in-app Browser,
  authenticated external Chrome, then headed persistent Playwright.
- [x] Recaptured all 66 ordered family outputs (3 cases × 2 lanes × 11
  families), including parent receipts and output attestations.
- [x] Published the 2,168-file tracked corpus and portable lock with tree digest
  `634859814abf054ef094785e9d22fc6e887b9eb4fbbbdeebb99242a9da6ca284`.
- [x] Verified all 18 frozen trial manifests through the production QPO input
  materializer: `FROZEN_CORPUS_VALID`.
- [x] Verified the portable campaign lock: `INPUTS_VALID`.
- [x] Confirmed the production campaign root has no `trials/` directory.
- [x] Added the committed review package under
  `campaigns/golden-backtest-v1/review/`.
- [x] Passed exact-commit clean-checkout replay for
  `3d17447a7f0ebe684d6d074abc507dbf24cb8185`: `CLEAN_CHECKOUT_INPUTS_VALID`,
  zero live calls, and no campaign runtime output.
- [x] Received exact `INPUT-LOCK-APPROVAL` for commit
  `3d17447a7f0ebe684d6d074abc507dbf24cb8185` and corpus tree digest
  `634859814abf054ef094785e9d22fc6e887b9eb4fbbbdeebb99242a9da6ca284`.
- [x] Re-ran the Stage 4 gate after approval: `INPUTS_VALID`, no `trials/`, and
  diff hygiene all exited 0; PR #695 merged into the integration branch as
  `ae901151a9a0c8deff3279a8ccc2a57a58ea7a42`.
- [x] Merged integration PR #696 into `main` with a merge commit. The follow-up
  ancestry anchor keeps the exact approved input commit reachable without
  changing lock or corpus bytes.

## Non-negotiable storage contract — user decision 2026-08-11

| Artifact class | Required location | Git policy | Rule |
|---|---|---|---|
| All mutable runtime output | `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/` | Gitignored | Preparation state, capture relay files, receipts, events, leases, generator workspaces, QPO run output, evaluations, semantic archives, and reports all stay below the **main worktree's** `output/` directory. |
| Immutable frozen evidence corpus | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/` | Git tracked and committed | Commit every hash-bound generator input and its audit/provenance artifacts. A fresh clone must contain the complete approved corpus. |
| Portable input lock | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/inputs.lock.json` plus its receipt/ledger | Git tracked and committed | Use repository-relative paths into the tracked frozen corpus; no machine-specific absolute paths. |
| Evaluator answer sets | Existing evaluator-only benchmark paths | Git tracked under their existing policy | Keep physically absent from generator workspaces and frozen generator manifests. |

Hard invariant: production campaign code must never create an output artifact
under `/Users/xuyin/.codex/worktrees/**/output/`, even when invoked from a Codex
managed worktree. `PLAN_QUALITY_OUTPUT_ROOT` may not bypass the invariant: a
production override outside the main worktree's `output/` directory must fail
before any file is written.

The tracked `frozen-inputs/` tree is immutable benchmark input, not runtime
output. Live capture first writes staging bytes below the main worktree's
`output/`; only a complete, sanitized, hash-verified corpus is atomically
published into the tracked benchmark directory for review and commit.

## Proposed durable remediation plan

This is an architecture change touching more than two files. Start implementation
only after the user approves `DURABLE-STORAGE-PLAN-APPROVAL`. Use TDD: make each
focused test fail first, implement the smallest passing behavior, then refactor.

### R1 — Enforce the main-worktree output boundary

**Milestone:** every production campaign write resolves below the main
worktree's `output/` directory, regardless of the invoking linked worktree.

1. Add one pure campaign path-policy module. Resolve the primary worktree from
   `git worktree list --porcelain`, corroborate it against the Git common
   directory, and reject ambiguous/bare layouts unless an explicit validated
   main-worktree root is supplied. Never derive it from `process.cwd()` or the
   linked worktree's `repoRoot` alone.
2. Make the production default
   `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/<campaign>`.
3. Canonicalize paths before use and fail closed on traversal, symlink escape,
   any `.codex/worktrees` output root, or any production override outside the
   main worktree's `output/` subtree.
4. Route preparation, state/events, capture workers, receipts, workspaces, QPO
   runs, evaluations, archives, and reports through that single resolved root.
5. Require an exclusive campaign-root lease before the first production write;
   refuse conflicting preparation/trial state and preserve attempt-scoped
   no-replace semantics so two tasks cannot clobber the shared main output root.
6. Re-check canonical containment at the write boundary so a symlink swap after
   initial validation cannot redirect output.
7. Preserve fixture tests' temporary output roots through an explicit injected
   fixture policy; do not weaken the production guard for tests.

Likely implementation seams include `run-campaign.mjs`, a new focused module
under `lib/campaign/`, `productionRuntime.mjs`, `productionQpoRuntime.mjs`, and
the campaign path/workspace tests. Exact file selection should follow the red
tests rather than this provisional list.

### R2 — Make frozen evidence a committed, portable benchmark corpus

**Milestone:** `verify --inputs-only` succeeds from a fresh clone using only
tracked benchmark files; deleting every `output/` directory cannot invalidate
the approved frozen lock.

1. Introduce a new portable lock schema version. Replace `frozen_root` and all
   absolute `path`/`manifest_path` fields with repository-relative coordinates
   rooted at the campaign's tracked `frozen-inputs/` directory.
2. Split preparation into two boundaries:
   - live/relay staging below the main worktree output root;
   - no-replace publication of the complete frozen corpus into the tracked
     campaign directory only after all family contracts, receipts, sizes,
     digests, contamination checks, and redaction checks pass. Build in a
     same-filesystem sibling staging directory, sync it, then rename only when
     the canonical destination is absent; differing existing bytes require a
     new campaign version rather than replacement.
3. Define frozen artifacts as the allowlisted, sanitized publication projection.
   Commit every artifact in that projection: source-family evidence, native
   generator projections, sanitized audit artifacts, parent/worker receipts,
   lane locks, per-trial manifests, aggregate lock receipt, and the input digest
   ledger. Raw provider responses remain gitignored capture output unless they
   pass the same allowlist/redaction projection. An automated secret scan and
   schema allowlist must block publication before any byte reaches the tracked
   tree and run again before `git add`.
4. Resolve all frozen coordinates against the tracked campaign root and reject
   absolute paths, `..`, symlinks, missing files, extra unaccounted frozen files,
   byte-size drift, and SHA-256 drift.
5. Make trial materialization read only from the committed corpus. It must not
   fall back to the main output staging tree or live retrieval.
6. Bind the portable lock to a deterministic corpus tree digest. After the
   candidate commit exists, the verification receipt and human approval must
   name both that tree digest and the exact immutable Git commit; a measured run
   may use only that approved commit.
7. Update the campaign README, benchmark operator documentation, approved design,
   implementation plan Stage 4/5 storage statements, and QPO frozen-evidence
   contract so there is one authoritative storage rule.

Before choosing normal Git versus Git LFS, recapture and measure the complete
tree. Current evidence shows no primary file above 14 MB and about 52.6 MB of
primary files, so normal Git is the default. Use Git LFS only if the completed
corpus contains a file that breaches repository hosting policy; the lock still
binds the materialized bytes, not an LFS pointer.

### R3 — Recapture, publish, commit, and re-approve Stage 4

**Milestone:** the replacement corpus is committed and independently verifies
as `INPUTS_VALID`; no plan or measured trial exists.

1. Require a user-signed recapture-authorization artifact naming the campaign,
   scope, and approval time. `prepare` and every live provider adapter must fail
   closed without it; an agent cannot self-sign it. Then verify Jira, GitHub,
   Confluence, Figma, and research access without printing secrets.
2. Run the approved Stage 4 `prepare` flow. All live collection and relay output
   must land below the main worktree output root.
3. After all capture families are complete, publish the sanitized frozen corpus
   to the tracked benchmark directory and generate the portable lock.
4. Review every Jira partition, zero-match GitHub search row, included PR and
   raw diff, excluded defect/mixed PR ledger, SE page, Figma frame, research
   source, knowledge family, receipt, and digest.
5. Confirm there is no `trials/` directory, pass lock-to-index closure and the
   second secret scan, then commit the entire frozen corpus plus
   lock/receipt/ledger/docs as one candidate commit. Make no corpus or lock change
   after this commit.
6. Clone/check out that exact candidate commit into a new temporary directory.
   Require an empty `git status --porcelain`, assert the campaign runtime
   coordinate `output/plan-quality/golden-backtest-v1/` is absent, then run
   input-only verification with live tripwires armed. Repository-tracked
   historical `output/verification/` fixtures are not campaign runtime state.
   Verification must report `INPUTS_VALID` with zero live retrieval.
7. Write the verification receipt outside the candidate checkout, binding the
   exact commit and corpus tree digest, and stop at a new
   `INPUT-LOCK-APPROVAL`. The approval must name the same commit and digest.

### R4 — Resume the original Stage 5 canary

Only after the new input lock is approved:

1. Start a fresh parent session with `fork_turns: none` and write the native
   parent receipt.
2. Run BCVE-6124 `cutoff_clean`, trial 1, attempt 1 with explicit coordinates.
3. Relay every QPO `SPAWN_MANIFEST` with the approved Terra evidence/coding roles
   and parent attestations until `QPO_TRIAL_COMPLETE`.
4. Run exact-only evaluation and scoped verification; require `EXACT_VALID`, all
   fourteen terminal phase rows, the terminal Phase 7 knowledge hook, matching
   frozen digest, and zero live retrieval.
5. Record the canary dossier and stop at `CANARY-ACCEPTANCE`. Do not run semantic
   judges or additional trials.

## Remaining (ordered)

- [x] Obtain `DURABLE-STORAGE-PLAN-APPROVAL`.
- [x] Obtain `RECAPTURE-AUTHORIZATION` for all three cases, both lanes, and all
  eleven ordered evidence families.
- [x] Complete and verify R1–R2 on the Stage 5 branch using TDD.
- [x] Recapture, publish, and review the complete frozen corpus.
- [x] Commit the candidate and pass exact-commit clean-checkout replay.
- [x] Obtain the replacement `INPUT-LOCK-APPROVAL`.
- [ ] Run R4's single BCVE-6124 canary and stop at `CANARY-ACCEPTANCE`.

## Verification — automated (blocking)

| # | Check | Command shape | Pass criterion |
|---|---|---|---|
| A1 | Output-root unit contract | Focused Vitest for the new path-policy module | Linked-worktree invocation resolves below `/Users/xuyin/Documents/Repository/qa-skills/output/`; managed-worktree and external overrides fail before writes. |
| A2 | Campaign write-boundary integration | Focused production-safety and CLI-process Vitest suites | Every emitted path for preparation, trials, QPO, receipts, evaluation, archives, and reports is inside the main output root. |
| A3 | Portable frozen-lock contract | Focused input-lock/materialization Vitest suites | Relative tracked paths pass; absolute, traversal, symlink, missing, extra, size-drift, digest-drift, and unapproved-commit cases fail closed. |
| A4 | Offline durability | Commit the candidate, clone/check out that exact SHA into a new temporary directory, require clean status and no `output/`, then run `verify --inputs-only` with live tripwires armed | `INPUTS_VALID`; zero network/provider calls; commit and corpus tree match the receipt; no dependency on untracked bytes or any `output/` directory. |
| A5 | Frozen corpus tracked and sanitized | Run the schema allowlist/secret scan, then `git ls-files skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs` plus a lock-to-index closure check | Every locked frozen artifact is tracked, every tracked artifact is accounted for, and no credential-bearing or unallowlisted raw field is publishable. |
| A6 | Stage 4 separation | Assert the main output root has no `trials/` directory before approval | Exit 0. |
| A7 | Repository gate | Focused tests, then `npm test`, then `git diff --check` | All exit 0 in the same session. |

## Verification — eyeball (human)

| # | What to review | Good result | Evidence artifact |
|---|---|---|---|
| E1 | Output path dossier | Every mutable path begins with the main worktree output root; none begins with `.codex/worktrees`. | Updated Stage 5 handoff and focused test output. |
| E2 | Portable input ledger | Paths are repository-relative, digests/sizes match, no machine username or disposable worktree identifier appears. | Committed `inputs.lock.json` and input digest ledger. |
| E3 | Frozen corpus contents | Complete evidence and provenance are present; secrets and evaluator answer sets are absent. | Tracked `frozen-inputs/` tree and redaction report. |
| E4 | Immutable-commit replay | Input verification succeeds from a clean checkout of the exact candidate commit while the campaign runtime coordinate is absent. | Commit-and-tree-bound verification receipt. |

## Archive-cleanup prevention

No supported Codex Desktop setting was found that safely disables archive
worktree cleanup globally, and the app log does not distinguish whether the
archive trigger was manual or automatic. Do not patch private Codex state or
rely on task pinning as the data-retention control.

The durable fix removes archive cleanup from the evidence-retention boundary:

- task cleanup may delete `/Users/xuyin/.codex/worktrees/...`;
- all long-running mutable bytes remain under the main worktree's `output/`;
- all approved frozen bytes are Git committed under the benchmark campaign;
- a fresh clone can reconstruct and verify the frozen run inputs.

Pinning the active task and avoiding archival while a run is active remain useful
operator precautions, but correctness must not depend on them.

## Deviations from the approved 2026-08-08 plan

- The original plan deliberately kept raw evidence under
  `output/plan-quality/golden-backtest-v1/frozen-inputs/` and committed only a
  compact lock. That decision is superseded: the complete frozen corpus must be
  tracked under the campaign benchmark directory.
- The original campaign default derived output from the invoking repository
  root. That decision is superseded: production output must derive from the Git
  main worktree and remain below its `output/` directory.
- Stage 5 cannot restore the prior approved input bytes. It must temporarily
  return to a replacement Stage 4 capture and obtain a new approval before the
  canary.

## Gotchas & landmines

- The main worktree is currently on `main`, is two commits ahead of
  `origin/main`, and contains an unrelated untracked `.codex/config.toml`. Do not
  stage, edit, clean, or commit those main-worktree changes. The campaign may
  write only inside its gitignored main-worktree `output/` subtree.
- The committed compact lock is provenance of the lost corpus, not usable frozen
  input. Do not rewrite its absolute paths by hand and call it recovered.
- Never start a measured trial from live recapture staging. Trial materialization
  must resolve exclusively from the committed portable frozen corpus.
- The output-root guard must cover every production command (`prepare`, `verify`,
  `run`, `resume`, `evaluate`, and `report`), not just `run-campaign.mjs`'s
  default path.
- Frozen capture and measured QPO retrieval are different authorities. R3 may use
  live providers only after explicit recapture authorization; R4 must use zero
  live retrieval.

## Time estimate

| Work | Expected wall time |
|---|---:|
| R1–R2 TDD implementation, documentation, focused tests, repository gate | 6–10 hours |
| R3 live recapture and relay | 24–36 hours (use the prior >24-hour run as the baseline) |
| Corpus review, fresh-checkout verification, commit, input-lock approval package | 3–6 hours |
| R4 Stage 5 canary through exact-only acceptance dossier | 8–16 hours |

Expected time to remove the current missing-evidence blocker and reach the new
`INPUT-LOCK-APPROVAL`: **about 33–52 hours**. Expected time through the Stage 5
`CANARY-ACCEPTANCE` dossier: **about 41–68 hours**. These are wall-time ranges;
provider latency and the number of QPO review/refactor rounds dominate them.

## Awaiting human confirmation

- none for the replacement Stage 4 input lock.
- After the canary, `CANARY-ACCEPTANCE` is mandatory before semantic judges or
  additional trials.

## Next command to run

```sh
git switch -c codex/golden-backtest-handoff-s5
```

Then start a fresh parent session with `fork_turns: none`, write the native
parent receipt, and run the Stage 5 canary command from the approved plan. Stop
at `CANARY-ACCEPTANCE` without semantic judges or additional trials.
