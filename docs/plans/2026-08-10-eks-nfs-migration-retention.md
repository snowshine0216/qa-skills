# Plan: Preserve NFS migration identity and configuration

Status: implementation and live `o2fz9` recovery complete. The focused NFS
retention suite passes 38/38 and every `eks-env` shell test passes. The full
repository run completed with 19,161 Vitest passes plus green isolation, Bats,
and cleanup gates; six untouched dashboard evidence tests exceeded their 35s
per-test limit under concurrent full-suite load, while the representative
acceptance case passed in isolation with a 120s ceiling.

## Context

`skills/eks-env/scripts/migrate-nfs.sh` currently preserves the
`MstrEnvironment` spec while replacing `storageClassName` and `restoreFrom`, but
after the recreated environment reaches `RUNNING` it only prints a manual
checklist. It does not restore or verify the captured Library configuration,
ODBC configuration, or Library/BI Web plugins, and it only asks an administrator
to update DNS when MetalLB assigns a different address.

The live `o2fz9` migration demonstrates all three gaps:

- the current ingress is `10.16.34.8`, while
  `mci-o2fz9-dev.hypernow.microstrategy.com` still resolves to `10.16.34.13`;
  that old address has already been assigned to another environment;
- the retained old PV's canonical plugin store has 35 Library, 34 BI Web, and
  17 Mobile plugin directories. The new PVC has only an empty canonical
  Library directory and no canonical BI Web/Mobile directories. The existing
  script captured the separate webapp-mounted default plugin directories, not
  this canonical `/data/plugins` store, and its saved BI Web archive is corrupt
  even though capture was logged as successful;
- the captured and recreated `configOverride.properties` files differ, with
  eight custom keys absent after recreation. The captured and recreated
  `odbc.ini` files also differ.

The old `o2fz9` PV remains `Released/Retain`, so it is still a recovery source.
The current AWS SSO role cannot list or edit Route 53 zones, so the live DNS
record requires a DNS administrator or an executable updater supplied by the
operator.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| DNS scope | Document why hostname retention did not retain the Route 53 target, but leave DNS mutation and enforcement out of this fix | Add a provider-specific updater now | Low: a separately authorized DNS handoff/verifier can be added later |
| Failure policy | Fail before deletion when a non-empty plugin tree cannot be captured as a valid tar archive; fail after recreation when restoration or verification fails | Warn and print a manual checklist | Medium: relaxing later is easy, but it weakens the preservation guarantee |
| Config restoration | Delta-merge captured Library properties and Mobile configuration IDs into regenerated targets; never replace either whole file/tree. Preserve target-owned runtime values, target-only Mobile entries, and byte-restore runtime-resolved `odbc.ini` | Replace captured config files byte-for-byte | Medium: delta rules require explicit collision handling, but avoid destroying runtime-generated state |
| Plugin restoration | Capture/restore the canonical PVC `/data/plugins` tree (Library, BI Web, Mobile), retain tier-specific webapp plugin captures, and verify every captured top-level directory | Capture only `/usr/local/tomcat/webapps/0/plugins` or rely on mstrbak | Medium: the old approach provably misses the custom canonical store |
| `--no-wait` | Reject it for live migrations because restoration cannot be verified before exit; continue allowing `--dry-run` | Apply and report success without retaining post-restore state | Low: a resumable post-restore command could reintroduce asynchronous operation later |
| Live `o2fz9` recovery source | Recover plugin trees from the retained old PV and configuration files from the pre-migration capture directory | Trust the incomplete new PVC or corrupt BI Web archive | High after the retained PV is reclaimed; keep it until all checks pass |

## Assumptions & open questions

- The requested “configurations” are the full preserved CR spec, user-managed
  Library `configOverride.properties` deltas, Mobile configuration IDs under
  `WEB-INF/xml/mobile`, and runtime-resolved `odbc.ini`.
- Existing unowned Kubernetes secrets continue to survive CR deletion; the
  migration will verify captured secret names remain present but will not
  recreate or rotate secret data.
- A same-ID Mobile configuration collision with unequal content is ambiguous;
  migration fails closed for manual resolution instead of overwriting it.
- DNS mutation is explicitly deferred. The retrospective will record the exact
  stale record and the authorization boundary without changing it.

## Out of scope

