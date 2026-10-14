# Planning readiness reviews — revision 2

Two independent subagents reviewed the plan, focused contracts and work-item index against the user requirements and baseline `a9a7a72`. Neither authored these plan files. Both returned findings before revision 2, then independently re-reviewed the proposed resolutions. These are planning dispositions, not executed implementation evidence or user approval.

## Cold-implementer review

| Issue | Items | Material issue found in revision 1 | Revision 2 resolution evidence | Disposition |
|---|---|---|---|---|
| CI-01 | S1.1–S1.3 | Latest-only checkpoint could overwrite a blocker; response/ack undefined | `contracts.md` §2: immutable spool, contiguous receipt, durable control response/ack, append-before-ack replay; S1.1 test expanded | resolved |
| CI-02 | S1.1/S1.2/S2.2 | Readiness/diagnosis/reprobe had no real identity, artifact or dispatch owner | §2a common auxiliary kind/manifest/container and actual lifecycle owners; S1.1 foundation and public round-trip tests | resolved |
| CI-03 | S2.1/S2.2/S3.1 | Behavioral finding would be dropped/flattened by ErrorSignal triage | §4 separate behavioral result/store with exact fingerprint, Stage-8/9/report owners and parent confirmation authority | resolved |
| CI-04 | S1.1/S1.2/S2.2/S3.1 | Budget formula, reservation and action enforcement ambiguous | §4 exact planned-agent-time denominator/formula, durable reservations/settlement, action gateway, explicit admitted-command guarantee and overshoot limits | resolved |
| CI-05 | S1.1/S1.2/S3.1 | Policy adoption/disable publication could race dispatch or be half-written | §1 named repository/CLI/init owners, locked atomic pointer, inert preparation, actor/lease exclusion and disable transition | resolved |
| CI-G1 | S1.1 | Existing workflow requires a compatible closure hook | Explicit declared implementation-entry prerequisite; confirmed unavailable in current CDT-specific executable | retained prerequisite; not a hidden design omission |

Reviewer conclusion after revision 2: CI-01 through CI-05 resolved at planning level; no new substantive contradiction found. G1 remains an implementation-entry block. Runtime choices are proposed by the plan author under R1–R5; spending defaults require user plan approval.

## Cross-stage contract review

| Issue | Items | Material issue found in revision 1 | Revision 2 resolution evidence | Disposition |
|---|---|---|---|---|
| XS-1 | S1.1–S1.3 | Checkpoint overwrite breaks no-lost-observations claim | §2 immutable spool/receipts/replay plus exact CLI/test ownership | resolved |
| XS-2 | S1.1/S1.2 | Prepared manifests could book after blocker; lock ordering unspecified | §2 dispatchAdvanceLock -> commitLock, shared `markUnitDispatched`/`dispatchBatch` boundary, claim reuse, race tests | resolved |
| XS-3 | S1.2/S2.2/S3.1 | Exploration IDs cannot pass existing planned-unit guards and containers | §2a explicit auxiliary adapter across identity/booking/observation/commit/termination/screenshot/usage owners; planned guards preserved | resolved |
| XS-4 | S1.2/S1.3 | Successful controller reprobe cannot clear existing sticky v3 pause | §2 provenance-bound pause causes, selective resolution, legacy mapping, derived pending events and replay suppression; v3 adapter assigned | resolved |
| XS-5 | S2.1/S2.2/S3.1 | Behavioral fingerprints/fields lost in downstream consumers | §4 typed behavioral store, new fingerprint branch, exact triage/report consumers and real-chain tests | resolved |

Reviewer conclusion after revision 2: XS-1 through XS-5 resolved at planning-contract level; no new material contradiction in the focused review. Proposed test paths match current Vitest/Playwright discovery. Browser tests must explicitly capture to the QBT evidence root because root Playwright defaults target knowledge-ops output.

## Structural verification and entry status

The installed `implementation-plan/scripts/check-readiness.mjs` returned `ready: true`, `issues: []`, `reviewItems: []`, `semanticReviewRequired: true` after both authored revisions. Independent semantic review is recorded above. The final checker result is saved under the primary checkout at:

`output/qa-browser-test-enhancement/BCIN-9446/runs/20260922-structural-plan/reports/planning/readiness.json`.

**The structural plan is delivered for review. Implementation is not authorized or unconditionally ready.** It still requires user approval and G1: an approved QBT-compatible closure hook/packet or an explicit revision of the repository workflow rule. The checker does not establish that prerequisite, execute proposed RED tests, or prove exploratory effectiveness.
