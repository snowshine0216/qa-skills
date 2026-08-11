# Plan: QPO campaign capture-worker remediation

## Context

Stage 4 of the approved frozen-evidence backtest cannot advance beyond
`PREPARATION_PENDING`. The production path in
`skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionRuntime.mjs:32`
writes a relay manifest and later consumes receipt-backed outputs, while
`skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/campaignCapture.mjs:16`
only constructs requests. No production module consumes those requests,
retrieves evidence, validates provider results, or renders any of the eleven
ordered family outputs.

The first Jira relay exposed the gap safely: the specialized Jira role received
neither its complete catalog contract nor a callable renderer, so it refused to
fabricate an artifact. The same omission affects GitHub, Confluence, Figma, six
knowledge/research families, and the lane lock. Stage 4 remains stopped with no
`trials/` directory and no generated QA plan.

The diagnosis also exposed two invalid Stage 3 lock assumptions. A lane currently
points to one frozen manifest even though that manifest is trial-bound and the
campaign requires up to three trials per lane. It also requires an attempt-bound
Sol orchestrator receipt during Stage 4, before any attempt exists. The repair
must separate lane-frozen evidence from later trial/attempt provenance or the
lock would be unusable even after every capture family succeeds.

This remediation supplies the missing dispatched-worker boundary. The campaign
runtime remains a manifest/receipt coordinator; live retrieval remains inside
the approved dispatched role; deterministic validation, rendering, atomic
publication, and lane-lock construction become QPO-owned Node code.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Live retrieval boundary | The dispatched specialized/generic role uses its approved Jira, GitHub, Confluence, Figma, or research workflow and writes a normalized provider-response envelope | Put Jira/GitHub/Confluence/Tavily HTTP clients and Figma browser automation directly in the campaign runtime | Medium; provider credentials and browser state would otherwise leak into the manifest-only runtime |
| Deterministic publication | A QPO-owned Node worker validates the request, dependency receipt, and provider envelope, then renders one canonical family JSON with atomic no-replace publication | Let agent prose or role-authored final JSON be authoritative | High; frozen input integrity and replay compatibility would change |
| Worker invocation | Every relay task names an exact `node .../campaignCaptureWorker.mjs` command and deterministic provider-response path, keyed by manifest path plus case/lane/family coordinates | Depend on unwritten role knowledge or pass a large JSON document through shell quoting | Low before live capture; high after receipts exist |
| Receipt ownership | The child never writes a dispatch receipt; the Codex parent writes and attests it after validating the worker output | Allow the worker or child role to self-attest completion | High; it would violate `docs/reference/codex-subagent-dispatch.md` and weaken provenance |
| Adapter shape | Focused family adapters share one validated request/envelope interface; Jira, GitHub, design, research/knowledge, and lane-lock logic stay in separate modules | One monolithic eleven-family switch | Low initially, increasing as source contracts evolve |
| Existing Jira primitive | Extract pagination-safe Jira tree/comment retrieval behind the role/provider contract while retaining fail-closed truncation checks | Reuse the current single-page `fetchTreeMembers` unchanged | Medium; unchanged reuse would permit incomplete catalogs or block large trees forever |
| Frozen manifest identity | The lane lock carries a digest-bound manifest ledger for every possible trial index declared by the lane contract; manifests share the same frozen sources but retain the Stage 2 trial coordinate | Keep one trial-1 manifest per lane or weaken the Stage 2 manifest schema to be trial-neutral | Medium; readers/materialization must select the exact trial, but QPO's generic schema stays stable |
| Measured parent receipt | Remove the attempt-specific orchestrator receipt from Stage 4 lane locks; require the native parent launcher to supply an immutable absolute receipt path for each `run`/`resume`, validate it before materialization, and copy it into the attempt snapshot | Pre-create a receipt during Stage 4 or reuse one receipt across trials/attempts | High; receipt provenance and measured-session identity would otherwise be false |
| Knowledge snapshot | The knowledge/selection renderer materializes an immutable no-symlink snapshot under the frozen lane root; lane lock records its directory digest and provenance ID | Point the lock at the mutable working knowledge catalog | High; later catalog drift would invalidate comparability |
| QPO commit pin | The first clean-worktree production preparation pins the exact current commit in durable preparation metadata; every lane manifest and later parent receipt must match it | Resolve `HEAD` independently during each family or trial | Medium; source drift would otherwise split one campaign across code revisions |
| Stage boundary | Complete and verify this repair before resuming the existing Stage 4 live relay | Fold ad hoc capture code into each live evidence-collection attempt | High; repeated captures would not be reproducible or reviewable |

