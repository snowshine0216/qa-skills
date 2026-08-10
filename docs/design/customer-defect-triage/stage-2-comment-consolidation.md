# Stage 2 — Comment Consolidation and Triage Evidence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert complete sanitized Jira descriptions and comment histories into provenance-bearing observations, explicitly reconcile human/automation contradictions, and derive explainable reproduction and information states.

**Architecture:** Classify each commenter as human, automation, integration, or unknown using Jira account metadata plus a reviewed identity policy. When extraction requires a model, write a versioned spawn manifest and stop at a durable boundary; the authenticated outer orchestrator dispatches the native agent, writes a strict result artifact, and resumes the workflow. A deterministic reducer—not the model—derives final states using chronology, source kind, environment, and conflict rules. Invalid, unavailable, or unbound model output leaves the issue unprocessed and records a retryable error.

**Tech Stack:** Node.js 22+ ESM, Vitest, outer-orchestrated native agent dispatch, existing revised Stage 1 sanitized source records, repository trace/cost contracts.

## Global Constraints

- The revised Stage 1 A1–A5 and E1–E2 gate must be green on exact `HEAD` before any task runs; the historical v1 gate is invalid.
- Only sanitized text may enter a spawn manifest or model result.
- Model output is untrusted input and must pass exact schema and manifest/result binding validation.
- Human observations are never deleted or negated by automation.
- Store evidence references and short sanitized excerpts, not full repeated comments.
- A model timeout, invalid response, missing receipt, or low-confidence extraction leaves consolidation incomplete.
- Production code never invokes a hosted model API, shells out to an agent CLI, or automatically changes provider/model.
- No Teams delivery, owner prediction, or knowledge ingestion occurs in this stage.

### Real outer-orchestrator evidence boundary

The checked-in `spawn-resume-attempts.json` fixture proves regression behavior only. It cannot satisfy E2, the Stage 2 final gate, or any downstream entry gate. One authenticated outer Codex or Claude Code orchestrator must perform an actual sanitized dispatch and resume on the exact candidate commit. Production Node/shell code remains only the manifest producer, strict result validator, and resume consumer; it must not invoke Codex, Claude, or a hosted model API.

The immutable real-evidence directory is exactly:

```text
/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/
├── manifest.json
├── dispatch-receipt.json
├── validated-result.json
├── resume-receipt.json
├── trace-join.json
├── cost-join.json
├── journal-join.json
├── sanitization-result.json
├── verification.json
└── approval.json
```

`manifest.json` binds the exact 40-character commit, immutable version-bundle ID, run/model-call/issue-fingerprint/lifecycle IDs, sanitized input hash, requested provider/model/reasoning, prompt/schema hashes, limits, and every declared output path above. The authenticated outer orchestrator records the actual dispatch in `dispatch-receipt.json`, writes the strict result to `validated-result.json`, and then invokes the resume command below. The receipt and result must report observed provider/model, attempt identity, start/end timestamps, measured token classes or explicit unmeasurable reasons, and hashes joining the trace, cost, and consolidation journals.

Run these literal preparation, resume-capture, verification, and review commands from repository root; the native model dispatch between the first and second commands is an authenticated outer-orchestrator action, not a production CLI command:

```bash
bash skills/customer-defect-triage/scripts/run.sh prepare-real-observation-capture --source-manifest "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/reconciliation.json" --exact-commit "$(git rev-parse HEAD)" --output-dir "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2"
bash skills/customer-defect-triage/scripts/run.sh resume-real-observation-capture --manifest "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/manifest.json" --dispatch-receipt "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/dispatch-receipt.json" --result "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/validated-result.json" --output-dir "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2"
bash skills/customer-defect-triage/scripts/run.sh verify-real-spawn-resume --evidence-dir "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2" --expected-commit "$(git rev-parse HEAD)" --output "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/verification.json"
bash skills/customer-defect-triage/scripts/run.sh review-real-spawn-resume --evidence-dir "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2" --verification "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/verification.json" --approved-by xuyin --output "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/approval.json"
```

