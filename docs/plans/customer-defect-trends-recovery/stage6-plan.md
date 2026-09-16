# Plan: Customer Defect Trends recovery — Stage 6

Status: **approved and dispatched (planning revision 2, contract revision 16).** Approval reference `user-message:2026-09-16-accept-the-proposed-decisions` accepted D6-DEST, D6-PROOF and D6-SKIPS; the r15 → r16 amendment is applied to the execution contract; `startStage` built dispatch packet `244bb5a1…3abee` (`docs/handoffs/evidence/customer-defect-trends-recovery/s6/dispatch-packet.json`). Implementation has not started: the planning session stopped on the user's instruction (`user-message:2026-09-16-stop-implement-is-another-session`) and a fresh session executes S6.1 → S6.5 from the packet and `implementer-brief.md`. This document and the [canonical work-item index](stage6/implementation-plan.json) are the approved plan, not a fulfillment receipt; fulfillment is claimed only by `check.mjs --stage 6`.

## Context (required)

Stage 5 closed into `codex/cdt-recovery` at `bb3572308` (PR 876). Stage 6 uses branch `codex/cdt-recovery-s6` in the fresh worktree `/Users/xuyin/.codex/worktrees/cdt-recovery-s6/qa-skills`, created from the integration branch so no untracked Stage 4/5 scratch is carried forward. Frozen planning inputs (main plan, `quantitative-implementation.md` SHA-256 `0d0559b0…30ffb`, `requirements-and-evidence.md`, companion docs) were copied from the Stage 5 worktree and remain untracked, as in prior stages.

Current source inspection on 2026-09-16 establishes: `runtime/ingestBundle.mjs:artifactsForBundle` writes `findings.json` as either the raw comparative object or a `{availability:'not-collected'}` stub, and no `customer-defect-trends-findings/v2` envelope, `associations` or `caseMechanisms` collection exists anywhere; `projection/quantitative.mjs:findingsOf` lets any dossier shadow every descriptive association (the Stage 2 deferred decision); `investigation/proof.mjs:classifyDriverClaim` and `investigation/dossier.mjs:buildDriverDossier` have no production caller, so proof classification is never persisted; `analytics/compute.mjs:hypothesisInputsOf` builds at most one hypothesis input and never gates the four registry hypotheses at compute time; `prevention/trial.mjs:startTrial` checks execution authority only when `candidate.access` is present and no `recordImplementation` exists; `static/investigation/render.mjs:actionHtml` hard-codes `not approved · not implemented` and is bound to no prevention state; `static/app.js:findingsHtml` renders findings only under `view=origins`, so the contract's E6.1 `urlState` `http://127.0.0.1:4320/findings` is not a served destination under approved D-NAV-01; `tools/cdt-recovery/scripts/capture.mjs` dispatches stages `{2,3,4,5}` only and `closureOutcomes.mjs` has only the stage-gated Stage 5 fulfillment consumer. `findings-actions.spec.mjs`, `stage6Capture.mjs`, `stage6Journeys.mjs` and any Stage 6 fixture are absent.

Preserve: restored C queue → pinned six-node dossier → supporting evidence → proposed action (`NODE_IDS` order, frozen `recovery-reference/manifest.json` hashes); Stage 2 `sourceObservations` API semantics; Stage 5 pinned metric/comparison readers and D5-STATS uncertainty; all prevention gate semantics (`approveAction`, `verifyDetection`, `labelEffectiveness`, `chainTrial` refusal); every prior receipt, bundle pointer and human decision.

Authority: main recovery plan Stage 6; `quantitative-implementation.md` section 6 (findings, CDA and prevention flow) and section 7 (test plan, five Playwright titles); `requirements-and-evidence.md` R03, R04, R10, R11, R14, R15; execution contract r15 stage `6`; Stage 5 transition receipt. Retained evidence for the six pilot cases (BCIN-6936, BCIN-6968, BCDA-9507, BCDA-8065, BCFR-4871, BCED-4942) lives under the primary checkout's `output/customer-defect-trends/` tree with hash-bound Stage 3/4/5 receipts.

