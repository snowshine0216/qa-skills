# Plan: QPO golden-backtest-v1 replacement canary (attempt 3)

## Context (required)

Prevention Stages 1–2 are closed on `codex/qpo-golden-v1-unified-s3`. The operator
rejected the Stage 4 resume of `BCVE-6124 / unified / trial 1 / attempt 1` as
`CANARY-ACCEPTANCE: REJECT — missing causal runtime receipt` in
`skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/canary-acceptance.md`.
Attempt 1 is durably terminal and unscored. Attempt 2 remains reserved for BCVE
measured trial 1. Parent-plan Stage 4 (nine measured trials) stays unauthorized.

The prevention plan’s follow-on, not this session’s approval of that plan, is the
authority for this work
(`docs/superpowers/plans/2026-08-13-qpo-causal-runtime-prevention.md` §Follow-on
plan). It requires a **new written plan** before any replacement canary, and it
names five minimum obligations:

1. Re-pin `qpo_commit` to a sealed commit that contains r5+r6 and record a new
   `INPUT-LOCK-APPROVAL`.
2. Retarget `campaign.json` `canaries[]` to
   `BCVE-6124 / unified / trial 1 / attempt 3`.
3. Amend `verify-canary-only.mjs` so rejected `1/1` may remain as a historical
   terminal attempt and is not treated as measured.
4. Leave attempt 2 unused until a later *positive* `CANARY-ACCEPTANCE`.
5. Run the new canary only from the sealed workspace named in the Stage 2
   receipt. No dirty `repoRoot`.

Current lock pin is still `813ad29ccbd4034040e2710e371dcdc00ff02128`. That tree
predates forward-only review, ownership-aware convergence, and both prevention
stages. The last production prevention commit is r6 squash
`c7ba95e616c3045425c3b4adcbadafedf85288f7` (`#708`), which contains r5
`6afa5b3e35724631a4a7ba16133be9ec0a0a0078` (`#706`). Current `s3` HEAD
`3ebf3aae1fc839bd43b3edee6194d76c7a156995` is a later docs-only handoff.

`verify-canary-only.mjs:15-26` currently requires `config.canaries.length === 1`
and **exactly one** attempt directory under `trials/`. After retargeting
`canaries[]` to attempt 3, the live attempt-1 tree would fail that check with
`expected exactly one attempt directory`. The report stack marks canaries only
from `canaries[]` (`reportRepository.mjs:51-52`, `run-campaign.mjs:17,95`).
Attempt 1 has exact-only receipts and no `issued-receipts.json`, so removing it
from `canaries[]` already keeps it out of score denominators. The verifier still
has to allow the directory without treating it as measured.

Prevention Stage 2 added a create-only workspace execution receipt
(`workspaceExecutionReceipt.mjs`). Live attempt 1 has no such file. The “Stage 2
receipt” is that contract: public `run` creates
`workspaces/BCVE-6124/unified/trial-1/attempt-3` from locked `qpo_commit`,
publishes `workspace-execution-receipt.json` before the first `run.sh` spawn,
binds `workspace_head === qpo_commit`, and `executeQpo` may pass only
`workspace.workspacePath` as `generatorRoot`. There is no pre-existing sealed
workspace to reuse.

