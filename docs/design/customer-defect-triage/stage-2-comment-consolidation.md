# Stage 2 — Comment Consolidation and Triage Evidence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert complete sanitized Jira descriptions and comment histories into provenance-bearing observations, explicitly reconcile human/automation contradictions, and derive explainable reproduction and information states.

**Architecture:** Classify each commenter as human, automation, integration, or unknown using Jira account metadata plus a reviewed identity policy. When extraction requires a model, write a versioned spawn manifest and stop at a durable boundary; the authenticated outer orchestrator dispatches the native agent, writes a strict result artifact, and resumes the workflow. A deterministic reducer—not the model—derives final states using chronology, source kind, environment, and conflict rules. Invalid, unavailable, or unbound model output leaves the issue unprocessed and records a retryable error. Gate authority is isolated from mutable application dispatch: the existing Stage 1 promotion seal roots one independently approved successor trust module, and that module validates exact immutable stage-gate capsules.

**Tech Stack:** Node.js 22+ ESM, Vitest, outer-orchestrated native agent dispatch, existing revised Stage 1 sanitized source records, repository trace/cost contracts.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Stage 2 gate evolution | Add an exact 28-blob sealed stage-trust surface—a fixed launcher, fifteen structured production leaves, and twelve mirrored public-seam test/helper leaves—while leaving all 20 original Stage 1 promotion-bound blobs unchanged | Edit the sealed legacy gate registry/CLI in place, keep the trust modules flat, or compress the trust implementation/tests into line-count-only modules | High: an in-place edit invalidates the Stage 1 root; changing the protected path set requires a newly approved docs base and exact successor review. |
| Stage contract representation | Canonical non-executable contract inside the successor transition; Stage 2 is exactly A1–A5/E1–E2 | Hard-coded stage-specific verifier or mutable runtime registry | High: Stage 3 entry and every later capsule depend on the declared contract hash. |
| Authorizing command | Direct `node skills/customer-defect-triage/scripts/stage-trust.mjs ...`; legacy `run.sh require-gate` remains Stage 1/historical verification only | Treat application CLI success as authority | Medium: downstream operator commands change, while the application runtime stays outside the trust decision. |
| Approval authority | Explicit user approval, independent review, canonical hashes, protected local files, and exclusive durable publication | Add threshold cryptographic signing/key custody in Stage 2 | Medium: stronger authority is possible later only through another rooted successor transition. |
| Contract language | Exact groups/IDs/paths, named validation profiles including the already approved Stage 4→5 entry profile, commit/tree/hash joins, predecessor and next-contract hashes | General DSL, artifact-supplied regex, module, or script | High: executable policy would expand the trusted computing base and weaken auditability. |

## Assumptions & open questions

- The successor transition follows the already approved local authority model; it does not claim cryptographic identity beyond the protected artifact, exact hashes, independent review, and explicit user confirmation.
- Approval of this design authorizes implementation/review only. Successor-seal approval, real E2 approval, and final Stage 2 gate approval remain three later explicit human boundaries.
- The reviewed protected successor surface has exactly 28 paths. The fixed launcher remains at `scripts/stage-trust.mjs`; fifteen production leaves live under `scripts/lib/stageTrust/`, including the readable descriptor-relative publisher and focused authority and Stage 4/6/7 boundaries; and twelve test/helper leaves mirror them under `scripts/test/stageTrust/`. `structured-layout.md` records the complete skill destination and the later migration of frozen flat Stage 1 modules. Every protected module remains at most 200 lines and every function at most 50 lines without minification or packed statements.
- There are no implementation-blocking open questions after this amendment is approved.

## Out of scope

- Replacing local approval with a PKI, remote signing service, or threshold-key ceremony.
- Turning the capsule contract into a general policy language or loading executable validators from artifacts.
- Treating legacy CLI output, fixture A5 evidence, or an unsealed contract as authority.

## Global Constraints

