# Plan: Promote eks-env knowledge out of `drafts/inbox.md` into the eks-env skill

## Context

`drafts/inbox.md` (1544 lines) holds six eks-related draft entries that have never been
reconciled into `skills/eks-env/`. I grepped every topic against `SKILL.md` +
`references/` — **all six are absent** (the only `integrity` hit is
`references/backup.md`, about archive integrity, unrelated).

`.claude/skills/eks-env` is a symlink to `skills/eks-env`, so there is one real tree to edit.

| # | inbox lines | Entry | Status in skill |
|---|---|---|---|
| A | 475–500 | `license-update-key` — chart projects a required key into the non-helm-managed `passwords` secret → iserver `Init:0/6`, 0 restarts | absent |
| B | 793–809 | osk33's CR name is `mci-osk33-dev`, not the namespace → breaks `eks-doctor` / `eks-update` | absent; **live code bug** |
| C | 810–838 | `cannot re-use a name that is still in use` — operator takes the install branch under API-server connection starvation; never self-retries | absent |
| D | 1193–1242 | k3s leaf certs expire after 1 year on `tec-l-*` hosts | absent; **entry states eks-env does not apply** |
| E | 1414–1450 | `microstrategyVersion` ahead of the operator's shipped charts/tags wedges every upgrade | absent |
| F | 1475–1543 | `integrity-service` CrashLoop is a Test Center **migrator** defect (skipped `upgrade/11.6.0800/` DDL) | absent |

**Code bugs confirmed by reading the source, not inferred:**

- `scripts/eks-doctor.sh:72` and `scripts/update-env.sh:86` both do
  `kubectl get mstrenvironment "$NS" -n "$NS"`. `scripts/resolve-ns.sh` resolves
  alias→namespace only; there is no CR-name primitive. `update-env.sh:55` additionally
  requires `$EKS_DIR/<ns>.yaml`.
  **Blast radius measured live: 45 of 76 envs have CR name ≠ namespace.** Among the 22
  aliased envs only osk33 mismatches — but non-aliased envs are exactly where this bites,
  and it bit during this session on `env-yi0xg96n` (CR `agent-mizhu`). Names are arbitrary
  (`source`, `backup`, `target`, `feature`, `test-env`), not a `mci-*-dev` pattern.
- `scripts/eks-doctor.sh:310` fires the Platform-Analytics verdict on
  `grep -qiE 'paconsumer'` against `.status.errorMessage`. Under entry E every service is
  listed `NOT_FOUND`, so the string `paconsumer:NOT_FOUND` produces a **false FAIL** while
  the pod is `2/2 Running`. Observed twice this session (u6btx, pq2sm).

**Two defects found while surveying, not in any entry:**

- `drafts/inbox.md` contains **committed git conflict markers** at lines 1451
  (`<<<<<<< Updated upstream`), 1472 (`=======`), 1544 (`>>>>>>> Stashed changes`).
  Working tree is clean on `main`, so these are in the committed file. Entry F is currently
  trapped inside the "Stashed changes" half.
- `SKILL.md`'s inventory lists `4stze` (`env-mpqydjxdyfe5wx7c`) and `v85h4`
  (`env-mdhjqg9uxfde763c`); neither namespace has a `MstrEnvironment` CR any more.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Where the version-ahead check (E) gets its truth | Pattern-match `.status.errorMessage` for `tags-cmc-<ver>.json` / `microstrategy-<ver>.tgz not found` | Exec into the operator pod and `ls /home/mstr/operator/helm` | Low — one function. Chosen form needs no cluster-admin, so `eks-doctor` stays per-env-kubeconfig |
| Depth of the integrity-service check (F) | Detect `integrityService:ERROR` + CrashLoop and route to the runbook | Also `psql` the `mstr_test_center.meta` table and diff against the image's `upgrade/<ver>/meta` | Medium — deep check needs repository-pod exec and a DDL inventory; can be added later behind a flag |
| CR-name fix shape | New `resolve_cr_name()` in `resolve-ns.sh`, callers switch to it | Patch each caller inline | Low |
| Whether F ships a repair script | No — runbook DDL only | A `repair-testcenter-ddl.sh` alongside `repair-msireg.sh` | Low to add later; writing DDL to a live repo DB deserves its own review |
| Entry D (k3s) destination | `~/.claude/playbooks/` (operator decision, 2026-07-31) — out of the eks-env skill entirely | `references/k3s-envs.md` inside eks-env | Low |
| Promoted entries are deleted from inbox | Deleted, replaced by a one-line "promoted → `<path>`" pointer | Leave in place | Trivial |

## Assumptions & open questions

**Blocking (need your answer before Stage 3):**

