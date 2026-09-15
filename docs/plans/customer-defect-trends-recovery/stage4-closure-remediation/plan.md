# Plan: Stage 4 closure remediation

**Status:** Approved for implementation. User approval `user-message:2026-09-15-approve-stage4-closure-remediation` binds D-A4.13-SKIPS and D-AMENDMENT-APPROVAL. Scope remains the existing S4.1–S4.6 milestone.

## Context (required)

The six pilot dossiers must distinguish historical applicable tests and actual executions from later, unrelated or unavailable evidence, with auditable coverage cells. Stage 4 code and evidence already exist in the Stage4 worktree, based on HEAD `1c896b172825baa9532535c1a86c43a1018472c3`; historical approvals remain bound to their original digests.

The independent ownership audit binds active contract revision 12 and the existing dispatch packet. Its three exported-function reproductions confirm:

- `stage4ObservedIdentity.mjs:projectObservedAssetSet` fills missing observed index/script/style entries with expected identity values.
- `historicalFamilyReceipts.mjs:historicalFamilyReceipt` treats later planner-only rows as execution capture and supplies complete scope and fixed counts without measured provenance.
- `historicalExecutions.mjs:listHistoricalExecutions` discards directory/file search truncation and reason before lookup/publication.

The independent audit is in primary output `customer-defect-trends/recovery/2026-09-15-stage4/s4/continuation-2026-09-15/ownership-audit.json`, SHA-256 `25effb169fcae96e0aa699d8af2765f082676f96ba9e262761b1dea22d2bc53a`. Its `ownership-reproductions.mjs` harness ran successfully on Node v25.8.1. The ownership projection beside this plan preserves that audit's 19 exact path mappings: 17 existing Stage4 responsibilities and two predecessor fixture/test drift repairs. Valid journal-derived execution attempts are retained evidence.

Four retained receipts (planner/execution for BCIN-6936 and BCIN-6968) say captured/complete and have fixed counts with no digests. R2 reconciles those claims against retained originals before deciding which specific status/count is wrong; their existence alone does not prove every claim false.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Observed identity | Preserve complete actual set including extras; exact set comparison against independent expected set | Fill observation gaps from expected bytes | Low code cost; dependent capture evidence must be recaptured |
| Search provenance | Add bounded executionSearch through real lookup and persisted testEvidence; incomplete search remains unknown | Infer execution completeness from captured rows or planner search | Reader compatibility tests and new derived revisions |
| Receipt measurements | Measured family counts/digests, explicit null when old telemetry is unavailable, incomplete scope retained | Fixed one-request/page/item receipt | Reconcile old evidence and retain supersession chain |
| Closure authority | New amendment and digest-bound approval/reviews; prior approvals historical | Transfer old approval onto changed claims | New metadata/evidence acceptance |
| Repository regression | Proposed exact 20 unrelated skips only; run recall opt-in, zero failures and zero skipped mandatory Stage4 titles | Strict zero total skips | User scope decision: broader legacy fixture/external service work |

## Assumptions & open questions (required)

- No new feature, provider acquisition, recrawl, global CURRENT write, Stage5, main merge or protected foreign change is authorized.
- Parent diagnostics isolated fixture-copy failures to Git automatic maintenance repacking new fixture repositories during copy. Command-local Git maintenance suppression is established; no qa-browser-test product/helper repair is planned. The exploratory full umbrella was interrupted (exit143) because confirmed product fixes remain; no full-suite pass is claimed. The affected five suites pass 20/20 with maintenance.auto=false alone.
- The recall opt-in passes 13/13 locally. **User-owned material D-A4.13-SKIPS:** approve a digest-bound census of only 12 unavailable BCIN-8194 legacy fixture tests plus 8 external `FIX_TRACKER_LIVE` tests for A4.13, with zero failures and zero skipped mandatory Stage4 titles. The exact title/source-hash census and environment are bound in [skip-policy-proposal.json](skip-policy-proposal.json). Strict zero skip instead needs broader authorized scope.
- **User-owned material D-AMENDMENT-APPROVAL:** approve this final amendment/index after both independent reviews. Prior implementation/E4.1 approvals do not automatically transfer.
- New R1/R2 test titles are **proposed**, not yet discovered or executed. R3 binds unchanged existing discovered validator tests; its RED signal is the actual 19-path ownership audit, not a new failing test. RED execution must demonstrate the regression in real exported functions/consumer paths before code changes; discovery receipts will replace proposal-only status.

