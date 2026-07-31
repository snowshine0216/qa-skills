# Handoff

## Goal

Reconcile the eks-env-related draft entries in `drafts/inbox.md` into the `skills/eks-env`
skill — fixing the code bugs those entries describe, teaching `eks-doctor` the failures it
currently misreads, and promoting the prose into the runbooks — so the inbox can be streamlined.

## Stage status

- Plan: `docs/plans/2026-07-31-eks-env-inbox-promotion.md`
- Just closed: **Stage 2 — eks-doctor stops lying, and names two new failures**
  (PR #568, squashed into `eks-env-inbox-promotion` as `0f92135a`)
- Next: **Stage 3 — knowledge promoted, inbox streamlined**
  - Milestone (verbatim from the plan): "entries A, B, C, E, F live in the skill's runbooks
    and are reachable from the symptom index; the promoted entries are gone from
    `drafts/inbox.md`; the committed conflict markers are gone."
- Remaining after that: the final `eks-env-inbox-promotion` → `main` PR (opened, never merged)
- Integration branch: `eks-env-inbox-promotion`
  (worktree kept at `/Users/xuyin/Documents/Repository/qa-skills-eks-inbox`)

## Branch + PR

- Branch: `eks-env-inbox-promotion` (integration; stage sub-branches are `-s1`, `-s2`, `-s3`)
- PR #563 (Stage 1) — **MERGED** 2026-07-31, squash `77abd9f1`. Sub-branch deleted.
- PR #568 (Stage 2) — **MERGED** 2026-07-31, squash `0f92135a`. Sub-branch deleted.
- Final `eks-env-inbox-promotion` → `main` PR: not opened yet (due after Stage 3).

## Environment & ports

No services to bring up. This workstream is shell scripts + docs, verified against the live
EKS Anywhere cluster.

- Cluster admin context: `sa-context-Cluster-CTC` in `~/.kube/config` (control plane
  `https://10.16.34.50:6443`)
- Per-env kubeconfigs: `/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig`
- **Worktree setup, required before pushing:**
  `ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules`
  (already in place in the kept worktree; a *fresh* worktree needs it or the pre-push hook
  refuses the push and `npm test` reports three bogus gate failures)

## Done (with evidence)

### Stage 1 — CR name is derived, never assumed

- [x] `resolve_cr_name()` in `skills/eks-env/scripts/resolve-ns.sh`; all **eight** broken call
      sites routed through it — evidence: A2 grep returns 0 lines
- [x] A1 `resolve_ns_test.sh` → **17 passed, 0 failed**; A3/A4 → `0`; A5 `npm test` → exit 0
- [x] E1 confirmed by operator — `docs/evidence/s1-doctor-osk33.txt`, `s1-doctor-u6btx.txt`

### Stage 2 — eks-doctor stops lying (all rows re-run fresh at the gate, 2026-07-31)

- [x] **New `skills/eks-env/scripts/doctor-checks.sh`** — classifiers as pure string→verdict
      functions. `eks-doctor.sh` cannot be sourced without a cluster (it resolves a kubeconfig
      and fetches the CR at load time), so the A6 unit tests needed the logic somewhere
      sourceable. `eks-doctor.sh` keeps the I/O and rendering.
- [x] PA verdict no longer a bare `grep -qiE 'paconsumer'`; version-ahead check (entry E)
      reported **first**, because when it is red every check below it reports derived nonsense;
      integrity-service check (entry F) added. Each routes to a runbook anchor.
- [x] A6/A7 `bash skills/eks-env/scripts/test/eks_doctor_test.sh` → **56 passed, 0 failed**, exit 0
- [x] A8 `eks-doctor.sh u6btx | grep -c 'Platform Analytics warehouse migration is likely
      aborting'` → **0**
- [x] A8b live sweep of **76** CRs → 0 PA fails, 0 PA suppressions; version-ahead fires on
      exactly the 3 envs still at 26.09; integrity-service on 22 —
      `docs/evidence/s2-classifier-sweep.txt` (includes the reproduction script)
- [x] A9 `npm test` → **exit 0**, all 4 gates (vitest 16047 passed, bats, isolation,
      cleanup-strays)
- [x] E2 confirmed by operator — `docs/evidence/s2-doctor-u6btx.txt`: flags integrityService
      CrashLoop with the pod named and the migrator anchor, PA section reads `OK`

## Remaining (ordered)

- [ ] **Stage 3** — promote entries A, B, C, E, F into `known-issues.md` / `debug.md` /
      `SKILL.md`; remove them from `drafts/inbox.md`; delete the committed conflict markers
      (inbox lines 1451, 1472, 1544).
      **Carried in from Stage 1's code review:** `SKILL.md:270,469-471` and
      `references/{debug,known-issues,aiconfig,migrate-nfs,jfrog-images,create,scripts}.md`
      still print `kubectl <verb> mstrenvironment <ns> -n <ns>` in copy-paste recipes —
      including the one `eks-doctor` itself tells the operator to run. Those fail on the same
      45/76 envs Stage 1 fixed in code, so the fix is only half-shipped until Stage 3.
      **Carried in from Stage 2 (see Awaiting human confirmation):** the two dangling anchors.
- [ ] Entry D (k3s cert expiry) → `~/.claude/playbooks/`, **not** the eks-env skill
      (operator decision, 2026-07-31). Not yet done.
- [ ] Final `eks-env-inbox-promotion` → `main` PR, opened but not merged.

## Deviations

### Stage 1

- **Blast radius was 4× the plan's estimate** — eight broken callers, not two. All fixed.
- **`resolve_ns` passthrough was implemented, then reverted.** It broke the deliberate
  fail-fast assertions in `backup_to_s3_test.sh` and `migrate_nfs_argparse_test.sh` (a typo
  must fail *before* `migrate-nfs.sh` can delete an environment) and bought nothing.
  **`resolve_ns` stays strict — do not "fix" this again in a later stage.**
- Six extra fixes from code review (`.status.phase` → `.status.environmentStatus`, jq-built
  merge patch, lazy `cr_name`, kubectl-failure vs missing-CR, multi-CR refusal, stub ordering).

### Stage 2

- **A new file, `scripts/doctor-checks.sh`**, not in the plan's "Files touched" — reason above.
- **The cascade fixture is RECONSTRUCTED, not captured.** Every affected env was rolled back to
  26.08 before the stage began (`grep -c NOT_FOUND` over all live CRs returns **0**) and the
  operator pod logs had rotated past it. Built from the inbox entry's description applied to
  the live message template, and labelled as such in the test file. Nine other fixtures in that
  file are verbatim live captures, including both 26.09 shapes.
- **Row A8 is a non-regression check, not a suppression proof.** Measured, not assumed: across
  all live CRs the old bare-grep rule fires **0** times, because no env is in the 26.09 state
  any more. A8b was added as the stronger cluster-wide check.
- **Two extra defects fixed beyond the milestone:**
  1. A `microstrategy-<ver>.tgz` filename alone was going to declare the version wedge — but
     entry C's live `cannot re-use a name that is still in use` message echoes the helm command
     line back and quotes that exact filename for a chart that *exists*. Each arm now requires a
     not-found proof term. A second live case turned up at the gate: `helm-val-bi-c00d862d`
     names `microstrategy-26.07.tgz` under `INSTALLATION FAILED: failed post-install … timed
     out`, correctly given no verdict.
  2. A status token that was not all-uppercase parsed to `""`, which callers read as "clear" —
     a future build emitting `Error` would have silently switched these verdicts off. Now
     normalised. Caught by writing the case tests first: `integrityService:Error` returned
     `clear` before the fix.
- **The test file needed a `declare -F` preflight against its own vacuous passes.** On the first
  red run, 18 of 46 assertions "passed" against an implementation file that did not exist — a
  missing bash function prints to stderr and substitutes `""`, which is what many assertions
  expect.

## Awaiting human confirmation

- **Two dangling runbook anchors, by design, until Stage 3.** `eks-doctor.sh` now emits
  `references/known-issues.md#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags`
  and
  `references/debug.md#common-failure-integrity-service-crashloopbackoff-test-center-migrator-skipped-upgrade-ddl`.
  Neither heading exists yet. **Stage 3's `known_issues_links_test.sh` (row A11) must resolve
  anchors emitted by `eks-doctor.sh`, not only those in the known-issues symptom index** — or a
  Stage-3 rename silently breaks both pointers. Required headings:
  `## microstrategyVersion ahead of the operator's shipped charts and tags` (known-issues.md)
  and `## Common failure: integrity-service CrashLoopBackOff (Test Center migrator skipped
  upgrade DDL)` (debug.md).
- **PA suppression is proven only against a reconstructed fixture** (see Deviations). If the
  26.09 state ever recurs live, capture the real `errorMessage` and replace the fixture.
- **E1 partial capture (accepted at the Stage 1 gate).** A patch hint containing a *differing*
  CR name was never observed live — no per-env kubeconfig exists for any env that is both
  mismatched and non-RUNNING. To settle it, generate a kubeconfig (`gen-kubeconfig.sh`) for
  `env-35qpq88y` (CR `test-env`), `env-9r0sh1se` (`pw-test`) or `env-ci2zugef` (`samar-env`)
  and re-run `eks-doctor` there.

## Gotchas & landmines

- **A fresh worktree has no `node_modules`.** Symlink it (see Environment) or the pre-push hook
  blocks the push and the suite reports three failures that are pure environment artifacts.
- **vitest is flaky under the full parallel run.** Always baseline against the integration
  branch before attributing a vitest failure to your change.
- **`migrate_from_tanzu_test.sh` fails** (`FAIL --dry-run exited non-zero`). Pre-existing, fails
  identically on `main`, not part of the `npm test` gates. Untouched by this workstream.
- **The eks-env bash tests are NOT in `npm test`.** Run them explicitly:
  `bash skills/eks-env/scripts/test/eks_doctor_test.sh` and `.../resolve_ns_test.sh`.
- **`cmd | tail` reports tail's exit status, not cmd's.** A `bash test.sh | tail -8` during
  Stage 2 printed `exit=0` for a suite that had failed. Redirect to a file, then grep it.
- **The `helm-val-bi-*` envs are ephemeral** — created and torn down continuously. Sweep counts
  move between runs (79 CRs/6 version-ahead in the morning, 76/3 at the gate). Assert the
  invariant, never an absolute count.
- **`eks-doctor` exit 1 is not a failure of the tool** — it means the env has a red signal.
  Grep for the specific string, which is what A3/A4/A8 do.
- **CR name ≠ namespace on 45 of 76 envs**, with no naming pattern. Never assume;
  always `resolve_cr_name`.
- **Test stubs that match kubectl invocations by substring are a trap** — `-o jsonpath=…`
  *contains* `-o json`. When adding a kubectl call, grep every stub for arm-ordering collisions.

## Next command to run

```
cd /Users/xuyin/Documents/Repository/qa-skills-eks-inbox && git switch -c eks-env-inbox-promotion-s3
```
