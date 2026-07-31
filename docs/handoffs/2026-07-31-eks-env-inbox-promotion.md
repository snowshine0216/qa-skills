# Handoff

## Goal

Reconcile the eks-env-related draft entries in `drafts/inbox.md` into the `skills/eks-env`
skill — fixing the code bugs those entries describe, teaching `eks-doctor` the failures it
currently misreads, and promoting the prose into the runbooks — so the inbox can be streamlined.

## Stage status

- Plan: `docs/plans/2026-07-31-eks-env-inbox-promotion.md`
- Just closed: **Stage 3 — knowledge promoted, inbox streamlined**
  (PR #573, squashed into `eks-env-inbox-promotion` as `570bd4dc`, 2026-07-31)
- Next: **none — the workstream is complete.** PR #574 merged to `main` as `41d9cd18`
  (2026-07-31); entry D moved to `~/.claude/playbooks/k3s-mstr-envs.md` the same day
  (PR #576). No open items remain — only the four non-blocking follow-ups below.
- Integration branch: `eks-env-inbox-promotion`
  (worktree kept at `/Users/xuyin/Documents/Repository/qa-skills-eks-inbox`)

**All three stages are implemented and merged, and the workstream has landed on `main`.**
The worktree and integration branch are kept, per standing preference; cleaning them up is
a separate explicit ask.

## Branch + PR

- Branch: `eks-env-inbox-promotion` (integration; stage sub-branches are `-s1`, `-s2`, `-s3`)
- PR #563 (Stage 1) — **MERGED** 2026-07-31, squash `77abd9f1`. Sub-branch deleted.
- PR #568 (Stage 2) — **MERGED** 2026-07-31, squash `0f92135a`. Sub-branch deleted.
- PR #573 (Stage 3) — **MERGED** 2026-07-31, squash `570bd4dc`. Sub-branch deleted
  (local and remote).
- **PR #574 (final, `eks-env-inbox-promotion` → `main`) — MERGED** 2026-07-31 on explicit
  instruction, merge commit `41d9cd18`. https://github.com/xuyin_mstr/qa-skills/pull/574
  It conflicted first: `main` had moved 43 commits ahead and had **independently resolved the
  same committed conflict markers in `drafts/inbox.md`**, adding two non-eks entries in the
  process. Resolved per hunk — entry E's and entry F's bodies dropped (promoted), main's
  `2026-07-31 (2) session-name budget` and `playwright-cli 0.1.8` entries kept — then the full
  gate was re-run because a conflict resolution invalidates the prior verification.
- **PR #576 (entry D → `~/.claude/playbooks/`, branch `eks-env-entry-d-k3s-playbook` off
  `main`) — MERGED** 2026-07-31, squash `18548fb2`. Sub-branch deleted (local and remote).
  https://github.com/xuyin_mstr/qa-skills/pull/576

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
      reported **first**; integrity-service check (entry F) added. Each routes to a runbook anchor.
- [x] A6/A7 `bash skills/eks-env/scripts/test/eks_doctor_test.sh` → **56 passed, 0 failed**, exit 0
- [x] A8 → **0**; A8b live sweep of **76** CRs — `docs/evidence/s2-classifier-sweep.txt`
- [x] A9 `npm test` → **exit 0**, all 4 gates
- [x] E2 confirmed by operator — `docs/evidence/s2-doctor-u6btx.txt`

### Stage 3 — knowledge promoted, inbox streamlined (2026-07-31)

- [x] Entries **A, B, C, E, F** promoted. A → `references/debug.md`
      ("chart-vs-out-of-band secret drift"); B → `SKILL.md` Notes; C and E →
      `references/known-issues.md`; F → `references/debug.md`. A/C/E/F each carry a
      symptom-index row. The two anchors Stage 2's `eks-doctor` was already emitting now exist.
- [x] **A10** no conflict markers in `drafts/inbox.md` → no output. All three
      (1451/1472/1544) gone; entry F was trapped inside the "Stashed changes" half.
- [x] **A11** `bash skills/eks-env/scripts/test/known_issues_links_test.sh` →
      **59 passed, 0 failed**, exit 0
- [x] **A12** promoted strings gone from the inbox → `0`
- [x] **A13** `npm test` → **exit 0**, all 4 gates
- [x] Carried-in recipe sweep done: the 20 `kubectl <verb> mstrenvironment <ns> -n <ns>`
      copy-paste recipes in `SKILL.md` + seven `references/*.md` now resolve `$CR` through
      `resolve_cr_name`, or drop the name where a `-n`-scoped list/watch does not need it.
- [x] `migrate_nfs_record_name_test.sh` (new) → **5 passed, 0 failed**
- [x] E3/E4 evidence — `docs/evidence/s3-diff.md`, `docs/evidence/s3-inbox-diff.txt`,
      both **recaptured at the `/stage-done` gate** and confirmed by the operator
- [x] Merged: PR #573 squashed as `570bd4dc`; sub-branch deleted; worktree kept

**All four A-rows were re-run fresh at the gate on 2026-07-31 (HEAD `ba25b32d`, clean tree):**
A10 no output; A11 **59 passed, 0 failed**, exit 0; A12 `0`; A13 `npm test` **exit 0**,
**16047 passed**, 4/4 gates.

## Remaining (ordered)

- [x] Entry D (k3s cert expiry) → `~/.claude/playbooks/k3s-mstr-envs.md`, **not** the eks-env
      skill (operator decision, 2026-07-31). **Done 2026-07-31** on branch
      `eks-env-entry-d-k3s-playbook` (off `main`), PR #576. The inbox keeps the heading plus a
      `promoted → <path>` pointer; the body is gone. `npm test` exit 0 (16187 passed, 4/4
      gates). The handoff's `grep -c 'k3s leaf certificates expire'` row expected `0` and
      returns **2** — both hits are the retained heading and the pointer's quote of the
      destination section title, not body text. Body-content probes (`certificate rotate`,
      `218 days`, `tls.bak-`, `request-header-ca`, `client-admin.crt`) each return 0; those
      are the real check. The playbook itself is committed to `~/.claude` (`314ca08`), which
      also adds a two-line "these hosts are k3s, not EKS Anywhere" scope check to the top of
      `eks-env-ops.md`. Closed at the `/stage-done` gate 2026-07-31: both checks re-run fresh
      on a clean tree, PR #576 squash-merged as `18548fb2`, sub-branch deleted, worktree kept.
- [ ] **Follow-up, not blocking:** no eks-env bash test is wired into `npm test` — including
      the new `known_issues_links_test.sh`. Until they are, a heading rename still breaks
      `eks-doctor`'s mid-incident runbook pointers unless someone runs the script by hand.
      Wiring all 22 of them is its own change: some drive destructive paths against stubs and
      the gate's runtime budget has not been measured.
- [ ] **Follow-up:** entry F's DDL still elides the `baseline_execution_artifact` table body
      (`( ... )` + "4 idx_bea_* indexes"), matching the inbox and the plan's "re-extract from
      the image first" rule. The exact definition applied on 54nav lives nowhere in the repo,
      so an operator cannot execute the documented fix without pulling the migrator jar.
- [ ] **Follow-up:** the `MstrEnvironmentRecord` fix is proven against a stub. The next real
      `eks-migrate-nfs` run on a mismatched env is the live confirmation.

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
  operator pod logs had rotated past it. Labelled as such in the test file. Nine other fixtures
  in that file are verbatim live captures, including both 26.09 shapes.
- **Row A8 is a non-regression check, not a suppression proof.** A8b was added as the stronger
  cluster-wide check.
- **Two extra defects fixed beyond the milestone** — the `microstrategy-<ver>.tgz`-filename
  false positive, and a non-uppercase status token parsing to `""` (read by callers as "clear").
- **The test file needed a `declare -F` preflight against its own vacuous passes.**

### Stage 3

- **A live bug found at the gate, fixed beyond the milestone: `MstrEnvironmentRecord` is
  named after the CR, not the namespace.** Same class as Stage 1's, on a second resource
  nobody had checked. Measured on the cluster 2026-07-31: the record's `metadata.name` equals
  the MstrEnvironment CR's name on **all 78** namespaces holding both, and **57 of 89** records
  differ from their namespace. `migrate-nfs.sh`'s `kc delete mstrenvironmentrecord "$NS"`
  therefore deleted nothing on those envs — and the guard on the very next line looked up the
  same wrong name, saw "not found", read that as "cleared", and let the run proceed to an
  `apply` the webhook rejected with "Environment record already exists, clean it first", with
  the environment **already deleted**. Fixed in `migrate-nfs.sh` and in the two docs that print
  it, with `migrate_nfs_record_name_test.sh` driving the real destructive path against a
  stateful `kubectl` stub.
- **A11 was widened past the plan's wording.** The plan asked for "each `#anchor` in the index";
  the handoff added script-emitted anchors; the shipped test also covers every anchored markdown
  link in `SKILL.md` and all of `references/`. Cost nothing, and it caught **two anchors that
  were already broken before this stage** (`init-job-check` and `change-pv-owner` slugs emitted
  by `eks-doctor.sh` / `eks-init-status.sh`, plus one link in `SKILL.md`) — fixed here.
- **`migrate-nfs.md` step 4 re-read a CR that step 3 had already deleted.** Pre-existing; it
  now renders the recreate manifest from a snapshot taken before the delete, which is what
  `migrate-nfs.sh` already did (`cr.current.json`).
- **Code review found the first cut of the recipe sweep used `jsonpath={.items[0]...}`** —
  the exact pattern `resolve_cr_name` exists to forbid, and two of those recipes fed
  `kubectl delete`. All eight now call `resolve_cr_name`, which refuses to guess on 0 or >1 CRs.
- **The first `s3-diff.md` capture was silently incomplete**, caught at the `/stage-done` gate
  by re-deriving the diff and comparing it to the artifact. It was generated while the two new
  test files were still untracked, and **`git diff` does not show untracked files** — so the
  artifact under-reported the stage by 164 lines and omitted both new tests entirely. Recaptured
  with `git diff <base>...HEAD` (three-dot, against the merge base) after committing. **Any
  evidence artifact built from `git diff` before `git add` has this hole.**

## Awaiting human confirmation

**Stage 3's gate got a clean yes** (2026-07-31): all 4 automated rows green, both eyeball
artifacts captured and confirmed, no coverage gap in the plan's map. The items below are
open questions carried across stages, not blockers on a closed gate.

- **PA suppression is proven only against a reconstructed fixture** (see Stage 2 deviations).
  If the 26.09 state ever recurs live, capture the real `errorMessage` and replace the fixture.
- **E1 partial capture (accepted at the Stage 1 gate).** A patch hint containing a *differing*
  CR name was never observed live — no per-env kubeconfig exists for any env that is both
  mismatched and non-RUNNING. To settle it, generate a kubeconfig (`gen-kubeconfig.sh`) for
  `env-35qpq88y` (CR `test-env`), `env-9r0sh1se` (`pw-test`) or `env-ci2zugef` (`samar-env`)
  and re-run `eks-doctor` there.
- **The `MstrEnvironmentRecord` fix is proven against a stub, not a live migration.**
  The naming *fact* is measured live (57 of 89); the corrected delete path has not been run
  against a real environment, because doing so means deleting one. The next real
  `eks-migrate-nfs` run is the confirmation.

## Gotchas & landmines

- **A fresh worktree has no `node_modules`.** Symlink it (see Environment) or the pre-push hook
  blocks the push and the suite reports three failures that are pure environment artifacts.
- **vitest is flaky under the full parallel run.** Always baseline against the integration
  branch before attributing a vitest failure to your change.
- **`migrate_from_tanzu_test.sh` fails** (`FAIL --dry-run exited non-zero`). Pre-existing, fails
  identically on `main`, not part of the `npm test` gates. `git diff --name-only main` on
  `migrate-from-tanzu.sh` returns nothing for this branch.
- **The eks-env bash tests are NOT in `npm test`.** Run them explicitly — the whole set:
  `for f in skills/eks-env/scripts/test/*_test.sh; do bash "$f"; done`
- **`cmd | tail` reports tail's exit status, not cmd's.** Redirect to a file, then grep it.
- **`grep -c` exits 1 when the count is 0**, so `grep -c ... && echo next` silently stops a
  chain on a passing A12. Run it standalone.
- **The `helm-val-bi-*` envs are ephemeral.** Assert the invariant, never an absolute count.
- **`eks-doctor` exit 1 is not a failure of the tool** — it means the env has a red signal.
- **CR name ≠ namespace on 45 of 76 envs. Record name ≠ namespace on 57 of 89.** Both carry
  the *same* name as each other. Never assume either; always `resolve_cr_name`.
- **Test stubs that match kubectl invocations by substring are a trap** — `-o jsonpath=…`
  *contains* `-o json`. When adding a kubectl call, grep every stub for arm-ordering collisions.
- **GitHub anchor slugs keep consecutive hyphens.** `library / mobile` slugs as
  `library--mobile`, not `library-mobile`. That is exactly how the two pre-existing broken
  `eks-doctor` anchors got written. `known_issues_links_test.sh` now catches it.

## Next command to run

**Nothing is outstanding.** All three stages, the final `#574` merge, and entry D (`#576`) have
landed on `main`. Everything left under "Remaining" is a non-blocking follow-up that can be
picked up independently, in any order. The worktree is kept and sits on the integration branch,
level with `main`:

```
cd /Users/xuyin/Documents/Repository/qa-skills-eks-inbox && git log --oneline -3
```

The most valuable follow-up is the first one — wiring the 22 eks-env bash tests into `npm test`,
so a heading rename can no longer silently break `eks-doctor`'s mid-incident runbook pointers.
