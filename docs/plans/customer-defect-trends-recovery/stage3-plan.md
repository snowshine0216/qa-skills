# Plan: Customer Defect Trends recovery — Stage 3

## Context (required)

Start only Stage 3 from `origin/codex/cdt-recovery` at `f60d590be0f7639e5f8fb2c0aba77a7ac3fe70f3`. The isolated worktree is `/Users/xuyin/.codex/worktrees/cdt-recovery-s3/qa-skills`, branch `codex/cdt-recovery-s3`. The Stage 2 worktree and its foreign edits remain preserved.

The published Stage 2 handoff, transition receipt and external terminal attestation were verified against Git: merge `f1bc23487c5956fce18049765ce1e9dd3fea1946`, terminal tree `3d5ab2524bf7a966df6af9ec97c47f851c0939f5`, and closed packet `621734121543d3aa154c82186059325ab97dffa86a74809f0335e8084114eaea`. Contract revision 10 has SHA-256 `7aab106fa5c1a73636fe81f288bf83ba838ec4c443bd6c294bf2303e2f75aa29`. The nine frozen planning inputs and 23 reference manifest members were hash verified. Missing copies were restored as untracked read-only inputs; this does not claim they are published.

Authority is the recovery plan, its data/UI specification §Stage 3, R06/R10/R11/R15, and the user's fresh Stage 3 instruction. Current source inspection confirms that `static/origins/render.mjs:renderPinnedCase` provides only the Stage 2 case handoff; no `http/cases.mjs`, materialized case packet or acquisition producer exists. Existing `http/originSources.mjs:readOriginSources` pins seven origin fields, and its `lineageRevision` is the digest of all origin read inputs. Existing delivery and CDA modules remain the authority for applicability and proof. The proposed canonical index records exact owners, tests and changes.

## Decisions likely to change (required)

| Decision | Chosen proposal | Alternative | Reversal cost |
|---|---|---|---|
| Contract ownership | Amend only Stage 3 ownership, verification and metadata declarations so the already scoped API, persistence, adapter and browser work can dispatch | Keep revision 10's two directory roots, which exclude required work | Packet/review rebinding; no product-data migration |
| Case publication | Immutable case versions beneath the existing snapshot, with a separate atomic per-case pointer; keep legacy evidence sidecars | Overwrite existing evidence sidecar or global publication | Reader/pointer migration; historical versions retained |
| Case context | Separate case identity from seven-field origin identity; project origin pins before calling the Stage 2 reader | Pass a case revision into an origin reader that expects null | API tests and consumers; otherwise every case request risks false 409 |
| Source and proof | Accepted source link, code role, artifact inclusion, deployment, activation and CDA proof remain distinct evidence claims | Treat source label, fixing PR or release membership as causation | Evidence must be reassessed if semantics change |
| Restored C | Queue, selected ticket, six ordered nodes, supporting evidence and proposed action; suppress the global summary strip only for Investigation | Add the rejected top investigation summary | UI and browser assertions, no evidence migration |
| Acquisition limits | Six exact pilots and finite request/time/file budgets, resumable receipts, explicit skipped and unavailable scope | Unbounded recrawl or infer a complete search from a missing provider | A new bounded run can extend evidence without rewriting old captures |

## Assumptions & open questions (required)

The six pilots are BCIN-6936, BCIN-6968, BCDA-9507, BCDA-8065, BCFR-4871 and BCED-4942. The production queue includes all customers in the selected report-build scope, including cases without a source or dossier. These six identifiers constrain acquisition and acceptance; they are not a hardcoded queue.

This is a proposed focused execution plan. Revision 10 remains unchanged during preparation. Its Stage 3 ownership currently lists only `static/investigation/` and `scripts/lib/investigation/`; an amendment is required before dispatching the broader work explicitly described by the approved stage. The amendment and final canonical index need approval under `docs/agents/implementation-plans.md`. The user has authorized starting this stage; preparation does not manufacture approval of a newly authored packet.

All new test titles are proposed and must be discovered after their RED tests are authored. Passing planning checks is not product verification. An unavailable artifact provider must name the inspected source/configuration and actual failure or absence; it cannot become a claim of an exhausted historical search. Stage 4 owns historical test/attempt acquisition, and Stage 6 owns causal/action completion.

## Out of scope (required)

