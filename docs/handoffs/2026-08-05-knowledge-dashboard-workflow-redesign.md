# Knowledge Dashboard Workflow Redesign Handoff

## Goal

Implement the approved five-stage workflow redesign in
`docs/superpowers/specs/2026-08-05-knowledge-inventory-dashboard-workflow-redesign.md`
using
`docs/superpowers/plans/2026-08-05-knowledge-inventory-dashboard-workflow-redesign.md`.
Each stage is delivered in a separate pull request to `main`, with automated,
interaction, and curated visual evidence preserved before merge.

## Stage status

- Baseline documentation PR: #643, merged to `main` as
  `ec4866928a65b1a4bc15b3a3b87ebbf332f3f33d`.
- Just closed: Stage 4 — Dedicated Golden Plans destination, PR
  [#653](https://github.com/xuyin_mstr/qa-skills/pull/653), merged to `main`
  as `ab65c998b1e7c7bf3abedecf6fd071b8dac33c83`.
- Stage 5 — Guarded apply, accessibility, and release verification, PR
  [#658](https://github.com/xuyin_mstr/qa-skills/pull/658), merged to `main` as
  `b31bd840dc69c3b0277f0a3248e7388d685d8829`.
- Current stage: Knowledge Dashboard Regression Recovery Stage 4 is complete.
  Recovery PRs [#659](https://github.com/xuyin_mstr/qa-skills/pull/659),
  [#660](https://github.com/xuyin_mstr/qa-skills/pull/660),
  [#661](https://github.com/xuyin_mstr/qa-skills/pull/661),
  [#662](https://github.com/xuyin_mstr/qa-skills/pull/662),
  [#663](https://github.com/xuyin_mstr/qa-skills/pull/663),
  [#664](https://github.com/xuyin_mstr/qa-skills/pull/664), and
  [#665](https://github.com/xuyin_mstr/qa-skills/pull/665) are already merged.
- Final recovery PR [#666](https://github.com/xuyin_mstr/qa-skills/pull/666)
  merged to `main` as `32b973453a35a20824b6cb9c6a39d1ef06d63c04`; the
  provenance follow-up branch is recording the fetched-merge smoke below.
- Recovery merge ledger, verified with `gh pr view <number> --json
  mergeCommit,mergedAt`: #659 → `183e67bca342a79803092654747d5d5f4d0f0ed9`,
  #660 → `f3627a81ee2d03d2303d137ba7f1e8388b32e054`, #661 →
  `c4712bf32dbfde02a07599dff752d1127a81cb0f`, #662 →
  `e1413d8ef53f19d26428bc3c110c9b718341eb2b`, #663 →
  `5f776a29192278eaa2af6ac865e2f9e74b3a6c16`, #664 →
  `4f9136c8b3fec3021266752fad97ed88b8c87aa3`, and #665 →
  `77e6ff5b03796ae220fa132e116f9a8c76621e72`.
- Milestone: Approved promotions can be applied only by a crash-safe,
  concurrency-safe command in a non-protected feature worktree, the dashboard
  reconciles pending/applied/active states truthfully, and the full application
  passes repository, browser, accessibility, responsive, and evidence gates.
- Current branch: `codex/knowledge-dashboard-regression-s4-provenance`.
- Stage 5 original base SHA: `ab65c998b1e7c7bf3abedecf6fd071b8dac33c83`.
  The final latest-main integration base is
  `0998dba9e60173be45850c5954ba87f6a8153bdc`.
- Current pre-release-record evidence head:
  `496c150762e41c287f3254ff14ba177a7d4c43c4`. Its source capture head is
  `3a5e6d9943335f8bc30a0b180e41a1276235a143`.
- Current release version: `0.16.33.0`.
- Stage 5 delivery and Regression Recovery Stage 4 are complete. The remaining
  provenance follow-up records the fetched merge and final smoke only.
- Integration branch: `main`, by explicit user instruction.
- Worktree: `/Users/xuyin/.codex/worktrees/2e43/qa-skills`.

## Environment and durable paths

- Runtime: Node.js 25.8.1; repository minimum is Node.js 22.
- Dependencies are installed in the retained worktree.
- Dashboard URL: `http://127.0.0.1:4319/`.
- Mutable dashboard workflow state remains under the configured state root.
- Working Playwright evidence:
  `output/playwright/knowledge-dashboard-workflow/stage-<N>/`.
- Curated tracked evidence:
  `docs/stage-evidence/knowledge-dashboard-workflow-s<N>/`.
- SDD recovery ledger:
  `.superpowers/sdd/2026-08-05-knowledge-inventory-dashboard-workflow-redesign/progress.md`.

## Completed

- The specification and implementation plan were reviewed, committed, pushed,
  and merged through PR #643.
- Baseline full repository verification passed at the Stage 1 base: 1,517 test
  files passed with 1 skipped; 17,854 tests passed with 12 skipped; 12
  isolation suites, 151 Bats checks, and 13 cleanup checks passed.
- Stage 1 Task 0 initialized this handoff before the first red test.
- Stage 1 Task 4 review round 4 now commits async success against post-await
  state, clears artifact/support-owned errors when retries start, and preserves
  newer modal and legacy-preview feedback intent when an older request settles.
- Stage 1 Task 4 review round 5 removes the reproduced 390×844 artifact-dialog
  overflow: long proposal IDs wrap, all three tabs remain visible, and the
  Review & feedback control is reachable without horizontal scrolling.
- Stage 1 Tasks 1–5 are implemented and reviewer-clean at tested build
  `775e79f47b8c6a2effc0f46f2afb42cee621b4e9`. The final A1–A5 gate passed,
  and all four exact-build screenshots were inspected and copied to
  `docs/stage-evidence/knowledge-dashboard-workflow-s1/` with checksums and
  provenance in `manifest.md`.
- The Stage 1 complete-branch review's four blocking findings are fixed: a
  durable feedback claim now reconciles after the artifact changes, proposal
  provenance is explicit, deferred feedback completion is safe after modal
  close or artifact switch, and blank statuses normalize to `draft`. The fresh
  final gate passes 705 browser tests and 17,993 Vitest tests.
- Stage 1 PR [#649](https://github.com/xuyin_mstr/qa-skills/pull/649)
  merged to `main` as `ed1ac490e192ccacb514858513c950a8aa8afe35`.
  The preserved post-merge smoke passed 27/27 tests and is attached to the PR.
- Stage 2 branch `codex/knowledge-dashboard-evaluation-domain-s2` starts from
  merged Stage 1 commit `ed1ac490e192ccacb514858513c950a8aa8afe35`.
- Stage 2 PR [#650](https://github.com/xuyin_mstr/qa-skills/pull/650)
  merged to `main` as `6b4e448bddbf967e994c5af2652e0a0d98ec2bc5`.
  The preserved post-merge smoke passed 74/74 tests and is attached to the PR.
- Stage 3 branch `codex/knowledge-dashboard-evaluation-lifecycle-s3` starts
  from merged Stage 2 commit `6b4e448bddbf967e994c5af2652e0a0d98ec2bc5`.
- Stage 3 Task 1 adds the trusted three-argument single-case runner for Phase 0
  and Phase 4.5. It normalizes the raw executable definition, exposes its
  canonical digest, evaluates exactly one case with the existing mutation and
  network guards, and remains compatible with the existing result/report/trace
  writer. Golden and aggregate selectors fail before definition inspection.
  Immutable replay-manifest suite/digest matching remains explicitly scoped to
  Task 2, where that manifest first exists.
- Stage 3 Task 2 adds the trusted replay adapter and durable replay repository.
  Governed and immutable-draft requests are exact UUID-bearing unions; suite
  and executable definition come only from the catalog/draft repositories.
  Inputs are staged, fsynced, and atomically installed before the runner, with
  suite/digest binding checked again on read. Exact request retries return the
  existing job, changed reuse conflicts, and failed/interrupted retries create
  a fresh job with byte-identical definition input plus `retry_of`.
- Replay completion is persisted before its stable Activity event. Exact
  request retry and startup both reconcile a missing Activity append without
  duplicating the event. The shared global lock records host, PID,
  process-start identity, operation ID/type, and token; startup reclaims only
  proven stale same-host owners, preserves live/unverifiable owners, and marks
  orphaned jobs interrupted/retryable without changing immutable input.
- Replay HTTP routes now return 202 created, 200 exact existing, structured 409
  request/busy conflicts, and 422 for non-retryable targets. The fresh Task 2
  gate passed 49 focused tests, 284 dashboard tests, 76 corpus tests, and the
  complete 18,092-test repository gate plus all auxiliary checks.
- Stage 3 Task 3 persists digest-bound promotion packets and terminal review
  decisions without mutating governed definitions. Eligibility accepts pass or
  fail evidence only from the exact draft revision; proposal and approval both
  revalidate the governed base, case-ID availability, replay binding, and one
  effective promotion invariant. Atomic request and decision claims make
  concurrent create/approve/reject calls deterministic and idempotent.
- Stage 3 Task 4 separates governed replay, inactive draft save, draft replay,
  and promotion review in the Evaluation lifecycle. Persisted result cards name
  the definition origin, suite, digest, run ID, and outcome. Approval is shown
  as pending guarded apply and never as active. Golden cases remain absent from
  retrieval evaluations pending their dedicated Stage 4 destination.
- The Stage 3 complete-branch audit closed durability and UI gaps before
  evidence capture: replay journals/jobs now validate filename identity and all
  immutable request, effect, input, base, result, digest, and summary bindings;
  promotion evidence is tied to the exact draft ID; terminal drafts expose an
  exact-predecessor successor workflow; review buttons bind the visible packet;
  stale asynchronous responses cannot replace another modal; and deferred
  initial focus cannot steal and silently discard a fast operator edit.
- The ship review then hardened the remaining failure boundaries: only latest
  draft revisions may be proposed or approved; promotion digests bind the full
  replay snapshot; first-publication crash debris is recovered only when its
  complete topology proves it is managed; repeated replay-lease cleanup is
  retried or surfaced as a structured actionable error; background failures
  cannot become unhandled rejections; unchanged mutation retries retain their
  idempotency IDs; and timed-out status reads abort the underlying request.
- The final recovery review additionally scopes replay retries to the active
  modal, clears only catalog-observed jobs, retains lease cleanup across every
  post-acquire pre-execution failure, and tags new artifact generations with
  ownership markers so recovery can clean only positively managed debris.
- Stage 3 PR [#651](https://github.com/xuyin_mstr/qa-skills/pull/651)
  merged to `main` as `b0b21d4894bad3cc6194566f9f574618a028b089`.
  Its post-merge smoke ran on that fetched merge commit, passed 160/160 replay,
  promotion, and API tests, and is preserved in the merged PR comment and at
  `output/playwright/knowledge-dashboard-workflow/stage-3/post-merge-smoke.txt`.
- Stage 4 Tasks 1–4 are implemented and independently reviewed. The dedicated
  Golden Plans catalog lists all eight current cases separately from nine
  skipped sources; its detail modal exposes deterministic origin/use semantics,
  an honest unavailable-comparison placeholder, six JSON components, and the
  reference plan with every disclosure open by default. Missing, malformed,
  oversized, and structurally invalid components remain isolated from readable
  siblings.
- Stage 4 browser ownership fixes prevent late case responses from reopening or
  replacing a newer Golden modal. Exact component viewers expose complete,
  partial, or truncated state, remain keyboard focusable, and restore focus
  through nested close paths. The final Stage 4 browser matrix passed 812/812,
  and the static browser contract passed 23/23.
- Stage 4 final review then completed the component response union promised by
  the specification, including server-owned valid/invalid/truncated/missing and
  non-JSON parse states, explicit missing fields, and consistent media types.
  Golden manifest collections now fail closed when absent or malformed, and a
  delayed exact-component success or failure cannot attach case A evidence to
  an active case B modal. The fix-only re-review found no remaining Critical or
  Important issue and assessed the branch ready to merge.
- Curated Stage 4 evidence is tracked under
  `docs/stage-evidence/knowledge-dashboard-workflow-s4/`. Six original-resolution
  captures cover the catalog, origin/use boundary, upper and lower expanded
  components, mobile detail, and fixture-only partial faults. The command
  ledger records exact named Playwright sessions; JSON and SHA-256 validation
  pass. Only workflow state was isolated because three preserved historical
  promotion packets predate the complete replay-evidence digest; no migration
  or packet mutation is claimed.
- Stage 4 PR [#653](https://github.com/xuyin_mstr/qa-skills/pull/653)
  merged to `main` as `ab65c998b1e7c7bf3abedecf6fd071b8dac33c83`.
  The fetched-merge smoke passed 47/47 Golden catalog, reference-reader, and
  API tests. Its full output is retained at
  `output/playwright/knowledge-dashboard-workflow/stage-4/post-merge-smoke.txt`
  and attached to the merged PR in
  [comment 5200290379](https://github.com/xuyin_mstr/qa-skills/pull/653#issuecomment-5200290379).
- Stage 5 Task 1 implemented pure, fail-closed apply preparation at
  `7a38e386`, then hardened persisted-envelope validation, stable new-case
  ordering, and canonical worktree resolution at `8ce10100`.
- Stage 5 Task 2 implemented the exclusive claim and write-ahead attempt
  protocol at `19abe8c3`, then hardened recovery fsync, confined Activity
  preflight, digest-bound claims, process races, and unverifiable ownership at
  `341442c4`.
- Stage 5 Task 3 implemented the stable JSON CLI and dashboard lifecycle
  reconciliation at `64433cb8`, then hardened CLI non-disclosure,
  attempt-schema validation, modal ownership, and original-root recovery
  guidance at `17942c5f`.
- Stage 5 Task 4 integrated latest `origin/main` at `95ac5114`, then completed
  browser/fixture, raw-byte apply, and mobile-affordance fixes at `22d20b10`,
  `f921b4f8`, `3b16630a`, `f2f04436`, and `3018ccd8`. The final review fix,
  `8fae0839`, preserves the immutable prepared raw-byte baseline throughout a
  recovered attempt.
- Stage 5 integrated latest `origin/main` again at `3a5e6d99` (base
  `0998dba9e60173be45850c5954ba87f6a8153bdc`) before capturing final evidence.
  Task 5 committed the curated evidence at
  `496c150762e41c287f3254ff14ba177a7d4c43c4`.
- The final Task 4 blocking results on `8fae0839` are: targeted Vitest
  702/702; knowledge-ops contracts 26/26; browser matrix 813/813 with zero
  retries/failures; accessibility across 40 states with zero serious/critical
  violations and 0px maximum horizontal overflow; and `npm test` with 18,661
  passing tests plus 12 isolation suites, 153 Bats cases, and 13 cleanup cases.
  The final-head diff check was clean. Exact logs remain under
  `output/playwright/knowledge-dashboard-workflow/stage-5/task-4/`.
- Task 5 used the authoritative working transcript at
  `output/playwright/knowledge-dashboard-workflow/stage-5/task-5/cli-transcript.log`.
  It inspected 28 original-resolution captures and three matrices; the tracked
  evidence contains 18 PNGs, `manifest.json`, `verification-manifest.md`, and
  `SHA256SUMS`. The checksum command changes into that directory before checking
  basename entries and passed 20/20; focused browser coverage passed 26/26;
  final console/network diagnostics were clean. The ignored Task 5 report is a
  working report, not a tracked artifact.
- Curated Stage 5 evidence is
  `docs/stage-evidence/knowledge-dashboard-workflow-s5/`. Full working evidence
  remains at `output/playwright/knowledge-dashboard-workflow/stage-5/` and
  `output/playwright/qa-run-9Gd6Un/evidence/`; do not remove either tree.
- Stage 5 PR [#658](https://github.com/xuyin_mstr/qa-skills/pull/658) merged to
  `main` as `b31bd840dc69c3b0277f0a3248e7388d685d8829`. The post-merge smoke
  recheck is recorded in the Stage 4 recovery ledger below.
- Stage 2 Task 1 adds a pure canonical executable-definition contract for
  Phase 0 and Phase 4.5. It rejects unknown suites and fields, validates the
  complete nested schema-v1 evaluator shape, preserves definition and array
  order, and emits `sha256:`-prefixed canonical definition digests.
- Stage 2 Task 1 review fixes retain the legacy non-empty positive/negative
  label rules, centralize the evaluator's shared mutation-guard vocabulary,
  and prove bidirectional deep independence of normalized cases.
- Stage 2 Task 2 adds the `retrieval-all` benchmark and CLI selector for Phase
  0 plus Phase 4.5 only, preserves the historical `all` selector as Phase 0
  plus Phase 4.5 plus Golden, and labels every persisted historical `all` run
  containing a nested Golden result as `legacy-mixed: true`, regardless of its
  import flag.
- Stage 2 Task 3 makes the dashboard evaluation catalog consume Task 1's
  canonical Phase 0/4.5 normalizer and digest. Retrieval case rows retain the
  complete executable definition separately from derived display metadata;
  detail adds source/result dossier evidence without mutating that definition.
  `GET /api/evaluation-cases` lists only governed retrieval cases, Golden is
  absent from list/detail and suite references, and a cross-suite case-ID
  collision fails deterministically with HTTP 409 instead of selecting by
  file order.
- Stage 2 Task 3 review fixes keep the current pre-Stage-3 evaluation list,
  detail modal, and draft initialization populated through additive aliases
  derived from the canonical display/dossier records. Evaluation list/detail
  GET failures now have stable structured envelopes; unknown cases remain 404,
  collisions remain 409, and malformed or invalid governed data fails as 500.
  Unrelated API error bodies retain their existing contract.
- Stage 2 Task 3 review round 2 normalizes both structured and legacy-string
  error responses in the browser API client. Failed responses with absent or
  malformed JSON use the stable HTTP-status fallback rather than leaking a
  parse error, while malformed successful responses still fail closed.
- Stage 2 Task 4 adds immutable schema-v2 evaluation draft revisions with exact
  edit/new unions and complete executable definitions. Governed edits are
  digest-bound, revisions use deterministic latest/supersession semantics, and
  an atomic per-series claim prevents concurrent forks. Legacy schema-v1 drafts
  remain inspectable as `legacy-incomplete` with explicit replay refusal and
  rehydration metadata.
- The dashboard now exposes stable list/get/post `/api/evaluation-drafts`
  routes. Evaluation draft bodies have a 1 MiB byte limit while all other
  mutations retain 64 KiB. Saving remains inactive: it does not replay, enable,
  promote, or change governed content. Stage 2 Task 4 passed its focused 39-test
  gate, targeted Playwright 2/2, and the complete repository A5 gate.
- Stage 2 Task 4 review round 1 now validates every persisted schema-v2
  envelope and its complete revision graph before reads or writes, admits only
  minimally valid legacy-v1 records, and uses no-follow confined reads for
  every draft JSON candidate. Evaluation-draft validation errors preserve the
  nested structured API envelope without changing unrelated mutation errors.
- New Phase 0 and Phase 4.5 cases now start from their complete governed
  evaluator templates, expose Advanced evaluator JSON, and never offer Golden.
  Draft persistence records a durable `evaluation.draft.saved` Activity event;
  identical retries reconcile that event without creating another revision.
- Review-round evidence is tracked under
  `docs/stage-evidence/knowledge-dashboard-workflow-s2/fix-round-1/`. The clean
  final repository gate passed 18,041 tests with 12 skipped, plus all isolation,
  Bats, and cleanup checks.
- Stage 2 Task 4 review round 2 sanitizes schema-v2 provenance and derived
  fields from legacy-v1 records before identity/latest derivation. A mixed
  legacy/v2 series is valid only when its first v2 revision supersedes the
  deterministic latest legacy root, and `legacy_source_draft_id` is now
  required exactly for a v1 predecessor and forbidden for a v2 predecessor.
- Successor saves now reconcile the current v2 predecessor's stable Activity
  event after transition validation but before draft-ID allocation or durable
  successor write. Failed reconciliation leaves no successor; exact retries
  retain one immutable revision and one idempotent Activity event.
- Stage 2 Task 4 review round 3 makes supersession topology authoritative over
  wall-clock order. Legacy-only series still select deterministically by
  `created_at` then draft ID; after a valid bridge, the unique schema-v2 graph
  tip is latest even when audit timestamps are future-dated or equal.
- Save now validates the normalized candidate envelope and the complete
  candidate graph before writing its JSON or candidate Activity event, so every
  returned revision is immediately readable and reports the same `is_latest`
  value through save, list, and get.
- The Stage 2 integration run also hardened the feedbackStore crash-boundary
  test: it uses the shared Node child budget, cannot miss an already-emitted
  child `exit`, and declares the repository-derived 45-second budget for its
  separate two-child race. This is test stability only; production feedback
  behavior is unchanged.
- Stage 2 final review fixes are committed at
  `34568ba7d0818d6012e1a6d3e97263ecc3ea59f4`. Dashboard run IDs accept only
  `phase0`, `phase45`, and `retrieval-all`; historical mixed `all` runs are
  excluded from current summaries, controller selection, latest results, and
  replay. The Evaluations page now has exactly three retrieval cards and no
  Golden plan surface.
- New evaluation cases now open from explicit neutral per-suite templates,
  block incomplete saves, retain read-only identity/dataset fields for edits,
  and prove complete Phase 0 and Phase 4.5 saves. Draft-root access rejects an
  `evaluation-drafts` symlink outside the configured state root on every read
  and write path.
- Final Stage 2 verification is preserved in
  `docs/stage-evidence/knowledge-dashboard-workflow-s2/verification.json`.
  The expected-empty follow-up is committed at
  `58c0721593173be0926fed54ae6dc2f43bb69814`: blank required positives are
  accepted only when the parsed complete Advanced definition has the boolean
  `expected_empty: true`. Governed edits and new cases persist canonical empty
  `positives` arrays; false, absent, and malformed Advanced definitions remain
  disabled and are rejected before submission.
- The final clean A5 gate passed 18,060 Vitest tests, 12 isolation suites, 153
  Bats checks, and 13 cleanup checks. Full browser verification passed all 720
  design-parity cases. Two exact-build expected-empty screenshots were
  inspected at desktop and 390×844 and added to the tracked evidence set.

## Remaining tasks

1. Continue Knowledge Dashboard Regression Recovery Stage 4 on the current
   branch, including its implementation, review, and evidence gates.
2. The only remaining product work outside this delivery is to implement a real
   Golden-versus-backtest comparator. The Golden Plans comparison result remains
   intentionally unavailable until then.

## Deviations and decisions

- The generic stage template's integration-branch topology is superseded by the
  user's direct-to-`main` delivery instruction.
- Stage 4 merged the latest `origin/main` immediately before delivery and
  resolved the release-number collision by advancing the stage version from
  `0.16.27.0` to `0.16.28.0`.

## Awaiting human input

None. The user approved the mockups, the promotion path, staged PRs, direct
merge to `main`, and continuous execution without intermediate stops.

## Gotchas

- Local branch `main` is checked out in another worktree. Base new stage
  branches on `origin/main`; a successful GitHub merge may still be followed by
  a local cleanup error from `gh`.
- Browser contract `.mjs` files run with Vitest; real `.browser.test.mjs` specs
  run with Playwright.
- `output/` is ignored. Curated screenshots and their manifest must be copied
  under `docs/stage-evidence/` before the stage commit.
- Candidate fallback is allowed only for `ENOENT` and `ENOTDIR`; confinement and
  non-missing read errors must fail closed.
- `origin/main` advanced during Stage 4 and caused a `CHANGELOG.md` conflict;
  fetch and integrate the latest `origin/main` immediately before Stage 5 ship,
  then rerun every blocking gate.
- Three authoritative historical promotion packets predate the current replay
  evidence schema and can make `/api/evaluation-promotions` fail closed. They
  are preserved evidence: do not migrate, delete, or rewrite them in Stage 5.

## Command ledger

| Stage/task | Phase | Command | Result |
|---|---|---|---|
| Baseline | verify | `npm test` | PASS — 17,854 tests passed, 12 skipped; all auxiliary gates passed |
| Stage 1 Task 4 review round 4 | red | `npx vitest run tools/knowledge-dashboard/test/operationControllers.test.mjs tools/knowledge-dashboard/test/artifactModalController.test.mjs` | EXPECTED FAIL — 5 new race/lifecycle tests failed; 11 passed |
| Stage 1 Task 4 review round 4 | green | `npx vitest run tools/knowledge-dashboard/test/operationControllers.test.mjs tools/knowledge-dashboard/test/artifactModalController.test.mjs` | PASS — 2 files, 16 tests |
| Stage 1 Task 4 review round 4 | browser target | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --grep 'artifact feedback keeps a newer edit\|older retrieval completion' --workers=1` | PASS — 2 tests |
| Stage 1 Task 4 review round 4 | browser matrix | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1` | PASS — 702 tests, zero retries |
| Stage 1 Task 4 review round 4 | full verify | `npm test` | PASS — 1,523 Vitest files and 17,989 tests; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 1 Task 4 review round 5 | red | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --grep 'narrow long proposal' --workers=1` | EXPECTED FAIL — document fit, but dialog/title/tablist/last-tab geometry overflowed |
| Stage 1 Task 4 review round 5 | green | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --grep 'narrow long proposal' --workers=1` | PASS — 1 test |
| Stage 1 Task 4 review round 5 | visual/interaction | Playwright CLI headed, 390×844, light theme, exact `proposal:2dad…c9e2` | PASS — title wrapped to three lines; all tabs visible; Review & feedback opened; inspected `output/playwright/knowledge-dashboard-workflow/round-5/` screenshots |
| Stage 1 Task 4 review round 5 | browser matrix | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1` | PASS — 703 tests, zero retries |
| Stage 1 Task 4 review round 5 | full verify | `npm test` | PASS — 1,523 Vitest files and 17,989 tests; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 1 Task 5 refresh | visual capture | `bash skills/strategy-knowledge/scripts/run.sh dashboard --port 4319` plus fresh `playwright-cli -s=stage1refresh` snapshots and screenshots at 1440×1000 dark and 390×844 light | PASS — all curated images recaptured from exact reviewer-clean build `775e79f4`; needs-review visibly includes source title, artifact ID, source snapshot/digest, and body source path; all images directly inspected |
| Stage 1 Task 5 refresh | feedback capture | Real dashboard at build `775e79f4` with committed deterministic fixture; UI submissions for processed, rejected, current system, and draft | PASS — all four persisted feedback and explicitly retained their original status; contact sheet regenerated and inspected |
| Stage 1 Task 5 A1 | verify | `npx vitest run skills/strategy-knowledge/scripts/test/corpus/publishProposal.test.mjs` | PASS — 1 file, 20 tests |
| Stage 1 Task 5 A2 | verify | `npx vitest run tools/knowledge-dashboard/test/knowledgeInventory.test.mjs tools/knowledge-dashboard/test/readers.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | PASS — superseded by final-review-fix verification below: 3 files, 32 tests |
| Stage 1 Task 5 A3 | verify | `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs && npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1` | PASS — superseded by final-review-fix verification below: 3 static files, 12 tests; 705 browser tests, zero failures |
| Stage 1 Task 5 A4 | verify | `git diff --check` | PASS — exit 0 |
| Stage 1 Task 5 A5 | verify | `npm test` | PASS — superseded by final-review-fix verification below: 1,523 Vitest files and 17,993 tests; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 1 final review fixes | red — status | `npx vitest run tools/knowledge-dashboard/test/knowledgeInventory.test.mjs` | EXPECTED FAIL — 1 blank-status regression failed; 9 existing tests passed |
| Stage 1 final review fixes | red — provenance | `npx vitest run tools/knowledge-dashboard/test/readers.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs` | EXPECTED FAIL — reader and renderer provenance regressions failed; 8 existing tests passed |
| Stage 1 final review fixes | red — deferred modal | `npx vitest run tools/knowledge-dashboard/test/artifactModalController.test.mjs` | EXPECTED FAIL — close and switch transitions failed; 10 existing tests passed |
| Stage 1 final review fixes | red — deferred browser | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --workers=1 --grep 'survives closing\|subsequently opened'` | EXPECTED FAIL — close completion lost its global success state; switch passed |
| Stage 1 final review fixes | red — durable retry | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs --testNamePattern 'reconciles a durable feedback claim'` | EXPECTED FAIL — failure hook was not wired, so the first request returned 201 instead of the injected partial failure |
| Stage 1 final review fixes | focused green | Inventory, reader/oracle, controller, server-reconciliation, and deferred browser commands above | PASS — 10 inventory, 10 reader/oracle, 12 controller, 1 server, and 2 browser tests |
| Stage 1 final review fixes A1 | verify | `npx vitest run skills/strategy-knowledge/scripts/test/corpus/publishProposal.test.mjs` | PASS — 1 file, 20 tests |
| Stage 1 final review fixes A2 | verify | `npx vitest run tools/knowledge-dashboard/test/knowledgeInventory.test.mjs tools/knowledge-dashboard/test/readers.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | PASS — 3 files, 32 tests |
| Stage 1 final review fixes A3 | verify | `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs` | PASS — 3 files, 12 tests |
| Stage 1 final review fixes A3 | diagnostic browser | Exact Stage 1 Playwright command | 704/705 passed — the new assertion counted prior Activity rows for the shared artifact; production behavior passed and the assertion was narrowed to its unique note |
| Stage 1 final review fixes A3 | fresh browser verify | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1` | PASS — 705 tests in a fresh process, zero failures |
| Stage 1 final review fixes A4 | verify | `git diff --check` | PASS — exit 0 |
| Stage 1 final review fixes A5 | verify | `npm test` | PASS — 1,523 Vitest files passed with 1 skipped; 17,993 tests passed with 12 skipped; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 2 Task 1 | red slices | Focused `evaluationCaseDefinition.test.mjs` runs | EXPECTED FAIL — assertion-level REDs covered unsupported suite (1 failed/2 passed), unknown keys (1/3), missing fixture field (1/4), wrong nested type (1/5), missing common field (1/6), common shapes (1/7), fixture shapes (1/8), suite-specific shapes (2/9), and missing digest export (1/12) |
| Stage 2 Task 1 | focused green | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationCaseDefinition.test.mjs` | PASS — 1 file, 16 tests; every governed Phase 0 and Phase 4.5 case accepted |
| Stage 2 Task 1 | nearby compatibility | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationCaseDefinition.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/caseLoader.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationSuite.test.mjs` | PASS — 3 files, 24 tests |
| Stage 2 Task 1 | formatting guard | `git diff --check` | PASS — exit 0 |
| Stage 2 Task 1 review fix | red — labels | Focused `evaluationCaseDefinition.test.mjs` | EXPECTED FAIL — 1 new label-constraint test failed; 16 passed |
| Stage 2 Task 1 review fix | red — mutation guards | Focused `evaluationCaseDefinition.test.mjs` | EXPECTED FAIL — unknown-guard validation failed with 1 new test failed/17 passed; shared cross-suite acceptance then failed with 1/18 |
| Stage 2 Task 1 review fix | focused green | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationCaseDefinition.test.mjs` | PASS — 1 file, 19 tests; deep-independence regression passed without implementation change |
| Stage 2 Task 1 review fix | nearby compatibility | Focused contract, case loader, evaluation suite, snapshot filter, and retrieval engine tests | PASS — 5 files, 31 tests |
| Stage 2 Task 1 review fix | knowledge-corpus regression | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test` | PASS — 17 files, 62 tests |
| Stage 2 Task 1 review fix | formatting guard | `git diff --check` | PASS — exit 0 |
| Stage 2 Task 2 | red — runner | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationSuite.test.mjs` | EXPECTED FAIL — `retrieval-all` attempted to load nonexistent `retrieval-all-retrieval.json`; 1 failed, 2 passed |
| Stage 2 Task 2 | red — CLI | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/suite.test.mjs` | EXPECTED FAIL — CLI rejected `retrieval-all` as unsupported; 1 failed, 2 passed |
| Stage 2 Task 2 | red — imported run | `npx vitest run tools/knowledge-dashboard/test/evalImportedRuns.test.mjs` | EXPECTED FAIL — imported historical `all` inventory omitted `legacy-mixed`; 1 failed, 3 passed |
| Stage 2 Task 2 | focused green | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/suite.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationSuite.test.mjs tools/knowledge-dashboard/test/evalImportedRuns.test.mjs` | PASS — 3 files, 12 tests |
| Stage 2 Task 2 | knowledge-corpus regression | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test tools/knowledge-dashboard/test/evalImportedRuns.test.mjs` | PASS — 18 files, 70 tests |
| Stage 2 Task 2 | formatting guard | `git diff --check` | PASS — exit 0 |
| Stage 2 Task 2 review fix | red — truthful classification | `npx vitest run tools/knowledge-dashboard/test/evalImportedRuns.test.mjs` | EXPECTED FAIL — imported top-level `all` without a nested Golden result was incorrectly labeled; 1 failed, 5 passed |
| Stage 2 Task 2 review fix | focused green | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/suite.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationSuite.test.mjs tools/knowledge-dashboard/test/evalImportedRuns.test.mjs` | PASS — 3 files, 14 tests |
| Stage 2 Task 2 review fix | knowledge-corpus regression | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test tools/knowledge-dashboard/test/evalImportedRuns.test.mjs` | PASS — 18 files, 72 tests |
| Stage 2 Task 2 review fix | formatting guard | `git diff --check` | PASS — exit 0 |
| Stage 2 Task 3 | red | `npx vitest run tools/knowledge-dashboard/test/evaluationCatalog.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | EXPECTED FAIL — 9 new contract tests failed and 20 existing tests passed; failures proved Golden/all exposure, lossy definitions, first-match collision behavior, and the absent list route |
| Stage 2 Task 3 | focused green | `npx vitest run tools/knowledge-dashboard/test/evaluationCatalog.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | PASS — 2 files, 29 tests |
| Stage 2 Task 3 | dashboard regression | `npx vitest run tools/knowledge-dashboard/test/*.test.mjs` | PASS — 31 files, 212 tests |
| Stage 2 Task 3 | knowledge-corpus regression | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test` | PASS — 17 files, 66 tests |
| Stage 2 Task 3 | formatting guard | `git diff --check` | PASS — exit 0 |
| Stage 2 Task 3 review fix | red | `npx vitest run tools/knowledge-dashboard/test/evaluationCatalog.test.mjs tools/knowledge-dashboard/test/evaluationConsumers.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | EXPECTED FAIL — 5 review regressions failed and 27 tests passed; current consumers were blank and evaluation errors were unstructured/incorrectly classified |
| Stage 2 Task 3 review fix | focused green | Same consumer/catalog/server command | PASS — 3 files, 32 tests |
| Stage 2 Task 3 review fix | dashboard regression | `npx vitest run tools/knowledge-dashboard/test/*.test.mjs` | PASS — 32 files, 215 tests |
| Stage 2 Task 3 review fix | knowledge-corpus regression | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test` | PASS — 17 files, 66 tests |
| Stage 2 Task 3 review fix | formatting guard | `git diff --check` | PASS — exit 0 |
| Stage 2 Task 3 review fix round 2 | red | `npx vitest run tools/knowledge-dashboard/test/api.test.mjs` | EXPECTED FAIL — 2 tests failed; structured errors rendered `[object Object]` and malformed JSON leaked its parser error |
| Stage 2 Task 3 review fix round 2 | focused green | `npx vitest run tools/knowledge-dashboard/test/api.test.mjs tools/knowledge-dashboard/test/evaluationCatalog.test.mjs tools/knowledge-dashboard/test/evaluationConsumers.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | PASS — 4 files, 34 tests |
| Stage 2 Task 3 review fix round 2 | dashboard regression | `npx vitest run tools/knowledge-dashboard/test/*.test.mjs` | PASS — 33 files, 217 tests |
| Stage 2 Task 3 review fix round 2 | formatting guard | `git diff --check` | PASS — exit 0 |
| Stage 2 Task 4 | red slices | Focused draft-store, server, consumer, and migration runs | EXPECTED FAIL — missing module; stale fork accepted; missing legacy refusal/rehydration; both concurrent successors succeeded; new route 404 and 70 KiB rejected; lossy browser request; ambiguous legacy latest roots |
| Stage 2 Task 4 | focused green | `npx vitest run tools/knowledge-dashboard/test/evaluationDraftStore.test.mjs tools/knowledge-dashboard/test/evaluationCatalog.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | PASS — 3 files, 39 tests |
| Stage 2 Task 4 | browser contracts | Browser fixture/contract/oracle plus targeted `MX-01`, `PW-EVAL-009`, and `PW-EVAL-010` Playwright | PASS — static 3 files/12 tests; Playwright 2/2 |
| Stage 2 Task 4 | headed interaction | Real isolated server; Evaluations → Phase 4.5 → Edit → Save | PASS — inactive saved state and unchanged governed-content copy verified; screenshot inspected under `output/playwright/knowledge-dashboard-workflow/stage-2/` |
| Stage 2 Task 4 | initial A5 | `npm test` | EXPECTED INTEGRATION FAIL — 1 failed/18,034 passed/12 skipped; unbounded-exec guard found Task 2 `spawnSync()` without timeout |
| Stage 2 Task 4 | integration fix | Knowledge-corpus suite uses shared measured `NODE_TIMEOUT_MS`; focused suite plus unbounded-exec guard | PASS — 2 files, 7 tests |
| Stage 2 Task 4 | final A5 | `npm test` | PASS — 1,527 Vitest files passed/1 skipped; 18,035 tests passed/12 skipped; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 2 Task 4 review round 1 | red slices | Focused persistence-envelope/graph, no-follow, nested-error, durable-Activity, and new-case consumer runs | EXPECTED FAIL — each new regression failed against the prior implementation before its scoped fix |
| Stage 2 Task 4 review round 1 | focused green | `npx vitest run tools/knowledge-dashboard/test/evaluationDraftStore.test.mjs tools/knowledge-dashboard/test/evaluationCatalog.test.mjs tools/knowledge-dashboard/test/evaluationConsumers.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | PASS — 4 files, 47 tests |
| Stage 2 Task 4 review round 1 | browser target | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --grep 'PW-EVAL-011|PW-EVAL-012' --project=MX-01 --workers=1` | PASS — 2 tests |
| Stage 2 Task 4 review round 1 | headed interaction | Playwright CLI, isolated fixture server, desktop 1440×1000 and mobile 390×844 | PASS — Phase 0/4.5 template switching, disabled save, and durable Activity evidence inspected and preserved |
| Stage 2 Task 4 review round 1 | final A5 | `npm test` | PASS — 1,527 Vitest files passed/1 skipped; 18,041 tests passed/12 skipped; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 2 Task 4 review round 2 | red | Focused graph-provenance and predecessor-Activity tests | EXPECTED FAIL — all 6 new regressions failed against the prior implementation |
| Stage 2 Task 4 review round 2 | focused green | Draft store plus catalog, consumers, and server | PASS — store 21/21; combined 4 files, 53/53 |
| Stage 2 Task 4 review round 2 | A1 | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationCaseDefinition.test.mjs` | PASS — 19/19 |
| Stage 2 Task 4 review round 2 | A2 | Retrieval selector compatibility command from the plan | PASS — 2 files, 8/8 |
| Stage 2 Task 4 review round 2 | A3 | Draft/API persistence command from the plan | PASS — 3 files, 50/50 |
| Stage 2 Task 4 review round 2 | A4 | `git diff --check` | PASS — exit 0 |
| Stage 2 Task 4 review round 2 | A5 diagnostics | First two `npm test` attempts plus isolated reproductions | Existing async evaluation cleanup emitted one unhandled rejection after 18,047 passing assertions; its exact test passed alone 1/1 in 215 ms. The next run hit the known `feedback_fsync` 35,005 ms load timeout; its exact test passed alone 1/1 in 126 ms. |
| Stage 2 Task 4 review round 2 | final A5 | Fresh serial `npm test` | PASS — 1,527 Vitest files passed/1 skipped; 18,047 tests passed/12 skipped; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 2 Task 4 review round 3 | red | Future-dated bridge, equal-timestamp roots/bridge, and invalid candidate graph | EXPECTED FAIL — 3/3 regressions failed: immediate read rejection, save/get latest disagreement, and invalid durable write/Activity |
| Stage 2 Task 4 review round 3 | focused green | Draft store plus catalog, consumers, and server | PASS — store 24/24; combined 4 files, 56/56 |
| Stage 2 Task 4 review round 3 | A1–A4 | Stage 2 plan commands | PASS — A1 19/19; A2 8/8; A3 53/53; diff-check exit 0 |
| Stage 2 Task 4 review round 3 | initial A5 | Serial `npm test` | Existing feedbackStore `feedback_append` crash-boundary test timed out at 35,006 ms under full load; 18,049 tests passed/12 skipped and all auxiliary gates passed. Exact case passed alone 1/1 in 74 ms. |
| Stage 2 Task 4 review round 3 | test-stability red/green | FeedbackStore plus unbounded-exec and spawn-budget guards | EXPECTED RED — timeout-budget guard reported 40,000 ms of child budget needed at least 45,000 ms; PASS after fix — 3 files, 18/18 |
| Stage 2 Task 4 review round 3 | final A5 | Fresh serial `npm test` | PASS — 1,527 Vitest files passed/1 skipped; 18,050 tests passed/12 skipped; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 2 final review fixes | focused behavior | Registry/adapter/server; imported runs/catalog/controllers; draft store/catalog/server; consumers | PASS — dashboard selectors reject `all`/`golden`; current retrieval excludes every legacy mixed run; neutral Phase 0/4.5 cases save only when complete; draft-root symlink reads/writes fail closed |
| Stage 2 final review fixes | browser | Dashboard compatibility, full design-parity matrix, and final-review specs | PASS — 18/18, 702/702, and 3/3; zero failures |
| Stage 2 final review fixes | visual | Headed Playwright CLI at 1440×1000 and 390×844 | PASS — three-card retrieval overview and neutral disabled-save modal inspected; curated screenshots preserved under `docs/stage-evidence/knowledge-dashboard-workflow-s2/final-fix/` |
| Stage 2 final review fixes | A1–A4 | Stage 2 plan commands | PASS — A1 19/19; A2 8/8; A3 55/55; diff-check exit 0 |
| Stage 2 final review fixes | A5 | Attached tee-logged `npm test` with true pipeline exit | PASS — exit 0; 1,527 Vitest files passed/1 skipped; 18,055 tests passed/12 skipped; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 2 expected-empty follow-up | red/green | Governed expected-empty consumer tracer, then focused consumer/static suite | EXPECTED RED — blank positives produced `canSave=false`; PASS after fix — 4 files, 17/17, with canonical edit/new requests and false/absent/malformed negatives |
| Stage 2 expected-empty follow-up | browser target | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --project=MX-01 --workers=1 --grep 'PW-EVAL-013|PW-EVAL-014'` | PASS — 2/2 governed-edit and new-case expected-empty drafts persisted complete and inactive |
| Stage 2 expected-empty follow-up | browser matrix | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1` | PASS — 720/720 in 6.7 minutes, zero failures |
| Stage 2 expected-empty follow-up | visual | Headed real dashboard at desktop and 390×844 | PASS — blank positives, canonical `expected_empty: true`, enabled save, reachability, and no mobile overflow inspected; two screenshots preserved |
| Stage 2 expected-empty follow-up | A1–A4 | Stage 2 plan commands | PASS — A1 19/19; A2 8/8; A3 55/55; diff-check exit 0 |
| Stage 2 expected-empty follow-up | A5 | Attached tee-logged `npm test` with true pipeline exit | PASS — exit 0; 1,528 Vitest files passed/1 skipped; 18,060 tests passed/12 skipped; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 3 Task 1 | red | Focused evaluation suite and CLI selector command | EXPECTED FAIL — 10 new single-case tests failed because `runOfflineCase` was absent; 8 existing tests passed |
| Stage 3 Task 1 | focused green | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationSuite.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/suite.test.mjs` | PASS — 2 files, 18 tests |
| Stage 3 Task 1 | knowledge-corpus regression | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test` | PASS — 17 files, 76 tests |
| Stage 3 Task 1 | formatting guard | `git diff --check` | PASS — exit 0 |
| Stage 3 Task 2 | initial RED | `npx vitest run tools/knowledge-dashboard/test/evaluationReplayStore.test.mjs` | EXPECTED FAIL — missing replay modules, then 18/18 assertion-level contract failures |
| Stage 3 Task 2 | route RED | Focused new replay server cases | EXPECTED FAIL — 3/3 routes returned 404 before wiring |
| Stage 3 Task 2 | focused GREEN | `npx vitest run tools/knowledge-dashboard/test/evaluationReplayStore.test.mjs tools/knowledge-dashboard/test/evalRunRegistry.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | PASS — 3 files, 49/49 |
| Stage 3 Task 2 | nearby regression | Adapter, legacy registry, sync registry, draft/catalog, replay, and server | PASS — 7 files, 89/89 |
| Stage 3 Task 2 | dashboard regression | `npx vitest run tools/knowledge-dashboard/test` | PASS — 39 files, 284/284 |
| Stage 3 Task 2 | corpus regression | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test` | PASS — 17 files, 76/76 |
| Stage 3 Task 2 | A1 | Single-case evaluation suite command | PASS — 1 file, 14/14 |
| Stage 3 Task 2 | initial A5 | `npm test` | EXPECTED INTEGRATION FAIL — 18,090 passed/2 failed; legacy 120 ms fixture completed before its duplicate request and its valid second job blocked the next replay |
| Stage 3 Task 2 | deterministic integration fix | Exact two server tests, then focused command | PASS — exact 2/2; focused 49/49; injected gated legacy adapter preserved the 409 assertion |
| Stage 3 Task 2 | final A4 | `git diff --check` | PASS — exit 0 |
| Stage 3 Task 2 | final A5 | Fresh serial `npm test` | PASS — 1,529 files passed/1 skipped; 18,092 tests passed/12 skipped; isolation 12, Bats 153, cleanup 13 |
| Stage 3 Task 3 | focused and review fixes | Promotion store plus server, concurrency, recovery, and binding regressions | PASS — final focused reviewer run 83/83; exact-draft eligibility follow-up 57/57 |
| Stage 3 Task 4 | browser lifecycle | Static/controller/consumer/server plus evaluation lifecycle across MX-01–MX-09 | PASS — exact promotion ownership, async modal ownership, successor revision, stale predecessor, and immediate-edit focus contracts |
| Stage 3 durability audit | replay evidence bindings | Replay, promotion, and server suites plus independent tamper probes | PASS — 130/130; forged base provenance and counts rejected; compatible legacy omission retained |
| Stage 3 focus audit | real browser stress | `PW-EVAL-020/021` full matrix and repeated MX-04/MX-05 | PASS — 18/18 full matrix, 54/54 repeated matrix; immediate Query value and POST body preserved |
| Stage 3 Task 5 | headed visual/interaction | Real dashboard, desktop 1440×1000 dark and mobile 390×844 light | PASS — seven curated screenshots inspected; terminal Pending apply/not-active, replay evidence, successor linkage, read-only identity, Advanced JSON/actions, zero overflow and console diagnostics |
| Stage 3 final A1 | single-case runner | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationSuite.test.mjs` | PASS — 51/51; the final combined timeout-guard run also passed 58/58 across three files |
| Stage 3 final A2 | replay/promotion/API | `npx vitest run tools/knowledge-dashboard/test/evaluationReplayStore.test.mjs tools/knowledge-dashboard/test/evaluationPromotionStore.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | PASS — 160/160 |
| Stage 3 final A3 static | contract/fixture/oracle | Plan's three-file Vitest command | PASS — 18/18 |
| Stage 3 final A3 browser | exact three-file Playwright matrix | First run asserted 804/804 but reporter exited 1 because PW-EVAL-020/021 were absent from its expected-ID registry; TDD updated the registry from 85 to 87 IDs, then the exact command passed with true exit 0 | PASS — 804/804 in 7.7 minutes, 87 IDs × 9 matrix projects, zero retries |
| Stage 3 final A4 | `git diff --check` | Repository formatting guard | PASS — exit 0 |
| Stage 3 pre-landing A5 | Fresh serial `npm test` | Complete repository gate before ship-review hardening | PASS — 1,533 Vitest files passed/1 skipped; 18,234 tests passed/12 skipped; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 3 ship review fixes | focused RED/GREEN | Promotion integrity, artifact crash/debris recovery, replay background/lease recovery, mutation retry identity, and fetch abort | PASS — promotion/server 100/100; final artifact 51/51; final replay/server 87/87; UI/API 18/18 plus modal-scope 17/17; managed markers prevent ambiguous deletion and repeated crash accumulation; three independent final acceptance reviews were CLEAN (111/111, 77/77, and 68/68 focused tests) |
| Stage 3 final A5 | Fresh serial `npm test` after all ship-review fixes | Complete repository gate | PASS — exit 0; JavaScript/Vitest, isolation, 153 Bats checks, and 13 cleanup checks all passed |
| Stage 3 post-merge smoke | Fetched merge `b0b21d4894bad3cc6194566f9f574618a028b089` | Replay, promotion, and API command from the plan | PASS — 3 files, 160/160; attached to PR #651 comment `issuecomment-5199272456` |
| Stage 4 final A1 | Golden catalog/component union | `npx vitest run tools/knowledge-dashboard/test/goldenPlanCatalog.test.mjs` | PASS — 1 file, 10/10 |
| Stage 4 final A2 | Golden API confinement | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/referenceReader.test.mjs` | PASS — 2 files, 37/37 |
| Stage 4 final A3 static | Contract/fixture/oracle | Plan's three-file Vitest command | PASS — 3 files, 23/23 |
| Stage 4 final A3 browser | Exact three-file Playwright matrix | Plan's final one-worker command after all review fixes | PASS — 812/812 in 9.6 minutes, zero failures |
| Stage 4 Task 4 evidence | Six original-resolution captures plus exact named-session command ledger | Real authoritative corpus with only workflow state isolated; fixture server only for partial faults | PASS — independent re-review approved; JSON parses; all six SHA-256 values validate; console 0/0; historical packets untouched |
| Stage 4 final A4 | `git diff --check` | Repository formatting guard | PASS — exit 0 |
| Stage 4 final review fixes | Component union, manifest validation, and nested request ownership | RED: focused contract 8 failed/48 passed and delayed browser 1 failed; GREEN: exact A1/A2/A3 plus full browser | PASS — fix-only re-review ready to merge with no Critical/Important findings; adversarial P1/P2 follow-ups recorded in `TODOS.md` |
| Stage 4 final A5 | Fresh serial `npm test` with tee-logged output after all review fixes | Complete repository gate | PASS — exit 0; 1,534 Vitest files passed/1 skipped; 18,306 tests passed/12 skipped; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 4 latest-main integration | Merge `origin/main` at `9655859a`, resolve the release-number collision as `0.16.28.0`, then rerun focused and full gates | Golden/API/static 70/70; Golden browser 8/8; fresh serial `npm test` | PASS — exit 0; 1,563 Vitest files passed/1 skipped; 18,485 tests passed/12 skipped; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 4 post-merge smoke | Fetched merge `ab65c998b1e7c7bf3abedecf6fd071b8dac33c83` | Golden catalog, reference reader, and API smoke from the plan | PASS — 3 files, 47/47; attached to PR #653 comment `issuecomment-5200290379` |
| Stage 5 final A2 | `npx vitest run tools/knowledge-dashboard/test skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test skills/strategy-knowledge/scripts/test/corpus/publishProposal.test.mjs` | Final-head targeted regression | PASS — 64 files, 702/702 |
| Stage 5 final A3 static | Plan's knowledge-ops contract/fixture/oracle command | Final-head static browser contracts | PASS — 3 files, 26/26 |
| Stage 5 final A3 browser | Plan's exact three-file one-worker Playwright command | Final-head browser matrix | PASS — 813/813; zero retries/failures |
| Stage 5 final A4 | `node tools/knowledge-dashboard/test/run-a11y.mjs --output output/playwright/knowledge-dashboard-workflow/stage-5/a11y.json` | Accessibility across the final matrix | PASS — 40 states; zero serious/critical; 0px overflow |
| Stage 5 final A5 | `npm test` | Complete final-head repository gate | PASS — 18,661 tests; 12 isolation suites; 153 Bats; 13 cleanup |
| Stage 5 Task 5 evidence | `(cd docs/stage-evidence/knowledge-dashboard-workflow-s5 && shasum -a 256 -c SHA256SUMS)` | Curated evidence checksum validation | PASS — 20/20; 18 tracked PNGs, 28 originals and 3 matrices inspected; focused browser 26/26; console/network clean |
| Stage 5 release records | `git diff --check` | Documentation formatting guard | PASS — no output after the release-record commit |
| Stage 5 post-merge recheck | `git cat-file -t b31bd840dc69c3b0277f0a3248e7388d685d8829` plus `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationPromotionApply.test.mjs` | Verify the recorded #658 merge and the guarded apply contract after merge | PASS — merge object exists; 1 file, 94/94 tests; output captured during the Stage 4 recovery run |
| Recovery Stage 4 post-merge smoke | `git rev-parse origin/main` plus the three focused dashboard/sync commands from the recovery plan | Verify fetched PR #666 contains the recovery evidence, handoff update, and all previously merged behavior | PASS — `origin/main` is `32b973453a35a20824b6cb9c6a39d1ef06d63c04`; dashboard 47/47, release/sync 20/20, server/readers/registry 57/57, and `git diff --check` exit 0 |

## Historical Stage 5 merge blocker — kernel-level publication semantics

This analysis is retained as historical detail from before Stage 5 PR #658.
The Stage 5 delivery subsequently merged to `main` as
`b31bd840dc69c3b0277f0a3248e7388d685d8829`; it is no longer a current delivery
blocker.

The final whole-branch review found four apply-path races that cannot be made
atomic by reordering Node filesystem calls:

1. a direct writer can change the governed target between the last digest read
   and `rename`;
2. a stale-fence remover can move a successor owner between pathname read and
   rename/unlink;
3. the trusted state-root pathname can be retargeted between validation and the
   first mutation-capable `mkdir`;
4. the other governed suite can gain a cross-suite case collision between its
   last pathname read and publication of the target suite.

Commits `674b02d0` and `9beca61f` substantially harden the boundary and add the
complete evidence graph, safe CLI owner diagnostics, state/sibling rechecks,
fence retirement, replay summary binding, and view-owned lifecycle requests.
The controller's final focused evidence on this candidate is 309/309 behavior
tests and 105/105 policy/config tests, with syntax and `git diff --check`
passing. The scoped reviewer correctly withheld approval because synchronous
read-then-rename is not a kernel compare-and-swap and pathname operations are
not directory-identity pinned.

The pre-merge review required one of these architecture contracts to be
explicitly selected:

- add a supported native filesystem transaction helper using atomic exchange
  plus dirfd-relative operations on Darwin/Linux; or
- narrow the product contract to cooperative writers that all honor the same
  worktree/state locks, and update the specification and adversarial tests to
  say that direct uncooperative filesystem mutation is outside the guarantee.

The curated UI evidence remains valid and unchanged. Delivery logs, including
RED/GREEN residual evidence and the 309-test run, are preserved under
`output/playwright/knowledge-dashboard-workflow/stage-5/delivery/`.

## Next command

Continue from branch `codex/knowledge-dashboard-regression-s4` with the
Regression Recovery Stage 4 plan and its focused verification commands.