This worktree still has leftover BCIN-9016 / BCIN-9122 / BCIN-8194 artifacts.
Those stay unstaged.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Generator pin | Pin every lock-owned `qpo_commit` to r6 squash `c7ba95e616c3045425c3b4adcbadafedf85288f7`. It is the last production prevention commit and contains r5+r6. | Pin to current `s3` HEAD `3ebf3aae` (docs-only after r6), or wait and pin to the Stage 1 merge itself. | Low before approval. Pinning to the Stage 1 merge is circular: the lock rewrite cannot name a commit that includes itself. |
| Lock rewrite vs recapture | Pin-only rewrite of lock-owned pin fields and derived digests. Do **not** recapture Jira/GitHub/Figma/wiki/XF families and do **not** edit family payloads that still mention `813ad29c` (for example `wiki_knowledge.json`). Those remain capture-time provenance. | Recapture the three unified packages, or rewrite every embedded `qpo_commit` inside family files. | High: recapture needs new family authorizations and a much larger `INPUT-LOCK-APPROVAL`. |
| New lock issuance | Commit a successor `inputs.lock.json`, `inputs.lock.json.receipt.json`, and `input-digest-ledger.json` under the existing paths. `no_replace` forbids silent runtime `persistSame` overwrite; it does not forbid a human-authorized lock re-issue. Do not run `prepare`. | Add a v3 lock path, or try to `prepare` and hit `CAMPAIGN_CAPTURE: no-replace artifact changed`. | Medium: a new path would fork every verifier; a prepare attempt would halt on the old receipt. |
| Historical attempt encoding | Add `historical_canaries` to `campaign.json` and `campaignConfig.mjs`. Active `canaries[]` is only attempt 3. Historical row is rejected `1/1`. `verify-canary-only` allows those extra directories and still requires the configured canary to be the only active canary. | Hard-code `1/1` inside the verifier, or keep `1/1` in `canaries[]` alongside `1/3`. | Low now. Two active canaries would break `canaries.length === 1` and confuse scoring. |
| Report treatment of `1/1` | After retarget, `1/1` is not in `canaries[]` and has no `issued-receipts.json`, so discovery will not load it as exact-only or measured. The reject dossier remains the historical record. Do not add semantic receipts for `1/1`. | Force the report to keep a visible `historical_rejected_canary` row. | Low: adding a new reporting role later is local to report discovery. |
| Attempt 2 | Absent from `canaries[]` and `historical_canaries`. Any `attempt-2` directory fails `verify-canary-only`. Do not create it. | Consume `1/2` as the replacement canary. | High: `1/2` is the parent Stage 4 measured row. |
| Canary runner vs generator | Invoke public `run` from the integration worktree **after** Stage 1 merges. QPO executes only from the workspace created at locked `qpo_commit`. No `repoRoot` / `orchestratorRoot` / `generatorRoot` override. | Invoke QPO from the dirty `s3` checkout, or pre-create a manual worktree and point `generatorRoot` at it. | High: that is the last reject. |
| Stage split | Two stages on existing `s3`: `s3-r7` lock+verifier, then `s3-r8` canary run after `INPUT-LOCK-APPROVAL`. | One mixed PR that also starts the canary. | High if the canary starts before the new lock is approved. |

Reviewers should focus on the pin-only lock rewrite (what is allowed to change)
and on the historical-canary verifier contract.

## Assumptions & open questions (required)

- Plan approval authorizes Stage 1 implementation only. It does **not** authorize
  `run`, attempt 2, semantic evaluation, parent Stage 4, `s4`, or a PR to `main`.
- Stage 2 is blocked until the operator records a commit-and-tree-bound
  `INPUT-LOCK-APPROVAL` that names the Stage 1 merge commit, the new lock digest,
  the new corpus-tree digest, and `qpo_commit=c7ba95e616c3045425c3b4adcbadafedf85288f7`.
- A later *positive* `CANARY-ACCEPTANCE` is required before anyone opens
  `codex/qpo-golden-v1-unified-s4`. This plan never opens that branch.
- Frozen family bytes stay. Only lock-owned pin fields, nine trial manifests,
  three `ledger/lane-lock.json` files, the digest ledger, the lock receipt, and
  review text that cites the old pin/digest may change.
- Reuse the same operator-confirmed execution-gate owners that attempt 1 already
  ingested (`workstation_native_editor` and `mobile` = `xuyin@strategy.com`). Do
  not invent new owners.
- Leftover BCIN-9016 / BCIN-9122 / BCIN-8194 / `.scratch` / `.tmp_jira_*` files
  stay unstaged.
- No open question blocks writing or reviewing this plan. Stage 2 remains blocked
  on `INPUT-LOCK-APPROVAL`.

## Out of scope (required)

