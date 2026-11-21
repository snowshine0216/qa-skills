# SPEC: build-inclusion — prove a fix is in the build before verifying it

Status: accepted 2026-11-17 (owner decisions in chat). Replaces `fix-tracker`.

## Why

Five Ready-For-Validation defects (BCIN-10815, BCIN-10816, BCIN-10817,
BCIN-10645, BCFR-6784) were labelled `ai-verify-blocked` on 2026-11-17 because
the verifier could not prove the merged PR was in the environment or app it
would test. Diagnosis (same day):

- The env upgraded about an hour *after* the run (tec-l-1183620 helm rev 262,
  20:26 EST), and a post-fix iOS build appeared on the share overnight. The
  verifier had no way to tell "not deployed yet" from "blocked".
- Authoritative commit sources exist but were unknown to the workflow:
  devops `docker/tags` component `commit_hash`, iOS `Info.plist` `commit_id`,
  web-dossier's exact `@mstr/react-report-editor` pin → RRE tag.
- The verifier compared served files for *identity* with the merge blob.
  Deployed code is newer, so identity fails even when the fix is in. Ancestry is
  the right test.
- `mobile-app` (fetch/install) and env_manage (`POST /environment/version`)
  already existed; nothing pointed the workflow at them.
- The strategy-test account gate had no way to run ticket-named bypass accounts
  that a test deliberately needs (BCFR-6784 bypass control), and treated a blank
  password as missing.

## Owner decisions (2026-11-17)

1. New skill `build-inclusion`; remove `fix-tracker` and everything that depends
   on it.
2. Default is to wait for the env's own scheduled upgrade; an on-demand upgrade
   runs only behind an explicit flag.
3. For mojojs, a PR-diff code-token match on the served JS is accepted as
   inclusion (labelled `fingerprint`, not `sha`).
4. Re-run the five tickets now.
5. Account gate gets a declared exemption: `--allow-bypass <PREFIX> --reason`.

## Scope

### In
- `skills/build-inclusion/` (SKILL.md, `scripts/run.sh`, `scripts/cli.mjs`,
  `scripts/lib/*`, `scripts/test/*`).
- Verbs: `check`, `upgrade`.
- Account gate: `--allow-bypass` + `--reason`; declared-empty `_PASS` = blank
  password.
- strategy-test `workflows/issue-confirmation.md`: inclusion step before the
  case-approval request; route to `build-inclusion`, `mobile-app`, credential
  slots, bypass exemption.
- Remove `skills/fix-tracker/`, `fix-confirmation`'s containment domain
  (its only authority was fix-tracker), and every live reference.
- ADR superseding ADR 0011.

### Out
- Jira PR discovery (caller passes PR URLs).
- JFrog manifest chain for mojojs (token currently rejected; fingerprint
  accepted). Android app commit mapping. Jira label/status writes.

## `check` contract

```
bash skills/build-inclusion/scripts/run.sh check \
  --pr <github-pr-url> [--pr ...] [--key <ISSUE-KEY>] \
  --env <SLOT> | --container <version> \
  [--ios-app <path> | --ios-device <name|udid>] [--branch m2021] [--json]
```

Per PR: resolve merge SHA (must be merged; an unmerged PR is `unknown` with
reason "PR not merged"), choose the route by repository,
resolve the deployed commit (or fingerprint), compare.

| Repository | Deployed evidence | Method |
|---|---|---|
| `mstr-kiai/server` | iserver image → component `git_repo=mstr-kiai/server` `commit_hash` | `sha` |
| `mstr-kiai/web-dossier` | web-dossier image → component `commit_hash` | `sha` |
| `mstr-kiai/biweb` | biweb image → component `commit_hash` | `sha` |
| `mstr-modules/react-report-editor` | web-dossier commit → `production/src/react/package.json` exact `@mstr/react-report-editor` → tag `v<ver>` | `sha` |
| `mstr-kiai/mojojs` | served `/javascript/mojo/js/source/<path>` for each PR-changed file under `production/code/mojo/js/source/` | `fingerprint` |
| `mstr-kiai/dossier-mobile` | iOS `.app` `Info.plist` `commit_id` (installed on a simulator, or a fetched build) | `sha` |
| anything else | — | `unknown` |

`sha` containment: `GET repos/<repo>/compare/<merge>...<deployed>`; `status`
`ahead` or `identical` = included; `behind` or `diverged` = not included.
Both refs are validated before the API path is built: the merge SHA must match
`^[0-9a-f]{7,40}$`; the deployed ref must be such a SHA or a `v<digits and
dots>` tag (RRE). Anything else = `unknown` with the reason.

`fingerprint`: identifier tokens added by the PR patch for that file and absent
from its removed lines; included when every such token occurs in the served file
at least as often as in the file at the merge SHA (comments stripped from the
merge file by a string/template/regex-literal-aware tokenizer; the served file
is minified and counted as served). Tokens absent from the merge file carry no evidence and are
ignored. No distinctive tokens, or none present in the merge file, = `unknown`
(never `included`). A PR is `included` only when every served file it changes
is; any file `unknown` (e.g. GitHub omitted the patch of a large diff) makes the
PR `unknown` unless another file is `not-included`.