## Assumptions & open questions

- The remediation decision was approved on 2026-08-10. This plan still requires
  approval before implementation under the repository architecture-change gate.
- The two canonical Figma URLs already pinned in the campaign are authoritative
  because they come from each parent Jira ticket's `UX Design` remote link.
- `/Users/xuyin/Documents/Repository/qa-skills/.env` remains the supported main-
  worktree configuration source through `lib/env.mjs`; secrets will not be
  copied into this worktree, manifests, tasks, provider envelopes, or logs.
- Parent dispatch can attest the actual child model and profile digest and can
  write the required receipt after checking the output digest.
- The lane contract's maximum trial count is `trials_required` plus
  `additional_trials_on_delta`; Stage 4 creates all corresponding manifest
  ledger entries so a later diagnostic expansion does not mutate frozen inputs.
- There are no implementation-blocking open questions. Reviewers should focus
  on the retrieval/renderer split and the normalized provider-envelope contract.

## Out of scope

- No QA plan or measured trial is generated or started.
- No existing frozen-manifest consumer, QPO phase, semantic judge, answer set,
  Golden candidate, Jira issue, Confluence page, Figma file, or knowledge catalog
  is mutated.
- No shell-out from the campaign runtime to Codex or another agent runtime is
  added; native parent dispatch remains mandatory.
- No child-authored dispatch receipt is accepted.
- No measured-session orchestrator receipt is fabricated during Stage 4 or
  stored in `inputs.lock.json`.
- No Jira-only shortcut is shipped; all eleven ordered families must have an
  executable, fail-closed contract before live collection resumes.
- Stage 4 input review and `INPUT-LOCK-APPROVAL` remain governed by the original
  backtest plan after this precondition is complete.

---

## Steps

1. Add failing request-contract tests in
   `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCaptureManifest.test.mjs`.
   For every one of the eleven families, require the task forwarded to the role
   to contain the exact manifest path, case/lane/family coordinates, output path,
   provider-response path when applicable, dependency receipt, canonical source
   coordinates, no-answer-set rule, exact worker command, and parent-owned
   receipt rule. Assert the current vague task fails these checks.
2. Refactor
   `skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/campaignCapture.mjs`
   so request construction is pure and every task is a complete executable
   contract. Preserve the existing role mapping, ordered-family progression,
   manifest-only runtime, and one-request-per-case/lane behavior.
3. Add failing worker and contract tests under
   `skills/qa-plan-orchestrator/scripts/test/frozenEvidence/` for request identity,
   dependency receipt verification, provider-envelope provenance, family schema,
   atomic no-replace writes, deterministic bytes, output digestability, path
   containment, source failure, missing fields, and receipt non-authorship.
4. Create the focused modules
   `scripts/lib/frozenEvidence/campaignCaptureWorker.mjs`,
   `scripts/lib/frozenEvidence/capture/captureRequest.mjs`,
   `scripts/lib/frozenEvidence/capture/atomicOutput.mjs`, and
   `scripts/lib/frozenEvidence/capture/familyContracts.mjs`. The CLI resolves one
   request from the current manifest by exact coordinates, validates all paths
   and the preceding parent receipt, reads a normalized provider response, and
   delegates to a family renderer. It publishes only the declared output with
   `wx`/atomic rename semantics and never creates a dispatch receipt.
5. Implement small family renderers under
   `scripts/lib/frozenEvidence/capture/`: `jiraCatalog.mjs`,
   `githubEligibleCapture.mjs`, `designCapture.mjs`,
   `knowledgeResearchCapture.mjs`, and `laneLock.mjs`. Each renderer returns an
   immutable canonical object and rejects incomplete, truncated, unresolved, or
   source-mismatched inputs. The lane-lock renderer reads and verifies all ten
   prior outputs and parent receipts, derives family file hashes, GitHub ledgers,
   lane labels, and Figma digests. It also materializes and no-follow validates
   the immutable knowledge snapshot, records its digest/provenance ID, and builds
   a schema-valid per-trial frozen-manifest ledger for every possible trial in
   the lane contract. Each manifest uses safe relative source/target paths,
   binds the same frozen family bytes, and carries the exact pinned QPO commit.
   Only then may it emit the contract consumed by `collectCampaignInputLock` and
   `createInputLock`.
