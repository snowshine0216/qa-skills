# Stage 1 — Customer Defect Data Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create the skill shell and prove that it fetches complete, correctly paginated, sanitized customer-defect data from Jira before any classification, owner prediction, notification, or knowledge behavior is introduced.

**Architecture:** Extend the shared Jira client with token-paginated search, paginated comments, changelog, and field discovery. The skill resolves required Jira custom fields by exact catalog name while retaining separate type-qualified JQL names, then builds two explicit Jira queries: current open scope plus updated customer defects, including Done issues. Previously tracked open keys are also refreshed directly. The skill normalizes Jira payloads into a versioned source record, redacts sensitive text before persistence, and emits a reconciliation report comparing source counts and revisions.

**Tech Stack:** Node.js 22+ ESM, native `fetch`, Vitest, Bash, Jira Cloud REST API v3, `lib/env.mjs`, `lib/output.mjs`, `lib/jira/client.mjs`.

## Global Constraints

- This stage performs no LLM calls, Teams delivery, owner prediction, lifecycle classification, or knowledge ingestion.
- TDD is mandatory for every task.
- Never persist unsanitized description, environment, or comment bodies.
- All paginated endpoints continue until Jira reports no next page.
- Required field resolution fails closed on missing or ambiguous Jira catalog names; catalog names and JQL references must not be conflated.
- Tests use sanitized fixtures only; live payload captures are forbidden in Git.
- Modules target fewer than 200 lines and functions fewer than 50 lines.

## Entry Gate

None. This is the first implementation stage.

## Exit Green-Light Contract

Stage 1 is green only when:

1. Open-scope and changed-since searches use `/rest/api/3/search/jql` and consume every `nextPageToken`.
2. Every issue includes all pages of comments and changelog.
3. Required custom fields resolve uniquely by Jira field name.
4. The normalized schema contains source revision, assignee account ID, status category, resolution, comments, and changelog provenance.
5. Secret scanning finds zero credential values in persisted artifacts.
6. A live dry-run reconciliation reports equal issue keys and comment counts for the approved Jira comparison sample.
7. A human approves the sanitized reconciliation artifact.

## File Map

| File | Responsibility |
|---|---|
| `skills/customer-defect-triage/SKILL.md` | Skill trigger, verbs, safety boundary, and command metadata |
| `skills/customer-defect-triage/agents/openai.yaml` | Codex-facing display metadata |
| `skills/customer-defect-triage/scripts/run.sh` | Stable Bash entrypoint from repository root |
| `skills/customer-defect-triage/scripts/cli.mjs` | Parse `ingest`, `reconcile`, and `require-gate` verbs |
| `skills/customer-defect-triage/config/jira-source.json` | Project names, required Jira field names, and base JQL policy |
| `skills/customer-defect-triage/scripts/lib/jira-source.mjs` | Field resolution, JQL building, and full issue hydration |
| `skills/customer-defect-triage/scripts/lib/source-record.mjs` | Pure Jira-to-source-record normalization |
| `skills/customer-defect-triage/scripts/lib/redact-sensitive.mjs` | Pure text redaction and finding metadata |
| `skills/customer-defect-triage/scripts/lib/source-store.mjs` | Atomic persistence of sanitized source records |
| `skills/customer-defect-triage/scripts/lib/gate.mjs` | Gate-result validation and prerequisite checks |
| `lib/jira/client.mjs` | Shared Jira pagination primitives |
| `lib/jira/tests/client.test.mjs` | Shared client pagination regression tests |
| `skills/customer-defect-triage/scripts/test/*.test.mjs` | Skill-specific unit and integration tests |
| `skills/customer-defect-triage/scripts/test/fixtures/*.json` | Sanitized representative Jira responses |

## Interfaces Produced

```js
export const searchJqlPages = async (config, request, deps = {}) => ({
  issues: [],
  pageCount: 0,
})

export const getAllIssueComments = async (config, issueKey, deps = {}) => []
export const getAllIssueChangelog = async (config, issueKey, deps = {}) => []
export const getJiraFields = async (config, deps = {}) => []

export const resolveRequiredFields = (jiraFields, requiredNames) => ({
  affectedCustomers: 'customfield_12345',
  latestStatus: 'customfield_23456',
  release: 'customfield_34567',
})

export const normalizeSourceRecord = ({ issue, comments, changelog, fieldIds }) => ({
  schemaVersion: 1,
  issueKey: 'BCDA-10880',
  sourceRevision: '2026-08-03T05:00:00.000Z',
  fields: {},
  comments: [],
  changelog: [],
})

export const redactRecord = (sourceRecord) => ({
  record: sourceRecord,
  findings: [],
})
```

Later stages consume only sanitized source records produced here.

