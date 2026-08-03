# Stage 4 — Assignee-First Ownership and Proposed-Owner Evaluation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Jira assignee the immutable primary owner and evaluate a constrained proposed-owner engine in shadow mode before any recommendation is displayed or mentioned.

**Architecture:** Normalize Jira assignee identity directly into the issue snapshot. Build a reviewed eligible-owner catalog from the legacy qanalyst seed plus explicit team/domain metadata. The proposal engine classifies an owning team first, ranks only eligible candidates, validates every output, and abstains on low confidence. A frozen, human-adjudicated historical dataset produces exact-person, team, confidence, abstention, and current-assignee agreement metrics.

**Tech Stack:** Node.js 22+ ESM, Vitest, Stage 2 structured model client, Stage 3 issue snapshots/events, sanitized Jira changelog, JSON catalog and evaluation artifacts.

## Global Constraints

- Stage 3 must be green before implementation begins.
- `primaryOwner` always comes from the current Jira assignee field.
- `proposedOwner` is a separate shadow object and cannot mutate primary ownership.
- V1 never calls Jira assignment APIs.
- Model output must identify a candidate ID from the active eligible catalog.
- No manager fallback is permitted; uncertain output abstains.
- Predictions never become evaluation labels or knowledge facts.
- A failed pass ratio keeps proposals hidden but does not block assignee-based notifications.

## Entry Gate

```bash
bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 3
```

Expected: exit `0` and print `Stage 3 gate: green`.

## Ownership Contract

```js
const ownerState = {
  primaryOwner: {
    source: 'jira-assignee',
    accountId: 'jira-account-id',
    displayName: 'Current Jira Display Name',
  },
  proposedOwner: {
    mode: 'shadow',
    candidateId: 'owner-candidate-id',
    teamId: 'owning-team-id',
    confidence: 0.83,
    evidenceRefs: ['component:123', 'history:BCDA-10000'],
  },
}
```

If Jira is unassigned, `primaryOwner` is `null` and `ownerReviewState` is `required`; a proposal still does not become the primary owner.

## Evaluation Policy

The dataset contains at least 100 human-adjudicated historical customer defects and at least 10 reviewed examples per reported team. For each issue, the adjudicator records the correct owning team and person using closure-time evidence, reassignment history, code/PR ownership when available, and explicit domain knowledge.

Promotion from `shadow` to `display-approved` requires all thresholds:

| Metric | Threshold |
|---|---:|
| Human-adjudicated exact-person correctness | >= 85% |
| Human-adjudicated owning-team correctness | >= 90% |
| High-confidence incorrect person recommendations | <= 5% |
| Invalid/inactive candidate rejection | 100% |
| Dataset size | >= 100 |
| Per-team reviewed sample | >= 10 |

The report also shows current-Jira-assignee agreement, but that metric does not replace human adjudication.

Stage 4 may be green with `proposalDisposition: "shadow-retained"` when the evaluation is valid but thresholds fail. This confirms the safety gate works and lets later stages use Jira assignee only.

## Exit Green-Light Contract

Stage 4 is green only when:

1. Every snapshot primary owner exactly matches the Jira assignee account ID or null.
2. Candidate catalog validation has zero unresolved inactive, duplicate, or unclassified candidates.
3. Proposed outputs outside the eligible candidate set are rejected.
4. At least 100 cases have human-adjudicated ground truth.
5. The evaluation report contains global, per-team, per-project, confidence-band, and abstention metrics.
6. The disposition is deterministically `display-approved` or `shadow-retained` from the versioned policy.
7. A reviewer approves the mismatch sample and disposition.

## File Map

| File | Responsibility |
|---|---|
| `config/owner-evaluation-policy.json` | Versioned thresholds and confidence bands |
| `config/owner-catalog.json` | Reviewed teams, candidates, domains, activity, and provenance |
| `scripts/lib/primary-owner.mjs` | Jira-assignee normalization and invariant checks |
| `scripts/lib/owner-catalog.mjs` | Catalog validation and candidate filtering |
| `scripts/lib/owner-prompt.mjs` | Team-first constrained proposal prompt |
| `scripts/lib/owner-proposal.mjs` | Proposal parsing, validation, confidence, and abstention |
| `scripts/lib/owner-evaluation.mjs` | Pure metric calculation and disposition |
| `scripts/lib/owner-dataset.mjs` | Historical case extraction and adjudication merge |
| `scripts/test/fixtures/owner-evaluation-cases.json` | Sanitized frozen evaluation input |

