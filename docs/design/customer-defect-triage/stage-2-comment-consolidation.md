# Stage 2 — Comment Consolidation and Triage Evidence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert complete sanitized Jira descriptions and comment histories into provenance-bearing observations, explicitly reconcile human/automation contradictions, and derive explainable reproduction and information states.

**Architecture:** Classify each commenter as human, automation, integration, or unknown using Jira account metadata plus a reviewed identity policy. A structured-output model adapter extracts observations from already-sanitized text, while a deterministic reducer—not the model—derives final states using chronology, source kind, environment, and conflict rules. Invalid or unavailable model output leaves the issue unprocessed and records a retryable error.

**Tech Stack:** Node.js 22+ ESM, native `fetch`, Vitest, OpenAI-compatible structured chat endpoint, existing Stage 1 sanitized source records, `lib/env.mjs`.

## Global Constraints

- Stage 1 must be green before any task runs.
- Only sanitized text may enter the model request.
- Model output is untrusted input and must pass exact schema validation.
- Human observations are never deleted or negated by automation.
- Store evidence references and short sanitized excerpts, not full repeated comments.
- A model timeout, invalid response, or low-confidence extraction leaves consolidation incomplete.
- No Teams delivery, owner prediction, or knowledge ingestion occurs in this stage.

## Entry Gate

Run before every task:

```bash
bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 1
```

Expected: exit `0` and print `Stage 1 gate: green`.

## Exit Green-Light Contract

Stage 2 is green only when:

1. Reviewed Jira identities correctly classify Gamma AI, Jira Integration, and human authors.
2. Every extracted observation contains an issue key, comment/description evidence reference, author kind, time, environment, outcome, and confidence.
3. Invalid model output fails closed.
4. BCDA-10880 derives `confirmed`; BCDA-10891 retains human confirmation plus automation environment blockage; BCFR-5851 derives `environment_specific` and `needs_information`.
5. No automated observation removes a human observation.
6. The six-issue golden adjudication matches the approved expected record exactly.
7. A human approves the chronological evidence report.

## File Map

| File | Responsibility |
|---|---|
| `config/comment-author-policy.json` | Reviewed automation/integration identity rules |
| `scripts/lib/author-kind.mjs` | Pure author classification |
| `scripts/lib/model-client.mjs` | Structured, sanitized model I/O edge |
| `scripts/lib/observation-schema.mjs` | Exact model-output validation |
| `scripts/lib/observation-prompt.mjs` | Deterministic prompt construction |
| `scripts/lib/comment-observations.mjs` | Convert descriptions/comments to observation requests and records |
| `scripts/lib/triage-reducer.mjs` | Deterministic reproduction, information, and conflict derivation |
| `scripts/lib/consolidate.mjs` | Orchestrate extraction, validation, reduction, and persistence |
| `scripts/test/fixtures/golden-adjudications.json` | Sanitized expected outcomes for representative issues |

## Interfaces Produced

```js
export const classifyAuthor = (author, policy) =>
  'human' // human | automation | integration | unknown

export const validateObservationBatch = (document) => ({
  ok: true,
  errors: [],
  value: {
    observations: [],
    unresolvedQuestions: [],
  },
})

export const deriveTriage = (observations) => ({
  reproductionState: 'environment_specific',
  informationState: 'needs_information',
  contradictions: [],
  evidenceRefs: [],
})

export const consolidateIssue = async (sourceRecord, deps) => ({
  schemaVersion: 1,
  issueKey: sourceRecord.issueKey,
  sourceRevision: sourceRecord.sourceRevision,
  status: 'complete',
  observations: [],
  triage: {},
  modelTrace: { provider: 'openai-compatible', model: 'configured-model', promptHash: 'sha256' },
})
```

### Task 1: Classify comment author provenance

**Files:**
- Create: `skills/customer-defect-triage/config/comment-author-policy.json`
- Create: `skills/customer-defect-triage/scripts/lib/author-kind.mjs`
- Test: `skills/customer-defect-triage/scripts/test/author-kind.test.mjs`

**Interfaces:**
- Consumes: Stage 1 normalized `comment.author`
- Produces: `classifyAuthor(author, policy)`

- [ ] **Step 1: Write failing author-kind tests**

