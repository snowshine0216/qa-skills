# Spec: `jira-github-reader` (harness-scorecard, Stage 1 Milestone 2)

Status: **approved 2026-11-14** with the owner decisions below. Module of [CAPABILITY-MAP-stage-1.md](CAPABILITY-MAP-stage-1.md).
Definitions: [METRICS-CATALOG.md](METRICS-CATALOG.md) §3 "Defects", "Fix", "Skill calls"; §6 (is a defect
real?), §6a (archived), §7 (review queue). Row contract: [SPEC-ledger-core.md](SPEC-ledger-core.md).

## Objective

Read the truths that settle AI claims: AI-labelled Jira defects with their resolution, history and
verify labels; GitHub PRs with merge, revert, CI and changed files. This lights up `defect.*`,
`verify.*`, `escape.rate`, the GitHub half of `fix.*` / `fixdirect.*` / `author.*`, and the
Jira-backed product evidence of the pipeline metrics. **Read-only**: the reader never creates,
edits, transitions, comments on or labels anything.

## Inputs

Survey 2026-11-14:

| Source id | Access (reuse, per repo rule) | What is there today |
|---|---|---|
| `jira` | `skills/jira-cli/scripts/lib/jira-rest.sh` (`jira_require_runtime`, `jira_curl_json GET`), called from one small bash entry `scripts/jira-read.sh` through `execFile` with a timeout. Auth = the jira-cli config (`JIRA_BASE_URL`, `JIRA_API_TOKEN`, …); nothing new in `.env` | `labels in (ai-discovered, ai-filed, ai-verify-pass, ai-verify-block, ai-fix-confirmation) AND created >= 2026-10-01` → **44 issues** (BCIN 32, BCGM 4, BCDA 3, BCFR 2, BCED/CGWI/CGWS 1); 43 Done, 1 In Progress. Labels: discovered 24, filed 10, verify-pass 13, verify-block 0, legacy fix-confirmation 24 |
| `github` | `gh` CLI (`gh pr list/view --json`, `gh search prs`), `execFile`, timeout; `gh` keyring auth (account `xuyin_mstr`) | `mstr-kiai/web-dossier` PRs by `xuyin_mstr` since 10-01: **44** (37 merged, 6 closed, 1 open). `files`, `statusCheckRollup`, `mergedAt` available. Titles mostly carry `QAC-…` keys; 36 of 200 mention `BCIN-` |

## Output rows

| Lane | Id | Facts |
|---|---|---|
| `defect` | `defect:<KEY>` | `labels`, `status`, `resolution`, `resolutiondate`, `created`, `fixVersions`, `mergedPrs` (count of merged `mstr-kiai/*` PRs whose title names the key), `archived`, `reopenedAt` (first reopen after resolution, from the changelog), `workflow` (pipeline / qa-test-run / other, by joining the key to pipeline and run rows) |
| `verify` | `verify:<KEY>` | `label` (`pass` for `ai-verify-pass` **or legacy `ai-fix-confirmation`**, `block` for `ai-verify-block`), `reopened` (within 30 days of the label), `eligible` (see open question 1) |
| `escape` | `escape:<KEY>` | `escape` (`ai-escaped` label or Affected Customers set), `feature` (the plan / run key it joins to) |
| — (PR facts) | kept as rows of a `pr` record kind inside the receipt cache, not a lane | `repo`, `number`, `state`, `mergedAt`, `closedAt`, `reverted` (a later PR titled/body "Revert" naming it), `firstCiGreen` (first completed check suite all green), `files` (paths + patch for the risky-change scan), `keys` (Jira keys in title/body/branch), `tcs` (TC ids in title/body/branch, plus the `ai-qa/v1` block when present) |

The collector's **settle** step (see [SPEC-skill-run-reader.md](SPEC-skill-run-reader.md)) joins PR facts
to `fix` and `author-pr` rows (by the `pr-link` events of qa-wdio-fix-jobs first, then by TC ids in the
PR), and Jira defects to pipeline and run rows (by key, then by TC id).

## Behavior

- **Seen-key registry (catalog §6a).** Every AI-labelled key from any search, from `~/Work/qa-runs`
  (`jiraKeyCandidates`) or from qa-test-run findings is stored once in `seen_keys`. A stored key
  missing from a **complete** label search is fetched by key: if that read returns not-found while
  the project is readable, the defect is `archived`. A failed or partial search never marks anything
  archived. (Whether search hides archived issues could not be confirmed in the survey; the
  by-key fetch is the decider, and the first real run records what it observed.)