### Task 1: Scaffold the skill and prerequisite-gate command

**Files:**
- Create: `skills/customer-defect-triage/SKILL.md`
- Create: `skills/customer-defect-triage/agents/openai.yaml`
- Create: `skills/customer-defect-triage/scripts/run.sh`
- Create: `skills/customer-defect-triage/scripts/cli.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/gate.mjs`
- Test: `skills/customer-defect-triage/scripts/test/cli.test.mjs`
- Test: `skills/customer-defect-triage/scripts/test/gate.test.mjs`

**Interfaces:**
- Produces: CLI verbs `ingest`, `reconcile`, `require-gate`
- Produces: `validateGateResult(document, expectedStage, expectedEvidenceIds)`

- [x] **Step 1: Write failing CLI and gate tests**

```js
it('rejects a missing prerequisite gate', () => {
  expect(() => validateGateResult(null, 1, ['A1', 'E1']))
    .toThrow('Stage 1 gate result is missing')
})

it('rejects unsupported verbs with exit code 1', async () => {
  const result = await runCli(['unknown'], fakeDeps())
  expect(result.exitCode).toBe(1)
})
```

- [x] **Step 2: Run the tests and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/cli.test.mjs skills/customer-defect-triage/scripts/test/gate.test.mjs`

Expected: FAIL because the skill modules do not exist.

- [x] **Step 3: Implement the minimal skill shell**

Use this required `SKILL.md` frontmatter:

```yaml
---
name: customer-defect-triage
description: Fetches, tracks, classifies, notifies, and learns from customer defects with evidence-backed lifecycle and ownership controls.
version: 0.1.0
command: bash skills/customer-defect-triage/scripts/run.sh
---
```

`run.sh` must resolve its own directory and invoke `node "$SCRIPT_DIR/cli.mjs" "$@"`. It must not load secrets itself.

- [x] **Step 4: Run tests and validate the skill**

Focused tests and the repository dispatcher pass. The generic system validator is incompatible with the repository-required `version` and `command` keys; this deviation is recorded in `PROGRESS.md` and the handoff.

```bash
npx vitest run skills/customer-defect-triage/scripts/test/cli.test.mjs skills/customer-defect-triage/scripts/test/gate.test.mjs
python3 /Users/xuyin/.codex/skills/.system/skill-creator/scripts/quick_validate.py skills/customer-defect-triage
```

Expected: both commands exit `0`.

- [x] **Step 5: Commit the independently green shell**

```bash
git add skills/customer-defect-triage
git commit -m "feat(customer-defects): scaffold gated triage skill"
```

### Task 2: Add complete Jira pagination primitives

**Files:**
- Modify: `lib/jira/client.mjs`
- Modify: `lib/jira/tests/client.test.mjs`

**Interfaces:**
- Produces: `searchJqlPages`, `getAllIssueComments`, `getAllIssueChangelog`, `getJiraFields`
- Consumes: existing `jiraRequest(config, method, path, body)`

- [x] **Step 1: Write failing pagination tests**

```js
it('follows search nextPageToken until absent', async () => {
  const request = vi.fn()
    .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], nextPageToken: 'page-2' })
    .mockResolvedValueOnce({ issues: [{ key: 'BCDA-2' }] })
  const result = await searchJqlPages(CONFIG, { jql: 'project = BCDA', fields: ['key'] }, { request })
  expect(result.issues.map(({ key }) => key)).toEqual(['BCDA-1', 'BCDA-2'])
  expect(request).toHaveBeenCalledTimes(2)
})
```

Add corresponding tests for comment `startAt/maxResults/total`, changelog pagination, and field discovery.

- [x] **Step 2: Run and observe red**

Run: `npx vitest run lib/jira/tests/client.test.mjs`

Expected: FAIL because the exported pagination functions do not exist.

- [x] **Step 3: Implement immutable page accumulation**

Use new arrays per page (`[...items, ...page.values]`); do not push into shared accumulators. Search must POST to `/rest/api/3/search/jql` and pass `nextPageToken` only after Jira returns it.

- [x] **Step 4: Run shared client tests**

Run: `npx vitest run lib/jira/tests/client.test.mjs`

Expected: all shared Jira client tests pass.

- [x] **Step 5: Commit the shared client extension**

```bash
git add lib/jira/client.mjs lib/jira/tests/client.test.mjs
git commit -m "feat(jira): add complete paginated issue evidence fetch"
```

### Task 3: Resolve fields and build the customer-defect source queries

**Files:**
- Create: `skills/customer-defect-triage/config/jira-source.json`
- Create: `skills/customer-defect-triage/scripts/lib/jira-source.mjs`
- Test: `skills/customer-defect-triage/scripts/test/jira-source.test.mjs`

**Interfaces:**
- Produces: `resolveRequiredFields(jiraFields, requiredNames)`
- Produces: `buildOpenScopeJql(config)` and `buildChangedScopeJql(config, since)`
- Produces: `fetchCompleteIssues(jiraConfig, sourceConfig, { since, trackedOpenKeys }, deps)`

- [x] **Step 1: Write failing field and JQL tests**

The open-scope JQL contract is:

```text
issuetype = Defect
AND statusCategory != Done
AND "affected customers[paragraph]" IS NOT EMPTY
AND project IN ("BI-Framework CTC", "BI-Engine CTC", "BI-Modeling Editors CTC", "BI-Dashboards CTC", "BI-Visualizations CTC", "BI-Integrations CTC")
AND ("Release[Version Picker (single version)]" = "Unscheduled" OR "Release[Version Picker (single version)]" IS EMPTY)
ORDER BY updated ASC, key ASC
```

The changed-since JQL deliberately includes Done issues and does not require the current Release value, because a tracked issue may change release while closing:

```text
issuetype = Defect
AND "affected customers[paragraph]" IS NOT EMPTY
AND project IN ("BI-Framework CTC", "BI-Engine CTC", "BI-Modeling Editors CTC", "BI-Dashboards CTC", "BI-Visualizations CTC", "BI-Integrations CTC")
AND updated >= "2026-08-03 00:00"
ORDER BY updated ASC, key ASC
```

Tests also prove each `trackedOpenKeys` item is refreshed directly and results from all three sources are deduplicated by key before hydration.

Tests must reject zero matches and multiple matches for each required field catalog name. The live catalog names are `Affected Customers`, `Latest Status`, and `Release`; their separate JQL references remain `affected customers[paragraph]`, `Latest Status[Paragraph]`, and `Release[Version Picker (single version)]`.

- [x] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/jira-source.test.mjs`