`verify-real-spawn-resume` fails unless the eight captured inputs from `manifest.json` through `sanitization-result.json` exist, are immutable and hash-linked, bind exact `HEAD`, contain `sourceKind: "real_outer_orchestrator"`, and pass recursive allowlist-first sanitization with zero residual findings. It then writes `verification.json`; the later review command writes `approval.json`. Both commands reject any manifest, result, receipt, join, verification, or approval path under `scripts/test/fixtures/` or `automated/A4/`.

## Entry Gate

Run before every task:

```bash
bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 1 --exact-head --automated A1,A2,A3,A4,A5 --eyeball E1,E2
```

Expected: exit `0` and print `Stage 1 revised gate: green at exact HEAD`.

## Exit Green-Light Contract

Stage 2 is green only when:

1. Reviewed Jira identities correctly classify Gamma AI, Jira Integration, and human authors.
2. Every extracted observation contains an issue key, comment/description evidence reference, author kind, time, environment, outcome, and confidence.
3. Invalid or unbound model output fails closed.
4. Every model attempt has a bound spawn manifest, strict validated result or explicit terminal failure, immutable version bundle, and attempt/time/token evidence or an explicit unmeasurable reason.
5. BCDA-10880 derives `confirmed`; BCDA-10891 retains human confirmation plus automation environment blockage; BCFR-5851 derives `environment_specific` and `needs_information`.
6. No automated observation removes a human observation.
7. The six-issue golden adjudication matches the approved expected record exactly.
8. A human approves the chronological evidence report and the exact-commit real outer-orchestrator capture; fixture-rendered evidence cannot satisfy E2.

## File Map

| File | Responsibility |
|---|---|
| `config/comment-author-policy.json` | Reviewed automation/integration identity rules |
| `scripts/lib/author-kind.mjs` | Pure author classification |
| `scripts/lib/observation-spawn.mjs` | Versioned manifest publication and durable pause boundary |
| `scripts/lib/observation-resume.mjs` | Strict result binding, validation, and idempotent resume |
| `scripts/lib/observation-schema.mjs` | Exact model-output validation |
| `scripts/lib/observation-prompt.mjs` | Deterministic sanitized prompt construction |
| `scripts/lib/version-bundle.mjs` | Immutable behavior/evidence version bundle and hash |
| `scripts/lib/comment-observations.mjs` | Convert descriptions/comments to observation requests and records |
| `scripts/lib/triage-reducer.mjs` | Deterministic reproduction, information, and conflict derivation |
| `scripts/lib/consolidate.mjs` | Orchestrate extraction, validation, reduction, and persistence |
| `scripts/test/fixtures/golden-adjudications.json` | Sanitized expected outcomes for representative issues |
| `scripts/test/fixtures/spawn-resume-attempts.json` | Sanitized manifest/result/attempt success and failure cases |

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
  modelTrace: {
    modelCallId: 'model-call-id',
    versionBundleId: 'sha256',
    manifestHash: 'sha256',
    resultHash: 'sha256',
    requestedModel: 'gpt-5.6-terra',
    observedModel: 'model-reported-or-null',
  },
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
- Create: `skills/customer-defect-triage/scripts/lib/observation-spawn.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/observation-resume.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/observation-schema.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/observation-prompt.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/version-bundle.mjs`
- Test: `skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs`
- Test: `skills/customer-defect-triage/scripts/test/observation-schema.test.mjs`

**Interfaces:**
- Produces: `writeObservationSpawnManifest(input, versionBundle, outputPath, deps)`
- Produces: `resumeObservationExtraction(manifestPath, resultPath, deps)`
- Produces: `validateObservationBatch(document)`

- [ ] **Step 1: Write failing manifest, binding, and schema tests**

The manifest binds `runId`, `modelCallId`, issue fingerprint, lifecycle generation, sanitized input reference/hash, prompt ID/hash, output schema, requested provider/model/reasoning, version-bundle ID, declared result path, and prompt/response limits. The strict result binds the same IDs/hashes and reports observed model identity and terminal disposition.

The accepted observation enum contract remains:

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

