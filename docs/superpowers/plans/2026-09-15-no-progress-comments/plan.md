# Plan: Correct the No progress ≥14 days view

## Context (required)

Planning only; implementation needs approval. Baseline revision: `909f85dce7d8ec2aad328dd4612d6008683cfbba`. Planning branch: `codex/no-progress-comment-plan`.

The final confirmed rule is: include every customer issue whose status category is not Done when its latest comment is at least 14 days old **or its complete comment list is empty and the issue was created at least 14 days ago**. Both branches use the same snapshot time and inclusive elapsed-time threshold. The affected URL is `http://localhost:4319/?view=no-progress`.

Current owners under `skills/customer-defect-triage/`:

- `scripts/lib/view/triage.mjs:20`: `isNoProgressRow` accepts either `noProgress14Days` or `stale14d`; the tab and its metric share this predicate.
- `scripts/lib/operations/ingestProgress.mjs:20`: `tagIngestProgress` computes meaningful-progress age and separately tags membership in the stale query. Meaningful progress can include status/assignee changes and uses author classifications.
- `scripts/lib/jira-source.mjs:79`: `buildStaleScopeJql` uses Jira issue `updated <= -14d`; an old last comment with a recent issue edit can therefore be missed. `buildOpenScopeJql` also restricts release/escalation membership.
- `deploy/refresh-hour.mjs:80`: `latestCommentOf` already reads hydrated comment creation timestamps; `hourRow` does not expose authoritative customer eligibility to the view.
- `scripts/lib/view/row.mjs:27` and `static/render-live.mjs:108`: the presentation row drops progress facts and the Last update cell displays issue update time only.

Read-only live probe: snapshot freshness `2026-09-15T01:00:06.602Z`, hourly run `run-2026-09-15T09`; the API returned 26 of 80 stored rows. Among unresolved issues, 30 stored rows have a last comment at least 14 days old. Missing keys are BCVE-10124, BCIN-9373, BCIN-9539, and BCDA-10197; all four are In Progress and have both old selector flags false. This probe establishes a selection mismatch inside the current snapshot; it does not count additional qualifying commentless issues or prove Jira-wide candidate completeness or the final count after refresh.

External runtime observation: [diagnosis](/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/investigations/2026-09-15-no-progress-comments/diagnosis.md). It lives in the primary checkout, not the planning worktree.

The follow-up probe of the unchanged snapshot found 30 old-comment not-Done customer rows and zero confirmed empty comment arrays. The expected total in that snapshot remains 30; this is not a full Jira census.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Meaning of open | User confirmed every status whose category is not Done, including In Progress | Literal status name Open | Query, classifier and fixture changes |
| No comments | User corrected the rule: confirmed empty list requires issue creation age ≥14 days | Unconditional inclusion or exclusion | Changes classifier, DTO and boundary tests |
| Comment clock | Maximum valid `comment.created` over every author; editing a comment does not reset age | Last edit date or selected authors | Classifier and display fixtures |
| Threshold clock | Exact elapsed `asOf - basisAt >= 14 * 86400000`; basis is latest comment, or issue creation for confirmed empty comments; inject hourly snapshot freshness | Local calendar dates or browser wall clock | Classifier tests and refresh semantics |
| Compatibility | Add versioned `noProgressComment` facts for this tab and matching metric | Repurpose lifecycle `noProgress14Days` | New DTO is easy to remove; repurposing would change unrelated historical consumers |
| Candidate scope | All customer defects in the current configured projects, independent of release/escalation and issue update age | Existing updated cutoff | Broader hourly hydration cost; measure unique keys and requests |

## Assumptions & open questions (required)

The user resolved both material decisions: open means `statusCategory != done`, and confirmed commentless issues require creation age ≥14 days. This latest correction supersedes unconditional commentless inclusion. No product questions remain. A missing, failed or incomplete comment fetch is unknown evidence, never proof of zero comments. Implementation still needs its own authorization.

Customer issue means the configured issue type and project scope plus a nonempty configured Affected Customers field. Do not reuse `membership.customerDefect` as the sole fact: its current shape validation also requires unrelated release/escalation fields. Empty arrays, blank strings, missing values and missing issue-type/status/project facts must be tested. Invalid/incomplete evidence is excluded and counted as incomplete, with a visible warning. All-author creation-time and elapsed-day assumptions require scrutiny in plan approval but do not require a separate implementation decision.

