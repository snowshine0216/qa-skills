# Stage 1 — Revised Customer-Defect Source Fidelity Contract

> **Status:** Pending. The completed v1 implementation plan is retained in full below as historical evidence, but its source scope and query are superseded. No later stage may use the v1 gate.

**Goal:** Establish a versioned, fail-closed Jira source boundary for the exact five-project customer-defect population, migrate and rebuild artifacts created under v1 assumptions, and prove the revised implementation against live Jira on the exact commit promoted by the gate.

**Entry gate:** None. This is the first active stage.

## Active Revised Contract

### Classification predicate and project scope

One reviewed source-policy version owns the following predicate:

```text
customer defect :=
  issuetype = Defect
  AND status.statusCategory.key != "done"
  AND affectedCustomers (customfield_10355) is not empty
  AND project.key IN (BCFR, BCED, BCDA, BCVE, BCIN)

escalated := executiveEscalation (customfield_10126).value == "Yes"

unscheduled :=
  release (customfield_10422) is null
  OR release.name == "Unscheduled"

supportOnly :=
  comments.length > 0
  AND every comment.author.accountId belongs to the policy's approved,
      active supportActorAccountIds allowlist

in triage := customer defect AND (escalated OR (unscheduled AND supportOnly))
```

`BCEN` and `BHDE` are excluded. `open` is based on `statusCategory.key`, zero comments never satisfy `supportOnly`, and escalation bypasses the support-only test. An empty, ambiguous, inactive, or unapproved support-account allowlist fails the unscheduled branch closed.

### Stable Jira source shapes

Logic uses field IDs; catalog names are validated at startup. The normalized source contract preserves:

| Domain value | Catalog name | Field ID | Required shape |
|---|---|---|---|
| Project | Project | `project` | `{id, key, name, projectTypeKey}` |
| Jira assignee | Assignee | `assignee` | User object or `null`; account ID is identity |
| Affected customers | Affected Customers | `customfield_10355` | ADF document or `null`; sanitize before model or disk use |
| Priority | Priority | `priority` | `{id, name}` plus bounded presentation metadata |
| ServiceNow case | ServiceNow Case | `customfield_10454` | ADF document or `null`; case identifiers are sensitive |
| ServiceNow-status candidate | Case Status | `customfield_10128` | Single-select `{id, value}` or `null`; do not relabel before semantic approval |
| Release | Release | `customfield_10422` | Version object or `null`; preserve `id`, `name`, `released`, `archived` |
| Latest status | Latest Status | `customfield_10050` | ADF document or `null`; sanitize before persistence |
| Jira status | Status | `status` | `{id, name, statusCategory}` |
| Escalation | Executive Escalation | `customfield_10126` | Single-select `{id, value}` or `null` |

The broad query is deliberately wider than final membership because JQL cannot prove comment provenance:

```jql
issuetype = Defect
AND statusCategory != Done
AND cf[10355] IS NOT EMPTY
AND project IN (BCFR, BCED, BCDA, BCVE, BCIN)
AND (
  cf[10126] = "Yes"
  OR cf[10422] = "Unscheduled"
  OR cf[10422] IS EMPTY
)
ORDER BY updated ASC, key ASC
```

Search, comment, and changelog pagination must be complete before the pure predicate runs. The point-in-time research counts are reconciliation evidence, never production thresholds.

### Migration, rebuild, and hardening