1. **Entry D (k3s certs) — where does it go?** The entry itself says
   `~/.claude/playbooks/eks-env-ops.md` does not apply, because `tec-l-1235033` is
   single-node k3s, not EKS Anywhere. Putting it in the eks-env skill would widen the
   skill's stated scope ("EKS Anywhere internal cluster"). Options: (a) new
   `references/k3s-envs.md` in eks-env with an explicit "not EKS Anywhere" banner;
   (b) `~/.claude/playbooks/`; (c) its own skill; (d) leave in inbox.

**Non-blocking assumptions:**

- Promotion is documentation + two script fixes; no change to any script's public CLI.
- Entry F's DDL is reproduced verbatim from the inbox. I did **not** re-verify it against a
  live DB — the entry records it as verified on 54nav 2026-07-31, and re-running it would
  mean writing DDL to a production repo DB. The runbook will label it "verified on 54nav,
  re-extract from the image before applying elsewhere", matching the entry's own advice.
- The conflict markers get fixed in Stage 3 as part of streamlining, not as a separate PR.

## Out of scope

- Fixing the `integrity-service` defect on any env (product-side; this only documents it).
- Fixing yi0xg96n / the autobot-26.08 chart bug — you said leave it, and it is not in the inbox.
- Non-eks entries in `drafts/inbox.md` (the other ~40 sections) — untouched.
- Auditing `~/.claude/playbooks/inbox.md` (133 lines, separate file).
- Refreshing the `4stze`/`v85h4` inventory rows beyond flagging them (needs your call on
  whether they are deleted or just stopped).

---

## Stages

**Integration branch:** `eks-env-inbox-promotion` — worktree survives every stage.
Stage sub-branches `eks-env-inbox-promotion-s1..s3`, each PR'd into it; the integration
branch PRs to `main` once at the end. Work happens in a worktree, never on `main`.

### Stage 1 — CR name is derived, never assumed

**Milestone:** every eks-env script addresses a `MstrEnvironment` by its real CR name, so
`eks-doctor` and `eks-update` work on an env whose CR name differs from its namespace.

**Branch:** `eks-env-inbox-promotion-s1`

**Files touched:** `scripts/resolve-ns.sh`, `scripts/eks-doctor.sh`, `scripts/update-env.sh`,
`scripts/test/resolve_ns_test.sh` (new), `references/scripts.md`

> **Scope correction, found during implementation (2026-07-31).** The plan assumed two
> broken callers. A sweep found **eight**: also `get-version.sh`, `apply-jfrog-images.sh`,
> `clear-operator-error.sh`, `resume-monitoring.sh`, `set-aiconfig-v2.sh`, `migrate-nfs.sh`.
> All eight are fixed here, because verification row A2 requires it and the milestone would
> otherwise be false. `get-version.sh osk33` printed *nothing at all* on `main` — a silent
> failure, worse than eks-doctor's loud one.
>
> **Reverted mid-stage:** an attempt to let `resolve_ns` pass arbitrary namespaces through
> was backed out. It broke the deliberate fail-fast assertions in `backup_to_s3_test.sh` and
> `migrate_nfs_argparse_test.sh` (a typo must fail *before* `migrate-nfs.sh` can delete an
> environment) and bought nothing: every caller also needs `$EKS_DIR/<ns>.kubeconfig`, and
> the motivating env `env-yi0xg96n` has none.
>
> **Extra fixes** from the code review, beyond the CR-name rename: `.status.phase` →
> `.status.environmentStatus` in `update-env.sh` (no such field, so `--restore-mysql` /
> `--restore-sap` could never fire — verified live), jq-built merge patch instead of string
> concatenation, lazy `cr_name` resolution so `--no-apply` and manifest-creates-CR still
> work, kubectl-failure vs missing-CR distinction, multi-CR refusal, and a test-stub
> ordering bug where `-o jsonpath=…` matched an `-o json` case and silently fed the
> migrate-nfs tests a JSON blob as the CR name.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | `resolve_cr_name` unit tests pass | `bash skills/eks-env/scripts/test/resolve_ns_test.sh` | exit 0, 0 failures |
| A2 | No script still hardcodes the ns-as-CR-name form | `grep -rnE 'get mstrenvironment "?\$(NS\|ns)"? -n' skills/eks-env/scripts/*.sh` | no output |
| A3 | Doctor works on the mismatched env | `bash skills/eks-env/scripts/eks-doctor.sh osk33 2>&1 \| grep -c 'cannot fetch mstrenvironment'` | `0` |
| A4 | Doctor unchanged on a matched env | `bash skills/eks-env/scripts/eks-doctor.sh u6btx 2>&1 \| grep -c 'cannot fetch mstrenvironment'` | `0` |
| A5 | Whole suite still green | `npm test` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Doctor output for osk33 reads correctly end-to-end | `bash skills/eks-env/scripts/eks-doctor.sh osk33` | Names `mci-osk33-dev`; every section renders; no blank/`""` CR name in the printed patch commands | `docs/evidence/s1-doctor-osk33.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| CR name is derived, not assumed | A1, A2 |
| eks-doctor works on a mismatched env | A3, E1 |
| No regression on matched envs | A4, A5 |

### Stage 2 — eks-doctor stops lying, and names two new failures

**Milestone:** `eks-doctor` no longer reports the Platform-Analytics failure when the real
cause is the NOT_FOUND-everything cascade, and it names the version-ahead wedge (E) and the
integrity-service migrator defect (F) with a pointer to each runbook section.

**Branch:** `eks-env-inbox-promotion-s2`

**Files touched:** `scripts/eks-doctor.sh`, `scripts/test/eks_doctor_test.sh` (new)

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A6 | Classifier unit tests (fixture `errorMessage` strings → verdicts) pass | `bash skills/eks-env/scripts/test/eks_doctor_test.sh` | exit 0, 0 failures |
| A7 | PA verdict suppressed on an all-NOT_FOUND message; still fires on a real `paconsumer:ERROR` | included in A6 | both cases asserted |
| A8 | Live: no false PA FAIL on a healthy-paconsumer env | `bash skills/eks-env/scripts/eks-doctor.sh u6btx 2>&1 \| grep -c 'Platform Analytics warehouse migration is likely aborting'` | `0` |
| A9 | Whole suite still green | `npm test` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E2 | The integrity-service verdict on a currently-affected env | `bash skills/eks-env/scripts/eks-doctor.sh u6btx` | Flags `integrityService` CrashLoop, links the Test Center migrator section, does **not** claim PA migration | `docs/evidence/s2-doctor-u6btx.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| PA false positive suppressed | A6, A7, A8, E2 |
| Version-ahead wedge named | A6 |
| integrity-service defect named + routed | A6, E2 |

