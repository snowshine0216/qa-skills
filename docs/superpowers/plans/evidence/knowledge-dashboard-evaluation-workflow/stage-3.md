# Stage 3 evidence — review bundles, governed glossary, and journey journal

Status: verified; ready for pull request

## Branch provenance

- Branch: `codex/knowledge-dashboard-eval-s3`.
- Base: merged Stage 2 main commit `891126007d3df63d296657eee2c51c3f496c0425`.
- Stage 2 closure was committed first as `ca3dc0a1` so the cross-stage ledger remains durable.

## Delivered behavior

- The dashboard builds 25 governance units from the active corpus: 17 owner-scoped domain proposal bundles and eight atomic golden bundles with all seven required components.
- Pure policies also cover operational, cross-functional, and XMind-waiver units; ownership remains `strategy-knowledge`, `qa-plan-gap-miner`, or golden admission as appropriate.
- Golden approval fails closed unless XMind lineage, all attachment roots, internal-node roles, terminal-leaf dispositions, glossary currency, adjudication, component digests, and the real `qa-plan-orchestrator` reference-plan template are complete.
- Approve, reason-required Reject, and Feedback append digest-bound events but remain `not-applied`; individual source and golden component previews are feedback-only.
- A hash-chained journal validates its tail before reads or writes, serializes concurrent appends, deduplicates repeated previews, filters by run/artifact/type, and emits one `review.stale` event when a reviewed bundle digest changes.
- The output-owned glossary projection supports preview-before-save insert/update/archive, optimistic digest concurrency, versioned snapshots, reviewer/reason audit, active/archived state, affected-candidate calculation, and pending-apply status. Hard delete, duplicate tokens, invalid tokens, and stale updates fail.
- Only candidate bundles that matched the changed abbreviation are marked stale; raw XMind bytes, the committed glossary, live knowledge, XF files, active golden manifest, and evaluator baseline never change.

## TDD log

- RED: three missing governance modules prevented all bundle, journal, and glossary suites from loading. GREEN: 13 tests passed.
- The first GREEN run surfaced an unhandled rejected cleanup promise in glossary serialization despite passing assertions; serialization cleanup was changed to a handled two-branch promise and the suite became clean.
- RED: decision event grammar emitted `review.rejectd`; the event mapping was made explicit and 15 tests passed.
- RED API: all four governance routes returned 404. GREEN: 25 bundles, blocked golden approval, proposal decision, output-only glossary mutation, and journal routes passed.
- RED browser: Reviews/Glossary/Journey controls did not exist. The first UI pass exposed lost review-reason state and incorrect update tense; both were corrected and three governance journeys passed.
- Accessibility RED: Reviews overflowed by 114 px at 768 px in both themes, then by 101 px after the first grid fix. Element diagnostics isolated the long bundle heading/title row; the final bounded/flex-wrapped layout has zero overflow.
- Integration RED: the full repository inherited two failures from main because the offline execution-contract benchmark omitted the now-required `date-time` format on `captured_at`. The benchmark assignment was brought to the canonical schema; its 10 tests pass and the downstream route assertion is reachable again.
- Large-corpus RED: the 2.9 MiB BCDA hierarchy proved that a UI preview cannot also be the admission input. The artifact reader now keeps 512 KiB previews while using a separate confined, non-truncating 16 MiB review read; the full JSON parses, exceeds 1,000 nodes, and retains the same whole-file digest as the preview.

## Automated verification

| Gate | Result | Evidence |
|---|---|---|
| A1 review readiness/governance | PASS | `reviewBundles.test.mjs` and `reviewDecisions.test.mjs`; all five unit types, owners, stale/digest/reason/readiness rules |
| A2 journal integrity/projections | PASS | Concurrent chain, filters, preview dedupe, corruption refusal, stale event |
| A3 API security/non-publication | PASS | Exact mutation schemas, localhost origin, CSP/path guards, no publish endpoint, governed bytes unchanged |
| A4 browser review journeys | PASS | Complete dashboard browser regression: 18/18, including three Stage 3 journeys |
| A5 QA-plan template gate | PASS | Real reference-plan validator, admission gate, and bundle readiness tests |
| A6 glossary lifecycle | PASS | Preview/insert/update/archive, versioning, stale/duplicate/invalid rejection, affected-only candidate staleness |
| Complete hierarchical admission input | PASS | BCDA large hierarchy remains preview-bounded but review-complete; digest parity proved |
| Main integration regression | PASS | `executionContractShadow.test.mjs`: 10/10 after canonical `captured_at` schema repair |
| Accessibility | PASS | 11 views × dark/light = 22 checks; zero serious/critical findings and zero horizontal overflow |
| Functional size/whitespace | PASS | 20 dashboard library/static modules, zero violations; `git diff --check` clean |
| Full repository gate | PASS | 1,495 Vitest files passed (one skipped), 17,609 tests passed (12 skipped); isolation 12/12; Bats 151 with two skipped; cleanup 13/13 |

The non-publication test computes one digest across `knowledge/_catalog.json`, the complete `knowledge/cross_functional` tree, `cases/golden-plans.json`, and `baselines/golden-baseline.json`. That digest remains identical after approve, reject, and feedback decisions. The committed company glossary bytes also remain identical after dashboard glossary mutations.

## Eyeball evidence

All runtime evidence is under `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s3/`:

- `knowledge-xf-review.png` — domain bundle owner, digest, readiness, components, decisions, and non-application notice.
- `golden-review.png` — seven-component atomic golden with exact blockers and disabled approval.
- `glossary-lifecycle.png` — versioned entry, active/archived state, preview-before-save, pending-apply boundary.
- `journey-timeline.png` — review and glossary events with type filtering and valid chain metadata.
- `a11y.json` — all 22 theme/view checks and the final zero-overflow result.

## Coverage map

| Milestone claim | Proof |
|---|---|
| Every promotion type has an owner and readiness policy | A1 and owner policy fixtures |
| Golden decisions are atomic and template-gated | A1, A5, golden screenshot |
| Decisions are digest-bound but never publishing | A1, A3, governed tree digest, knowledge screenshot |
| Glossary lifecycle is reviewed and reproducible | A6, glossary screenshot, committed-byte parity |
| Only affected candidates become stale | A6 affected-candidate test |
| Journey is append-only, valid, filterable, and visible | A2, A4, journey screenshot |
| Governance views remain accessible and responsive | accessibility report and full browser suite |

## Pull request and merge

- Pull request: [#630](https://github.com/xuyin_mstr/qa-skills/pull/630).
- Feature commit reviewed and pushed: `f5e0dbf0a78f34b997864d7bf9a9dc27b917c74e`.
- Pre-push gate: 130 files and 2,336 tests passed.
- GitHub reported the PR `CLEAN` and `MERGEABLE` with no pending status checks.
- Squash merge commit on `main`: `31404236510b482f814caa90d8c11f6c388494c0` at `2026-08-04T07:25:49Z`.
- The authoritative main worktree fast-forwarded to the same merge commit before Stage 4 began.
