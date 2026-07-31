# Handoff

## Goal

Reconcile the eks-env-related draft entries in `drafts/inbox.md` into the `skills/eks-env`
skill — fixing the code bugs those entries describe, teaching `eks-doctor` the failures it
currently misreads, and promoting the prose into the runbooks — so the inbox can be streamlined.

## Stage status

- Plan: `docs/plans/2026-07-31-eks-env-inbox-promotion.md`
- Just closed: **Stage 1 — CR name is derived, never assumed** (PR #563, squashed into
  `eks-env-inbox-promotion` as `77abd9f1`)
- Next: **Stage 2 — eks-doctor stops lying, and names two new failures**
  - Milestone: "`eks-doctor` no longer reports the Platform-Analytics failure when the real
    cause is the NOT_FOUND-everything cascade, and it names the version-ahead wedge (E) and the
    integrity-service migrator defect (F) with a pointer to each runbook section."
- Remaining after that: Stage 3 — knowledge promoted, inbox streamlined
- Integration branch: `eks-env-inbox-promotion`
  (worktree kept at `/Users/xuyin/Documents/Repository/qa-skills-eks-inbox`)

## Branch + PR

- Branch: `eks-env-inbox-promotion` (integration; stage sub-branches are `-s1`, `-s2`, `-s3`)
- PR: #563 — **MERGED** 2026-07-31T04:15:34Z (squash). Stage sub-branch `-s1` deleted.
- Final `eks-env-inbox-promotion` → `main` PR: not opened yet (due after Stage 3).

## Environment & ports

No services to bring up. This workstream is shell scripts + docs, verified against the live
EKS Anywhere cluster.

- Cluster admin context: `sa-context-Cluster-CTC` in `~/.kube/config` (control plane
  `https://10.16.34.50:6443`)