Stages 4–7; new causal conclusions; automatic acceptance or actions; new metric formulas; production `CURRENT.json` writes; full refresh/recrawl; notification or external ticket writes; merging `main`; editing foreign QPO/CQT work or frozen authority copies. Stage 3 may publish validated additive case versions through its reviewed acquisition command.

## Numbered work items (required)

The canonical index is `docs/handoffs/evidence/customer-defect-trends-recovery/s3/implementation-plan.json`. Each item binds RED inputs/assertions, GREEN owners/callers/consumers, field identities, failure states, literal commands and rollback.

1. **S3.1 — Versioned case packet and read APIs** (R06, R10, R11): all six node IDs survive sanitized packet assembly and immutable publication; unknown-source tickets open without a family ID; mixed context is rejected and failed refresh retains the previous pointer.
2. **S3.2 — Bounded complaint/source acquisition** (R06, R10): reuse captured sources while keeping each complaint's judgment separate; persist real attempt outcomes and publish only verified packets.
3. **S3.3 — Code and artifact evidence** (R06, R10): retain PR/revision/file identities and evidenced change roles; preserve aggregate churn without inventing a file named `pr`; expose specific unresolved artifact relations.
4. **S3.4 — Restored investigation workspace** (R10, R11): bind actual queue and packet APIs to the frozen six-node hierarchy; preserve selected-case navigation and protect against delayed responses on desktop/mobile.
5. **S3.5 — Pilot capture and stage closure evidence** (R06, R10, R11, R15): add Stage 3 capture registration, produce six acquisition receipts and pinned API/browser evidence, present user review, then close only Stage 3 through the existing workflow.

Implementation order: S3.1 and S3.3 establish contracts; S3.2 consumes both; S3.4 follows S3.1–S3.3 and consumes the case API and source contracts; S3.5 consumes all four. Parent remains orchestrator and dispatches bounded code to the configured `implementer` role, GPT-5.6 Sol/high, with no model fallback.

## Planning readiness reviews (required)

The proposed acquisition budget is 90 provider requests and 900,000 ms elapsed, concurrency 1, at most one retry (charged to the same limits), six pilots, six source issues and twelve unique PRs. Jira receives at most 48 requests; GitHub at most 42. Comments are limited to three 100-item pages per issue, PR files to two 100-file pages, and exact-key searches to six single 100-result pages. Each skipped scope and observed continuation is retained; caps do not assert completeness. The persistent run manifest pins repositories, sources and budget before any request. Jira comments use individual `adapter.request` calls with explicit `startAt` offsets; a required test verifies comment 101 comes from the second captured page.

Source representation is explicit: Jira captures the complete returned provider JSON in canonical UTF-8 before extraction, and GitHub captures complete single-page `gh api` stdout before parsing. Their digests verify stored capture bytes; no HTTP wire-byte equality is claimed. Sanitized browser derivatives receive separate hashes. Bounded GitHub mode uses individual search, metadata and file requests; each page and retry is charged before transport.

### Cold implementer review

Completed independently against canonical digest `c9de8e3b77a95011ab517d7a1e9cc8d9d5f30d4e2f641f5a512abd65529c4075`; zero open material findings. Search pagination and Jira offset boundaries were clarified and rechecked. Report: `docs/handoffs/evidence/customer-defect-trends-recovery/s3/cold-implementer-review.json`.

### Cross-stage contract review

Completed separately against the same canonical digest; zero open material findings. Source capture representation, bounded GitHub transport and explicit Jira paging were resolved; origin/case pins, immutable storage, Stage 4/6 authority and discovery reconcile. Report: `docs/handoffs/evidence/customer-defect-trends-recovery/s3/cross-stage-contract-review.json`.

`open-material` findings block affected work. Passing the structural checker does not resolve a semantic finding or approve implementation.

## Stage closure gate hook (required for staged work)

The literal read-only hook is recorded in `stage3-contract-amendment.json` (proposed revision 11; candidate contract SHA-256 `fa95ed1f599478533952f45b4ff747fb722a58af95d9dbc465af71b95156e767`) and will be bound to the approved dispatch packet. Its argv is `node tools/cdt-recovery/scripts/check.mjs --stage 3 --contract docs/plans/customer-defect-trends-recovery/execution-contract.json --receipt /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-14-stage3/s3/closure-receipt.json --evidence-root /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-14-stage3/s3` from the Stage 3 worktree. Expected schema is `cdt-stage-gate-result/v1`, stage `3`, gate `stage-evidence`, status `ready`, empty issues, and exact approved plan/contract/packet digests. Unapproved or unknown digests are never represented as passing values.