```js
const POLICY = {
  automationDisplayNames: ['Gamma AI'],
  integrationDisplayNames: ['Jira Integration'],
  automationAccountIds: ['gamma-account-id'],
  integrationAccountIds: ['jira-integration-account-id'],
}

it.each([
  [{ accountId: 'gamma-account-id', displayName: 'Gamma AI', accountType: 'app' }, 'automation'],
  [{ accountId: 'jira-integration-account-id', displayName: 'Jira Integration', accountType: 'app' }, 'integration'],
  [{ accountId: 'person-1', displayName: 'QA Engineer', accountType: 'atlassian' }, 'human'],
  [{ accountId: null, displayName: 'Imported', accountType: 'unknown' }, 'unknown'],
])('classifies %j as %s', (author, expected) => {
  expect(classifyAuthor(author, POLICY)).toBe(expected)
})
```

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/author-kind.test.mjs`

Expected: FAIL because the classifier is absent.

- [ ] **Step 3: Implement reviewed precedence rules**

Account-ID matches take precedence over display names; configured automated identities take precedence over Jira `accountType`. Unrecognized `app` accounts return `unknown`, not `automation`, until reviewed.

- [ ] **Step 4: Run author-kind tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/author-kind.test.mjs`

Expected: all cases pass.

- [ ] **Step 5: Commit identity classification**

```bash
git add skills/customer-defect-triage/config/comment-author-policy.json skills/customer-defect-triage/scripts/lib/author-kind.mjs skills/customer-defect-triage/scripts/test/author-kind.test.mjs
git commit -m "feat(customer-defects): classify comment provenance"
```

### Task 2: Add a fail-closed structured observation extractor

**Files:**
- Modify: `lib/env.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/model-client.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/observation-schema.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/observation-prompt.mjs`
- Test: `skills/customer-defect-triage/scripts/test/model-client.test.mjs`
- Test: `skills/customer-defect-triage/scripts/test/observation-schema.test.mjs`

**Interfaces:**
- Produces: `getCustomerDefectModelConfig(config)` from `lib/env.mjs`
- Produces: `extractObservations(input, modelConfig, deps)`
- Produces: `validateObservationBatch(document)`

- [ ] **Step 1: Write failing config and schema tests**

Required environment keys:

```text
CUSTOMER_DEFECT_LLM_BASE_URL
CUSTOMER_DEFECT_LLM_API_KEY
CUSTOMER_DEFECT_LLM_MODEL
```

The accepted observation enum contract is:

```js
const OUTCOMES = [
  'confirmed',
  'not_reproduced',
  'environment_blocked',
  'information_requested',
  'information_provided',
  'root_cause_identified',
  'workaround_identified',
  'ownership_recommended',
  'unknown',
]
```

Reject missing evidence IDs, unknown enum values, confidence outside `0..1`, excerpts over 240 characters, and issue-key mismatches.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/model-client.test.mjs skills/customer-defect-triage/scripts/test/observation-schema.test.mjs`

Expected: FAIL because the model adapter and validator do not exist.

- [ ] **Step 3: Implement structured model I/O**

POST sanitized input to `${baseUrl}/chat/completions` with the configured model, temperature `0`, and JSON-schema response format. Inject `fetch` and the clock. Store provider status, model, token usage when present, prompt hash, and response hash; never store the API key or complete prompt body.

- [ ] **Step 4: Run model adapter tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/model-client.test.mjs skills/customer-defect-triage/scripts/test/observation-schema.test.mjs`

Expected: valid response passes; timeout, HTTP failure, malformed JSON, and schema violations produce retryable typed errors.

- [ ] **Step 5: Commit the extraction boundary**

```bash
git add lib/env.mjs skills/customer-defect-triage/scripts/lib/model-client.mjs skills/customer-defect-triage/scripts/lib/observation-schema.mjs skills/customer-defect-triage/scripts/lib/observation-prompt.mjs skills/customer-defect-triage/scripts/test
git commit -m "feat(customer-defects): extract structured triage observations"
```

### Task 3: Implement deterministic contradiction resolution

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/comment-observations.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/triage-reducer.mjs`
- Test: `skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs`

**Interfaces:**
- Consumes: validated observations ordered by `(createdAt, evidenceRef)`
- Produces: `deriveTriage(observations)`

- [ ] **Step 1: Write failing contradiction tests**

```js
it('does not let blocked automation negate human reproduction', () => {
  const triage = deriveTriage([
    observation({ authorKind: 'human', outcome: 'confirmed', environment: 'customer' }),
    observation({ authorKind: 'automation', outcome: 'environment_blocked', environment: 'customer' }),
  ])
  expect(triage.reproductionState).toBe('confirmed')
  expect(triage.informationState).toBe('blocked')
  expect(triage.contradictions).toHaveLength(0)
})

it('marks cross-environment disagreement as environment-specific', () => {
  const triage = deriveTriage([
    observation({ authorKind: 'human', outcome: 'confirmed', environment: 'customer' }),
    observation({ authorKind: 'human', outcome: 'not_reproduced', environment: 'qa' }),
  ])
  expect(triage.reproductionState).toBe('environment_specific')
})
```

Also test same-environment human/automation disagreement as `conflicting`, information requested/provided chronology, and later human correction.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs`

Expected: FAIL because the reducer is absent.