- Resuming, repairing, remigrating, deleting, or semantically evaluating attempt 1.
- Creating attempt 2 or any measured coordinate.
- Opening `codex/qpo-golden-v1-unified-s4` or an integration-to-`main` PR.
- Recapturing frozen evidence or changing `as_of`, family payloads, golden
  answers, or defect oracles.
- Running the replacement canary before Stage 1 merges and
  `INPUT-LOCK-APPROVAL` is recorded.
- Bumping `VERSION` / `CHANGELOG.md`.
- Committing BCIN-9016 / BCIN-9122 / BCIN-8194 leftovers.

---

## Stages

**Integration branch:** `codex/qpo-golden-v1-unified-s3` — keep the existing
worktree at `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`. Stage branches are
`codex/qpo-golden-v1-unified-s3-r7` and
`codex/qpo-golden-v1-unified-s3-r8`. Each PRs into the integration branch and
closes with `/stage-done`. Nothing targets `main`.

### Stage 1 — Re-pin lock, retarget canary, allow historical 1/1

**Milestone:** `golden-backtest-v1` names `c7ba95e616c3045425c3b4adcbadafedf85288f7`
as the locked QPO commit; `canaries[]` is exactly
`BCVE-6124 / unified / trial 1 / attempt 3`; rejected `1/1` is a declared
historical terminal and is not measured; attempt 2 is still absent; the portable
lock, nine manifests, and corpus-tree digest verify offline; and the operator
can issue `INPUT-LOCK-APPROVAL` against those exact coordinates.

**Branch:** `codex/qpo-golden-v1-unified-s3-r7`

**Files touched:**

- `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/campaign.json`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignConfig.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignConfig.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-canary-only.mjs`
- `skills/qa-plan-orchestrator/scripts/test/reviewLoop/canaryReviewVerifier.test.mjs`
- Focused report/discovery tests under
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/`
  if discovery must explicitly ignore historical identities