- Per-env kubeconfigs: `/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig` (24 exist;
  most of the cluster's 76 envs have none)
- **Worktree setup, required before pushing:**
  `ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules`
  A fresh worktree has no `node_modules`; without the symlink the pre-push hook refuses the push
  and `npm test` reports three bogus gate failures (vitest exit 127, isolation, bats).

## Done (with evidence)

- [x] `resolve_cr_name()` added to `skills/eks-env/scripts/resolve-ns.sh`; all **eight** broken
      call sites routed through it — `eks-doctor.sh`, `update-env.sh`, `get-version.sh`,
      `apply-jfrog-images.sh`, `clear-operator-error.sh`, `resume-monitoring.sh`,
      `set-aiconfig-v2.sh`, `migrate-nfs.sh` — evidence: A2 grep returns 0 lines
- [x] A1 `bash skills/eks-env/scripts/test/resolve_ns_test.sh` → **17 passed, 0 failed**, exit 0
- [x] A2 `grep -rnE 'get mstrenvironment "?\$(NS|ns)"? -n' skills/eks-env/scripts/*.sh` →
      **0 output lines**
- [x] A3 `eks-doctor.sh osk33 | grep -c 'cannot fetch mstrenvironment'` → **0**
      (on `main` this printed `Error: cannot fetch mstrenvironment/env-sjqgjxjkk9az583p` and quit)
- [x] A4 `eks-doctor.sh u6btx | grep -c 'cannot fetch mstrenvironment'` → **0** (no regression)
- [x] A5 `npm test` → **exit 0**, all 4 gates green: vitest 16047 passed / 0 failed,
      bats 105/105, isolation, cleanup-strays
- [x] E1 confirmed by operator — artifact `docs/evidence/s1-doctor-osk33.txt` (header reads
      `MstrEnvironment mci-osk33-dev (namespace env-sjqgjxjkk9az583p)`, all sections render)
- [x] Supplementary: `docs/evidence/s1-doctor-u6btx.txt`
- [x] `update-env.sh` fallback: patches the live CR when `$EKS_DIR/<ns>.yaml` is absent —
      evidence: new `update_env_patch_test.sh`, **9 passed, 0 failed**
- [x] `references/scripts.md` documents both `resolve_ns` and `resolve_cr_name`

## Remaining (ordered)

- [ ] **Stage 2** — `eks-doctor` accuracy. Suppress the Platform-Analytics false positive
      (`eks-doctor.sh:310` fires on a bare `grep -qiE 'paconsumer'` against `.status.errorMessage`,
      so `paconsumer:NOT_FOUND` inside the all-services-NOT_FOUND cascade produces a false FAIL
      while the pod is `2/2 Running` — observed on u6btx and pq2sm). Add a version-ahead check
      and an integrity-service check. New `scripts/test/eks_doctor_test.sh`.
- [ ] **Stage 3** — promote inbox entries A, B, C, E, F into `known-issues.md` / `debug.md` /
      `SKILL.md`; remove them from `drafts/inbox.md`; delete the committed conflict markers.
      **Carried in from Stage 1's code review:** `SKILL.md:270,469-471` and
      `references/{debug,known-issues,aiconfig,migrate-nfs,jfrog-images,create,scripts}.md`
      still print `kubectl <verb> mstrenvironment <ns> -n <ns>` in copy-paste recipes —
      including the one `eks-doctor` itself tells the operator to run. Those fail on the same
      45/76 envs Stage 1 fixed in code, so the fix is only half-shipped until Stage 3.
- [ ] Entry D (k3s cert expiry) → `~/.claude/playbooks/`, **not** the eks-env skill
      (operator decision, 2026-07-31). Not yet done.
- [ ] Final `eks-env-inbox-promotion` → `main` PR, opened but not merged.

## Deviations

- **Blast radius was 4× the plan's estimate.** The plan named two broken callers; a sweep found
  eight. All eight were fixed in Stage 1 because verification row A2 requires it and the
  milestone would otherwise be false. Recorded in the plan's Stage 1 block.
- **`resolve_ns` passthrough was implemented, then reverted mid-stage.** The idea was to accept
  arbitrary namespaces so non-aliased envs like `env-yi0xg96n` would work. It broke the
  deliberate fail-fast assertions in `backup_to_s3_test.sh` and `migrate_nfs_argparse_test.sh`
  (a typo must fail *before* `migrate-nfs.sh` can delete an environment), and bought nothing:
  every caller also needs `$EKS_DIR/<ns>.kubeconfig`, and `env-yi0xg96n` has none.
  **`resolve_ns` stays strict — do not "fix" this again in a later stage.**
- **Six extra fixes from code review**, beyond the CR-name rename: `.status.phase` →
  `.status.environmentStatus`, jq-built merge patch, lazy `cr_name` resolution, kubectl-failure
  vs missing-CR distinction, multi-CR refusal, and two test-stub ordering bugs.

## Awaiting human confirmation

- **E1 partial capture (accepted by operator at the Stage 1 gate, 2026-07-31).** E1's criterion
  includes "no blank CR name in the printed patch commands", but osk33 is now `RUNNING`, so the
  admission-webhook patch hint did not print in its artifact. Nearest evidence captured instead:
  the hint renders non-blank on u6btx, and `eks-doctor.sh:171` reads `$CR_NAME` not `$NS`.
  A patch hint containing a *differing* CR name was never observed live — no per-env kubeconfig
  exists for any env that is both mismatched and non-RUNNING. To settle it properly, generate a
  kubeconfig (`gen-kubeconfig.sh`) for one of `env-35qpq88y` (CR `test-env`),
  `env-9r0sh1se` (`pw-test`) or `env-ci2zugef` (`samar-env`) and re-run `eks-doctor` there.

## Gotchas & landmines

- **A fresh worktree has no `node_modules`.** Symlink it (see Environment above) or the pre-push
  hook blocks the push and the suite reports three failures that are pure environment artifacts.
- **vitest is flaky under the full parallel run.** Across three `npm test` runs: `main` failed
  `knowledgeInjector.defaultPaths.test.mjs`, the branch failed `runShPhaseLogs.test.mjs`, and
  the final run passed everything. Both specs pass in isolation. **Always baseline against the
  integration branch before attributing a vitest failure to your change.**
- **`migrate_from_tanzu_test.sh` fails (`FAIL --dry-run exited non-zero`).** Pre-existing —
  fails identically on `main`. Not part of the `npm test` gates. Untouched by this workstream.
- **Test stubs that match kubectl invocations by substring are a trap.** `-o jsonpath=…`
  *contains* the substring `-o json`, so the two migrate-nfs stubs silently matched the new
  `resolve_cr_name` call against their `-o json` arm and fed it an entire JSON document as the
  CR name — while still reporting green. The bats stubs, which reject unknown invocations, failed
  loudly instead. **When adding a kubectl call, grep every stub for arm-ordering collisions.**
- **`eks-doctor` exit 1 is not necessarily a failure of the tool** — it means the env has a red
  signal. Check for the `cannot fetch` string specifically, which is what A3/A4 do.
- **CR name ≠ namespace on 45 of 76 envs**, with no naming pattern (`source`, `backup`, `target`,
  `feature`, `test-env`, `mci-osk33-dev`, `agent-mizhu`). Never assume; always `resolve_cr_name`.

## Next command to run

```
cd /Users/xuyin/Documents/Repository/qa-skills-eks-inbox && git switch -c eks-env-inbox-promotion-s2
```
