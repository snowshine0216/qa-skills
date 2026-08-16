# Handoff — customer defect triage

## Goal

Revise the [customer-defect triage roadmap](../design/customer-defect-triage/README.md) through the [Wayfinder decision map](https://github.com/xuyin_mstr/qa-skills/issues/675), then hand an implementation-ready design to staged execution. The revision adds escalation-aware intake, a richer issue record, QE POC selection, historically derived deterministic assignment rules, confidence gating, an authenticated status page, updated Teams notifications, and auditable model/time/token/currency cost.

## Stage status

- Current mode: **Wayfinder planning; do not implement the revised production workflow yet.**
- Canonical map: [Revise customer defect triage ownership and notification design](https://github.com/xuyin_mstr/qa-skills/issues/675).
- Existing implementation: Stage 1 was delivered in PR #613, then reopened; Stage 2 Task 1 exists only in the dangling follow-up chain recorded below.
- Design files: Stages 1–7 exist, but have **not** been revised for the new requirements.
- Next decision: [Decide the customer-defect Jira project scope for Stage 1](https://github.com/xuyin_mstr/qa-skills/issues/678).
- Parallel decision: [Choose the authenticated live-page deployment target](https://github.com/xuyin_mstr/qa-skills/issues/682).
- Both initial research tickets are resolved; the next frontier is entirely human decision work.

## Branch + PR

- Integration worktree: `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`.
- Local integration branch: `codex/customer-defect-triage` at `e7e0f32f`; it is ahead 412 / behind 2 relative to the old remote integration lineage.
- Stage 1 PR: [#613](https://github.com/xuyin_mstr/qa-skills/pull/613), merged into `codex/customer-defect-triage`, not `main`.
- Integration-to-`main` PR: none.
- Jira research branch: `research/customer-defect-jira-contracts`, commit `fcb5bf13d01d9a1ba41ef10f9b196d77b19304ea`.
- QE-history research branch: `research/customer-defect-qe-history`, commit `ec9ac8ec`.
- Latest unrecovered Stage 1/2 follow-up chain remains dangling: `513405ba` → `ac43c1db` → `da6e218a` → `3b799893` → `9522c489`.

## Environment & ports

- Node.js 22 or newer.
- Live Jira research requires `JIRA_BASE_URL`, `JIRA_EMAIL`, and `JIRA_API_TOKEN` through the existing Jira/env helpers.
- The planned review service previously used port `4319`; the revised persistent HTTPS deployment target is not yet selected.
- Recommended live-page shape: Jenkins runs `run-once`; a separate always-on skill-owned `serve` process reads durable projections; Teams cards use `Action.OpenUrl`; Entra SSO protects the page; POC selection writes an event and an idempotent Jira comment.
- Reuse repository observability contracts: `trace.jsonl`, `cost_events.jsonl`, model identity, timing/completeness reports, and the run dashboard.

## Done (with evidence)

- [x] The destination and standing requirements were grilled and domain boundaries clarified — evidence: user confirmed Jira assignee remains primary owner; `qePoc` is separate; selection writes an event plus Jira comment; low confidence assigns nobody.
- [x] The customer attention queue is defined at policy level as open escalated issues plus untouched unscheduled issues; JQL is primary and support-only comments are the secondary untouched predicate.
- [x] Historical deterministic rules precede model ranking; confidence is calibrated from reviewed history; below threshold produces `human_review_required`.
- [x] The Wayfinder map has 10 native child tickets and verified native blocker edges — evidence: GitHub GraphQL query on map issue 675.
- [x] [Resolve Jira source fields and the customer attention-queue predicate](https://github.com/xuyin_mstr/qa-skills/issues/676) is resolved and indexed on the map — evidence: commit `fcb5bf13`, issue closed.
- [x] Jira field/queue research recorded exact field contracts and a reproducible candidate predicate — evidence: [`docs/research/customer-defect-jira-contracts.md`](https://github.com/xuyin_mstr/qa-skills/blob/research/customer-defect-jira-contracts/docs/research/customer-defect-jira-contracts.md).
- [x] Live Jira research found 33 broad candidates and a provisional final union of 8 after the support-only predicate.
- [x] [Inventory the QE roster and historical customer-defect processing evidence](https://github.com/xuyin_mstr/qa-skills/issues/677) is resolved and indexed on the map — evidence: commit `ec9ac8ec`, issue closed.
- [x] All 12 requested QE identities resolve uniquely to active Jira accounts; the five additions are Bin (Jason) Xu/bxu, Yanping Tong/yatong, Yi (Yvonne) Hu/yihu, Min (Nancy) Yan/miyan, and Bingjie Zhu/bizhu.
- [x] QE-history research found 907 issues across five undisputed projects, 967 with BHDE, and a 480-issue roster-linked cohort with 392 Done issues.
- [x] `QA Owner` is populated on only 1 of 967 issues, proving it cannot be the historical assignment ground truth by itself.
- [x] Teams hosting research established that raw HTML is unsuitable; the interactive page requires a persistent HTTPS service, while a Teams tab is optional and not a hosting substitute.

## Remaining (ordered)

- [ ] Work [Decide the customer-defect Jira project scope for Stage 1](https://github.com/xuyin_mstr/qa-skills/issues/678): confirm whether the now-resolving `BCEN` scope is correct and whether `BHDE` is separate/in scope.
- [ ] Work [Define escalation exceptions and QE POC eligibility states](https://github.com/xuyin_mstr/qa-skills/issues/679), including the escalated-plus-unscheduled no-owner exception.
- [ ] Work [Choose the authenticated live-page deployment target](https://github.com/xuyin_mstr/qa-skills/issues/682): App Service + Entra, private host + Entra Application Proxy, or another approved internal HTTPS platform.
- [ ] Resolve the historical-rule/ground-truth, model/confidence/budget, notification/no-progress, prototype, and observability tickets in native dependency order.
- [ ] Only after the map has no open tickets, revise `README.md`, affected Stage 1/3/4/6/7 plans, `PROGRESS.md`, and this handoff.
- [ ] Recover/reconcile the dangling follow-up chain before implementation resumes.

## Deviations

- The previous plan treated Jira assignee and proposed owner as the only ownership concepts. The revision introduces a separate `qePoc`; it never changes Jira assignee.
- The previous Teams plan centered on three paginated cards and a localhost review server. The revision uses a channel card/link plus an authenticated persistent status page with POC selection and Jira writeback.
- The former Stage 1 hand-picked sample and green gate were superseded by production-query stratification; the persisted gate remains blocked.
- Earlier evidence said `BI-Engine CTC` was absent. Fresh research says `BCEN` resolves live and `BHDE` is separate, so project scope must be decided rather than silently substituted.

## Awaiting human confirmation

- Confirm the Stage 1 project set: retain the live `BCEN` project, add/exclude `BHDE`, and list any other required projects.
- Confirm that Jira `Case Status` (`customfield_10128`) is the intended ServiceNow-status field; no field literally named `ServiceNow Status` exists.
- Approve the exact Jira Integration account as a support-author allowlist member before the support-only predicate is production-binding.
- Confirm `BHDE` inclusion, whether Lingping remains eligible as a manager, Shuang availability after OOO, and routing domains for the five added QE members.
- Verify the five new members' Microsoft Entra identities before using them in Teams mentions; Jira and GitHub expose different email domains.
- Confirm that the sparse historical `QA Owner` field is advisory only and not assignment ground truth.
- Choose the persistent HTTPS/Entra hosting target and operational owner.

## Gotchas & landmines

- Do not revise or implement the stage plans while decision tickets remain open; the map is the source of planning order.
- `supportOnly` must mean at least one comment and every author account ID is in an approved allowlist. Display names are not stable identity.
- Never persist Jira bodies/comments in research or trace artifacts; store sanitized metadata, hashes, evidence references, and counts.
- Raw model confidence is not calibrated probability. Thresholds must be selected against held-out human-reviewed history and versioned per policy.
- Do not tag a Teams user or produce a `qePoc` below threshold; emit `human_review_required` instead.
- The skill can own server code, but Jenkins cannot provide an interactive page after a build exits; `serve` needs an always-on deployment.
- The Stage 1 gate lives outside Git under `QA_SKILLS_HOME`; later source-schema changes invalidate its evidence again.
- Preserve the dangling commit chain before Git garbage collection.

## Next command to run

Load the map, then claim the first unblocked human decision before working it:

```bash
gh issue view 675 --repo xuyin_mstr/qa-skills --comments
gh issue edit 678 --repo xuyin_mstr/qa-skills --add-assignee xuyin_mstr
gh issue view 678 --repo xuyin_mstr/qa-skills --comments
```