## Stages (required for multi-stage work)

**Integration branch:** `codex/cdt-recovery`. This session executes only Stage 3 after its execution packet is approved; no next-stage dispatch.

### Stage 3 — Deliver the restored investigation workspace and code/artifact links

**Milestone:** Each pilot ticket opens the restored six-step investigation layout with evidence-backed introducing-source, code and affected-artifact relationships or a specific unresolved reason.

**Branch:** `codex/cdt-recovery-s3`.

**Files touched:** Exact existing/proposed paths are in the canonical index and amendment proposal. Frozen authority, reference source copies and foreign work are excluded.

**Work items:** S3.1, S3.2, S3.3, S3.4, S3.5.

**Verification — automated (blocking)**

| ID | Check | Command | Pass criterion |
|---|---|---|---|
| A3.1 | Case contracts, API and persistence | `npx vitest run skills/customer-defect-trends/scripts/test/investigation/casePacket.test.mjs skills/customer-defect-trends/scripts/test/investigation/caseProjection.test.mjs skills/customer-defect-trends/scripts/test/http/cases.test.mjs skills/customer-defect-trends/scripts/test/http/caseContext.test.mjs skills/customer-defect-trends/scripts/test/refresh/caseEvidence.test.mjs` | Exit 0; exact required tests discovered and passed; no skips |
| A3.2 proposed | Acquisition and code/artifact behavior | `npx vitest run skills/customer-defect-trends/scripts/test/evidence/complaint.test.mjs skills/customer-defect-trends/scripts/test/evidence/acquisitionReceipt.test.mjs skills/customer-defect-trends/scripts/test/runtime/acquireCaseEvidence.test.mjs skills/customer-defect-trends/scripts/test/runtime/caseAcquisitionBudget.test.mjs skills/customer-defect-trends/scripts/test/runtime/caseAcquisitionSources.test.mjs skills/customer-defect-trends/scripts/test/runtime/caseAcquisitionCli.test.mjs skills/customer-defect-trends/scripts/test/analytics/prDiffs.test.mjs skills/customer-defect-trends/scripts/test/investigation/codeEvidence.test.mjs skills/customer-defect-trends/scripts/test/investigation/containment.test.mjs skills/customer-defect-trends/scripts/test/delivery/artifact.test.mjs skills/customer-defect-trends/scripts/test/delivery/identityMap.test.mjs skills/customer-defect-trends/scripts/test/delivery/churn.test.mjs skills/customer-defect-trends/scripts/test/analytics/githubAdapter.test.mjs skills/customer-defect-trends/scripts/test/analytics/prHarvest.test.mjs` | Every bounded acquisition, role, identity, deduplication and fallback assertion passes |
| A3.3 proposed | Restored C on desktop/mobile | `npx playwright test --config skills/customer-defect-trends/scripts/test/browser/recovery/playwright.config.mjs investigation.spec.mjs origins.spec.mjs origin-observations.spec.mjs` | All declared journeys pass in both projects; no skips or fixture data in live capture |
| A3.4 proposed | Compatibility and capture guard regressions | `npx vitest run skills/customer-defect-trends/scripts/test tools/cdt-recovery/test` | Retained Statistics/origins/release behavior and live evidence guards pass |

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to look at | How to get there | Good result | Evidence artifact |
|---|---|---|---|---|
| E3.1 | All six pilot cases and frozen C comparison | `node tools/cdt-recovery/scripts/capture.mjs --stage 3 --url http://127.0.0.1:4320/` | Restored hierarchy/order, readable queue and controls on desktop/mobile; PR/revision links explain relevance; missing relationships state actual search outcome and next lookup; no top summary | Primary output `s3/` HTML, desktop/mobile PNGs, API/context hashes and six acquisition receipts |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Every pilot opens restored layout | A3.1, A3.3, A3.4, E3.1 |
| Introducing source, code and artifact relationships carry evidence | A3.1, A3.2, E3.1 |
| Unresolved relationships state a specific, truthful reason | A3.1, A3.2, A3.3, E3.1 |

Closure also requires the repository's relevant verification, independent implementation review, exact evidence acceptance, stage-to-integration topology and committed handoff. Use `ship` and `stage-done` at their decision points. Roll back Stage 3 readers/UI and compatible per-case pointers while retaining source captures, immutable versions, accepted lineage and all review history.
