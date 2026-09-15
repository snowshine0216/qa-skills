# Planning reviews

Reviewed requirement, including the latest user correction: customer defect with status category not Done, and either latest comment age >=14 days or a confirmed empty comment inventory AND issue creation age >=14 days. Source revision: 909f85dce7d8ec2aad328dd4612d6008683cfbba. Independent reviewers returned findings; the parent reconciled them against the revised plan and work-item index. Resolved below means resolved in the plan, not implemented or tested.

| ID / review | Items | Finding and source evidence | Materiality / authority | Disposition and resolution |
|---|---|---|---|---|
| C1 / cold implementer | S1.1, S1.2 | Broad candidates could enter all-row summary consumers: view/summary.mjs buildIngestSummarySnapshot/buildSummaryViewModel and ingest eligibility. | Material; plan author | Resolved: S1.1 defines operationalMember from the original source union, names the summary/cursor/decision/ownership consumers and owner files, and binds isolation assertions into its test. liveViewMember is explicitly not the operational gate. |
| C2 / cold implementer | S1.2, S1.3 | Row-only DTOs cannot prove complete zero results or distinguish old empty snapshots. | Material; plan author | Resolved: projection noProgressEvidence schema, producer buildProjection, consumer buildTriageViewModel, complete/incomplete/refresh-needed states, common asOf and complete-empty/mixed-version assertions are specified. |
| C3 / cold implementer | S1.3 | liveRowHtml does not exist; static/render-live.mjs exports renderRow. | Non-material owner correction; plan author | Resolved: actual chain renderLive → renderBoard → renderRows → renderRow is used. |
| CR1 / contract | S1.1, S1.2 | Candidate-only rows could change summary/archive, eligibility, ranking or attention work. | Material; plan author | Resolved with C1: structured source membership, operational consumer gating and assertions now accompany the prose. |
| CR2 / contract | S1.1, S1.2 | scripts/lib/deploy/hourProjection.mjs reuses previous data when captured.size is zero. | Material; plan author | Resolved: explicit ingestCompleted fact distinguishes completed empty refresh from no-ingest/resume; shouldReuseHourProjection/resolveHourProjection and their existing test file are named owners. |
| CR3 / contract | S1.3 | Incorrect renderer function reference. | Non-material; plan author | Resolved with C3. |
| CR4 / contract | Rollout | Existing writer is not proven atomic and service may be bound to an explicit older projection. | Material; plan author | Resolved: remove atomic-path assumption; validate retained/new files, restart with explicit new binding, inspect /health and API, roll back compatible code and explicit prior binding. No publication subsystem added. |
| D1 / both reviews | All | Open may mean unresolved or the literal status Open. Four observed omissions are In Progress. | Material; user | Resolved: user confirmed any status not Done; use statusCategory != done, including To Do and In Progress. |
| D2 / both reviews | S1.2, S1.3 | No latest comment exists for commentless issues. | Material; user | Resolved by latest correction: use issue creation age >=14 days only for confirmed empty inventory. lastCommentAt remains null; basis=issue-created, basisAt=issue.created, ageDays measures creation age. Display No comments yet and Created N days ago. |

## Clarification delta reviews

The earlier unconditional-commentless interpretation is superseded. The latest delta uses issue.created only after customer/status and complete-empty-inventory checks. Missing/incomplete comments remain unknown. Missing/invalid/future creation dates make the empty branch unknown; a valid nonempty latest-comment branch does not depend on issue.created. Tests cover exact 14 days and one millisecond younger for both clocks, young empty issues excluded, and an old issue with a recent comment excluded. A first recent comment removes a previously qualifying commentless issue from the tab/count. The UI shows the actual clock used for each row.

Both independent reviewers (`trace_no_progress` and `contract_review`) reviewed this latest delta and reported no material gaps or contradictions. They required explicit branch precedence and null basisAt/ageDays for invalid timestamps; those requirements are included in the updated packet.

## Verification receipts

- Parent reran the structural checker after applying the user's resolutions: ready=true, issues=[], reviewItems=[]. Both independent delta reviews are recorded above; proposed regression tests remain unimplemented.
- Read-only live browser inspection, GET endpoints and Node model replay reproduced 26 displayed vs 30 eligible within the captured snapshot. A new read-only replay after clarification found 30 old-comment non-Done customer rows and zero confirmed commentless rows in that same snapshot. This is not a full Jira census.
- Six relevant source files matched the primary service checkout by SHA-256 comparison: ingestProgress.mjs, jira-source.mjs, view/triage.mjs, view/row.mjs, render-live.mjs, refresh-hour.mjs.
- Targeted Vitest could not start because this worktree has no installed node_modules/.bin/vitest. This is a dependency prerequisite for implementation, not a passing test claim.
- Detailed diagnosis and checker receipt: primary checkout output/customer-defect-triage/investigations/2026-09-15-no-progress-comments/diagnosis.md and readiness.json.

No code implementation, production refresh, Jira write, notification, or deployment was performed. Product decisions D1/D2 are resolved. Implementation remains outside this planning request.