6. Characterize the current Jira cutoff behavior, then extract pagination-safe
   tree and complete-comment retrieval without changing ordinary Phase 1.
   Extend `scripts/test/evidence/backtestCutoffProbe.smoke.test.mjs` and
   `scripts/test/evidence/phase1KeyInventory.test.mjs` first. Jira capture must
   include the parent and every cutoff-classified linked/child key, detect absent
   pages or truncated comments, and fail without publishing an output.
7. Reuse `buildFrozenGithubCaptureRequest` eligibility and
   `validateFrozenGithubCaptureResponse` as the GitHub authoritative partition
   boundary. Require exactly one terminal search row per eligible Jira key,
   including zero matches, complete metadata and diff digests for included PRs,
   and deterministic excluded dispositions for every other candidate.
8. Encode lane-aware design behavior: `cutoff_clean` produces justified N/A
   Confluence/Figma family rows; `design_shadow` requires Confluence plus the
   authorized Figma source for BCVE-6124 and BCED-5432, while BCFR-4963 records
   its explicit no-Figma justification. Figma provider responses must identify
   every captured requested view and bind its bytes with SHA-256.
9. Encode the six research/knowledge contracts with explicit source provenance,
   query/selection ledgers, zero-result rows, and terminal status. Provider
   failures, missing provenance, or unreviewable selection output block the next
   family and the lane lock.
10. Correct the lock/runtime identity boundary TDD-first. Extend
    `benchmarks/plan-quality/test/campaign/inputLock.test.mjs`,
    `inputMaterialization.test.mjs`, `productionQpoRuntime.test.mjs`,
    `orchestratorReceipt.test.mjs`, `exactAttemptReader.test.mjs`, and CLI
    parser/process tests. Add an absolute `--parent-receipt <path>` flag required
    only for live `run` and `resume`; parse it as `parentReceiptPath` and thread
    that exact value through
    `campaignCli.executeTrial -> executeTrialWork -> services.runQpo/resumeQpo -> prepareQpoAttempt`.
    Reject missing, relative, duplicate, non-file, foreign-case/lane/trial,
    foreign-attempt, non-Sol/high, and wrong-commit receipts before workspace
    creation. Keep `--operator-decision-receipt` separate: it authorizes a halted
    resume and does not attest the measured parent session. Change
    `collectCampaignInputLock`, `approvedInputs.mjs`, and
    `inputMaterialization.mjs` to require/select the exact manifest-ledger row
    for `identity.trial`, verify its digest and schema, and reject a missing,
    surplus, foreign, or tampered trial manifest. Remove
    `orchestrator_receipt_path` from the Stage 4 lane contract. Require each
    measured `run`/`resume` invocation to supply an absolute attempt-local parent
    receipt path; `productionQpoRuntime.mjs` validates it against all campaign
    coordinates and the pinned QPO commit before copying it into the immutable
    attempt snapshot. A receipt for another trial or attempt must fail before
    workspace creation or QPO execution. Update `exactSourceSnapshot.mjs` so the
    receipt's protected materialization mapping is proven from the derived
    attempt manifest/materialization receipt rather than the Stage 4 lane lock;
    knowledge provenance continues to be proven against the lane lock. Reject
    missing, extra, swapped, or changed protected mappings.
11. Persist a clean-worktree QPO commit pin in no-replace preparation metadata
    before emitting the first capture request. Every request, family output,
    lane manifest, and input lock must match it. A dirty worktree, changed pin,
    or mixed-commit lane blocks preparation without replacing prior evidence.
12. Extend
    `benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs` to
    prove production `prepare` only emits relay files, never calls direct live
    boundaries, advances exactly one family after a valid output plus parent
    receipt, rejects self-authored/forged dispatch receipts, and still creates no
    trial. Prove separately that attempt-local orchestrator receipts are absent
    from the frozen lock and are mandatory only when a measured run begins.
13. Update the campaign README, the Stage 4 handoff, and the generic capture-role
    instructions only where needed to document the executable task/provider-
    response/worker/parent-receipt sequence. Do not duplicate provider logic in
    prose or place credentials in examples.