- Changing the NFS backup/restore format or the operator CRD.
- Deleting the retained old PV.
- Persisting arbitrary future image-filesystem customization that is not part
  of the existing NFS migration capture set.
- Embedding DNS-provider credentials in the repository.
- Automatically merging protected branches or publishing a release.

## Steps

1. Extend the existing untracked retention regression test (preserving its
   current work) and the focused plugin/ODBC tests first. Cover valid and
   corrupt plugin archives, Library property delta merge, Mobile ID/file delta
   merge and collision refusal, exact ODBC restoration, missing restored
   plugins, and rejection of live `--no-wait`.
2. Refactor `migrate-nfs.sh` into focused capture, restore, and verification
   helpers. Make non-empty plugin trees and readable config captures hard
   pre-delete requirements; keep absent optional ODBC configuration optional.
3. After `RUNNING`, resolve fresh pod/container identities, restore and verify
   Library/BI Web/Mobile plugins, delta-merge Library
   `configOverride.properties` and Mobile `WEB-INF/xml/mobile` configuration,
   and restore `odbc.ini`. Run the existing MySQL driver registration only when
   the captured DSN references the PVC-backed MySQL driver and that driver is
   present.
4. Record a DNS retrospective: deleting the ingress released the MetalLB IP;
   another environment claimed it; `spec.dnsEntry` preserved only the hostname
   and neither Kubernetes nor the migration script updates Route 53. Document
   the future prevention contract (separately authorized DNS handoff plus
   resolution/endpoint verification) without implementing or invoking it now.
5. Compare the recreated CR spec with the captured spec after removing only
   the intentional migration/runtime fields, and verify the captured secret
   names still exist. Do not print success until every retention check passes.
6. Update `SKILL.md` and `references/migrate-nfs.md` so examples document the
   updater contract, fail-closed behavior, automated restoration, and retained
   PV rollback source. Correct the stale statement that
   `configOverride.properties` is image-only for current deployments.
7. Recover `o2fz9` from the retained PV/capture directory: restore the canonical
   Library/BI Web/Mobile plugin store, tier-specific webapp plugin trees,
   Library configuration deltas, Mobile configuration IDs, and ODBC config;
   verify them after pod restart; and leave the old PV retained. Do not change
   DNS and do not replace either configuration wholesale.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | All NFS retention success/failure paths | `bash skills/eks-env/scripts/test/migrate_nfs_retention_test.sh` | Exit 0 and 0 failed |
| A2 | Plugin capture validity and timeout behavior | `bash skills/eks-env/scripts/test/migrate_nfs_plugins_capture_test.sh` | Exit 0 and 0 failed |
| A3 | Runtime ODBC path capture/restore behavior | `bash skills/eks-env/scripts/test/migrate_nfs_odbcini_resolve_test.sh` | Exit 0 and 0 failed |
| A4 | Existing argument and record-name safety | `bash skills/eks-env/scripts/test/migrate_nfs_argparse_test.sh && bash skills/eks-env/scripts/test/migrate_nfs_record_name_test.sh` | Exit 0 for both |
| A5 | Recreate transform preserves spec settings | `python3 -m unittest skills/eks-env/scripts/test/render_recreate_yaml_test.py` | Exit 0, all tests pass |
| A6 | Entire eks-env shell regression suite | `for f in skills/eks-env/scripts/test/*_test.sh; do bash "$f" || exit 1; done` | Exit 0 |
| A7 | Repository quality gate | `npm test` | Exit 0 |
| A8 | Live `o2fz9` storage/config/plugin state | Targeted Kubernetes/PVC manifest, normalized Library delta, Mobile ID/hash, ODBC hash, rollout, health, and retained-PV checks | `docs/evidence/o2fz9-nfs-retention-verification.txt` records all checks and the environment ends `RUNNING/RUNNING` |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Migration runbook diff | Review the PR Files changed view for `skills/eks-env/SKILL.md` and `skills/eks-env/references/migrate-nfs.md` | DNS updater contract, automated config/plugin restoration, and failure/rollback semantics agree with the script | PR Files changed view |
| E2 | Live `o2fz9` recovery summary | Read the redacted verification output | New NFS SC is retained, config/plugin comparisons pass, DNS is explicitly reported as deferred, and the old PV remains `Released/Retain` | `docs/evidence/o2fz9-nfs-retention-verification.txt` |