- **Incremental.** Jira: each run searches `updated >= last successful run − 2 days` plus every
  pending key; GitHub: PRs updated since the last run plus every PR still open or merged < 14 days.
  A full refresh is `collect --full`.
- **Pagination:** Jira 100 per page (the jira-cli limit) until exhausted; a short page that isn't
  the last makes the receipt `partial`, never silently complete.
- **Risky-change scan** runs on PR patches with the existing `SAFETY_FLAGS` rules
  (`lib/ai-qa/safetyFlags.mjs`, shared since 2026-11-16), so fix-jobs and the scorecard agree.
- **Positive evidence for defects:** merged PR in any `mstr-kiai/*` repo whose title names the key
  (`gh search prs --owner mstr-kiai --merged "<KEY> in:title"`), cached per key, re-checked while
  the defect is unresolved or < 30 days resolved. Since 2026-11-29 up to 25 keys share one search
  (`K1 OR K2 … in:title`); each key still counts only hits whose title names it, and a batch that fills
  the result limit is split and searched again (`readers/github/evidenceSearch.mjs`).
- **Field ids are discovered by name** once per run (`/rest/api/3/field`): QA Owner
  (`customfield_10520` today), Affected Customers. A missing field makes the dependent metric
  `error: FIELD_NOT_FOUND`, never a guess.
- **Private data:** only the fields listed above are stored. No comment bodies, no user emails, no
  attachment content. Receipts keep hashes and counts, never credentials.
- **Proxy:** use the shell's existing `HTTP(S)_PROXY`; never change the system proxy.

## Commands

```bash
bash skills/harness-scorecard/scripts/run.sh read jira --dry-run     # rows + receipt as JSON, writes nothing
bash skills/harness-scorecard/scripts/run.sh read github --dry-run
bash skills/harness-scorecard/scripts/run.sh collect [--full]
npx vitest run skills/harness-scorecard
```

## Project structure

```
skills/harness-scorecard/scripts/jira-read.sh                 # sources jira-rest.sh; GET only
skills/harness-scorecard/scripts/lib/readers/jira/            # query.mjs (pure JQL/paging), issues.mjs (pure → rows), changelog.mjs, archived.mjs, index.mjs (I/O)
skills/harness-scorecard/scripts/lib/readers/github/          # prs.mjs (pure), revert.mjs, risky.mjs, index.mjs (I/O via gh)
skills/harness-scorecard/scripts/test/readers/{jira,github}/  # recorded, sanitized JSON fixtures
```

## Testing strategy

Pure modules get table tests from **recorded, sanitized** API responses (keys and field values kept,
names/emails stripped). The I/O edges are tested with a fake `jira-read.sh` / `gh` on `PATH` in a temp
dir (no network in tests). One recorded real dry run is checked against the survey counts (44 issues,
44 PRs) before the receipts are trusted.

## Boundaries

- Always: GET / read commands only; timeouts on every call; quarantine malformed responses.
- Ask first: adding repos or authors beyond `mstr-kiai/*` and `xuyin_mstr`; storing any new field.
- Never: write to Jira or GitHub; print or store tokens; change proxy settings.

## Success criteria

- `defect.precision`, `defect.count`, `verify.*`, `fix.*` / `fixdirect.*` (with `settle`) and `author.*`
  show `ok` or `partial` with k/n; nothing shows `SOURCE_NOT_COLLECTED:jira|github`.
- The real dry run finds the 44 AI-labelled issues and the 44 PRs of the survey.
- A key removed from a complete search but readable is not marked archived; one that returns not-found
  while its project is readable is.

## Owner decisions (2026-11-14)

1. **`verify.coverage`** keeps its meaning (eligible defects that carry a verify label). Eligible =
   resolved Done **and** you are QA Owner (`cf[10520] = currentUser()`) on the defect or on the
   feature it links to.
2. **New metric `defect.discovery-coverage`:** of the defects created ≥ 2026-10-01 on features where
   you are QA Owner, how many AI discovered (`ai-discovered` / `ai-filed`). Every undiscovered defect
   is listed as **missing coverage**. The reader therefore also searches non-AI defects on those
   features (by the feature link), storing the same minimal fields (`defect` lane, `aiClaimed: false`).
3. **Fix PR scope:** `mstr-kiai/web-dossier` (author `xuyin_mstr`) plus `visualization-googlemaps`
   and `types-mojo` for authoring.
4. **`QAC-` keys** link PRs to TCs (with the fix-jobs `pr-link` events and TC ids) and are never
   treated as defects.