## Out of scope (required)

Changing meaningful-progress lifecycle events, assignment/proposal rules, notifications, source-retention policy, sealed evidence, Jira writes, or the configured project list. No live refresh, deployment, or notification is part of this planning task.

## Numbered work items (required)

1. **S1.1 — Fetch a complete comment-age candidate universe once per issue.** R1/R3/R4; executable packet: `work-items.json`, item S1.1.
2. **S1.2 — Classify authoritative last-comment age and select the tab/metric.** R1/R2/R3/R4; packet: S1.2.
3. **S1.3 — Explain row inclusion and verify the browser journey.** R2/R4/R5; packet: S1.3.

Requirements: **R1** customer issues whose status category is not Done; **R2** latest comment age ≥14 days or confirmed empty comments with issue creation age ≥14 days, both inclusive at the same snapshot instant; **R3** complete candidates irrespective of unrelated edits; **R4** preserve other views/lifecycle semantics and expose missing evidence; **R5** make the reason visible in this tab.

## Planning readiness reviews (required)

### Cold implementer review

Completed by independent reviewer `trace_no_progress`. Findings C1–C3 and their dispositions are recorded in [reviews.md](reviews.md). Technical findings were addressed in the plan/index; the user subsequently resolved both product decisions as recorded above.

### Cross-stage contract review

Completed separately by `contract_review`. Findings CR1–CR4 and their dispositions are recorded in [reviews.md](reviews.md). The updated index has no open material decisions and passes the structural checker. Proposed tests have not been implemented or run. Review completion and checker success are not implementation approval.

## Steps

### S1.1: Source completeness and preserved membership

Add a focused `scripts/lib/source/noProgressCandidates.mjs` owner and mirrored tests. Build the candidate JQL from issue type, Affected Customers, projects and `statusCategory != Done`; omit updated/release/escalation filters. Reuse existing search pagination and full comment hydration capabilities.

Introduce an opt-in combined source fetch for the live hourly path. Search the existing open/changed and legacy stale scopes plus the new broad candidate scope, record each scope's key set, deduplicate keys, and hydrate each key once. Existing non-opt-in fetch APIs retain behavior. Preserve `stale14d` as membership in the old stale query. Wire `createDefaultIngest` and the hourly capture adapter to the combined fetch without running the standalone stale hydration again. Capture all resulting bundles so `buildProjection` has no missing bundle.

Carry `sourceMembership` with booleans `legacyFetched`, `legacyStale`, and `noProgressCandidate`. Compute `liveViewMember` using the original union and original live predicate: `(legacyFetched || legacyStale) && !(legacyNoProgressFlag && !escalated && !unscheduled)`, where `legacyNoProgressFlag = noProgress14Days || stale14d`. This prevents both removal of existing live rows and admission of broad-fetch-only rows. Keep ordinary legacy fallbacks for old projections only in the live view.

Broad-only candidates form a read-only presentation lane. Use `legacyFetched || legacyStale` (not liveViewMember) to gate `sourceWriteOf` cursor advancement, `eligibleFingerprints`, `decisions`, `buildIngestSummarySnapshot`, `buildSummaryViewModel`, ownership/needsAttention, proposal/assignment and notification consumers. Existing members, including legacy stale-only rows, retain their current behavior. Apply ownership to legacy members only, then merge broad-only presentation rows with eligible/needsAttention false and no assignment action. The complete source-key union still protects candidate records from pruning. Add tests proving candidate-only records cannot initiate operational work or change the original cursor/summary universe. One canonical hydrated bundle must feed classifier, capture map and projection.

The combined fetch must not silently truncate or publish success after a failed page/comment fetch. Retain the last good projection and surface refresh failure. Record scope counts, distinct hydrated keys, comment page counts, requests and duration; assert one full hydration per unique key. No arbitrary cap may turn an incomplete universe into a successful result. Reuse the existing pagination implementation, not an assumed Jira comment-date JQL feature.

### S1.2: Comment classification and read contract