- Version the source policy, field catalog, normalized schema, and redaction profile. Startup rejects a missing or mismatched required field.
- Store the non-empty active support identity registry at `skills/customer-defect-triage/config/support-actors.json`. Its content hash is the `supportActorPolicyVersion`; it cannot enable the unscheduled branch until `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/support-actor-allowlist.json` records `decision: "approved"`, the exact registry hash, Jira-active checks for every account ID, reviewer `xuyin`, and an approval timestamp.
- Record the `customfield_10128` semantic disposition at `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/case-status-semantic-decision.json`. Unless that reviewed artifact says `decision: "approved"` and binds the catalog field ID/name, persisted data and UI contracts must call it only `caseStatusCandidate`; `deferred` remains a valid fail-closed semantic disposition and never enables a ServiceNow-status label.
- Detect artifacts produced by the superseded six-project/query contract. Do not silently reinterpret them under the new policy.
- Re-ingest the approved five-project scope and rebuild every affected source snapshot, lifecycle input, projection, cursor baseline, and reconciliation report from Jira plus committed journals. Record old/new policy versions, counts, hashes, and high-water marks.
- Prove rebuild/replay parity and preserve append-only operational evidence; replacement projections publish atomically only after validation.
- Apply recursive allowlist-first redaction before persistence. Exclude raw customer/Jira text, ServiceNow case identifiers, credentials, auth material, headers, cookies, signed query values, and model reasoning from evaluation/trace artifacts. A residual finding quarantines the artifact and fails the gate.
- Use sanitized fixtures for every predicate branch, field shape, pagination boundary, catalog mismatch, excluded project, zero-comment case, and allowlist failure. Never commit live Jira payloads.

### Verification — Automated Checks (Blocking)

| Gate | Check | Literal command | Machine-checkable pass criterion | Evidence artifact |
|---|---|---|---|---|
| A1 | Exact five-project JQL and predicate branches | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A1" && npx vitest run skills/customer-defect-triage/scripts/test/source-policy.test.mjs skills/customer-defect-triage/scripts/test/support-only.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A1/vitest.json" && bash skills/customer-defect-triage/scripts/run.sh verify-source-policy-contract --vitest-json "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A1/vitest.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A1"` | Exit 0; Vitest JSON has zero failed tests; the declared verifier writes `result.json` with `excludedProjectAcceptedCount === 0`, every required predicate-branch assertion found and passing, and no missing assertion IDs. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A1/vitest.json`; `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A1/result.json` |
| A2 | Field catalog, normalized shapes, and complete pagination | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A2" && npx vitest run lib/jira/tests/client.test.mjs skills/customer-defect-triage/scripts/test/jira-source-contract.test.mjs skills/customer-defect-triage/scripts/test/source-record.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A2/vitest.json"` | Exit 0; zero failed tests; all required ID/name/shape cases and every search/comment/changelog pagination boundary pass. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A2/vitest.json` |
| A3 | Superseded-artifact migration and rebuild parity | `bash skills/customer-defect-triage/scripts/run.sh rebuild-source --from-policy customer-defect-source-v1 --to-policy customer-defect-source-v2 --fixture skills/customer-defect-triage/scripts/test/fixtures/revised-source-rebuild.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A3"` | Exit 0; `result.json.policyVersion === "customer-defect-source-v2"`, `excludedProjectRecordCount === 0`, `replayMismatchCount === 0`, and every projection records hashes/counts/high-water marks. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A3/result.json` |
| A4 | Redaction, quarantine, atomic publication, and evidence versioning | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A4" && npx vitest run skills/customer-defect-triage/scripts/test/redact-sensitive.test.mjs skills/customer-defect-triage/scripts/test/source-publication.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A4/vitest.json"` | Exit 0; zero failed tests; residual findings quarantine output; no partial generation publishes; every source record has policy/schema/redaction versions and checksum. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A4/vitest.json` |
| A5 | Support-allowlist approval and Case Status fail-closed semantic disposition | `bash skills/customer-defect-triage/scripts/run.sh verify-source-approvals --support-allowlist skills/customer-defect-triage/config/support-actors.json --support-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/support-actor-allowlist.json" --case-status-decision "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/case-status-semantic-decision.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A5"` | Exit 0; `result.json.supportAllowlistApproved === true`, `activeAccountMismatchCount === 0`, `approvalHashMismatchCount === 0`, and `caseStatusLabelFailClosed === true`. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A5/result.json` |

### Verification — Eyeball Checks