- The revised Stage 1 A1–A5/E1–E2 bytes must validate at their canonical relocated root. Before Task 2.6 real-evidence/gate work, the separately approved successor transition must validate that historical seal and declare exact Stage 2 A1–A5/E1–E2; the retired legacy adapter, historical v1 gate alone, and legacy Stage 2 A1–A4 contract are invalid.
- Only sanitized text may enter a spawn manifest or model result.
- Model output is untrusted input and must pass exact schema and manifest/result binding validation.
- Human observations are never deleted or negated by automation.
- Store evidence references and short sanitized excerpts, not full repeated comments.
- A model timeout, invalid response, missing receipt, or low-confidence extraction leaves consolidation incomplete.
- Production code never invokes a hosted model API, shells out to an agent CLI, or automatically changes provider/model.
- No Teams delivery, owner prediction, or knowledge ingestion occurs in this stage.

### Real outer-orchestrator evidence boundary

The checked-in `spawn-resume-attempts.json` fixture proves regression behavior only. It cannot satisfy E2, the Stage 2 final gate, or any downstream entry gate. One authenticated outer Codex or Claude Code orchestrator must perform an actual sanitized dispatch and resume on the exact candidate commit. Production Node/shell code remains only the manifest producer, strict result validator, and resume consumer; it must not invoke Codex, Claude, or a hosted model API.

The active immutable real-evidence directory is exactly:

```text
/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2/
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

Run prepare from repository root, perform the authenticated outer-orchestrator action, then run resume and verify:

```bash
bash skills/customer-defect-triage/scripts/run.sh prepare-real-observation-capture --source-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/reconciliation.json" --exact-commit "$(git rev-parse HEAD)" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2"
bash skills/customer-defect-triage/scripts/run.sh resume-real-observation-capture --manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2/manifest.json" --dispatch-receipt "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2/dispatch-receipt.json" --result "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2/validated-result.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2"
bash skills/customer-defect-triage/scripts/run.sh verify-real-spawn-resume --evidence-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2" --expected-commit "$(git rev-parse HEAD)" --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2/verification.json"
```

Stop and obtain explicit approval of that exact verification. Only then run:

```bash
bash skills/customer-defect-triage/scripts/run.sh review-real-spawn-resume --evidence-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2" --verification "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2/verification.json" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2/approval.json"
```

`verify-real-spawn-resume` fails unless the eight captured inputs from `manifest.json` through `sanitization-result.json` exist, are immutable and hash-linked, bind exact `HEAD`, contain `sourceKind: "real_outer_orchestrator"`, and pass recursive allowlist-first sanitization with zero residual findings. It then writes `verification.json`; the later review command writes `approval.json`. Both commands reject any manifest, result, receipt, join, verification, or approval path under `scripts/test/fixtures/` or `automated/A5/`.

## Entry Gate

Tasks 2.2–2.5 used the original sealed entry command before relocation. It is retired because its frozen historical root cannot be a runtime I/O target. Before successor capture, use the read-only canonical relocation procedure in `docs/superpowers/plans/2026-08-12-customer-defect-triage-output-relocation.md`.

After the separately reviewed and explicitly approved Task 2.6 successor transition, remaining Stage 2 work requires:

```bash
node skills/customer-defect-triage/scripts/stage-trust.mjs require-entry --stage 2
```

The command must exit `0`. It validates the canonical relocated Stage 1 evidence and seal chain, exact successor commit/tree/blobs, immutable transition package, and exact Stage 2 A1–A5/E1–E2 declaration before loading any mutable application runtime.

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
9. A separately approved successor transition roots the authorizing stage-trust module in the Stage 1 promotion seal, and the final Stage 2 gate capsule binds exact A1–A5/E1–E2 plus both seal hashes.

## File Map

| File | Responsibility |
|---|---|
| `config/comment-author-policy.json` | Reviewed automation/integration identity rules |
| `scripts/lib/author-kind.mjs` | Pure author classification |
| `scripts/lib/observation-spawn.mjs` | Versioned manifest publication and durable pause boundary |
| `scripts/lib/observation-resume.mjs` | Strict result binding, validation, and idempotent resume |
| `scripts/lib/observation/schema.mjs` | Exact model-output validation |
| `scripts/lib/observation-prompt.mjs` | Deterministic sanitized prompt construction |
| `scripts/lib/version-bundle.mjs` | Immutable behavior/evidence version bundle and hash |
| `scripts/lib/comment-observations.mjs` | Convert descriptions/comments to observation requests and records |
| `scripts/lib/triage-reducer.mjs` | Deterministic reproduction, information, and conflict derivation |
| `scripts/lib/consolidate.mjs` | Orchestrate extraction, validation, reduction, and persistence |
| `scripts/render-comment-author-facts.mjs` | Standalone deterministic A2 evidence renderer; does not change the sealed legacy registry |
| `scripts/stage-trust.mjs` | Fixed authorizing launcher; no mutable application import before trust operation selection |
| `scripts/lib/stageTrust/core.mjs` | Deep successor transition and stage-gate capsule validation |
| `scripts/lib/stageTrust/contract.mjs` | Closed declarative contract/capsule schemas and immutable validation |
| `scripts/lib/stageTrust/authority.mjs` | Fixed privileged-verifier protocol for E2, Jenkins, and browser authority |
| `scripts/lib/stageTrust/fs.mjs` | Fixed production filesystem/Git fact adapter and durable protected publication |
| `scripts/lib/stageTrust/profiles.mjs` | Closed, artifact-specific Stage 2–7 evidence profile and cross-artifact validation |
| `scripts/lib/stageTrust/registry.mjs` | Recursive Stage 4→5 closure/reference discovery and immutable registry validation |
| `scripts/lib/stageTrust/transition.mjs` | Successor capture, verification, review, exact-parent topology, and sealed transition validation |
| `scripts/lib/stageTrust/gates.mjs` | Stage 2–7 gate-capsule write/require and predecessor/next-contract validation |
| `scripts/lib/stageTrust/entry.mjs` | Stage 4→5 predecessor record, anchor/seal, and later-entry enforcement |
| `scripts/lib/stageTrust/observation.mjs` | Real E2 observation, receipt, verification, and approval authenticity validation |
| `scripts/lib/stageTrust/rollout.mjs` | Composition boundary for stage-specific evidence validators |
| `scripts/lib/stageTrust/stage4.mjs` | Comment-level corpus, processor-ledger, roster, and adjudication joins |
| `scripts/lib/stageTrust/stage6.mjs` | Authenticated Playwright capture/accessibility and operator evidence joins |
| `scripts/lib/stageTrust/stage7.mjs` | Scheduled-run, Jenkins, delivery, inclusion, cutover, and rollback closure |
| `scripts/test/stageTrust/authority.test.mjs` | Privileged verifier safety and coordinated-forgery rejection coverage |
| `scripts/test/stageTrust/trust.test.mjs` | Public CLI, Git topology, and protected-filesystem successor workflow coverage |
| `scripts/test/stageTrust/gateCapsule.test.mjs` | Public contract/capsule and adversarial evidence-profile coverage |
| `scripts/test/stageTrust/gitFixtures.mjs` | Reusable temporary-Git, promotion, and filesystem fixtures for the public-seam tests |
| `scripts/test/stageTrust/evidenceFixtures.mjs` | Reusable canonical gate, E2, capsule, and evidence builders for the public-seam tests |
| `scripts/test/stageTrust/capsuleFixtures.mjs` | Reusable later-stage capsule/closure builders and adversarial mutations |
| `scripts/test/stageTrust/transition.test.mjs` | Successor topology, canonical transition package, and protected-blob adversarial coverage |
| `scripts/test/stageTrust/entry.test.mjs` | Real Stage 4→5 record/seal/later-chain workflow and anchor rejection coverage |
| `scripts/test/stageTrust/profiles.test.mjs` | Closed Stage 2–7 evidence profile, cohesion, gate-result, and sanitation coverage |
| `scripts/test/stageTrust/profileFixtures.mjs` | Reusable authentic Stage 2–7 evidence-profile builders and mutations |
| `scripts/test/stageTrust/rolloutFixtures.mjs` | Reusable Stage 4/6/7 corpus, browser, schedule, delivery, and inclusion fixtures |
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
- Create: `skills/customer-defect-triage/scripts/lib/observation/schema.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/observation-prompt.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/version-bundle.mjs`
- Test: `skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs`
- Test: `skills/customer-defect-triage/scripts/test/observation/schema-validation.test.mjs` and `scripts/test/observation/fixtures.mjs`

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

Run: `npx vitest run skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs skills/customer-defect-triage/scripts/test/observation/schema-validation.test.mjs`

Expected: FAIL because the spawn/resume adapter and validator do not exist.

- [ ] **Step 3: Implement the outer-orchestrated spawn/result/resume boundary**

Write the versioned manifest and stop without invoking any model. The authenticated outer Codex or Claude Code orchestrator dispatches the native agent and writes the strict artifact to the declared path. Resume validates schema and exact manifest/result binding before journal use and is idempotent for the same hashes. Codex and Claude Code remain separately versioned/calibrated with no automatic fallback.

Each attempt independently records `queuedMs`, observable `executionElapsedMs`, `resumeElapsedMs`, `totalElapsedMs`, measured `inputTokens`, `cachedInputTokens`, `outputTokens`, and `reasoningTokens` or an explicit unmeasurable reason, token source, retry identity, and class-aware API-equivalent estimates only when matching semantics/rates exist. `billedCostUsd` is `null` without authoritative billing; unknown usage is never zero and cached/reasoning tokens are never double-counted.

- [ ] **Step 4: Run spawn/resume adapter tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs skills/customer-defect-triage/scripts/test/observation/schema-validation.test.mjs`