Reject missing evidence IDs, unknown enum values, confidence outside `0..1`, excerpts over 240 characters, issue-key mismatches, stale/conflicting manifests, result-path/hash mismatch, and provider/model mismatch.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs skills/customer-defect-triage/scripts/test/observation-schema.test.mjs`

Expected: FAIL because the spawn/resume adapter and validator do not exist.

- [ ] **Step 3: Implement the outer-orchestrated spawn/result/resume boundary**

Write the versioned manifest and stop without invoking any model. The authenticated outer Codex or Claude Code orchestrator dispatches the native agent and writes the strict artifact to the declared path. Resume validates schema and exact manifest/result binding before journal use and is idempotent for the same hashes. Codex and Claude Code remain separately versioned/calibrated with no automatic fallback.

Each attempt independently records `queuedMs`, observable `executionElapsedMs`, `resumeElapsedMs`, `totalElapsedMs`, measured `inputTokens`, `cachedInputTokens`, `outputTokens`, and `reasoningTokens` or an explicit unmeasurable reason, token source, retry identity, and class-aware API-equivalent estimates only when matching semantics/rates exist. `billedCostUsd` is `null` without authoritative billing; unknown usage is never zero and cached/reasoning tokens are never double-counted.

- [ ] **Step 4: Run spawn/resume adapter tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs skills/customer-defect-triage/scripts/test/observation-schema.test.mjs`

Expected: valid bound result resumes exactly once; timeout, missing receipt, malformed JSON, schema violations, stale/conflicting result, provider/model mismatch, and unmeasurable token cases produce typed fail-closed evidence.

- [ ] **Step 5: Commit the extraction boundary**