## Interfaces Produced

```js
export const primaryOwnerFromIssue = (sourceRecord) => ({
  source: 'jira-assignee',
  accountId: 'account-id',
  displayName: 'Display Name',
})

export const validateOwnerCatalog = (catalog) => ({ ok: true, errors: [] })

export const proposeOwner = async ({ issue, triage, catalog }, deps) => ({
  mode: 'shadow',
  teamId: 'team-id',
  candidateId: 'candidate-id',
  confidence: 0.85,
  evidenceRefs: [],
})

export const evaluateOwnerProposals = ({ cases, proposals, policy }) => ({
  sampleSize: 100,
  exactPersonAccuracy: 0.85,
  teamAccuracy: 0.9,
  disposition: 'display-approved',
})
```

### Task 1: Enforce Jira assignee as primary owner

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/primary-owner.mjs`
- Test: `skills/customer-defect-triage/scripts/test/primary-owner.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/lib/issue-state.mjs`

**Interfaces:**
- Produces: `primaryOwnerFromIssue(sourceRecord)`
- Produces: `assertPrimaryOwnerInvariant(snapshot, sourceRecord)`

- [ ] **Step 1: Write failing owner-invariant tests**

```js
it('uses Jira assignee account ID as primary owner', () => {
  const owner = primaryOwnerFromIssue(sourceRecord({ assignee: { accountId: 'acct-1', displayName: 'A' } }))
  expect(owner).toEqual({ source: 'jira-assignee', accountId: 'acct-1', displayName: 'A' })
})

it('does not promote the proposed owner', () => {
  const snapshot = reduceIssueState(STATE, ownerProposed({ candidateId: 'candidate-2' }))
  expect(snapshot.primaryOwner.accountId).toBe('acct-1')
})
```

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/primary-owner.test.mjs skills/customer-defect-triage/scripts/test/issue-state.test.mjs`

Expected: FAIL until the invariant is implemented.

- [ ] **Step 3: Implement assignee-only normalization**

Use account ID for equality and display name only for presentation. Unassigned Jira issues return `null` and set owner review required.

- [ ] **Step 4: Run invariant tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/primary-owner.test.mjs skills/customer-defect-triage/scripts/test/issue-state.test.mjs`

Expected: all tests pass.

- [ ] **Step 5: Commit primary ownership**

```bash
git add skills/customer-defect-triage/scripts/lib/primary-owner.mjs skills/customer-defect-triage/scripts/lib/issue-state.mjs skills/customer-defect-triage/scripts/test
git commit -m "feat(customer-defects): make Jira assignee primary owner"
```

### Task 2: Build and review the eligible-owner catalog

**Files:**
- Create: `skills/customer-defect-triage/config/owner-catalog.json`
- Create: `skills/customer-defect-triage/scripts/lib/owner-catalog.mjs`
- Test: `skills/customer-defect-triage/scripts/test/owner-catalog.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/cli.mjs`

**Interfaces:**
- Produces CLI: `import-owner-seed --source /Users/xuyin/Documents/Repository/quality-tool-suite/production/qanalyst/config/team_owner.yaml`
- Produces CLI: `validate-owner-catalog`
- Produces: `eligibleCandidates(catalog, { teamId, at })`

- [ ] **Step 1: Write failing catalog tests**

Catalog entries use this exact shape:

```json
{
  "candidateId": "jira-account-id",
  "displayName": "Person Name",
  "teamId": "team-id",
  "active": true,
  "effectiveFrom": "2026-01-01",
  "effectiveTo": null,
  "domains": ["library-navigation"],
  "repositories": ["web-dossier"],
  "source": "legacy-team-owner-seed+human-review"
}
```

Reject duplicate IDs, absent team IDs, empty domains, invalid effective ranges, and unresolved `unclassified` values.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/owner-catalog.test.mjs`

Expected: FAIL because catalog logic is absent.

- [ ] **Step 3: Implement seed import and strict validation**