- [ ] **Step 3: Implement the pure reducer**

Use grouped observations by environment and outcome. Derive state without reading free text. Preserve all contributing observation IDs in `evidenceRefs` and every unresolved disagreement in `contradictions`.

- [ ] **Step 4: Run reducer tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs`

Expected: all precedence, environment, chronology, and missing-information cases pass.

- [ ] **Step 5: Commit deterministic consolidation**

```bash
git add skills/customer-defect-triage/scripts/lib/comment-observations.mjs skills/customer-defect-triage/scripts/lib/triage-reducer.mjs skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs
git commit -m "feat(customer-defects): reconcile human and automated evidence"
```

### Task 4: Add consolidation orchestration and golden adjudication

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/consolidate.mjs`
- Create: `skills/customer-defect-triage/scripts/test/fixtures/golden-adjudications.json`
- Test: `skills/customer-defect-triage/scripts/test/consolidate.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/cli.mjs`

**Interfaces:**
- Produces: `consolidateIssue(sourceRecord, deps)`
- Produces CLI: `consolidate --input-dir ... --output-dir ...`
- Produces CLI: `evaluate-triage --fixtures ...`

- [ ] **Step 1: Write failing golden-case tests**

Encode these approved expectations:

| Issue | Reproduction | Information | Required evidence behavior |
|---|---|---|---|
| BCDA-10880 | `confirmed` | `ready` | Gamma root-cause evidence retained as automation provenance |
| BCDA-10891 | `confirmed` | `blocked` | Human reproduction and Gamma 503 blockage both retained |
| BCFR-5851 | `environment_specific` | `needs_information` | MCG and vRA observations remain distinct |
| BCDA-10742 | `confirmed` | `ready` | Later in-house human reproduction retained with earlier non-reproduction history |
| BCDA-10700 | `confirmed` | `ready` | Description evidence referenced |
| BCDA-10877 | `confirmed` | `ready` | Description evidence referenced |

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/consolidate.test.mjs`

Expected: FAIL because orchestration is absent.

- [ ] **Step 3: Implement idempotent consolidation**

Use `(issueKey, sourceRevision, promptHash, model)` as the consolidation identity. If extraction fails, write `status: "retryable_error"` without a completed triage result.

- [ ] **Step 4: Commit the Stage 2 candidate**

```bash
git add lib/env.mjs skills/customer-defect-triage
git commit -m "feat(customer-defects): complete comment consolidation gate"
```

- [ ] **Step 5: Run Stage 2 evaluation on the committed candidate**

```bash
npx vitest run skills/customer-defect-triage/scripts/test/author-kind.test.mjs skills/customer-defect-triage/scripts/test/model-client.test.mjs skills/customer-defect-triage/scripts/test/observation-schema.test.mjs skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs skills/customer-defect-triage/scripts/test/consolidate.test.mjs
bash skills/customer-defect-triage/scripts/run.sh evaluate-triage --fixtures skills/customer-defect-triage/scripts/test/fixtures/golden-adjudications.json --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2"
```

Expected: zero test failures and `goldenMatchRate: 1`.

- [ ] **Step 6: Capture human evidence review and write the gate**

Review `chronological-evidence.md` for the six golden issues, then run:

```bash
bash skills/customer-defect-triage/scripts/run.sh write-gate --stage 2 --automated A1,A2,A3 --eyeball E1 --decision green --approved-by <reviewer>
```

## Verification — Automated Checks (Blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Author provenance classification | `npx vitest run skills/customer-defect-triage/scripts/test/author-kind.test.mjs` | Exit 0 |
| A2 | Structured model boundary and deterministic reducer | `npx vitest run skills/customer-defect-triage/scripts/test/model-client.test.mjs skills/customer-defect-triage/scripts/test/observation-schema.test.mjs skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs` | Exit 0 |
| A3 | Golden Jira adjudications | `bash skills/customer-defect-triage/scripts/run.sh evaluate-triage --fixtures skills/customer-defect-triage/scripts/test/fixtures/golden-adjudications.json --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2"` | Exit 0; match rate 1.0; zero lost human observations |

## Verification — Eyeball Checks

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Chronological human/automation evidence | Open the Stage 2 report and inspect BCDA-10880, BCDA-10891, BCFR-5851 | Every conclusion names its source; automation blockage never reads as human non-reproduction; contradictions are explicit | `${QA_SKILLS_HOME}/output/customer-defect-triage/gates/stage-2/chronological-evidence.md` |

## Coverage Map

| Milestone claim | Proven by |
|---|---|
| Human and automated comments remain distinguishable | A1, E1 |
| Invalid model output cannot become triage state | A2 |
| Contradictions consolidate according to the binding policy | A2, A3, E1 |
| Representative Jira issues match approved outcomes | A3, E1 |