### Stage 3 — knowledge promoted, inbox streamlined

**Milestone:** entries A, B, C, E, F live in the skill's runbooks and are reachable from the
symptom index; the promoted entries are gone from `drafts/inbox.md`; the committed conflict
markers are gone.

**Branch:** `eks-env-inbox-promotion-s3`

**Files touched:** `references/known-issues.md`, `references/debug.md`, `SKILL.md`,
`references/scripts.md`, `drafts/inbox.md`

Placement:

**Carried in from Stage 1's code review (must not be dropped):** `SKILL.md:270,469-471` and
`references/{debug,known-issues,aiconfig,migrate-nfs,jfrog-images,create,scripts}.md` still
print `kubectl <verb> mstrenvironment <ns> -n <ns>` in copy-paste recipes — including the one
`eks-doctor` tells the operator to run. Those fail `NotFound` on the same 45/76 envs Stage 1
fixed in code, so the fix is only half-shipped until they are corrected here. Not a data-loss
risk (`-n` scopes the lookup, so a wrong name can only 404, never hit a neighbouring env).

| Entry | Destination |
|---|---|
| A `license-update-key` | `debug.md` new section + `known-issues.md` index row; include the generalization (empty `metadata.labels` ⇒ helm does not own the secret) |
| B CR name | `SKILL.md` Notes + `references/scripts.md` (documents the Stage-1 primitive) |
| C `cannot re-use a name` | `known-issues.md` new section + index row; cross-ref the existing `pending-upgrade` lock section so the two are told apart |
| E version-ahead wedge | `known-issues.md` new section + index row + `SKILL.md` Notes; cross-ref the Stage-2 check |
| F integrity-service migrator | `debug.md` new section + `known-issues.md` index row; DDL marked "verified on 54nav, re-extract from the image first" |

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A10 | No conflict markers anywhere in the repo | `grep -rnE '^(<<<<<<<\|=======\|>>>>>>>)' drafts/inbox.md` | no output |
| A11 | Every new section is reachable from the symptom index | `bash skills/eks-env/scripts/test/known_issues_links_test.sh` (new — asserts each `#anchor` in the index resolves to a heading) | exit 0 |
| A12 | Promoted entries removed from the inbox | `grep -cE 'cannot re-use a name that is still in use\|tags-cmc-26.09\|license-update-key' drafts/inbox.md` | `0` |
| A13 | Whole suite still green | `npm test` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E3 | The five promoted sections read as runbooks, not pasted notes | `skills/eks-env/references/known-issues.md`, `references/debug.md` | Each has Symptom / Mechanism / Fix / Do-NOT, matching the surrounding sections' voice | `docs/evidence/s3-diff.md` |
| E4 | The inbox is genuinely lighter and nothing non-eks was touched | `git diff --stat main -- drafts/inbox.md` | Only the six eks sections + markers removed | `docs/evidence/s3-inbox-diff.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Entries live in the runbooks | E3, A11 |
| Reachable from the symptom index | A11 |
| Removed from the inbox | A12, E4 |
| Conflict markers gone | A10 |
