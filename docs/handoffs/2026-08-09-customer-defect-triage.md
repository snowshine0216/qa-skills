# Handoff — customer defect triage

## Goal

Finish the [customer-defect-triage Wayfinder map](https://github.com/xuyin_mstr/qa-skills/issues/675), revise the staged roadmap from the resulting decisions, and hand an implementation-ready plan to staged execution. The approved page/action contract is [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md).

## Stage status

- Current mode: **Wayfinder planning; do not implement the revised production workflow yet.**
- Canonical map: [#675 — Revise customer defect triage ownership and notification design](https://github.com/xuyin_mstr/qa-skills/issues/675).
- Resolved children: #676, #677, #678, #679, #680, #681, #682, #683, and #684.
- Next and only open child: [#685 — Define trace, cost, and assignment-accuracy observability](https://github.com/xuyin_mstr/qa-skills/issues/685).
- After #685: close the parent decision map, revise `README.md`, `PROGRESS.md`, and affected Stage 1/3/4/6/7 plans, then use `writing-plans` before production implementation.
- Existing implementation: Stage 1 was delivered in PR #613 and reopened by later source-scope evidence. No revised page, assignment action, scheduler, or notification implementation exists.

## Branch + PR

- Worktree: `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`.
- Branch: `codex/customer-defect-triage`.
- Integration-to-`main` PR: none when this handoff was authored; the current session is running the ship workflow and must update this line after PR creation.
- Stage 1 PR: [#613](https://github.com/xuyin_mstr/qa-skills/pull/613), merged into `codex/customer-defect-triage`, not `main`.
- Approved page specification commits: `3e40ce39` through `ea78c794`; latest pre-handoff commit `ea78c794`.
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
- [x] The approved **Assign & comment** action intentionally supersedes the earlier no-reassignment rule: it changes Jira assignee to an eligible selected QE and creates a structured service-authored comment with stale/partial-write reconciliation.
- [x] Post-action rows show **Human assigned/reassigned** workflow intent, retain the original proposal for correctness, and move unscheduled-only issues into reconciliation/recent overlays instead of disappearing when the service comment breaks `supportOnly`.
- [x] Unauthenticated operator capture is explicit: a required self-selected **Recorded operator** from a reviewed directory, immutable server-derived snapshot, `operatorVerified: false`, and no influence on `processedBy` or correctness — evidence: commits `aea4e7d1`, `ea78c794`, independent review approved.
- [x] Notifications run hourly on material deltas; the 18:00 Asia/Shanghai summary runs daily including weekends on Teams and Feishu with per-channel delivery/inclusion receipts — evidence: issue #684 closed.
- [x] GitHub Wayfinder comments record the assignment-policy reversal, prototype decision, recent-assignment behavior, and recorded-operator contract — evidence: comments on issues #675 and #683.

## Remaining (ordered)

- [ ] Claim and resolve [#685](https://github.com/xuyin_mstr/qa-skills/issues/685): define trace/cost/model/prompt/rule versions, confidence/abstention/override evidence, Jira receipts, accuracy, completeness, retention, and redaction.
- [ ] Close parent [#675](https://github.com/xuyin_mstr/qa-skills/issues/675) with a decision-complete summary and explicit superseded assumptions.
- [ ] Revise `skills/customer-defect-triage/config/jira-source.json` and the roadmap/stage plans only after the map closes. Current code/config still reflects the prior six-project, proposal-only, authenticated-server design.
- [ ] Refresh `docs/design/customer-defect-triage/README.md`, `PROGRESS.md`, Stage 1, Stage 3, Stage 4, Stage 6, and Stage 7 so they match all closed decisions.
- [ ] Obtain final human review of the written page spec, then invoke `writing-plans` to create the test-first implementation plan.
- [ ] Reconcile the dangling Stage 1/2 follow-up chain before production implementation resumes.
- [ ] Implement in staged branches with TDD, Playwright desktop/medium/narrow evidence, and stage gates only after the revised plan is approved.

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

## Gotchas & landmines

- Do not implement revised production behavior while #685 or parent #675 remains open.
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
- Preserve unrelated work and the dangling commit chain; do not reset or discard the long-lived integration history.

## Next command to run

Read this handoff, then claim and open the final Wayfinder child:

```bash
gh issue edit 685 --repo xuyin_mstr/qa-skills --add-assignee xuyin_mstr
gh issue view 685 --repo xuyin_mstr/qa-skills --comments
```