## Decisions likely to change (required)

| Decision | Proposed choice | Alternative | Reversal cost |
|---|---|---|---|
| D6-DEST: findings destination (material, user) | Findings render inside the existing Customer origins destination `http://127.0.0.1:4320/?view=origins`, composed with prevention, and link into C's existing action/investigation slots. Amend E6.1 `urlState` from the unserved `/findings` to this URL. | Add a fifth `Findings` destination, which changes approved D-NAV-01 navigation and the frozen reference layout. | Contract amendment text only if decided before dispatch; UI rework and recapture if decided after. |
| D6-LIVE-ACTION: real lifecycle in Stage 6 (non-material, resolved by `quantitative-implementation.md` section 6) | No live approval, implementation or trial. The read-only six-case pilot ends with proposed actions and an experiment recommendation; the full proven→approved→implemented→verified→trial→evaluated lifecycle is exercised only in hermetic fixtures visibly labelled synthetic. Section 6 states exactly this and that only a separately authorized action scope permits external implementation. | A real approved proposal under a separate action scope, outside this plan. | None inside Stage 6. |
| D6-PROOF: case proof search scope (material, user) | First pass is read-only over the exact retained roots in [proof-search-proposal.json](stage6/proof-search-proposal.json): Stage 3 ledgers and bodies, Stage 4 family receipts and historical bodies, Stage 5 registry/fulfillment, and only the six pilot cases' files plus population/analytics/census pins inside the published snapshot (352 files counted; budget 400). Zero new Jira/GitHub/Confluence reads. Every file is hashed before use. An `unavailable-after-search` disposition needs the user's accepted limitation at closure. | Authorize a separately bounded remote read (for example BCIN-9122 fix artifacts) before closure. | New receipt lineage; original captures immutable. |
| D6-SKIPS: root regression (material, user) | Reuse only the Stage 4/5 approved exact 20 unrelated hash-bound skips (`skip-policy-proposal.json` SHA-256 `19dcf812…6992`) for the Stage 6 `npm test` row, subject to unchanged digests. Every Stage 6 mandatory title executes with zero skips. | Execute the skipped corpus under its required environments. | Evidence recapture only. |
| D6-HYP: exploratory labelling (non-material, resolved by section 5 / D5-STATS) | All live Stage 6 hypothesis tables are labelled exploratory because prior outcomes were inspected; the confirmatory four-hypothesis family (per-arm alpha .00625) is exercised only in hermetic fixtures. No implementer resets `inspectedOutcomes` to manufacture preregistration. | — | — |
| D6-AUTH: trial authority guard (non-material, resolved by section 6 transition table) | `startTrial` refuses with `authority-unavailable` when `candidate.access` is absent; existing trial fixtures declare access explicitly. | — | — |
| Contract ownership/checks | Replace Stage 6's two directory-only owners with the index's exact 73 touched code/test/capture paths (greenChange union plus RED tests and bound test files; read-only reference files are not owned); bind A6.1–A6.8 and the corrected E6.1 below via [contract-amendment.json](stage6/contract-amendment.json) (r15 → r16, applied 2026-09-16 under `user-message:2026-09-16-accept-the-proposed-decisions`). | Keep r15, which cannot dispatch runtime/projection/browser/capture/closure work and points E6.1 at an unserved URL. | Prospective revision and packet rehash; predecessor evidence unchanged. |

## Assumptions & open questions (required)

The three material decisions (D6-DEST, D6-PROOF, D6-SKIPS) were accepted by `user-message:2026-09-16-accept-the-proposed-decisions`; `check-readiness.mjs` now reports `ready:true` with zero issues. Six purposive pilot cases never become a population denominator. Accepted source lineage is never reinterpreted as CDA proof; a `proven` mechanism requires a CDA receipt digest with faulty-fail/corrected-pass replay. A later test run (26.09 against 25.11) is later evidence, never historical proof. A checked `implemented` flag without a locator/revision is not implementation; completion is not verification; verification is not effectiveness. Proposed new test identities are authored and discovered during RED; none is claimed as an existing pass. `customer-first-discovery-share` stays the only deferred exception.

