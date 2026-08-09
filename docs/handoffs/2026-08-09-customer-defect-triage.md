# Handoff — customer defect triage

## Goal

Finish the [customer-defect-triage Wayfinder map](https://github.com/xuyin_mstr/qa-skills/issues/675), revise the staged roadmap from the resulting decisions, and hand an implementation-ready plan to staged execution. The approved page/action contract is [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md).

## Stage status

- Current mode: **Wayfinder planning; do not implement the revised production workflow yet.**
- Canonical map: [#675 — Revise customer defect triage ownership and notification design](https://github.com/xuyin_mstr/qa-skills/issues/675).
- Resolved children: #676, #677, #678, #679, #680, #681, #682, #683, and #684.
- Next and only open child: [#685 — Define trace, cost, and assignment-accuracy observability](https://github.com/xuyin_mstr/qa-skills/issues/685).
- After #685: update the single consolidated page design, close the parent decision map, revise `README.md`, `PROGRESS.md`, and affected Stage 1/3/4/6/7 plans, then use `writing-plans` before production implementation.
- Existing implementation: the original Stage 1 contract was completed in PR #613 and merged into this integration branch. Later decisions changed its source scope and downstream behavior, so **revised Stage 1 has not started**. No revised page, assignment action, scheduler, or notification implementation exists.
- Sequencing confirmed by the user on 2026-08-09: walk through and close every GitHub decision ticket before hands-on revised implementation.

## Branch + PR

- Worktree: `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`.
- Branch: `codex/customer-defect-triage`.
- Integration-to-`main` PR: intentionally deferred. Reuse this branch through decision closure, plan revision, and revised staged implementation; open the PR only when the revised implementation and gates are ready for `main`.
- Stage 1 PR: [#613](https://github.com/xuyin_mstr/qa-skills/pull/613), merged into `codex/customer-defect-triage`, not `main`.
- Approved page specification commits: `3e40ce39` through `ea78c794`; latest pre-handoff commit `ea78c794`.
- Planning handoffs commit: `61b2357c`.
- Narrow pre-landing hardening already committed: `728c4a66` (malformed Jira response validation, broader credential redaction for reviewed common forms, exact-HEAD/persisted-evidence gate checks).
- Release metadata commit: `2114fcd4`; remote-history reconciliation/pushed head before this handoff update: `3a46e667`.
- Research commits are separate lineages: Jira contracts `fcb5bf13`; QE history `ec9ac8ec`.
- Historical dangling follow-up chain to preserve until reconciled: `513405ba` → `ac43c1db` → `da6e218a` → `3b799893` → `9522c489`.

## Environment & ports

- Node.js 22 or newer.
- Live Jira requires `JIRA_BASE_URL`, `JIRA_EMAIL`, and `JIRA_API_TOKEN` through existing env helpers.
- GitHub work uses authenticated `gh` against `xuyin_mstr/qa-skills`.
- Model execution uses an authenticated Codex or Claude Code outer orchestrator. There is no API key and production code must not call a hosted model API or shell out to `codex`/`claude`.
- Planned service host: current machine `HANM8031-B.local`; bind `0.0.0.0:4319`, plain internal HTTP, no application authentication, same-origin mutations, no wildcard CORS.
- Planned process manager: macOS `launchd` for `serve`; hourly 24×7 outer-orchestrated `run-once`/resume flow.
- Durable root: `/Users/xuyin/.qa-skills/output/customer-defect-triage/` for source/processed records, segmented journals, projections, commands, receipts, outbox/delivery, traces, costs, cursors, leases, reports, and gates.
- The browser prototype companion used port `64396` and `.superpowers/`; it is disposable and gitignored, not the production service.

## Done (with evidence)

- [x] Jira source fields and the exact open/escalated/untouched-unscheduled predicate were researched — evidence: issue #676 closed; research commit `fcb5bf13`.
- [x] Twelve requested Jira identities and historical processor evidence were researched — evidence: issue #677 closed; research commit `ec9ac8ec`. Active Jira identity does not itself prove current QE eligibility.
- [x] Stage 1 project set is exactly `BCFR`, `BCED`, `BCDA`, `BCVE`, `BCIN`; both `BCEN` and `BHDE` are excluded — evidence: issue #678 closed after user decision.
- [x] Escalated-only and untouched-unscheduled issues are eligible; escalated-plus-unscheduled remains visible but suppresses proposal and assignment — evidence: issue #679 closed.
- [x] Ground truth uses Jira-account-ID equality, `proposedQePOC`, calibrated `proposalConfidence`, Jira-derived `processedBy`, and `proposalCorrectness`; sparse `QA Owner` is excluded — evidence: issue #680 closed.
- [x] Model policy uses authenticated outer orchestration, Codex `gpt-5.6-terra` medium by default, no API key, no in-process/CLI subprocess, calibrated 0.90 gate plus lower-bound safety, and explicit budgets — evidence: issue #681 closed.
- [x] Hosting is unauthenticated internal HTTP on the current machine with local-disk persistence — evidence: issue #682 closed.
- [x] The page prototype is approved and issue #683 is closed — evidence: `docs/superpowers/specs/2026-08-09-customer-defect-triage-page-design.md`, independent spec review approved, browser direction `table-ops-v3`.
- [x] The browser mockup was revised to the approved table-first direction at `.superpowers/brainstorm/16504-1786236538/content/table-ops-v3.html`. It is a disposable gitignored prototype; the tracked design specification is the durable contract.
- [x] The approved **Assign & comment** action intentionally supersedes the earlier no-reassignment rule: it changes Jira assignee to an eligible selected QE and creates a structured service-authored comment with stale/partial-write reconciliation.
- [x] Post-action rows show **Human assigned/reassigned** workflow intent, retain the original proposal for correctness, and move unscheduled-only issues into reconciliation/recent overlays instead of disappearing when the service comment breaks `supportOnly`.
- [x] Unauthenticated operator capture is explicit: a required self-selected **Recorded operator** from a reviewed directory, immutable server-derived snapshot, `operatorVerified: false`, and no influence on `processedBy` or correctness — evidence: commits `aea4e7d1`, `ea78c794`, independent review approved.
- [x] Notifications run hourly on material deltas; the 18:00 Asia/Shanghai summary runs daily including weekends on Teams and Feishu with per-channel delivery/inclusion receipts — evidence: issue #684 closed.
- [x] GitHub Wayfinder comments record the assignment-policy reversal, prototype decision, recent-assignment behavior, and recorded-operator contract — evidence: comments on issues #675 and #683.
- [x] Ship review hardened the inherited Stage 1 baseline without implementing the revised product design: malformed HTTP-200 Jira payloads now fail closed, reviewed common secret forms are redacted, and gates require current-HEAD evidence that still exists on disk — evidence: commit `728c4a66`; focused 73/73, full 19,229 Vitest tests plus isolation/153 Bats/cleanup, and pre-push 2,478/2,478 all green.

## How issues map to design artifacts

- GitHub children #676–#685 are decision records, not one-design-file-per-ticket implementation units.
- Their approved answers converge into the one canonical specification: `docs/superpowers/specs/2026-08-09-customer-defect-triage-page-design.md`.
- After the decision map closes, that specification is propagated into the roadmap plus the affected Stage 1/3/4/6/7 plan files.
- Only then does `writing-plans` produce the test-first implementation plan. Implementation does not begin merely because one child ticket closes.

## Stage 1 interpretation

- **Stage 1 v1: complete.** PR #613 implemented the original six-project, unscheduled-focused ingestion/reconciliation baseline and merged it into this integration branch.
- **Stage 1 revised contract: pending by design.** Closed tickets changed the project set, eligibility predicate, required fields, outcome semantics, hosting/action behavior, and notification/observability requirements.
- The old implementation is retained as a reusable baseline; it is not treated as the final implementation and is not being discarded or silently promoted to `main`.
- Commit `728c4a66` is limited defensive hardening found while reviewing the inherited baseline. It does not implement the new five-project source contract or the approved dashboard workflow.

## Remaining (ordered)

- [ ] **Next session — final decision ticket:** claim and resolve [#685](https://github.com/xuyin_mstr/qa-skills/issues/685): define trace/cost/model/prompt/rule versions, confidence/abstention/override evidence, Jira receipts, accuracy, completeness, retention, and redaction.
- [ ] Update the single canonical page specification with #685's approved observability contract; do not create a separate design file merely because #685 is a separate ticket.
- [ ] Close parent [#675](https://github.com/xuyin_mstr/qa-skills/issues/675) with a decision-complete summary, confirmation that #676–#685 are represented in the canonical spec, and an explicit list of superseded assumptions.
- [ ] **Planning session after ticket closure:** refresh `docs/design/customer-defect-triage/README.md`, `PROGRESS.md`, Stage 1, Stage 3, Stage 4, Stage 6, and Stage 7 so they match all closed decisions.
- [ ] Obtain final human review of the consolidated written spec, then invoke `writing-plans` to create the test-first implementation plan.
- [ ] Reconcile the dangling Stage 1/2 follow-up chain before production implementation resumes.
- [ ] **Implementation stage only after plan approval:** revise `skills/customer-defect-triage/config/jira-source.json` to exactly `BCFR`, `BCED`, `BCDA`, `BCVE`, `BCIN`; implement the escalated-or-untouched-unscheduled predicate, required projection fields, and the approved overlap policy.
- [ ] During revised Stage 1 implementation, address deferred hardening: additional credential forms/residual-secret scan, stable Jira snapshot bracketing, bounded hydration with `Retry-After`, atomic generation publication, and local-data migration/rebuild behavior.
- [ ] Run live reconciliation, regenerate automated evidence on the final commit, obtain E1 human approval, and write a new exact-HEAD green Stage 1 gate.
- [ ] Implement later stages with TDD and Playwright desktop/medium/narrow evidence, then open the integration-to-`main` PR only when the revised staged exit criteria are satisfied.

## Deviations

- The original design prohibited Jira reassignment. The approved button now assigns the selected eligible QE in Jira and adds a structured comment because the user explicitly changed the workflow during prototype review.
- The original design required HTTPS/Entra. The approved host is plain internal HTTP with no authentication and an explicitly unverified self-selected operator label.
- The original six-project Stage 1 scope included `BCEN`; the approved scope removes both `BCEN` and `BHDE`, leaving five projects.
- The original model adapter assumed a hosted API. The approved design uses only authenticated outer Codex/Claude orchestration with spawn-manifest/resume artifacts.
- The original notification design centered on lifecycle cards. The approved design is hourly delta-only plus a daily Teams-and-Feishu operational summary, including weekends and post-18:00 carry-forward.
- The approved table keeps recently assigned unscheduled-only rows outside active counts for at least 24 hours and until both channel summaries include the action; this prevents an assignment comment from making the row vanish immediately.

## Awaiting human confirmation

- Final written-spec review before `writing-plans`; the user approved the visual direction and each later behavior adjustment, but has not yet given the final document-level `approved` response.
- Approve the exact active Jira Integration account ID for the `supportActorAccountIds` allowlist before the untouched-unscheduled predicate becomes production-binding.
- Approve the versioned eligible-assignee subset and operator directory from the 12 researched identities, including Lingping's manager status, Shuang's availability, and team/domain routing for the five additions.
- Confirm whether Jira `Case Status` (`customfield_10128`) is the intended ServiceNow-status field.

## Explicit implementation deferral

- This handoff/specification session does not change the revised Stage 1 source contract, page runtime, Jira mutation flow, scheduler, model orchestration, or notifications.
- The integration branch is deliberately reused so PR #613's baseline, research, decision history, and approved spec remain together.
- Reuse does not mean the old Stage 1 scope is accepted as final. The stale six-project configuration and old query remain visible until the post-#675 implementation plan schedules their test-first replacement.
- No integration-to-`main` PR should be opened merely to land the old baseline. The eventual PR must describe both the inherited baseline and the completed revised behavior.

## Gotchas & landmines

- Do not implement revised production behavior while #685 or parent #675 remains open.
- Do not interpret the presence of Stage 1 code in a branch-to-`main` diff as new work from the specification session; it is inherited from PR #613, whose base was this integration branch.
- `skills/customer-defect-triage/config/jira-source.json` still names `BI-Engine CTC`; this is stale by decision, not an accidental omission.
- `supportOnly` means at least one comment and every author account ID is approved support. The service-authored assignment comment makes an unscheduled-only issue leave source membership; the retained overlay is load-bearing.
- Escalated-plus-unscheduled is a downstream policy exception, not a JQL exclusion.
- The 12 Jira accounts are a candidate universe. Assignment and operator directories require separately reviewed eligibility/effective intervals.
- `Human assigned` is workflow intent, not verified identity. Always say **Recorded operator** and persist `operatorVerified: false`.
- Jira assignment and comment are separate writes. Never report success before reread; uncertain comment creation is at-most-once and uses the reviewed terminal-partial/recovery state machine.
- Same-command retries retain the immutable original operator snapshot even if the directory changes. Recovery records original and repair operators separately.
- Recent-assignment and daily-summary counts distinguish distinct tickets from assignment actions; correctness and matrix attribution use the latest confirmed `processedBy`.
- Model confidence must be calibrated. Raw scores never become probability labels.
- Production code must preserve the repository's orchestrator-only rule; no skill-internal Codex/Claude subprocess and no hosted API fallback.
- Never persist unsanitized Jira descriptions/comments, credentials, or customer/case identifiers into trace, research, or browser artifacts.
- Stage gates live below `QA_SKILLS_HOME` outside Git; source-schema changes invalidate prior Stage 1 evidence.
- The historical Stage 1 green gate is not reusable after code/schema commits. Exact-HEAD evidence and E1 approval must be regenerated during revised implementation, not during the decision-ticket session.
- Adversarial review also deferred these rollout risks to revised implementation: `UID/PW`/refresh-token/cloud-secret/PEM residual redaction and scan, torn Jira hydration, unbounded `3N` request fan-out without `Retry-After`, and non-atomic multi-file publication.
- Preserve unrelated work and the dangling commit chain; do not reset or discard the long-lived integration history.

## Next command to run

Read this handoff completely, then work only on the final Wayfinder child. Do not edit production code or the old stage plans until #685 and parent #675 are closed:

```bash
gh issue edit 685 --repo xuyin_mstr/qa-skills --add-assignee xuyin_mstr
gh issue view 685 --repo xuyin_mstr/qa-skills --comments
```

## Paste-ready next-session prompt

```text
Continue customer-defect-triage Wayfinder planning on the existing integration branch from /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills/docs/handoffs/2026-08-09-customer-defect-triage.md. Read the handoff completely first. Work only on GitHub issue #685, the final child of #675: define and obtain approval for trace/cost/model/prompt/rule versioning, confidence and abstention evidence, Jira mutation receipts, proposal correctness and processedBy measurement, completeness, retention, and redaction. Record the approved decision in #685 and update the single canonical spec at docs/superpowers/specs/2026-08-09-customer-defect-triage-page-design.md; do not create one design file per ticket. After #685 is resolved, verify that #676–#685 are all represented in the canonical spec, summarize superseded assumptions, and close parent #675. Do not change production code, the stale Stage 1 source config, or old stage plans in this session. End with an updated handoff and a prompt for the following plan-revision session.
```