## Out of scope (required)

New historical research, replacing original source bytes, redesigning evidence schemas unrelated to missing provenance, changing applicability rules, changing product navigation, rewriting original attempts, and weakening stage gates. Only bounded nullable measurement handling for historical family receipt kinds is proposed in the shared builder.

## Numbered work items (required)

Amendment ledger: [work-items.json](work-items.json), schema `implementation-plan/v1`. S4.R1–S4.R3 are remediation traceability IDs only. Active contract/dispatch IDs stay S4.1–S4.6; merge approved refinements into the original six-item canonical index before rebuilding metadata. Never dispatch this three-item ledger as the active stage.

1. **S4.R1 — Preserve actual observed capture identity.** Trace S4.6/R15. Test direct projection and real `executeProductionCapture` persistence path; absence/conflict must reject capture.
2. **S4.R2 — Preserve execution search and truthful family receipts.** Trace S4.1/S4.3/S4.4/S4.5/R15. Test real local execution listing, lookup assembly, family receipt writes and pinned publication reads. Preserve original evidence while propagating incomplete status/reason. Audit all 30 receipts and publish hash-linked corrected derived versions where required.
3. **S4.R3 — Prepare versioned ownership and verification binding.** Trace S4.1–S4.6/R15. Add the audited exact path mapping, proposed regression discovery and explicit skip policy to candidate metadata. Existing dispatch/closure validators and tests remain unchanged. The actual audit is the failing metadata signal; no new gate tests or production behavior are proposed.

## Planning readiness reviews (required)

### Cold implementer review

Completed independently in [cold-review.json](cold-review.json), bound to canonical index `cd8b58bf68dade56036196e34bc7d2602e0479a93946c461c0ddf026803a097f`. Five technical findings are resolved at planning level; only the skip-policy and amendment-approval decisions remain open material findings.

### Cross-stage contract review

Completed separately in [cross-review.json](cross-review.json), bound to the same canonical index. Four contract findings are resolved at planning level; the same two user decisions remain open material findings. These reviews do not authorize implementation or accept stage evidence.

## Stage closure gate hook (required for staged work)

Retain the existing read-only Stage4 gate interface. R3 prepares `closure-hook.json` only after the final candidate contract/index digests, receipt revision and independent reviews are bound. This draft deliberately contains no fabricated ready result or digest. Until the exact hook is materialized and approved, dispatch/closure is blocked.

Literal argv shape from the existing validator: `node tools/cdt-recovery/scripts/check.mjs --stage 4 --contract <approved-versioned-contract> --receipt <new-stage-receipt> --evidence-root <primary-evidence-root>`. The actual packet must store a literal argument array and exact cwd, contractPath, receiptPath, evidenceRoot and expected typed result (`cdt-stage-gate-result/v1`, ready, stage 4, stage-evidence, all three digests, empty issues). Parent must not execute a placeholder shell string.

Concrete proposed revision13: [contract-amendment.json](contract-amendment.json). It binds the 19 audited additions, every R1/R2 repair owner, the exact20 skip proposal, confirmed maintenance environment, and complete canonical packet rebinding. Active revision12 remains unchanged.

## Steps