## Out of scope (required)

Stage 7 end-to-end audit, requirement ledger and main merge; live approval/implementation/trial or any external write; new remote source reads beyond an explicitly approved bounded proposal; changes to the restored C queue, six-node order, slots or reference hashes; a new findings destination beyond the D6-DEST amendment; relabelling candidate-isolated or synthetic capture as production or pilot acceptance; production CURRENT mutation or a 4320 restart to obtain capture; QPO/CQT changes.

## Numbered work items (required)

1. **S6.1 — Findings v2 envelope.** New pure `investigation/findingsEnvelope.mjs` (`buildFindingsEnvelope`, `adaptLegacyFindings`, `validateFindingsEnvelope`); `ingestBundle` writes `findings.json` as `customer-defect-trends-findings/v2` with `readiness`, `sourceObservations`, `associations`, `caseMechanisms`; `releaseBundle` validates it before publication. A 6/67 observation survives empty contrasts; legacy absence adapts to completeness `unknown`, never zero findings.
2. **S6.2 — Typed claim collections through projection, API and UI.** New `projection/findings.mjs`; `projectQuantitative` returns `findings` (associations only), `caseMechanisms` and `sourceObservations` as separate collections; `http/investigation` list/detail serve them from the envelope with `claimReadiness`; `render-findings` shows `Source observation` / `Descriptive association` / `Case mechanism` rows with member links and named acquisition gaps; `caseMechanisms` come from the existing `assemble.claimsOf` → `analytics.investigation.claims` path (already `classifyDriverClaim`) joined to dossiers, not a second classifier.
3. **S6.3 — Four hypothesis tables.** New pure `analytics/hypothesisTables.mjs` gating each registry hypothesis via `gateHypothesis`, excluding unknown-factor / unresolved-outcome / immature-window / selected-only-control rows with reasons, D5-STATS uncertainty with family metadata, labelled alternate outcome for the upgrade hypothesis without exposure; persisted into the envelope `associations`; comparisons surface shows gate reason, exclusions, members and the exploratory label.
4. **S6.4 — Preventive action lifecycle gaps.** New pure `prevention/lifecycle.mjs:recordImplementation` (locator/revision/digest-bound, verification stays `unverified`); `startTrial` authority guard; explicit `adoption-denominator-empty` assertion; new pure `static/investigation/linked-action.mjs:linkedActionFor` joins the selected case to a prevention action client-side via the additive `action.links {caseKeys, findingIds}` (persisted case packets and `caseSemanticDigest` untouched); the C action slot shows proposal state, verification, trial and effectiveness as four separate labels while keeping `NODE_IDS` order; prevention cards expose the four `data-*` states. No write endpoint, external write or live trial.
5. **S6.5 — Real Stage 6 evidence and closure.** `findings-actions.spec.mjs` with the five exact section 7 titles; `search-case-proof.mjs` read-only bounded proof search producing per-case dispositions for the three mandatory attempts; `capture --stage 6` as two declared runs (one `sourceMode` each): live against actual 4320 for `S6-FINDINGS-ACTIONS-LIVE`, candidate-isolated against a seeded persisted fixture server for `S6-SYNTHETIC-LIFECYCLE` plus the live journey as implementation demonstration, both viewports; `stage6Fulfillment` reconciling every claim row source→envelope→API→UI plus proof lineage and C structure, consumed by `closureEvidence` only for stage `6`; closure through the exact gate hook.

The index gives exact ownership, RED/GREEN inputs/assertions, contracts, failure behavior, dependencies and rollback. No additional work-item IDs are introduced. S6.1–S6.4 may use hermetic inputs; S6.5 requires real provenance and genuine dispositions.

## Planning readiness reviews (required)

### Cold implementer review