Expected: valid bound result resumes exactly once; timeout, missing receipt, malformed JSON, schema violations, stale/conflicting result, provider/model mismatch, and unmeasurable token cases produce typed fail-closed evidence.

- [ ] **Step 5: Commit the extraction boundary**

```bash
git add skills/customer-defect-triage/scripts/lib/observation-spawn.mjs skills/customer-defect-triage/scripts/lib/observation-resume.mjs skills/customer-defect-triage/scripts/lib/observation/schema.mjs skills/customer-defect-triage/scripts/lib/observation-prompt.mjs skills/customer-defect-triage/scripts/lib/version-bundle.mjs skills/customer-defect-triage/scripts/test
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

- [ ] **Step 5: Run active v7 Stage 2 evaluation on the committed candidate**

```bash
ATTEMPT_ROOT="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7"
npx vitest run skills/customer-defect-triage/scripts/test/stage-promotion-seal.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/trust.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/gateCapsule.test.mjs --reporter=json --outputFile="$ATTEMPT_ROOT/automated/A1/vitest.json"
bash skills/customer-defect-triage/scripts/run.sh evaluate-triage --fixtures skills/customer-defect-triage/scripts/test/fixtures/golden-adjudications.json --output-dir "$ATTEMPT_ROOT/automated/A4"
bash skills/customer-defect-triage/scripts/run.sh verify-spawn-resume --fixtures skills/customer-defect-triage/scripts/test/fixtures/spawn-resume-attempts.json --output-dir "$ATTEMPT_ROOT/automated/A5"
bash skills/customer-defect-triage/scripts/run.sh render-triage-review --evaluation "$ATTEMPT_ROOT/automated/A4/evaluation.json" --comment-facts "$ATTEMPT_ROOT/automated/A2/comment-author-facts.json" --output-dir "$ATTEMPT_ROOT/eyeball/E1"
bash skills/customer-defect-triage/scripts/run.sh verify-real-spawn-resume --evidence-dir "$ATTEMPT_ROOT/real/E2" --expected-commit "$(git rev-parse HEAD)" --output "$ATTEMPT_ROOT/real/E2/verification.json"
```

V1–v6 attempts and their amendment packages are immutable historical evidence. V4 is partial real-E2 evidence and v5–v6 are complete but superseded; none can be used for the active capsule. Every fresh remediation artifact is append-only beneath `attempts/v7/`; real E2 is accepted only from `attempts/v7/real/E2/`, never from fixture A5. The active authority package is the separately reviewed six-file `trust-amendments/v7/` package, chained to the immutable v6 seal.

Expected: zero test failures, `goldenMatchRate: 1`, zero lost human observations, fixture regression `completeAttemptEvidence: true`, and real `verification.json` with `completeRealArtifactCount === 8`, `exactCommitMatch === true`, `crossStreamMismatchCount === 0`, and `residualFindingCount === 0`.

- [ ] **Step 6: Capture human evidence review and write the gate**

Review `eyeball/E1/chronological-evidence.md` for the six golden issues and the real artifacts plus approval under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2/`. After the separate v7 successor and real E2 approvals, publish the append-only application gate result, stop once more for explicit final Stage 2 gate approval, then run the authorizing launcher:

```bash
bash skills/customer-defect-triage/scripts/run.sh write-gate --stage 2 --automated A1,A2,A3,A4,A5 --eyeball E1,E2 --decision green --approved-by xuyin
node skills/customer-defect-triage/scripts/stage-trust.mjs write-gate --stage 2 --automated A1,A2,A3,A4,A5 --eyeball E1,E2 --real-evidence "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2/verification.json" --real-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v7/real/E2/approval.json" --transition-seal "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/trust-transition/seal.json" --approved-by xuyin
node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 2
```

The gate writer rejects fixture or A5 paths for `--real-evidence` and `--real-approval`. E2 is green only when the real verification and separate human approval bind the same exact commit, version bundle, IDs, hashes, and sanitized artifact set. The final capsule also binds the Stage 1 promotion seal, successor-transition seal, exact gate/evidence bytes, and the next Stage 3 contract.

## Verification — Automated Checks (Blocking)

> **Historical v2–v6 quarantine (2026-08-13):** the retained older tables below are immutable audit examples only. Do not run, copy, or adapt their commands for fresh capture. The only active Stage 2 contract is `gates/stage-2/attempts/v7/{automated,eyeball,real}/`, chained through the six locked files in `gates/stage-2/trust-amendments/v7/`. Use the active v7 recipes above and Task 8 of the current [closure remediation plan](../../superpowers/plans/2026-08-12-customer-defect-triage-stage-2-closure-remediation.md).