1. Resolve both independent plan reviews and user skip-policy decision; bind final candidate metadata. R3 preparation precedes implementation authorization; its post-fix evidence fields remain pending until R1/R2 verification exists.
2. Obtain explicit approval of the final amendment/index and activate matching metadata via existing workflow. Dispatch bounded R1 and R2 implementers with exact owned files and mandatory RED/GREEN tests.
3. Run direct and persisted-consumer tests. Run amended Stage4 A checks and repository regression with confirmed command-local maintenance environment; preserve real logs and exact test title/skip census.
4. Reconcile retained receipts from original bytes only. Save new revision artifacts with predecessor digests; publish corrected pinned case/lookup projections if claims changed. No accepted evidence overwrite.
5. Rebuild capture identity; recapture affected E4.1 desktop/mobile journeys and review report. Request fresh affected acceptance, then invoke the approved read-only gate and close Stage4 only through ship/stage-done.

## Verification (required)

### Automated checks (blocking)

| ID | Check | Command | Pass criterion |
|---|---|---|---|
| AR1 | Actual observed identity | `npx vitest run tools/cdt-recovery/test/evidence/stage4ObservedIdentity.test.mjs tools/cdt-recovery/test/evidence/stage4Capture.test.mjs tools/cdt-recovery/test/evidence/stage4Identity.test.mjs` | Proposed R1 titles discovered; zero failures/skips; missing/conflicting identity rejected in actual entry |
| AR2 | Search/provenance persistence | `npx vitest run skills/customer-defect-trends/scripts/test/runtime/historicalExecutions.test.mjs skills/customer-defect-trends/scripts/test/runtime/historicalFamilyReceipts.test.mjs skills/customer-defect-trends/scripts/test/runtime/historicalAcquisitionSources.test.mjs skills/customer-defect-trends/scripts/test/runtime/publishCaseTests.test.mjs skills/customer-defect-trends/scripts/test/evidence/lookup.test.mjs skills/customer-defect-trends/scripts/test/evidence/acquisitionReceipt.test.mjs` | Proposed R2 titles discovered; zero failures/skips; available source/attempt IDs preserved and unknown search survives persisted reads |
| AR3 | Versioned metadata boundaries | `npx vitest run tools/cdt-recovery/test/contract/dispatch.test.mjs tools/cdt-recovery/test/contract/schemaAmendments.test.mjs tools/cdt-recovery/test/evidence/gateClosure.test.mjs` | Stale identity/ownership/approval/evidence substitutions rejected; valid fixture metadata accepted structurally |
| AR4 | Structural index | `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/customer-defect-trends-recovery/stage4-closure-remediation/work-items.json --root /Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills` | No structural defects; only explicitly recorded material user decisions may remain before approval; ready required before dispatch |
| AR5 | Repository suite | `npm test` | Zero failed, exact mandatory Stage4 titles passed and unskipped; residual skip census accepted only if user approves D-A4.13-SKIPS; command-local maintenance.auto=false and CLARIFICATION_RECALL_CORPUS_GATE=1 bound in contract-amendment.json; preserve inherited Git config entries |

These supplement retained A4.1–A4.13 obligations; no existing mandatory title is removed. Primary source logs/reports go beneath the primary checkout output root. Any tracked verification JSON beside this plan is a sanitized immutable receipt projection with underlying source digest references.

### Eyeball checks (human, evidence pre-captured)

| ID | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| ER1 | Corrected six-pilot historical/test evidence | Parent-generated revised primary Stage4 code-test report and capture revision, reached from the amended receipt manifest | A reader can distinguish bounded/unavailable search from execution evidence, explain later 26.09 rows separately, and inspect source-family provenance without implying exhaustive testing | New hash-bound E4.1 HTML/PNG/capture receipt; prior accepted artifact retained |

### Coverage map

| Milestone claim | Proven by |
|---|---|
| Capture identity is independently observed | AR1, ER1 |
| Available attempts survive incomplete search; source families stay distinct | AR2, ER1 |
| Closure binds exact owned changes and current verified evidence | AR3, AR4, AR5 |
| Existing six-pilot milestone and historic acceptance remain auditable | Retained A4 requirements, AR2, ER1 |

## Rollback

Revert only the bounded code/metadata delta and retain every original/revised source, receipt, attempt and acceptance digest. Superseded or contradicted claims do not regain validity on rollback. No global CURRENT write and no deletion of prior evidence.
