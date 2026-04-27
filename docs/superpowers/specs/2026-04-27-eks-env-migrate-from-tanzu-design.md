# eks-env: Tanzu → EKS migration command

Status: design approved 2026-04-27
Owner: xuyin
Skill: `skills/eks-env`

## Goal

Add a single command, `migrate-from-tanzu.sh <alias>`, to the existing `eks-env`
skill that migrates a MicroStrategy environment from a Tanzu (TKGS) cluster to
the on-prem EKS Anywhere cluster. Replaces the bespoke per-env scripts under
`output/eks-env/migration-tanzu-to-eks/{jlonq,pkb3f}/` and folds the lessons
learned during the manual jlonq/pkb3f cutovers into a reusable, alias-driven
workflow.

## Non-goals

- DNS cutover. Operator/cluster admin still owns DNS changes; the skill only
  detects whether DNS has cut over (used to gate one smoke check).
- Recreating the EKS environment. The `MstrEnvironment` CR must already exist
  on EKS before migration starts.
- Migrating large static assets (`images/`, `plugins/`). They hit Istio's
  ~67 MB stdout truncation on tanzu and were excluded by user decision during
  jlonq/pkb3f. Re-enabled only via `--include-images-plugins` in `--mode=full`.
- Cross-version migration. Tanzu and EKS sides must already be at compatible
  MicroStrategy versions; the skill does not upgrade either side.

## Operator interface

### Invocation

```bash
# Default: only configOverride.properties merge + Library restart + smoke
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias>

# Whole-environment migration (Library + Web trees, biweb restart)
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias> --mode full

# Skip y/N prompts (still takes EKS-current snapshot)
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias> --yes

# Pull + merge + diff to disk; do not push, do not restart
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias> --dry-run

# Full-mode opt-in for large static asset trees
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias> --mode full --include-images-plugins
```

### zsh wrapper (added alongside existing `eks-use` / `eks-version` / `eks-update`)

```bash
eks-migrate() { bash $EKS_SCRIPTS/migrate-from-tanzu.sh "$@"; }
```

### Behavior contract

- Exits non-zero if any stage fails. Smoke-test failure also exits non-zero.
- Always emits `progress.md` at the end (success or fail). Partial runs leave a
  partial `progress.md` showing where the run stopped, with remaining stages
  marked `⏸ skipped (prior failure)`.
- Always takes an EKS-side `configOverride.properties` snapshot before any push,
  even when `--yes` is set. Snapshot path is recorded in the rollback recipe in
  the `progress.md` footer.
- Refuses to run if `<alias>` is not present in `migration-config.json`.

## File layout

### New files

```
skills/eks-env/
  scripts/
    migrate-from-tanzu.sh         # main entry
    migration-config.json         # alias → tanzu/eks coordinates
    lib/
      migrate-discover.sh         # resolve EKS env-id, tanzu pod names
      migrate-config-merge.py     # configOverride.properties auto-merge
      migrate-progress.sh         # render simplified progress.md from .stages.tsv
  references/
    migrate-from-tanzu.md         # operator doc, linked from SKILL.md
```

### Modified files

- `skills/eks-env/SKILL.md` — add row to the Reference table; add
  `eks-migrate` alias snippet to the shell-setup block.
- `skills/eks-env/references/scripts.md` — add `migrate-from-tanzu.sh`
  section.

### Per-run output

```
output/eks-env/migration-tanzu-to-eks/<alias>/
  progress.md                    # simplified stage-level report (deliverable)
  migration.log                  # full chatter, kubectl stderr, timestamps
  .stages.tsv                    # one row per completed stage; feeds progress.md
  tanzu-source/                  # files pulled from tanzu (configOverride only by default)
  eks-current/                   # EKS state snapshot taken before any push
    configOverride.properties
    configOverride.properties.b64
  configOverride.properties.merged   # the file that was (or would be) pushed
  manifest.tsv                   # only in --mode=full
  eks-backup-libweb-<ts>.tar.gz  # only in --mode=full
```