Add pure `scripts/lib/lifecycle/noProgressComment.mjs` with an injected `asOf`; mirror tests under `scripts/test/lifecycle/`. Evaluate customer facts and `statusCategory != done` from hydrated source fields, then evaluate complete comment evidence. For a complete empty list, use issue creation time and require age ≥14 days. For nonempty comments, use the latest comment creation time; do not validate issue creation when the comment clock is sufficient. Do not classify by rendered excerpt, issue updated time, meaningful-progress date, author category, release, or stale flags.

Persist additive `noProgressComment` with `schemaVersion: 'no-progress-comment/v1'`, `state: 'eligible'|'ineligible'|'unknown'`, `reason`, `lastCommentAt` (ISO/null), `basis: 'latest-comment'|'issue-created'|null`, `basisAt` (ISO/null), `ageDays` (floor of nonnegative elapsed days from basisAt/null), and `asOf` (the same hourly snapshot instant). Reasons: `stale-comment`, `recent-comment`, `not-customer`, `not-open`, `no-comments`, `recent-creation`, `incomplete-evidence`, `invalid-comment-time`, `invalid-created-time`, `invalid-clock`. Select `max(comment.created)` from the complete nonempty inventory regardless of author/edit time; basis is latest-comment, and basisAt equals lastCommentAt. A valid empty inventory instead uses basis issue-created and basisAt equal to normalized issue.created; lastCommentAt remains null. Set basis/basisAt/ageDays null when the evidence cannot establish a valid clock. Both clocks use exact elapsed `asOf - basisAt >= 14 * 86400000` for eligibility.

A complete empty list with issue creation age ≥14 days yields eligible/no-comments; a valid younger issue yields ineligible/recent-creation. Missing, invalid or future issue.created yields unknown/invalid-created-time only in the empty-comment branch. Missing/incomplete comment evidence remains unknown, never empty. Test commentless creation age exactly 14 days included and one millisecond younger excluded; newly created empty issues excluded; Done/noncustomer empty cases excluded; invalid creation and unknown inventories excluded; and recent comments by any author excluded. A valid nonempty comment clock must work even if issue.created is missing or invalid.

An old issue with a recent comment is excluded: issue creation is a fallback only for a confirmed empty comment inventory. Invalid selected timestamps produce basis/basisAt/ageDays null and unknown state. The DTO is still proposed and unshipped; update its v1 contract directly and use the planned fresh projection rebuild, without a separate production data migration.

Regression transition: adding the first recent comment to an old, previously commentless eligible issue removes it from the tab and matching count at the next snapshot. Evaluate customer/status, then complete inventory, then select the creation clock for empty comments or latest-comment clock for nonempty comments, then apply the same inclusive threshold.

Forward the DTO plus source membership through ingest and `hourRow`; `buildTriageViewModel` uses only the recognized DTO with state eligible for this tab and its metric. Preserve historical meaningful-progress flags and summary/archive contracts. Old/malformed DTOs are unknown and excluded from this tab; never fall back to stale flags. Add `noProgressEvidence` with `schemaVersion: 'no-progress-evidence/v1'`, `status: 'complete'|'incomplete'|'refresh-needed'`, integer `incompleteCount`, and `asOf: ISO|null`. Complete means every fetched candidate has a recognized nonunknown DTO at the projection asOf; incomplete means at least one unknown/mismatched DTO; refresh-needed means a legacy projection lacks the new contract entirely. `incompleteCount` counts unknown/mismatched candidate rows (all fetched rows for a legacy projection); asOf is snapshot freshness when valid, else null. Scope summaries and counts to the same unfiltered tab universe; ordinary filters may reduce displayed rows without changing the metric's meaning.

`buildProjection` persists the projection-level evidence envelope even for zero rows; the view validates and forwards it. Successful complete empty fetch is complete with count 0; old empty projections without the envelope are refresh-needed. `scripts/lib/deploy/hourProjection.mjs` must distinguish an explicit completed ingest from no-ingest/resume: `shouldReuseHourProjection` and `resolveHourProjection` may reuse only for no-ingest, never merely `captured.size === 0`. Failed/incomplete fetch does not publish. Tests cover complete empty, old empty, mixed DTO versions and mismatched asOf.