| Gate | What to inspect | Literal generation/review command | Human pass criterion | Exact evidence artifact |
|---|---|---|---|---|
| E1 | Fresh sanitized live five-project reconciliation | `bash skills/customer-defect-triage/scripts/run.sh reconcile --live --projects BCFR,BCED,BCDA,BCVE,BCIN --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1"` | Reviewer compares Jira and approves exact keys, predicate reasons, fields, assignees, statuses, revisions, comment counts, and changelog counts; report commit equals exact `HEAD`. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/reconciliation.md` |
| E2 | Versioned support allowlist approval and Case Status semantic decision | `bash skills/customer-defect-triage/scripts/run.sh review-source-approvals --support-allowlist skills/customer-defect-triage/config/support-actors.json --support-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/support-actor-allowlist.json" --case-status-decision "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/case-status-semantic-decision.json" --approved-by xuyin` | Support artifact is `approved`, non-empty, hash-bound, Jira-active, and versioned; semantic artifact is reviewed and either approved or explicitly deferred while `caseStatusCandidate` stays fail closed. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/support-actor-allowlist.json`; `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/case-status-semantic-decision.json` |

The final Stage 1 evidence must be generated after the revised implementation is committed. `gate-result.json.commit` must equal exact `HEAD`; ancestor acceptance, the historical v1 approval, stale evidence, or a dirty relevant worktree is not sufficient. Stage 2 remains blocked until A1–A5 and E1–E2 are fresh and green.

### Active coverage map

| Decision | Stage 1 proof |
|---|---|
| #676 Jira shapes, exact predicate, and approved support identity | A1, A2, A5, E1, E2 |
| #678 exact five-project scope | A1, A3, E1 |
| #685 versioned, redacted, complete, rebuildable source evidence | A3–A5, E1, E2 |

## Historical Stage 1 v1 Task and Evidence Record

> Everything below this point is preserved as historical implementation/evidence context from the completed v1 stage. Its six-project JQL, field-name resolution policy, interfaces, expected commands, and green gate are **not active requirements** and must not be used to enter revised Stage 2.

<details>
<summary>Show the archived v1 implementation plan</summary>

**Historical goal:** Create the skill shell and prove that it fetches complete, correctly paginated, sanitized customer-defect data from Jira before any classification, owner prediction, notification, or knowledge behavior is introduced.

**Historical architecture:** Extend the shared Jira client with token-paginated search, paginated comments, changelog, and field discovery. The skill resolves required Jira custom fields by exact catalog name while retaining separate type-qualified JQL names, then builds two explicit Jira queries: current open scope plus updated customer defects, including Done issues. Previously tracked open keys are also refreshed directly. The skill normalizes Jira payloads into a versioned source record, redacts sensitive text before persistence, and emits a reconciliation report comparing source counts and revisions.

**Historical tech stack:** Node.js 22+ ESM, native `fetch`, Vitest, Bash, Jira Cloud REST API v3, `lib/env.mjs`, `lib/output.mjs`, `lib/jira/client.mjs`.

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
bash skills/customer-defect-triage/scripts/run.sh reconcile --keys BCDA-10880,BCDA-10891,BCFR-5851,BCDA-10742,BCDA-10700,BCDA-10877 --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1"
```

Expected: tests exit `0`; reconciliation exits `0` with zero mismatches.

- [x] **Step 6: Capture approval and close through `stage-done`**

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
| A4 | Approved live sample matches Jira | `bash skills/customer-defect-triage/scripts/run.sh reconcile --keys BCDA-10880,BCDA-10891,BCFR-5851,BCDA-10742,BCDA-10700,BCDA-10877 --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1"` | Exit 0 and `mismatchCount: 0` |

## Verification — Eyeball Checks

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Six-issue Jira reconciliation | Open `stage-1/reconciliation.md` beside the six Jira issues | Keys, assignees, statuses, timestamps, comment counts, and changelog counts match; bodies are sanitized | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/reconciliation.md` |

## Coverage Map

| Milestone claim | Proven by |
|---|---|
| Complete Jira pages are fetched | A1, A4 |
| Required source fields are preserved | A2, A4, E1 |
| Sensitive content does not cross the boundary | A3, E1 |
| Stage 2 cannot start without approved evidence | A4, E1, `gate-result.json` |

</details>