Completed independently against index revision 1 (`6605497d…`) in [cold-implementer-review.json](stage6/cold-implementer-review.json): 9 findings, 4 material. All four material findings are resolved in the current index: `CI6-CLASSIFY-CALLER` (the `assemble.claimsOf` → `analytics.investigation.claims` production caller is now the named mechanism source with an explicit caseKey/familyId join rule), `CI6-LEGACY-STUB-WRITER` (`test/runtime/cli.test.mjs` is owned by S6.1 with the exact replacement title), `CI6-LINKED-ACTION-SOURCE` (client-side `linkedActionFor` join; case packets and `caseSemanticDigest` untouched), `CI6-SYNTHETIC-IN-LIVE-CAPTURE` (two declared capture runs with one `sourceMode` each and per-journey `requiredMode`). Non-material `CI6-LIVE-REPUBLISH-STEP` is answered by the explicit no-republish rule above.

### Cross-stage contract review

Completed separately against index revision 1 in [cross-stage-contract-review.json](stage6/cross-stage-contract-review.json): 11 findings; amended contract `validateContract` valid with zero issues. Material `S6-XC-02` (A6.8 argv lacked `origin-observations.spec.mjs`) and `S6-XC-09` (proof-search allowlist exceeded its budget) are resolved: A6.8 now lists all five specs and its four retained titles; the allowlist pins 352 exact files (budget 400) with per-case snapshot files only. Non-material `S6-XC-04`, `S6-XC-06`, `S6-XC-10`, `S6-XC-11` are resolved by the mechanism-source binding, the Stage 6 URL rule, the `cdt.stage5.comparison` / `cdt.stage6.sourceObservations` identities and the narrowed 73-path ownership. `S6-XC-08` downgraded D6-LIVE-ACTION to non-material (resolved by section 6). Both reviewers verified restored-C order, predecessor receipts and Stage 2/5 semantics are preserved.

`open-material` blocks implementation. Checker output in `stage6/readiness.json` records current blockers; it is not approval.

## Stage closure gate hook (required for staged work)

The canonical index records the literal executable hook: `node tools/cdt-recovery/scripts/check.mjs --stage 6 --contract docs/plans/customer-defect-trends-recovery/execution-contract.json --receipt /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-16-stage6/s6/closure-receipt.json --evidence-root /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-16-stage6/s6` from the kept worktree. Expected schema `cdt-stage-gate-result/v1`, status `ready`, gate `stage-evidence`, stageId `6`, exact approved plan/packet/contract SHA-256 and empty issues. `packetSha256` and `contractSha256` are null because no approved packet or r16 contract exists; the parent freezes them after approval. Null is an intentional preparation blocker, never a wildcard.

## Stages

**Integration branch:** `codex/cdt-recovery`. Stage 6 branch: `codex/cdt-recovery-s6`. Keep the new worktree; no main merge.

### Stage 6 — Deliver findings, causal dossiers and preventive-action tracking

**Milestone:** Supported findings lead into case investigations and reviewed action proposals, with proof, action application and later effectiveness kept distinct.

**Work items:** S6.1–S6.5. **Files touched:** exact `greenChange.files` ∪ RED-test ∪ bound-test paths in the canonical index (73 paths in `proposedOwnershipAmendment`). Directory grants do not substitute for that set.

**Verification — automated (blocking)**