- New small pin-rewrite helper under
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/`
  plus its focused test, if hash/ledger recompute does not already exist as a
  reusable function
- Tracked lock documents (pin fields and derived digests only):
  `inputs.lock.json`, `inputs.lock.json.receipt.json`,
  `input-digest-ledger.json`,
  `frozen-inputs/*/unified/ledger/lane-lock.json`,
  `frozen-inputs/*/unified/source/trial-*.manifest.json`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/README.md`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md`
  (record the superseded `813ad29c` pin)
- This plan file
- Refresh `docs/handoffs/2026-08-12-qpo-golden-v1-unified.md`

Implementation details:

1. Branch from current `s3`. Stage only the files above. Confirm
   `git diff --cached --name-only` contains no BCIN-9016 / BCIN-9122 /
   BCIN-8194 / `.scratch` / `.tmp_jira_*` paths.
2. Tests first for `historical_canaries`:
   - `campaign.json` / config accept one active canary and a disjoint
     historical list.
   - Overlap between `canaries[]` and `historical_canaries`, attempt 0, or a
     historical row that is not a configured case/lane/trial fails.
   - `verifyCanaryOnly` with active `1/3` plus historical `1/1` prints
     `CANARY_ONLY_VALID`.
   - The same fixture with `attempt-2` present fails.
   - A third unexpected attempt fails.
   - Configured canary missing fails.
   - Historical `1/1` is not in `canaries[]` and is not classified
     `score_eligible` / `canonical`.
3. Retarget production `canaries[]` to
   `{ "case_id": "BCVE-6124", "lane": "unified", "trial": 1, "attempt": 3 }`.
   Add
   `{ "case_id": "BCVE-6124", "lane": "unified", "trial": 1, "attempt": 1 }`
   under `historical_canaries` (include a `status: "rejected"` field only if
   the config schema is extended to carry it; do not put `1/1` back in
   `canaries[]`).
4. Rewrite lock-owned `qpo_commit` to
   `c7ba95e616c3045425c3b4adcbadafedf85288f7` in `inputs.lock.json` (all three
   cases), each `ledger/lane-lock.json`, and all nine `trial-*.manifest.json`
   files. Recompute `manifest_digest` rows, per-file lock hashes/byte sizes for
   files whose bytes changed, `corpus_tree_digest`, `input-digest-ledger.json`,
   and a successor `inputs.lock.json.receipt.json`. Do not run `prepare`. Do
   not edit family payloads.
5. Record the superseded pin `813ad29c` / old lock digest
   `03f2616394f24c0ea9d2f03a9cd7d76bda76e35570c89b1e658a505274b250fc` / old
   tree digest
   `f7b80a4a18affd9a629e6748521563e5dc2a78b2785c59111bac4833eea0ddaf` in the
   campaign README / review index. Leave `review/canary-acceptance.md` attempt-1
   reject text intact.
6. Stop. Do not `run`. Do not create `attempt-3` or `attempt-2`. Ask for
   `INPUT-LOCK-APPROVAL` against the Stage 1 merge commit and the new digests.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Active canary is attempt 3; historical 1/1 is declared; attempt 2 is absent from both lists | `jq -e '.canaries == [{"case_id":"BCVE-6124","lane":"unified","trial":1,"attempt":3}] and (.historical_canaries \| map({case_id,lane,trial,attempt}) \| index({"case_id":"BCVE-6124","lane":"unified","trial":1,"attempt":1}) != null) and (.historical_canaries + .canaries \| map(select(.attempt==2)) \| length) == 0' skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/campaign.json` | Exit 0. |
| A2 | Verifier allows historical 1/1 and rejects attempt 2 / extras | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewLoop/canaryReviewVerifier.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignConfig.test.mjs` | Exit 0; historical+active fixture prints `CANARY_ONLY_VALID`; attempt-2 fixture exits 1. |
| A3 | Every lock-owned pin is the r6 squash | `rg -l '"qpo_commit": "813ad29ccbd4034040e2710e371dcdc00ff02128"' skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/inputs.lock.json skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/*/unified/ledger/lane-lock.json skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/*/unified/source/trial-*.manifest.json; jq -r '.. \| objects \| select(has("qpo_commit")) \| .qpo_commit' skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/inputs.lock.json skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/*/unified/ledger/lane-lock.json skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/*/unified/source/trial-*.manifest.json \| sort -u` | `rg -l` exits 1 (no old pin in lock-owned files). `jq` prints exactly `c7ba95e616c3045425c3b4adcbadafedf85288f7`. |
| A4 | Portable corpus and public input gate | `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-frozen-corpus.mjs --campaign golden-backtest-v1 && npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only` | Prints `FROZEN_CORPUS_VALID` then `INPUTS_VALID`; nine manifests; zero provider calls. |
| A5 | Clean-checkout replay of the Stage 1 commit | `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-clean-checkout.mjs --campaign golden-backtest-v1 --commit HEAD --receipt /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/verification/unified-repin-clean-checkout.receipt.json` | Prints `CLEAN_CHECKOUT_INPUTS_VALID`; receipt reports zero live calls and no mutable-output dependency. |
| A6 | Isolation | `git diff --cached --name-only \| rg -n 'BCIN-9016\\|BCIN-9122\\|BCIN-8194\\|\\.scratch\\|\\.tmp_jira'` | Exit 1 (no matches). |
| A7 | No replacement attempt tree yet | `test ! -d /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/BCVE-6124/unified/trial-1/attempt-2 && test ! -d /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/BCVE-6124/unified/trial-1/attempt-3` | Exit 0. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Isolation status | `git status --short` and `git diff --cached --name-only` on `s3-r7` | Only lock/config/verifier/plan/handoff files are staged; BCIN leftovers remain untracked or unstaged. | `output/stage-done/qpo-golden-v1-unified-s3-r7/isolation.md` |
| E2 | Pin-only lock rewrite | Diff `inputs.lock.json`, the nine manifests, and three lane-locks | `qpo_commit` and derived digests changed; family payload hashes for Jira/GitHub/Figma/wiki/XF are unchanged; no `prepare` or new family files. | `output/stage-done/qpo-golden-v1-unified-s3-r7/lock-repin.md` |
| E3 | Approval coordinates | Compare review index, lock receipt, and A5 receipt | One commit, one lock digest, one corpus-tree digest, and `qpo_commit=c7ba95e6…` match in all three places. Attempt 1 reject dossier is still `REJECT`. | `output/stage-done/qpo-golden-v1-unified-s3-r7/approval-coordinates.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Locked QPO commit is the r6 squash | A3, A4, E2, E3 |
| Active canary is BCVE `1/3` | A1, A2 |
| Rejected `1/1` may remain and is not measured | A2, E3 |
| Attempt 2 is unused | A1, A7 |
| Portable lock verifies offline with new digests | A4, A5, E3 |
| BCIN leftovers are not in the commit | A6, E1 |

**Stop `INPUT-LOCK-APPROVAL`:** End Stage 1. Do not start Stage 2 until the
operator replies with a phrase that names the Stage 1 merge commit, lock digest,
corpus-tree digest, and `qpo_commit=c7ba95e616c3045425c3b4adcbadafedf85288f7`.
Record that phrase in the review index and the workstream handoff.

Suggested operator reply:

`INPUT-LOCK-APPROVAL: golden-backtest-v1 qpo_commit=c7ba95e616c3045425c3b4adcbadafedf85288f7 commit=<stage-1-sha> lock=<digest> tree=<digest>`

### Stage 2 — Sealed-workspace replacement canary

**Milestone:** After `INPUT-LOCK-APPROVAL`, unscored
`BCVE-6124 / unified / trial 1 / attempt 3` reaches `QPO_TRIAL_COMPLETE` from
the sealed workspace named in its create-only Stage 2 receipt
(`workspace_head === c7ba95e616c3045425c3b4adcbadafedf85288f7`,
`generatorRoot === workspace_path`); exact/scoped verification passes; the
report lists attempt 3 as `unscored_canary` with denominator 0; rejected
attempt 1 remains on disk and is not measured; attempt 2 does not exist.

**Branch:** `codex/qpo-golden-v1-unified-s3-r8`

**Files touched:**

- Mutable state only below the primary checkout
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`
  for identity `BCVE-6124 / unified / trial 1 / attempt 3`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/canary-acceptance.md`
  (append an attempt-3 section; do not rewrite the attempt-1 reject)
- Refresh `docs/handoffs/2026-08-12-qpo-golden-v1-unified.md`

Implementation details:

1. Start only after the recorded `INPUT-LOCK-APPROVAL` matches the Stage 1
   merge commit and digests. If they disagree, stop.
2. Invoke the public CLI from the integration worktree after Stage 1 is merged.
   Do not pass `repoRoot`, `orchestratorRoot`, or any other `generatorRoot`
   override. Do not run QPO from this dirty checkout.
3. Create the attempt with:

   ```bash
   npm run eval:plan-quality -- run \
     --campaign golden-backtest-v1 \
     --case BCVE-6124 --lane unified --trial 1 --attempt 3 \
     --execution-gate-assignments-file <absolute path to the same operator-confirmed assignments attempt 1 used>
   ```

   Relay each emitted manifest through the existing operator loop and re-run
   `resume` for **attempt 3 only** until `QPO_TRIAL_COMPLETE`.
4. Before accepting the first spawn as trustworthy, read
   `.../attempt-3/qpo/workspace-execution-receipt.json`. It must be create-only,
   `workspace_head` must equal the locked pin, `workspace_path` must be
   `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/workspaces/BCVE-6124/unified/trial-1/attempt-3`,
   and `inspectWorkspaceExecution` must see a clean workspace
   (`--untracked-files=no`).
5. After terminal: exact-only evaluate, scoped verify, scoped report,
   `verify-canary-only` for attempt 3, dashboard verify for attempt 3. Do not
   start semantic evaluation. Do not create attempt 2.
6. Append the attempt-3 dossier to `review/canary-acceptance.md`. Keep the
   attempt-1 reject. Stop for `CANARY-ACCEPTANCE`. A positive decision is
   **not** authorization to open `s4` from this plan; that remains a later
   parent-plan step.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Public run/resume of attempt 3 reaches terminal from the sealed workspace | `npm run eval:plan-quality -- resume --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 3` (final invocation; earlier invocations may pause only on valid public relay manifests) | Final invocation exits 0 and prints `QPO_TRIAL_COMPLETE`. |
| A2 | Create-only workspace receipt names the sealed workspace and locked pin | `jq -e '.issuer == "plan-quality-workspace-execution" and .no_replace == true and .identity.attempt == 3 and .qpo_commit == "c7ba95e616c3045425c3b4adcbadafedf85288f7" and .workspace_head == .qpo_commit and .workspace_path == "/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/workspaces/BCVE-6124/unified/trial-1/attempt-3"' /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/BCVE-6124/unified/trial-1/attempt-3/qpo/workspace-execution-receipt.json && git -C /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/workspaces/BCVE-6124/unified/trial-1/attempt-3 rev-parse HEAD && git -C /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/workspaces/BCVE-6124/unified/trial-1/attempt-3 status --porcelain --untracked-files=no` | `jq` exits 0; `rev-parse` prints `c7ba95e616c3045425c3b4adcbadafedf85288f7`; status is empty. |
| A3 | Exact-only evaluation | `npm run eval:plan-quality -- evaluate --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 3 --exact-only` | Prints `EXACT_VALID`; no semantic workspace/archive is created. |
| A4 | Scoped terminal verify | `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 3` | Exit 0; `TRIAL_VALID` / trusted terminal verification. |
| A5 | Report keeps the active canary unscored | `npm run eval:plan-quality -- report --campaign golden-backtest-v1 --case BCVE-6124` | Exit 0; attempt 3 is `unscored_canary`; score denominator is 0; attempt 1 is not a measured/canonical row. |
| A6 | Historical 1/1 may remain; attempt 2 does not exist | `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-canary-only.mjs --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 3 && test -d /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/BCVE-6124/unified/trial-1/attempt-1 && test ! -d /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/BCVE-6124/unified/trial-1/attempt-2` | Prints `CANARY_ONLY_VALID`; attempt 1 exists; attempt 2 is absent. |
| A7 | Dashboard consumes attempt 3 only as the active canary | `node tools/run-dashboard/scripts/verify-plan-quality-trial.mjs --main-root /Users/xuyin/Documents/Repository/qa-skills --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 3` | Exit 0; one synthetic row for attempt 3. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Causal runtime receipt vs dirty checkout | Open the attempt-3 receipt beside `git -C <workspace_path> status` and the invoking worktree status | Receipt names the attempt-3 workspace at `c7ba95e6`; workspace is clean; invoking `s3` leftovers were not used as `generatorRoot`. | `output/stage-done/qpo-golden-v1-unified-s3-r8/causal-receipt.md` |
| E2 | Replacement dossier | Read the appended attempt-3 section of `review/canary-acceptance.md` | It binds the new lock/pin/digests, A1–A7, exact/scoped results, and asks for `CANARY-ACCEPTANCE`. Attempt 1 remains `REJECT`. No measured attempt is named. | `output/stage-done/qpo-golden-v1-unified-s3-r8/canary-dossier.md` |
| E3 | Attempt 2 still unused | `ls` the trial-1 directory | Only `attempt-1` and `attempt-3` exist. | `output/stage-done/qpo-golden-v1-unified-s3-r8/attempt-inventory.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Attempt 3 reaches `QPO_TRIAL_COMPLETE` | A1, E2 |
| Execution used the sealed workspace named by the Stage 2 receipt | A2, E1 |
| Exact/scoped gates pass and the canary stays unscored | A3, A4, A5, E2 |
| Rejected `1/1` remains and is not measured | A5, A6, E2 |
| Attempt 2 was not created | A6, E3 |
| No dirty `repoRoot` generator | A2, E1 |

Stage 2 ends at `CANARY-ACCEPTANCE`. A positive decision is required before
anyone returns to the parent unified plan’s measured Stage 4. This plan does
not open `s4` and does not open a PR to `main`.