## `migration-config.json` schema

```json
{
  "jlonq": {
    "tanzu_context": "tkgs-cluster-b",
    "tanzu_namespace": "mstr-env-mci-jlonq-dev",
    "eks_kubeconfig": "/Users/xuyin/Documents/Repository/eks/env-o0glv9rywnajqv7i.kubeconfig",
    "eks_namespace": "env-o0glv9rywnajqv7i",
    "dns": "mci-jlonq-dev.hypernow.microstrategy.com"
  },
  "pkb3f": {
    "tanzu_context": "tkgs-cluster-c",
    "tanzu_namespace": "mstr-env-mci-pkb3f-dev",
    "eks_kubeconfig": "/Users/xuyin/Documents/Repository/eks/env-8s08da361qq2jqje.kubeconfig",
    "eks_namespace": "env-8s08da361qq2jqje",
    "dns": "mci-pkb3f-dev.hypernow.microstrategy.com"
  }
}
```

`eks_env_id` (e.g. `mstr-env-xyd9e`) is intentionally not stored. It is
derived at runtime from `kubectl get pods` because env-id can change on
recreate. Public DNS hostname is stored because the smoke test compares it
against the resolved IP to confirm DNS cutover.

## Stage flow

### `--mode=config-only` (default), 7 stages

| # | Stage | Action | Hard-fail? |
|---|---|---|---|
| 0 | Auth & cluster sanity | Verify tanzu context reachable; verify EKS kubeconfig works; assert `kubectl cluster-info` on EKS = `https://10.16.34.50:6443` | yes |
| 1 | Discovery | Resolve EKS env-id (`mstr-env-XXXXX`), tanzu/EKS iserver pod + container names, library deployment name | yes |
| 2 | Pull tanzu source | Read `library/config/configOverride.properties` from tanzu iserver PV → `tanzu-source/` | yes |
| 3 | Snapshot EKS-current | Read EKS Library PV `library/webapps/library-wa-default/WEB-INF/classes/config/configOverride.properties` → `eks-current/`. Rollback point. | yes |
| 4 | Auto-merge | Run `migrate-config-merge.py`; print unified diff vs `eks-current`; prompt `Apply? [y/N]` unless `--yes`. Skip push if `--dry-run`. | – |
| 5 | Push + rollout | base64-pipe merged file into EKS Library PV; `kubectl rollout restart deployment/<eks-id>-library`; `rollout status --timeout=5m` | yes |
| 6 | Smoke | Six smoke checks (table below); record per-check pass/fail | yes (overall) |

### `--mode=full`, additional stages interleaved with config-only stages

Full mode runs **all** config-only stages (0, 1, 2, 3, 4, 5, 6) plus the
extra stages below. Letter-suffix numbering makes ordering explicit.