Expected: FAIL because the source adapter is absent.

- [x] **Step 3: Implement deterministic field and query logic**

The config must list field names rather than environment-specific numeric IDs. `fetchCompleteIssues` merges open-scope search, changed-since search, and tracked-key refresh; hydrates comments and changelog for every distinct issue; and returns results sorted by `(updated, key)`.

- [x] **Step 4: Run the source tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/jira-source.test.mjs`

Expected: all tests pass, including empty release and special-character escaping.

- [x] **Step 5: Commit query behavior**

```bash
git add skills/customer-defect-triage/config/jira-source.json skills/customer-defect-triage/scripts/lib/jira-source.mjs skills/customer-defect-triage/scripts/test/jira-source.test.mjs
git commit -m "feat(customer-defects): define source-faithful Jira query"
```

### Task 4: Normalize and redact source records

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/source-record.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/redact-sensitive.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/source-store.mjs`
- Test: `skills/customer-defect-triage/scripts/test/source-record.test.mjs`
- Test: `skills/customer-defect-triage/scripts/test/redact-sensitive.test.mjs`

**Interfaces:**
- Produces: the `normalizeSourceRecord` and `redactRecord` contracts above
- Produces: `writeSourceRecord(outputRoot, record, deps)` using atomic temporary-file rename

- [x] **Step 1: Write failing normalization and redaction tests**

```js
it('keeps assignee identity and status category', () => {
  const record = normalizeSourceRecord(FIXTURE)
  expect(record.fields.assignee).toEqual({ accountId: 'acct-1', displayName: 'Mengyuan Guan' })
  expect(record.fields.status.categoryKey).toBe('indeterminate')
})

it.each([
  ['password: CustomerPass123', 'password: [REDACTED]'],
  ['Authorization: Bearer abc.def', 'Authorization: [REDACTED]'],
  ['https://host/path?token=secret', 'https://host/path?token=[REDACTED]'],
])('redacts %s', (input, expected) => {
  expect(redactText(input).text).toBe(expected)
})
```