Import legacy names, features, repositories, email, and OOO data as a review artifact. The checked-in catalog is created only after a human assigns stable Jira account IDs and team IDs. Do not read the qanalyst repository at runtime.

- [ ] **Step 4: Run validation and render review evidence**

```bash
npx vitest run skills/customer-defect-triage/scripts/test/owner-catalog.test.mjs
bash skills/customer-defect-triage/scripts/run.sh validate-owner-catalog --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-4"
```

Expected: exit `0`, zero unresolved candidates.

- [ ] **Step 5: Commit the reviewed catalog**

```bash
git add skills/customer-defect-triage/config/owner-catalog.json skills/customer-defect-triage/scripts/lib/owner-catalog.mjs skills/customer-defect-triage/scripts/test/owner-catalog.test.mjs skills/customer-defect-triage/scripts/cli.mjs
git commit -m "feat(customer-defects): add reviewed owner candidate catalog"
```

### Task 3: Implement constrained team-first proposals

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/owner-prompt.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/owner-proposal.mjs`
- Test: `skills/customer-defect-triage/scripts/test/owner-proposal.test.mjs`

**Interfaces:**
- Consumes: sanitized issue, consolidated triage, eligible catalog
- Produces: `proposeOwner({ issue, triage, catalog }, deps)`

- [ ] **Step 1: Write failing constraint tests**

Test exact rejection of unknown candidate ID, inactive candidate, candidate outside proposed team, confidence outside `0..1`, and missing evidence references. Test confidence below `0.75` returning:

```js
{ mode: 'shadow', disposition: 'abstained', candidateId: null, confidence: 0.62 }
```

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/owner-proposal.test.mjs`

Expected: FAIL because proposal logic is absent.

- [ ] **Step 3: Implement candidate-constrained routing**

The model receives only candidate IDs, team IDs, domain facts, and sanitized issue evidence. First select a team; then rank candidates within it. The validator—not the model—sets the final accepted/abstained disposition.

- [ ] **Step 4: Run proposal tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/owner-proposal.test.mjs`

Expected: all invalid-output and abstention cases pass.

- [ ] **Step 5: Commit shadow proposal behavior**

```bash
git add skills/customer-defect-triage/scripts/lib/owner-prompt.mjs skills/customer-defect-triage/scripts/lib/owner-proposal.mjs skills/customer-defect-triage/scripts/test/owner-proposal.test.mjs
git commit -m "feat(customer-defects): constrain proposed owner routing"
```

### Task 4: Build a frozen human-adjudicated dataset

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/owner-dataset.mjs`
- Create: `skills/customer-defect-triage/scripts/test/fixtures/owner-evaluation-cases.json`
- Test: `skills/customer-defect-triage/scripts/test/owner-dataset.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/cli.mjs`

**Interfaces:**
- Produces CLI: `build-owner-dataset --lookback-days 365 --minimum-cases 100`
- Produces CLI example: `merge-owner-adjudications --input artifacts/customer-defect-triage/stage-4/owner-adjudications.json`
- Produces: frozen cases with Jira closure-time assignee, assignee history, expected person/team, reviewer, and evidence refs

- [ ] **Step 1: Write failing dataset-quality tests**

Reject duplicate issue keys, missing reviewer, missing expected team/person, fewer than 100 cases, teams with fewer than 10 cases, or labels copied from a proposal.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/owner-dataset.test.mjs`

Expected: FAIL because dataset validation is absent.

- [ ] **Step 3: Implement extraction and adjudication merge**

Historical extraction uses sanitized Stage 1 data and changelog. The generated review file includes the closure-time assignee as context, but a human must explicitly set the adjudicated expected person/team and evidence.

- [ ] **Step 4: Validate the frozen dataset**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/owner-dataset.test.mjs`

Expected: exit `0` against the frozen reviewed dataset.

- [ ] **Step 5: Commit evaluation cases without customer text**

```bash
git add skills/customer-defect-triage/scripts/lib/owner-dataset.mjs skills/customer-defect-triage/scripts/test/fixtures/owner-evaluation-cases.json skills/customer-defect-triage/scripts/test/owner-dataset.test.mjs skills/customer-defect-triage/scripts/cli.mjs
git commit -m "test(customer-defects): freeze owner evaluation dataset"
```