14. Create
    `skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/render-capture-worker-evidence.mjs`
    and a focused `test/campaign/captureWorkerEvidence.test.mjs`. The renderer
    runs only deterministic fixture provider responses through the real request,
    worker, lock, materialization, and receipt validators; it must refuse any
    live provider boundary. It writes all four review artifacts under
    `docs/superpowers/plans/evidence/qpo-capture-worker/`: the eleven-family relay
    matrix, fail-closed dossier, production-safety trace, and trial/attempt
    provenance matrix. Each artifact records the exact command, fixture/input
    digests, verdicts, and relevant artifact paths without secrets or answer-set
    content. The test proves deterministic reruns and complete E1-E4 coverage.
15. Run the focused gates below, including the evidence renderer. After they
    pass, stop for human eyeball review
    of the fixture relay evidence. Do not resume live collection until this
    remediation is closed and the Stage 4 decision is reconfirmed.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | All-family executable manifest contract | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCaptureManifest.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs` | Exit 0; all eleven families carry complete executable coordinates and correct roles |
| A2 | Worker, family, manifest-ledger, and knowledge fail-closed contracts | `npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence/campaignCaptureWorker.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/campaignCaptureContracts.test.mjs` | Exit 0; valid fixtures publish deterministic outputs/manifests/snapshots and every incomplete, truncated, forged, symlinked, or tampered case publishes nothing |
| A3 | Jira pagination and ordinary Phase 1 regression | `npx vitest run skills/qa-plan-orchestrator/scripts/test/evidence/backtestCutoffProbe.smoke.test.mjs skills/qa-plan-orchestrator/scripts/test/evidence/phase1KeyInventory.test.mjs` | Exit 0; complete pages/comments are captured and ordinary behavior remains characterized |
| A4 | Trial manifest selection and attempt receipt boundary | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/orchestratorReceipt.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/cliArgs.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCliProcess.test.mjs` | Exit 0; each trial selects its own frozen manifest, `--parent-receipt` reaches the attempt boundary, and exact snapshot verification accepts only its one-to-one protected mapping |
| A5 | Production manifest-only and dispatch-receipt progression safety | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs` | Exit 0; no direct live boundary or trial is invoked during prepare and one valid parent dispatch receipt advances one family |
| A6 | Complete campaign regression | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test skills/qa-plan-orchestrator/scripts/test/frozenEvidence` | Exit 0 |
| A7 | Deterministic review-evidence rendering | `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/render-capture-worker-evidence.mjs --output-dir docs/superpowers/plans/evidence/qpo-capture-worker && npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/captureWorkerEvidence.test.mjs` | Exit 0; all E1-E4 artifacts exist, are deterministic, and contain no live-call, secret, or answer-set content |
| A8 | Repository gate | `npm test` | Exit 0, or the already-approved Stage 3 reduced-concurrency substitute is re-approved with unchanged unrelated timeout evidence |
| A9 | Scope and Stage 4 safety | `git diff --check && test ! -d output/plan-quality/golden-backtest-v1/trials` | Exit 0 and no trials directory exists |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Eleven-family relay contract matrix | Open the generated fixture capture manifest and the rendered matrix | Every family names its provider role, provider-response contract, exact worker invocation, dependency, output, source coordinates, and parent-only receipt ownership; no secret or answer-set path appears | `docs/superpowers/plans/evidence/qpo-capture-worker/relay-contract-matrix.md` |
| E2 | Fail-closed worker dossier | Open the captured test dossier | Success fixtures show deterministic output, manifest-ledger, and knowledge-snapshot hashes; truncated Jira, incomplete GitHub, missing design views, research failure, forged dependency, tampered manifest/knowledge, and existing-output cases publish no lane lock | `docs/superpowers/plans/evidence/qpo-capture-worker/fail-closed-dossier.md` |
| E3 | Production-safety trace | Open the fixture prepare trace and output tree | The runtime emits relay/spec files only, direct live-boundary counters remain zero, one parent dispatch receipt advances exactly one family, attempt receipts are absent, and `trials/` is absent | `docs/superpowers/plans/evidence/qpo-capture-worker/production-safety.md` |
| E4 | Trial/attempt provenance matrix | Open the rendered manifest/receipt matrix | Every possible trial has one digest-bound frozen manifest; no Stage 4 artifact claims an attempt; run-time examples accept only a parent-attested receipt matching campaign/case/lane/trial/attempt and QPO commit | `docs/superpowers/plans/evidence/qpo-capture-worker/trial-attempt-provenance.md` |