- [x] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/source-record.test.mjs skills/customer-defect-triage/scripts/test/redact-sensitive.test.mjs`

Expected: FAIL because normalization and redaction are not implemented.

- [x] **Step 3: Implement pure normalization and recursive redaction**

Preserve comment ID, author account ID/display name, created/updated timestamps, body text after redaction, changelog item IDs, and field transitions. Store redaction finding type and JSON path, never the removed value.

- [x] **Step 4: Run focused tests and scan fixture output**

```bash
npx vitest run skills/customer-defect-triage/scripts/test/source-record.test.mjs skills/customer-defect-triage/scripts/test/redact-sensitive.test.mjs
bash skills/customer-defect-triage/scripts/run.sh ingest --fixture skills/customer-defect-triage/scripts/test/fixtures/jira-pages.json --output-dir artifacts/customer-defect-triage/stage-1
rg -n -i "password\s*[:=]|authorization:|bearer [a-z0-9._-]+|token=[^[]" artifacts/customer-defect-triage/stage-1
```

Expected: tests pass and `rg` exits `1` with no matches.

- [x] **Step 5: Commit source safety**

```bash
git add skills/customer-defect-triage/scripts/lib/source-record.mjs skills/customer-defect-triage/scripts/lib/redact-sensitive.mjs skills/customer-defect-triage/scripts/lib/source-store.mjs skills/customer-defect-triage/scripts/test
git commit -m "feat(customer-defects): normalize and redact Jira evidence"
```

### Task 5: Reconcile live Jira and close the stage gate

**Files:**
- Modify: `skills/customer-defect-triage/scripts/cli.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/reconcile.mjs`
- Test: `skills/customer-defect-triage/scripts/test/reconcile.test.mjs`

**Interfaces:**
- Produces: `compareSourceSets(expected, actual)`
- Produces: `reconcile --keys BCDA-10880,BCDA-10891,BCFR-5851,BCDA-10742,BCDA-10700,BCDA-10877`

- [x] **Step 1: Write a failing reconciliation test**

The comparison must report missing keys, extra keys, per-issue comment-count mismatch, changelog-count mismatch, assignee mismatch, updated timestamp mismatch, and source-revision mismatch.

- [x] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/reconcile.test.mjs`

Expected: FAIL because reconciliation is absent.

- [x] **Step 3: Implement reconciliation and evidence capture**

`reconcile` writes `reconciliation.json` and a readable `reconciliation.md`. Neither artifact may contain raw unsanitized bodies.

- [x] **Step 4: Commit the Stage 1 candidate**

```bash
git add skills/customer-defect-triage lib/jira/client.mjs lib/jira/tests/client.test.mjs
git commit -m "feat(customer-defects): complete source fidelity gate"
```

- [x] **Step 5: Run all Stage 1 automated checks on the committed candidate**

```bash
npx vitest run lib/jira/tests/client.test.mjs skills/customer-defect-triage/scripts/test/cli.test.mjs skills/customer-defect-triage/scripts/test/gate.test.mjs skills/customer-defect-triage/scripts/test/jira-source.test.mjs skills/customer-defect-triage/scripts/test/source-record.test.mjs skills/customer-defect-triage/scripts/test/redact-sensitive.test.mjs skills/customer-defect-triage/scripts/test/reconcile.test.mjs
bash skills/customer-defect-triage/scripts/run.sh reconcile --keys BCDA-10880,BCDA-10891,BCFR-5851,BCDA-10742,BCDA-10700,BCDA-10877 --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-1"
```

Expected: tests exit `0`; reconciliation exits `0` with zero mismatches.

- [ ] **Step 6: Capture approval and close through `stage-done`**

The reviewer inspects `reconciliation.md`, verifies the six named issues against Jira, and approves E1. Write the gate only after approval:

```bash
bash skills/customer-defect-triage/scripts/run.sh write-gate --stage 1 --automated A1,A2,A3,A4 --eyeball E1 --decision green --approved-by xuyin
```

## Verification — Automated Checks (Blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Search, comment, changelog, and field pagination | `npx vitest run lib/jira/tests/client.test.mjs skills/customer-defect-triage/scripts/test/jira-source.test.mjs` | Exit 0; all pages consumed |
| A2 | Normalized schema retains required source fields | `npx vitest run skills/customer-defect-triage/scripts/test/source-record.test.mjs` | Exit 0 |
| A3 | Persisted content is sanitized | `npx vitest run skills/customer-defect-triage/scripts/test/redact-sensitive.test.mjs` | Exit 0; all secret classes redacted |
| A4 | Approved live sample matches Jira | `bash skills/customer-defect-triage/scripts/run.sh reconcile --keys BCDA-10880,BCDA-10891,BCFR-5851,BCDA-10742,BCDA-10700,BCDA-10877 --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-1"` | Exit 0 and `mismatchCount: 0` |

## Verification — Eyeball Checks

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Six-issue Jira reconciliation | Open `stage-1/reconciliation.md` beside the six Jira issues | Keys, assignees, statuses, timestamps, comment counts, and changelog counts match; bodies are sanitized | `${QA_SKILLS_HOME}/output/customer-defect-triage/gates/stage-1/reconciliation.md` |

## Coverage Map

| Milestone claim | Proven by |
|---|---|
| Complete Jira pages are fetched | A1, A4 |
| Required source fields are preserved | A2, A4, E1 |
| Sensitive content does not cross the boundary | A3, E1 |
| Stage 2 cannot start without approved evidence | A4, E1, `gate-result.json` |