| # | Check | Literal command | Machine-checkable pass criterion | Evidence artifact |
|---|---|---|---|---|
| A1 | Stage 1 promotion plus successor trust | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A1" && npx vitest run skills/customer-defect-triage/scripts/test/stage-promotion-seal.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/trust.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/gateCapsule.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A1/vitest.json" && node skills/customer-defect-triage/scripts/stage-trust.mjs require-entry --stage 2` | Exit 0; canonical relocated Stage 1 evidence and both seals validate; original 20 blobs are unchanged; Stage 2 is exactly A1–A5/E1–E2; topology/path/blob/protection mutations fail closed. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A1/vitest.json`; `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/promotion/{verification.json,seal.json}` |
| A2 | Author provenance plus complete body-free inventory | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A2" && npx vitest run skills/customer-defect-triage/scripts/test/author-kind.test.mjs skills/customer-defect-triage/scripts/test/comment-author-facts.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A2/vitest.json" && node skills/customer-defect-triage/scripts/render-comment-author-facts.mjs --source-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/reconciliation.json" --source-records "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/source-records" --acceptance-output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A2/comment-author-facts.json" --inventory-output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A2/full-comment-inventory.json"` | Exit 0; all four author kinds and exact body-free ID/time/source/as-of/lifecycle facts pass; the 16-comment BCDA artifact remains an acceptance subset; the full inventory matches the protected 33-record source-set root, sealed reconciliation hash, initial generation 1, and sealed cutoff `2026-08-10T01:33:05.412Z`; it contains all current 216 comments with exact per-issue counts and calendar-valid source offsets; neither output contains body/display/email fields. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A2/{vitest.json,comment-author-facts.json,full-comment-inventory.json}` |
| A3 | Structured spawn/result/resume boundary and deterministic reducer | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v3/automated/A3" && npx vitest run skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs skills/customer-defect-triage/scripts/test/observation/schema-validation.test.mjs skills/customer-defect-triage/scripts/test/observation-resume.test.mjs skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v3/automated/A3/vitest.json"` | Exit 0; stale/unbound/provider-mismatched output fails closed; exact retry/evidence joins and reducer precedence pass. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v3/automated/A3/vitest.json` |
| A4 | Golden Jira adjudications | `bash skills/customer-defect-triage/scripts/run.sh evaluate-triage --fixtures skills/customer-defect-triage/scripts/test/fixtures/golden-adjudications.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A4"` | Exit 0; `evaluation.json.goldenMatchRate === 1`, `lostHumanObservationCount === 0`, and all six expected issue records match. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A4/evaluation.json` |
| A5 | Fixture regression for version/attempt/time/token and completeness contracts | `bash skills/customer-defect-triage/scripts/run.sh verify-spawn-resume --fixtures skills/customer-defect-triage/scripts/test/fixtures/spawn-resume-attempts.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A5"` | Exit 0; complete attempt evidence; zero missing bindings, invented zeros, or cross-stream mismatches; this result cannot satisfy E2. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A5/result.json` |

## Verification — Eyeball Checks

| # | What to look at | How to get there | What good looks like | Exact evidence artifact |
|---|---|---|---|---|
| E1 | Successor transition plus chronological human/automation evidence | After the separate successor approval, inspect `trust-transition/{verification,approval,seal}.json`, then run `bash skills/customer-defect-triage/scripts/run.sh render-triage-review --evaluation "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A4/evaluation.json" --comment-facts "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/automated/A2/comment-author-facts.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/eyeball/E1"` | Transition names the exact Stage 1 root, successor commit/tree/blobs, A1–A5/E1–E2 contract, and independent approver; every triage conclusion names its source; automation never erases human evidence; all six expected states match. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/trust-transition/{verification.json,approval.json,seal.json}`; `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/eyeball/E1/{chronological-evidence.md,comment-author-provenance.md}` |
| E2 | Real outer-orchestrator evidence plus final Stage 2 capsule approval | After explicit E2 approval, run the real review command above; after a separate final-gate approval, run the `stage-trust.mjs write-gate` and `require-gate` commands in Step 6. | Exact real manifest/receipt/result/resume/trace/cost/journal IDs and hashes match; residual findings are zero; no fixture path; final capsule binds both predecessor seals, exact A1–A5/E1–E2 bytes, the next Stage 3 contract, and a distinct final approval. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/attempts/v2/real/E2/{verification.json,approval.json}`; `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/gate-capsule/{verification.json,approval.json,seal.json}` |

## Coverage Map

| Milestone claim | Proven by |
|---|---|
| Stage 1 authority evolves without modifying the original protected blobs or accepting an unsealed contract | A1, E1 |
| Human and automated comments remain distinguishable | A2, E1 |
| Stage 4 cannot accept a truncated or synthetic five-project corpus | A2; successor trust exact-inventory binding |
| Invalid model output cannot become triage state | A3, A5, E2 |
| Contradictions consolidate according to the binding policy | A3, A4, E1 |
| Representative Jira issues match approved outcomes | A4, E1 |
| Orchestrator-only extraction has complete reproducible boundary evidence | A3, A5, E2 |
| Stage 3 accepts only exact A1–A5/E1–E2 plus both predecessor seals | A1, E2 |