| ID | Check | Command | Pass criterion |
|---|---|---|---|
| A6.1 | Findings envelope, ingest round-trip, refresh CLI, bundle validation | `npx vitest run …/test/investigation/findingsEnvelope.test.mjs …/test/runtime/ingestBundle.test.mjs …/test/runtime/cli.test.mjs …/test/analytics/releaseBundle.test.mjs …/test/investigation/observations.test.mjs` | Exit 0; five exact S6.1 titles discovered and passed; 6/67 observation persists with empty collections and typed readiness; the refresh CLI no longer writes the legacy `findings.json` stub. |
| A6.2 | Three typed collections through projection, API and render | `npx vitest run …/test/projection/findings.test.mjs …/test/projection/quantitative.test.mjs …/test/projection/releaseBundle.test.mjs …/test/http/investigation.test.mjs …/test/browser/render-findings.test.mjs …/test/browser/render-drawer.test.mjs` | Exit 0; six exact S6.2 titles; dossiers never shadow associations; no causal wording on association rows. |
| A6.3 | Four hypothesis tables and comparisons render | `npx vitest run …/test/analytics/hypothesisTables.test.mjs …/test/analytics/hypothesisInputs.test.mjs …/test/investigation/hypotheses.test.mjs …/test/analytics/uncertainty.test.mjs …/test/browser/metrics/comparisons.test.mjs` | Exit 0; five exact S6.3 titles; exclusions with reasons, RR null on zero comparator risk, exploratory label. |
| A6.4 | Prevention lifecycle gaps, linked-action join and action-state presentation | `npx vitest run …/test/prevention …/test/browser/render-prevention.test.mjs …/test/browser/investigation/render.test.mjs …/test/browser/investigation/linked-action.test.mjs …/test/http/prevention.test.mjs` | Exit 0; seven exact S6.4 titles including all existing QNT titles; six-node order unchanged; ambiguity reported, never first match. |
| A6.5 | Stage 6 fulfillment, capture and gate rejection tests | `npx vitest run tools/cdt-recovery/test/evidence/stage6Capture.test.mjs tools/cdt-recovery/test/evidence/stage6Fulfillment.test.mjs tools/cdt-recovery/test/evidence/gateClosure.test.mjs tools/cdt-recovery/test/cli/capture.test.mjs` | Rejects unattempted proof search, synthetic-as-live, expected-as-observed identity, fixture-as-live, missing/tampered fulfillment. |
| A6.6 | Proof-search CLI boundary | `npx vitest run …/test/runtime/caseProofSearch.test.mjs` | Dry-run zero reads; allowlist-only `node:fs` reads; typed dispositions; no publication. |
| A6.7 | Findings/actions browser journeys | `env CDT_RECOVERY_BROWSER_OUTPUT=…/playwright/customer-defect-trends-recovery/s6/findings-actions npx playwright test --config …/recovery/playwright.config.mjs findings-actions.spec.mjs --reporter=list` | Five exact titles discovered and passed in recovery-desktop and recovery-mobile; zero skips. |
| A6.8 | Retained surfaces | `env CDT_RECOVERY_BROWSER_OUTPUT=…/s6/regression npx playwright test --config … origins.spec.mjs origin-observations.spec.mjs investigation.spec.mjs applicability.spec.mjs metrics.spec.mjs --reporter=list` | Exit 0; four exact retained titles (six-node order, 24 metric dispositions, pinned applicability matrix, pinned origin observations) plus all discovered tests execute; no regression. |
| supplemental | Repository regression, whitespace | `npm test`; `git diff --check` | Exit 0; D6-SKIPS governs only the approved exact skip census; whitespace command is not a discovered test. |

Full literal argv for every row is in `stage6/contract-amendment.json` and the index `verification.commands`.

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to inspect | How to get there | Specific good result | Evidence |
|---|---|---|---|---|
| E6.1 | Findings → evidence → C → proposed action, plus labelled synthetic lifecycle | Actual `http://127.0.0.1:4320/?view=origins`: open the 6/67 observation and its members; follow BCIN-6936 into C and its tests node with the later 26.09 run; open the proposed action; open the synthetic case; repeat at 390×844 | Observation shows counts, scope and limitations; observation, association and mechanism carry distinct kind labels and member links; the later run is later evidence, not historical proof; proposed/approved/implemented/verified/effectiveness are separate states and nothing implies approval; C queue, six-node order and slots unchanged; synthetic evidence is labelled synthetic and candidate-isolated capture is never relabelled live. | Primary s6 `reviewed.html`, API JSON, trace, desktop 1440×1000 and mobile 390×844 PNGs, proof-search receipts, fulfillment receipt. |