### S1.3: User-visible reason and acceptance

Expose the DTO in `buildTriageRow`. Pass the active view into `renderRow` through its actual render caller. In the existing Last update cell, preserve issue update time and add `No progress: N days` plus `Last comment: <timestamp>` for old-comment rows. For reason `no-comments`, render `No comments yet · Created N days ago` plus the real creation timestamp from basisAt. Keep the eight-column layout. Show snapshot evaluation time and incomplete/refresh-needed state prominently, without presenting an incomplete count as an authoritative zero.

Keep the navigation label and use this explicit tab explanation: “Customer issues not Done whose latest comment is at least 14 days old, or with no comments and created at least 14 days ago.”

Use the existing browser fixture and spec (the configured Playwright chromium testMatch explicitly lists it). Add the named RED test in the index before implementation. Clicking the metric must request `view=no-progress`, show old-comment age and `No comments yet · Created 14 days ago` with real creation timestamp for a qualifying old commentless issue, exclude newly created empty/recent-comment/Done/noncustomer/unknown cases, preserve filters across reload, and return to the unchanged live list. Capture desktop 1440×900 and mobile 390×844 evidence. Existing source fixtures are sanitized; write mutable captures to the primary checkout only.

## Verification (required)

Proposed test names in the index are specifications to add, not claims of already discovered/passing tests. Record RED before each change, GREEN after, and test discovery receipts. The current worktree lacks `node_modules/.bin/vitest`; resolve the repository's dependency setup before implementation checks. Planning does not require installing dependencies or running a refresh.

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Scope/unique hydration | `npx vitest run skills/customer-defect-triage/scripts/test/source/noProgressCandidates.test.mjs` | RED recorded, then all tests pass; a recently edited old-comment candidate is retained |
| A2 | Clock/DTO/selection | `npx vitest run skills/customer-defect-triage/scripts/test/lifecycle/noProgressComment.test.mjs skills/customer-defect-triage/scripts/test/view/triage.test.mjs skills/customer-defect-triage/scripts/test/deploy/hourProjection.test.mjs` | Both clocks include exactly14 days and exclude boundary-1ms; young empty/recent comments/Done/noncustomer/unknown excluded; first recent comment removes old empty; baseline old-comment probe 30 vs old 26 |
| A3 | Browser journey | `npx playwright test skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs --project=chromium --workers=1` | Named new test and existing browser cases pass; eight columns; evidence exists at both sizes |
| A4 | Regression suite | `npm test` | Exit 0; historical meaningful-progress and source semantics preserved |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Age explanation and time distinction | `http://localhost:4319/?view=no-progress` after approved fresh projection | Old-comment days/time and commentless `No comments yet · Created N days ago` plus real creation timestamp readable; Last update separately identifiable; no overlap at 1440×900 or 390×844 | Primary `output/playwright/customer-defect-triage/no-progress-comments/desktop.png`, `mobile.png` |
| E2 | Incomplete/legacy snapshot | Fixture browser warning state | Explicit unavailable/incomplete message; no misleading complete zero; other tabs usable | Primary `output/playwright/customer-defect-triage/no-progress-comments/incomplete.png` |

Coverage: R1=A1/A2; R2=A2/A3/E1; R3=A1/A2; R4=A1/A2/A4/E2; R5=A3/E1.

## Rollout and rollback

After implementation approval and verification, retain the current projection path and compatible code revision, then produce a new complete projection with the new DTO. Validate its stored bytes against hydrated source using the same asOf and record included/excluded/unknown keys; do not hardcode today's 30 as a permanent expected total. Restart `serve-live.mjs` explicitly bound to the validated new projection file and verify `/health` revision plus `/api` view results. The current hourly writer is not assumed atomic, and latest-run discovery must not select an unvalidated file. On failure restore compatible code and restart explicitly bound to the retained prior projection path; restarting without a binding may select the new run again. Retain source history and sealed packages. This is a later authorized deployment workflow, not part of planning.

Mutable triage evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/no-progress-comments/runs/2026-09-15/`. Browser evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-triage/no-progress-comments/`. Repository-relative evidence paths in the index describe these primary-checkout destinations, never this managed worktree's output tree.