### Task 5: Calculate pass ratios and enforce rollout disposition

**Files:**
- Create: `skills/customer-defect-triage/config/owner-evaluation-policy.json`
- Create: `skills/customer-defect-triage/scripts/lib/owner-evaluation.mjs`
- Test: `skills/customer-defect-triage/scripts/test/owner-evaluation.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/cli.mjs`

**Interfaces:**
- Produces CLI: `evaluate-owners`
- Produces: `owner-evaluation.json`, `owner-evaluation.md`, `owner-mismatches.md`

- [ ] **Step 1: Write failing metric and disposition tests**

Test threshold boundaries at 84.99/85 person accuracy, 89.99/90 team accuracy, 5/5.01 high-confidence error, 99/100 cases, and 9/10 per-team samples.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/owner-evaluation.test.mjs`

Expected: FAIL because metrics are absent.

- [ ] **Step 3: Implement immutable evaluation metrics**

Report exact-person correctness, team correctness, current-assignee agreement, high-confidence error, invalid-output rejection, coverage, abstention, and breakdowns. Policy failure returns exit `0` with `shadow-retained`; malformed/incomplete evaluation returns nonzero.

- [ ] **Step 4: Commit the Stage 4 candidate**

```bash
git add skills/customer-defect-triage
git commit -m "feat(customer-defects): complete owner shadow evaluation gate"
```

- [ ] **Step 5: Run the complete shadow evaluation on the committed candidate**

```bash
npx vitest run skills/customer-defect-triage/scripts/test/primary-owner.test.mjs skills/customer-defect-triage/scripts/test/owner-catalog.test.mjs skills/customer-defect-triage/scripts/test/owner-proposal.test.mjs skills/customer-defect-triage/scripts/test/owner-dataset.test.mjs skills/customer-defect-triage/scripts/test/owner-evaluation.test.mjs
bash skills/customer-defect-triage/scripts/run.sh evaluate-owners --cases skills/customer-defect-triage/scripts/test/fixtures/owner-evaluation-cases.json --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-4"
```

Expected: tests pass; evaluation is complete and declares one deterministic disposition.

- [ ] **Step 6: Review mismatch evidence and write the gate**

After human review of every high-confidence error and a stratified mismatch sample:

```bash
bash skills/customer-defect-triage/scripts/run.sh write-gate --stage 4 --automated A1,A2,A3,A4 --eyeball E1,E2 --decision green
```

## Verification — Automated Checks (Blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Jira assignee remains primary owner | `npx vitest run skills/customer-defect-triage/scripts/test/primary-owner.test.mjs` | Exit 0 |
| A2 | Catalog and proposal constraints | `npx vitest run skills/customer-defect-triage/scripts/test/owner-catalog.test.mjs skills/customer-defect-triage/scripts/test/owner-proposal.test.mjs` | Exit 0; invalid candidate rejection 100% |
| A3 | Dataset quality | `npx vitest run skills/customer-defect-triage/scripts/test/owner-dataset.test.mjs` | Exit 0; >=100 cases and >=10/team |
| A4 | Evaluation and disposition | `bash skills/customer-defect-triage/scripts/run.sh evaluate-owners --cases skills/customer-defect-triage/scripts/test/fixtures/owner-evaluation-cases.json --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-4"` | Exit 0; disposition is `display-approved` or `shadow-retained` |

## Verification — Eyeball Checks

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Owner pass-ratio report | Open Stage 4 `owner-evaluation.md` | Global and segmented metrics have denominators; Jira-assignee agreement is distinct from adjudicated correctness | `${QA_SKILLS_HOME}/output/customer-defect-triage/gates/stage-4/owner-evaluation.md` |
| E2 | High-confidence mismatches | Open `owner-mismatches.md` | Every mismatch has evidence and a reviewed disposition; no prediction is used as its own label | `${QA_SKILLS_HOME}/output/customer-defect-triage/gates/stage-4/owner-mismatches.md` |

## Coverage Map

| Milestone claim | Proven by |
|---|---|
| Jira assignee is the main owner | A1 |
| Proposed owners cannot escape the candidate catalog | A2 |
| Pass ratio uses sufficient human-reviewed history | A3, E2 |
| Rollout occurs only after measured thresholds | A4, E1 |