A failed 4320 attempt remains evidence. The live instance serves the production CURRENT snapshot from a pre-Stage-6 checkout; Stage 6 performs no republish or restart to change that, so a live run that is unavailable or predates the candidate is recorded as such (`realInstanceAcceptance:false`, unresolved limit). The synthetic lifecycle journey exists only in the candidate-isolated run; observing it under `mode live` is a typed capture issue. Candidate-isolated capture demonstrates implementation only and requires explicit acceptance as such.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Supported findings (observation, association) presented with exact members and limits | A6.1, A6.2, A6.3, A6.7, E6.1 |
| Findings lead into case investigations with proof kept distinct from lineage or later tests | A6.2, A6.5, A6.6, A6.7 (`later-test-is-not-historical-proof`), E6.1 |
| Reviewed action proposals with proposal, approval, application and effectiveness distinct | A6.4, A6.7 (`proposed-action-is-not-approved`), E6.1 |
| Restored C structure and retained surfaces unchanged | A6.4, A6.7 (`restored-C-layout-remains-unchanged`), A6.8, E6.1 |
| Mandatory attempts (hypothesis eligibility, case proof search, action evidence) genuinely dispositioned | A6.5, A6.6, S6.5 fulfillment receipt, E6.1 |

## Compatibility and rollback

The findings envelope is additive: `analytics.json` keeps `investigation.sourceObservation/findings/dossiers` for existing readers; legacy `findings.json` adapts to completeness `unknown`; bundle version derives from content so envelope introduction publishes a new immutable version and a failed validation leaves the prior pointer intact. API fields are additive; the removed dossier precedence in `analytics.findings` is the Stage 2 deferred decision now owned by Stage 6. Prevention vocabularies are unchanged; the implementation record is additive and absent records read as not implemented. Rollback reverts Stage 6 presentation, adapters, capture and closure handlers while preserving review, proposal and trial event history, proof-search receipts, bundle pointers and human decisions. Stage 7 receives the selected version's exact evidence.

## Planning artifacts — dispatched revision digests (r16 bound)

| Artifact | SHA-256 |
|---|---|
| `stage6/implementation-plan.json` (file bytes; canonical `planSha256` `eaef9b5f05f78c824f00c5b9895564c20452297596a349aace9a07ba0e5b4266`) | `3c99f263bc068a54ca5d6d5191ca01270ab18c0b31d4b141e111769a51207bc0` |
| `stage6/contract-amendment.json` (r15 → r16, applied) | `edf8337ada5164379f999900e815910e7d0a88d9fda1981aceea1c5fd20c6610` |
| `stage6/proof-search-proposal.json` (D6-PROOF scope, approved) | `26d89317a5949cc91c0c5c08d71fd217de1ad6f7d94fa65c5bd60bf35a8b6c97` |
| `stage6/cold-implementer-review.json` (r1 findings normalised + `CI6-RECONCILED-R2`) | `58c53d8e8e5a37c7385250ce77f3856c1550168b799653bd7ce0ec5c7112fcb9` |
| `stage6/cross-stage-contract-review.json` (r1 findings normalised + `S6-XC-12`) | `f6f7bdf6e906a95ec01bbbc627c598c6696e8d4c4ede3991d859564727934d46` |
| `stage6/readiness.json` (`ready:true`, zero issues) | `f45e6f80434407cb674ac693281e2923509c124ce5b63194a5436109f8120253` |
| Base contract r15 | `27e0980c8ad133bb2755befcf0abcc32dc7ec6aada0c857f140b88eef464ce36` |
| Applied contract r16 | `d6617abbca5dfc1e5cad7b516a843c1fc65d2b3a30afffe2280ce58fd0c89083` |
| Dispatch packet (`packetDigest` / raw bytes) | `244bb5a11f131c89ca934752481aaa1b0a1f6992233b11ae4c6d0bdaff63abee` / `294627c13763d70d443726d575bc1465b48c91a5215cc173ace75342ca31afd2` |

Activation script and lineage copies (r15 bytes, `start-stage-result-r16.json`, `binding-summary-r16.json`, per-work-item packets) live under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-16-stage6/s6/dispatch/`. Any later revision must update this table.