```bash
git add skills/customer-defect-triage/scripts/lib/observation-spawn.mjs skills/customer-defect-triage/scripts/lib/observation-resume.mjs skills/customer-defect-triage/scripts/lib/observation-schema.mjs skills/customer-defect-triage/scripts/lib/observation-prompt.mjs skills/customer-defect-triage/scripts/lib/version-bundle.mjs skills/customer-defect-triage/scripts/test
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
- Create: `skills/customer-defect-triage/scripts/test/fixtures/spawn-resume-attempts.json`
- Test: `skills/customer-defect-triage/scripts/test/consolidate.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/cli.mjs`

**Interfaces:**
- Produces: `consolidateIssue(sourceRecord, deps)`
- Produces CLI: `consolidate --input-dir ... --output-dir ...`
- Produces CLI: `evaluate-triage --fixtures ...`
- Produces CLI: `verify-spawn-resume --fixtures ...`
- Produces CLI: `render-triage-review --evaluation ... --output-dir ...`
- Produces CLI: `render-spawn-resume-review --verification ... --output-dir ...`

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

Use `(issueKey, sourceRevision, promptHash, versionBundleId)` as the consolidation identity. If extraction fails, write `status: "retryable_error"` without a completed triage result. A strict result resumes only its bound manifest and every dispatch/receipt/validated-output state is recorded independently in trace, cost, and consolidation journals.

- [ ] **Step 4: Commit the Stage 2 candidate**

```bash
git add skills/customer-defect-triage
git commit -m "feat(customer-defects): complete comment consolidation gate"
```

- [ ] **Step 5: Run Stage 2 evaluation on the committed candidate**

```bash
npx vitest run skills/customer-defect-triage/scripts/test/author-kind.test.mjs skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs skills/customer-defect-triage/scripts/test/observation-schema.test.mjs skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs skills/customer-defect-triage/scripts/test/consolidate.test.mjs
bash skills/customer-defect-triage/scripts/run.sh evaluate-triage --fixtures skills/customer-defect-triage/scripts/test/fixtures/golden-adjudications.json --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A3"
bash skills/customer-defect-triage/scripts/run.sh verify-spawn-resume --fixtures skills/customer-defect-triage/scripts/test/fixtures/spawn-resume-attempts.json --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A4"
bash skills/customer-defect-triage/scripts/run.sh render-triage-review --evaluation "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A3/evaluation.json" --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/eyeball/E1"
bash skills/customer-defect-triage/scripts/run.sh verify-real-spawn-resume --evidence-dir "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2" --expected-commit "$(git rev-parse HEAD)" --output "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/verification.json"
```

Expected: zero test failures, `goldenMatchRate: 1`, zero lost human observations, fixture regression `completeAttemptEvidence: true`, and real `verification.json` with `completeRealArtifactCount === 8`, `exactCommitMatch === true`, `crossStreamMismatchCount === 0`, and `residualFindingCount === 0`.

- [ ] **Step 6: Capture human evidence review and write the gate**

Review `eyeball/E1/chronological-evidence.md` for the six golden issues and the real artifacts plus approval under `/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/`, then run:

```bash
bash skills/customer-defect-triage/scripts/run.sh write-gate --stage 2 --exact-head --automated A1,A2,A3,A4 --eyeball E1,E2 --real-evidence "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/verification.json" --real-approval "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/approval.json" --decision green --approved-by xuyin
```

The gate writer rejects fixture or A4 paths for `--real-evidence` and `--real-approval`. E2 is green only when the real verification and separate human approval bind the same exact commit, version bundle, IDs, hashes, and sanitized artifact set.

## Verification — Automated Checks (Blocking)

| # | Check | Literal command | Machine-checkable pass criterion | Evidence artifact |
|---|---|---|---|---|
| A1 | Author provenance classification | `mkdir -p "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A1" && npx vitest run skills/customer-defect-triage/scripts/test/author-kind.test.mjs --reporter=json --outputFile="${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A1/vitest.json"` | Exit 0; Vitest JSON has zero failed tests and all four author kinds pass. | `${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A1/vitest.json` |
| A2 | Structured spawn/result/resume boundary and deterministic reducer | `mkdir -p "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A2" && npx vitest run skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs skills/customer-defect-triage/scripts/test/observation-schema.test.mjs skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs --reporter=json --outputFile="${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A2/vitest.json"` | Exit 0; zero failed tests; stale/unbound/provider-mismatched outputs fail closed and all reducer precedence cases pass. | `${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A2/vitest.json` |
| A3 | Golden Jira adjudications | `bash skills/customer-defect-triage/scripts/run.sh evaluate-triage --fixtures skills/customer-defect-triage/scripts/test/fixtures/golden-adjudications.json --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A3"` | Exit 0; `evaluation.json.goldenMatchRate === 1`, `lostHumanObservationCount === 0`, and all six expected issue records match. | `${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A3/evaluation.json` |
| A4 | Fixture regression for version/attempt/time/token and completeness contracts | `bash skills/customer-defect-triage/scripts/run.sh verify-spawn-resume --fixtures skills/customer-defect-triage/scripts/test/fixtures/spawn-resume-attempts.json --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A4"` | Exit 0; `result.json.completeAttemptEvidence === true`, `missingBindingCount === 0`, `inventedZeroUsageCount === 0`, and `crossStreamMismatchCount === 0`; this result is regression-only and cannot satisfy E2. | `${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A4/result.json` |

## Verification — Eyeball Checks

| # | What to look at | How to get there | What good looks like | Exact evidence artifact |
|---|---|---|---|---|
| E1 | Chronological human/automation evidence | `bash skills/customer-defect-triage/scripts/run.sh render-triage-review --evaluation "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/automated/A3/evaluation.json" --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/eyeball/E1"` | Every conclusion names its source; automation blockage never reads as human non-reproduction; contradictions are explicit; all six expected states match. | `${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-2/eyeball/E1/chronological-evidence.md` |
| E2 | One real sanitized authenticated-outer-orchestrator dispatch/result/resume capture | `bash skills/customer-defect-triage/scripts/run.sh review-real-spawn-resume --evidence-dir "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2" --verification "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/verification.json" --approved-by xuyin --output "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/approval.json"` | Exact manifest/dispatch receipt/validated result/resume receipt/trace/cost/journal IDs and hashes match on exact `HEAD`; requested/observed model remain separate; every actual attempt has timing/token evidence or an explicit unmeasurable reason; sanitization has zero residual findings; no fixture path is accepted. | `/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/verification.json`; `/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/approval.json` |

## Coverage Map

| Milestone claim | Proven by |
|---|---|
| Human and automated comments remain distinguishable | A1, E1 |
| Invalid model output cannot become triage state | A2, A4, E2 |
| Contradictions consolidate according to the binding policy | A2, A3, E1 |
| Representative Jira issues match approved outcomes | A3, E1 |
| Orchestrator-only extraction has complete reproducible boundary evidence | A2, A4, E2 |