| # | Stage | Action |
|---|---|---|
| 1a | Volume mount audit | Dump library + biweb deployment `volumeMounts` on both clusters; assert tanzu=flat layout, EKS=nested layout. Warn (don't fail) if shapes differ from the canonical pkb3f findings. |
| 1b | EKS backup | `tar -czf eks-backup-libweb-<ts>.tar.gz` of EKS Library + Web PV trees, excluding `images/`, `plugins/`, `*/logs/*` (per pkb3f pattern that avoided istio truncation) |
| 4a | Manifest pull/push | Iterate the canonical 26-entry manifest **minus `configOverride.properties`** (already handled by stages 2–4). Per row: `tar pull` from tanzu → `tar -tzf` integrity check → push to EKS. Skip 4 large entries (`images/library`, `images/web`, `plugins/library`, `plugins/web`) unless `--include-images-plugins`. |
| 4b | Web rename | Rename `web/webapps/web-wa-default/persist/sys_defaults_<TANZU-ISERVER>.properties` → `…_<EKS-ISERVER>.properties` |
| 4c | Host-specific diff | Pull `AdminServers.xml`, `i-server_nodes.properties`, `OidcConfig.json` from tanzu; diff vs EKS; **always keep-EKS** (per jlonq/pkb3f decision). Files written to `tanzu-source/` for review only. |
| 5a | biweb rollout | `kubectl rollout restart deployment/<eks-id>-biweb`; `rollout status --timeout=5m` |

Full execution order: `0 → 1 → 1a → 1b → 2 → 3 → 4 → 4a → 4b → 4c → 5 → 5a → 6`.

Smoke in `--mode=full` adds two checks: `GET /MicroStrategy/ → 403`
(biweb alive, no auth — expected) and `kubectl logs --tail=50` for the new
biweb pod scanned for startup errors.

### Smoke checks (config-only)

1. DNS resolves `<dns>` to an EKS LB IP (`10.16.34.{11,12,...}`)
2. `GET /MicroStrategyLibrary/` → 303 → 200
3. `GET /MicroStrategyLibrary/api/sessions` → 401
4. Library pod's on-disk `configOverride.properties` byte size + presence of expected sentinel keys: `iserver.default.hostname=<eks-env-id>-iserver-0`, `iserver.trustToken=Token...`, `auth.modes.available`, `cookie.att.sameSite`, plus 5 feature-flag sentinels (`features.globalSearch`, `features.ai-mcp`, `features.sidebar.adminmodel`, `features.pluginSettings.loadDynamically`, `features.cognitive-search-service`)
5. `kubectl logs --tail=50` on the new Library pod — no lines matching `ERROR|Exception|FATAL` (other than known-benign warmup noise)
6. `Set-Cookie` response header on a `GET /MicroStrategyLibrary/` shows `SameSite=None` (sentinel that merged config is in effect)

## Auto-merge logic (`migrate-config-merge.py`)

Encapsulates the merge that worked on jlonq and pkb3f. Single-purpose Python
script, no I/O surprises beyond reading inputs and writing outputs.

### Inputs

- `--tanzu-source <path>` — path to tanzu's `configOverride.properties`
- `--eks-current <path>` — path to EKS-current snapshot
- `--alias <alias>` — used to derive the substitution pattern
- `--eks-env-id <id>` — discovered at runtime (e.g. `mstr-env-xyd9e`)
- `--out <path>` — path for the merged file

### Merge rules (applied in order)

1. **Start from tanzu source.** Tanzu is the source of truth for everything
   except secrets and hostnames.
2. **Hostname pattern substitution:** replace `mci-<alias>-dev-` →
   `mstr-env-<eks-env-id>-` everywhere. The trailing `-` ensures the public
   DNS hostname (`mci-<alias>-dev.hypernow…`, with trailing `.`) is *not*
   matched.
3. **Force-overwrite EKS-side secrets** by reading them from `eks-current` and
   writing them into the merged output:
   - `iserver.trustToken`
   - `identityToken.secretKey`
   - `trustStore.passphrase`

   If any of these keys is missing on either side, abort with a clear error
   (do not silently take the tanzu value — that would rotate secrets by
   accident).
4. **Size guard:** if `merged_size < 0.5 * tanzu_size`, abort with
   `merge produced suspiciously small file` — protects against a corrupt
   merge going live.

### Stdout summary (parseable by the bash caller)

```
substitutions: 3
secrets_preserved: iserver.trustToken,identityToken.secretKey,trustStore.passphrase
behavior_changes: cookie.sameSite=STRICT->NONE, oauth2.storage=redis->inMemory, allowAllOrigins=false->true
tanzu_size: 3437
merged_size: 3447
eks_current_size: 2609
```

## Safety posture

- Auto-merge writes the merged file to disk but does not push. The bash
  caller decides whether to push (Phase 5).
- `--yes` skips the y/N prompt but never skips the EKS-current snapshot.
- Rollback recipe is recorded in `progress.md` footer:
  ```bash
  kubectl --kubeconfig <kcfg> -n <ns> exec -i <iserver-pod> -c <iserver-ctr> -- \
    sh -c 'base64 -d > /opt/mstr/ContainerState/library/webapps/library-wa-default/WEB-INF/classes/config/configOverride.properties' \
    < eks-current/configOverride.properties.b64
  kubectl --kubeconfig <kcfg> -n <ns> rollout restart deployment/<eks-id>-library
  ```
- Unified diff (eks-current vs merged) is shown before the prompt, capped at
  ~80 lines (paginated to `eks-current/diff.txt` if larger).
- Refuses to push if `merged_size < 0.5 × tanzu_size` (size guard above).

## `progress.md` output

Generated after Phase 6 (or after the failed stage, whichever comes first) by
`migrate-progress.sh` reading `.stages.tsv` plus a few sidecar files.

### Template (config-only, success)

```markdown
# Tanzu → EKS Migration · <alias>

Mode: config-only · Started: <ts> · Finished: <ts>
Result: ✅ PASS

## Coordinates
| | Tanzu | EKS |
|---|---|---|
| Cluster   | <tanzu_context>                | https://10.16.34.50:6443 |
| Namespace | <tanzu_namespace>              | <eks_namespace>          |
| iServer   | <tanzu-iserver-pod>            | <eks-iserver-pod>        |
| DNS       | —                              | <dns>                    |

## Stages

### Phase 0 — Auth & cluster sanity
✅ tanzu context reachable; EKS control plane = 10.16.34.50:6443

### Phase 1 — Discovery
✅ EKS env-id = `<eks-env-id>` · library deployment = `<eks-env-id>-library`

### Phase 2 — Pull tanzu source
✅ configOverride.properties pulled (<size> B)

### Phase 3 — Snapshot EKS-current
✅ configOverride.properties snapshot saved (<size> B) → eks-current/

### Phase 4 — Auto-merge
✅ merged → <size> B
Substitutions: `mci-<alias>-dev-` → `mstr-env-<eks-env-id>-` (<n> occurrences)
EKS secrets preserved: iserver.trustToken, identityToken.secretKey, trustStore.passphrase
Behavior changes: <list from script summary>
Operator approved: y

### Phase 5 — Push + rollout
✅ pushed (<size> B verified on-pod) · rollout restart Library completed in <duration>

### Phase 6 — Smoke
| Check | Result |
|---|---|
| DNS → <ip> | ✅ |
| GET /MicroStrategyLibrary/ → 303→200 | ✅ |
| GET /api/sessions → 401 | ✅ |
| On-pod file size + sentinel keys | ✅ |
| Library log scan (no startup errors) | ✅ |
| Set-Cookie SameSite=None | ✅ |

## Artifacts
- output/eks-env/migration-tanzu-to-eks/<alias>/migration.log
- output/eks-env/migration-tanzu-to-eks/<alias>/tanzu-source/configOverride.properties
- output/eks-env/migration-tanzu-to-eks/<alias>/eks-current/configOverride.properties
- output/eks-env/migration-tanzu-to-eks/<alias>/configOverride.properties.merged

## Rollback
<single shell block — copy/paste runnable — using paths from this run>
```

For `--mode=full`, the same template grows to include Phase 1a (volume mount
audit), Phase 1b (backup), Phase 4a (manifest table — e.g. `22 OK / 0 FAIL / 4 skipped`),
Phase 4b (web-rename), Phase 4c (host-specific verdicts), and Phase 5a
(biweb rollout). The smoke table gains two rows (`GET /MicroStrategy/ → 403`,
biweb log scan).

For a failed run, the header changes to
`Result: ❌ FAIL @ Phase <N>`, the failed phase's section shows the error
output, and remaining stages are listed as `⏸ skipped (prior failure)`.

## Stage record format (`.stages.tsv`)

One row written per stage as it completes. Header row first:

```
phase_id	name	status	started_at	finished_at	duration_ms	summary
0	auth	pass	2026-04-27T13:42:01Z	2026-04-27T13:42:04Z	3000	tanzu reachable; EKS control plane verified
1	discovery	pass	2026-04-27T13:42:04Z	2026-04-27T13:42:09Z	5000	eks_env_id=mstr-env-xyd9e
...
```

Status values: `pass`, `fail`, `skipped`. The `summary` column is plain text
(no tabs); per-stage details that don't fit go to sidecar files
(`eks-current/diff.txt`, `phase-4-merge-summary.txt`, etc.) which
`migrate-progress.sh` inlines into the rendered markdown.

## Test plan

### Unit tests (no kubectl, no network)

`skills/eks-env/scripts/test/migrate-config-merge.test.py` —
drives `migrate-config-merge.py`:

| Test | Setup | Assertion |
|---|---|---|
| basic substitution | tanzu fixture with `mci-jlonq-dev-iserver-0`; eks-current with secrets | output has `mstr-env-xyd9e-iserver-0`, secrets preserved |
| public DNS untouched | tanzu fixture with `mci-jlonq-dev.hypernow.microstrategy.com` | output still has `mci-jlonq-dev.hypernow…` |
| EKS secrets win | tanzu has `iserver.trustToken=TOKENA`, eks-current has `=TOKENB` | output has `=TOKENB` |
| missing EKS secret aborts | eks-current has no `iserver.trustToken` | exit 1 with clear error |
| size guard | merged < 0.5× tanzu | exit 1 with `merge produced suspiciously small file` |
| stdout summary shape | golden tanzu+eks pair | substitutions/secrets_preserved/behavior_changes/sizes lines all present |

Fixtures: copies of jlonq's actual `tanzu-source/` and `eks-current/` files
(already on disk under `output/eks-env/migration-tanzu-to-eks/jlonq/`) —
sanitized into `skills/eks-env/scripts/test/fixtures/{jlonq,pkb3f}/`.

`skills/eks-env/scripts/test/migrate-progress.test.sh` —
drives `migrate-progress.sh`:

| Test | Setup | Assertion |
|---|---|---|
| all-pass render | mock `.stages.tsv` with 7 ✅ rows | output has `Result: ✅ PASS`, all 7 phases listed |
| mid-fail render | `.stages.tsv` ends at Phase 5 with status=fail | `Result: ❌ FAIL @ Phase 5`; Phase 6 shown as `⏸ skipped` |
| full-mode render | full-mode `.stages.tsv` (10 rows) | manifest table + biweb rollout sections appear |

### Integration (subprocess, dry-run only)

`skills/eks-env/scripts/test/migrate-from-tanzu.test.sh` —

- `--help` exits 0 with usage text including all flags.
- Unknown alias → exit 1; error message lists valid aliases from
  `migration-config.json`.
- `--dry-run` against a fixture-backed alias produces `progress.md` and
  `configOverride.properties.merged` but does not call any push command.
  Tested by stubbing `kubectl` on `PATH` to a logger script and asserting
  no `exec -i` call occurred.

### Live smoke (manual, gated)

After implementation, run `eks-migrate jlonq --dry-run` against the real
cluster. Compare the produced `configOverride.properties.merged` against
`output/eks-env/migration-tanzu-to-eks/jlonq/configOverride.properties.merged`
from the manual run. They must be byte-identical. Same check for pkb3f.
A regression here means the auto-merge logic has drifted from ground truth.

### Out of scope for tests

The actual `kubectl exec` push pathway, real DNS smoke against
`*.hypernow.microstrategy.com`, and the `--mode=full` tar pull/push are not
covered by automated tests. Those require a live cluster and are validated
by the operator's first run of `--mode=full` on the next env to migrate.

## Open questions

None at design time. Everything raised during brainstorming was resolved.

## Anti-goals (explicit)

- Will **not** invent a `library-only` mode that migrates the full Library tree
  but skips Web. The user explicitly defined "library migration" as
  "only `configOverride.properties`" — anything between that and `--mode=full`
  is YAGNI.
- Will **not** auto-rewrite host-specific files (`AdminServers.xml`,
  `i-server_nodes.properties`, `OidcConfig.json`). Both jlonq and pkb3f
  validated keep-EKS as the right call. They are pulled to `tanzu-source/`
  for human review, nothing more.
- Will **not** add a daemonized "watch and re-migrate" mode. Migration is
  one-shot per env.