Image versions come from `--container <ver>` (devops `docker/tags`), or from the
env slot: `QA_ENV_<SLOT>_KIND=k3s` reads deployment/statefulset images over SSH
(`QA_ENV_<SLOT>_HOST`, `_SSH_USER`, `_SSH_PASS` via `SSHPASS`, never argv);
`KIND=eks` reads `spec.imageTags` of the `MstrEnvironment` for
`QA_ENV_<SLOT>_EKS_ALIAS`. Library base URL for fingerprints:
`QA_ENV_<SLOT>_LIBRARY_URL`; optional `QA_ENV_<SLOT>_PROXY`.

### Verdicts and next action (pure)

Per PR: `included | not-included | unknown`, plus `method` and evidence
(merge SHA, deployed SHA or token counts, compare status, source URLs).
Per key: every PR must be `included`.

When not all are included, `check` also evaluates the latest container for
`--branch` (devops `version/official/latest`) and returns `nextAction`:

| Condition | nextAction |
|---|---|
| all included | `VERIFY` |
| a mobile PR not in the installed app, but in the latest fetched build | `INSTALL_APP` (points at `mobile-app ios-install`) |
| env lacks it, latest container has it | `AWAIT_ENV_UPGRADE` (default: wait for scheduled upgrade; hint prints the plan-only `upgrade` command; on-demand upgrade requires owner approval) |
| no build has it yet | `WAITING_FOR_BUILD` (re-check later; not BLOCKED) |
| any `unknown` that blocks the decision, including an unmerged PR | `UNKNOWN` (state which evidence is missing; an unmerged PR reads "PR not merged") |

When PRs need different actions, `nextAction` follows the precedence
`WAITING_FOR_BUILD` > `UNKNOWN` > `AWAIT_ENV_UPGRADE` > `INSTALL_APP` > `VERIFY`,
and the hint lists every distinct per-PR action.

Output: stdout (text or `--json`), and with `--key` also
`output/build-inclusion/<KEY>/inclusion.json` at the main repo root.
Exit: 0 decision made (any nextAction), 1 usage/config, 3 evidence read failed.

## `upgrade` contract

```
bash skills/build-inclusion/scripts/run.sh upgrade --env <SLOT> \
  --version <ver|latest> [--branch m2021] --allow-upgrade
```

Without `--allow-upgrade`: print the plan and exit 4. k3s/local MCP:
env_manage `POST /environment/version` (`QA_ENV_<SLOT>_ENV_MANAGE_URL`, default
`http://10.23.35.208:8073`; `env_ip`, `env_user`, `env_pwd` from the slot;
`wait=false`), then print the poll hint. EKS: run
`skills/eks-env/scripts/apply-jfrog-images.sh <alias> --build <ver>`.

## Acceptance

- `check` on the five tickets reproduces today's manual findings: BCFR-6784
  `sha` included; BCIN-10645 RRE `sha` included + mojojs `fingerprint`;
  BCIN-10816/10817 `fingerprint` included; BCIN-10815 included for the fetched
  `11.6.1200.75394` app and not-included for the installed `75370` app
  (nextAction `INSTALL_APP`).
- Unit tests for every pure module; I/O tested at boundaries with injected
  runners; subprocess smoke test for `cli.mjs`.
- `skills/fix-tracker` gone; `npm test` has no new failures versus the
  pre-change baseline; no live reference to fix-tracker outside historical docs.
- Gate: `--allow-bypass` passes only the named prefixes and requires `--reason`;
  a declared-empty `_PASS` logs in with a blank password.

## Amendment 2026-11-21 (issue #1242)

Plan and live evidence: `docs/2026-11-21-build-inclusion-1242/plan.md`.

- Branch: `--branch` has no default. `check` and `upgrade` use the branch in
  the target's image tags (`m2612-.-…`), else `m2021`; the result reports
  `branch` and `branchSource`; a PR on another base branch gets a `warning`.
- Walk: seeds are devops' newest container and newest official build for the
  branch, the one on the image tags' version line first; an unreadable version
  is skipped (`walkSkipped`), five in a row stop the walk.
- Routes added: `mstr-kiai/binsource` (`sha` against the newest
  `<container>_installation_start` tag at or below the container that first ran
  the deployed iserver tag), `mstr-kiai/admin-rest` (`pin`: web-dossier's
  `artifacts_info.json` Nexus pin and the time its bump landed; 6 h margin),
  `mstr-kiai/workstation-settings` (`unknown`, ships in the Workstation app).
- `requires.metadataUpdate` on a binsource PR that adds or bumps
  `INCREMENTAL_UPDATE` in a `*.PDS` file, plus a top-level `requires[]` and a
  hint; `nextAction` is unchanged (the env's metadata version is not readable).
- The skill is linked in `.agents/skills` and `.claude/skills` and is
  human-invoked only in both runtimes.
