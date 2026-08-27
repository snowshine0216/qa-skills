# Customer Defect Triage: attention Teams, source fidelity, proposal quality, quarter summary

Label: `wayfinder:map`

## Destination

Live Customer Defect Triage on `:4319` (production root `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`) that:

1. Sends a dashboard-parity Teams Adaptive Card when a ticket **enters** Attention, mentioning the CSS-lead by corp email (`sxiong` for Qiong / wjiang / Menglu, `yaolli` for Xiaoning / Mengyuan / Nshen) and also the AI `proposedQePOC` when live confidence ≥ 80%. No auto-assign.
2. Makes membership / no-progress match the operator JQL (QA-Consumption, Q3-label exclusion keeping unlabeled tickets, Urgent Research) without dropping Escalated or resealing Stage 1 five keys. The 14-day clock uses meaningful progress, not raw Jira `updated`.
3. Improves the live AI proposal overlay from ranking-summary + assignment-journal mismatches without resealing Stage 4 `0.90` / `0.85`.
4. Makes End-of-day default to the Quarter summary window, with split AI-proposal vs QE-processing grids (QE rows: ticket summary, short review, timestamps). The 18:00 Teams+Feishu daily card stays `00:00–18:00` that Shanghai day.

## Notes

- Domain: Customer Defect Triage. Use `CONTEXT.md` terms: Attention, CSS person, CSS-lead, proposedQePOC, processedBy, Live overlay, Quarter summary window.
- Consult every session: `skills/customer-defect-triage/SKILL.md`, `docs/design/customer-defect-triage/`, `docs/design/customer-defect-triage/structured-layout.md`, `lib/teams/mentions.mjs`, latest `docs/handoffs/2026-08-18-customer-defect-triage.md`, live hour under the production root `runtime/hours/`.
- This effort **includes** implementation after decisions. Charting writes the map and decision tickets only. Parent stays orchestrator; code slices go to an `implementer`. HITL tickets use `/grilling` and `/domain-modeling`.
- Live overlay only. Do not rewrite sealed Stage 1 `EXACT_SOURCE_PROJECTS` (five keys) or sealed Stage 4 `OWNER_UNIVERSE` / `0.90` / `0.85` / `promoted.json`.
- CSS-lead mention is **not** the CSS→QE ranker. Menglu still ranks toward `nwang`; the Attention card still tags `sxiong`. wjiang is grouped with Irene in the ranker CSS map but tags `sxiong` here.
- Auto-assign stays off. Jira current-assignee column stays Jira-as-is.
- Teams `@` tags use corp email (`mentioned.id`). Email is forbidden on the operator directory and the audit journal; mention identities live in a separate approved directory.
- Mutable runs: production root only. Never write this campaign under `~/.qa-skills` or a managed clone `output/`.
- TDD; `docs/agents/skill-layout.md`; no module > 200 lines.

## Decisions so far

- Destination grilling (this charting session, no ticket) — live `:4319` with the four behaviors, not spec-only; map carries implementation after decisions; auto-assign stays off; Shuai is `sxiong`, Yaoli is `yaolli`; Attention Teams is first-entry Adaptive Card with live-row field parity; CSS-lead mention (not always both leads); also mention `proposedQePOC` when live `accepted` ≥ 80% (tagging-only, do not reseal 0.90); new mention directory; QA-Consumption live overlay; Q3 exclusion with unlabeled kept; Urgent Research in membership; Escalated stays its own summary; 14-day clock is meaningful progress; dashboard Quarter summary window + day filter; channel daily card stays `00:00–18:00`; split EOD grids.
- [Which corp emails do Teams mentions use for sxiong, yaolli, and live-roster QEs?](issues/01-teams-mention-corp-emails.md) — Jira `emailAddress` on each roster accountId is `{name}@microstrategy.com` (sxiong, yaolli, lizhu, pchen, xuyin, xuezhang, bxu, yatong, yihu, miyan, bizhu, shuanwang, nwang). None missing. Mention by that email, not accountId. Entra UPN unverified for five names.
- [What live ranking and assignment-journal mismatches should change the AI proposal overlay?](issues/03-proposal-mismatches-from-journal.md) — three live-overlay changes: token-boundary `report`, yaolli `filter`/`filters`, BCSA→nwang inject only for Menglu CSS or auth haystack. Keep css_only / OR-set / unmapped / domain_only / history as lizhu @ 0.40.
- [Which operator-JQL tickets are missing from live membership or no-progress?](issues/02-operator-jql-missing-keys.md) — 19/23 operator keys missing: all fresh Urgent Research (not in open JQL). `labels NOT IN` dropped 25 unlabeled (23 vs 48). QA-Consumption 0 hits. 7/8 no-progress keys fail verbatim operator JQL (unlabeled / Q3 / 26.12).
- [Who is the CSS-lead mention when the CSS person is not Qiong, wjiang, Menglu, Xiaoning, Mengyuan, or Nshen?](issues/04-css-lead-outside-the-six.md) — Irene → `sxiong`. Unmapped / empty / Cheng Qi / anyone else → no CSS-lead. Collapse duplicate mentions.
- [Do we Teams-notify tickets already in Attention at cutover, or only new entries after ship?](issues/08-attention-cutover-backfill.md) — new entries only; no backfill.
- [Ship the three live-overlay ranker changes from the journal research?](issues/09-confirm-three-ranker-overlay-changes.md) — ship all three; keep lizhu @ 0.40 fallbacks.
- [After adding Urgent Research, is the operator-JQL overlay also subtractive?](issues/10-jql-overlay-additive-vs-subtractive.md) — add Urgent Research to open JQL; drop listed Q3 from unscheduled overlay; keep Escalated, unlabeled, and `26.12` on no-progress; do not exclude `nwang_Q3`.
- [Where does the Teams mention directory live, and who approves it?](issues/07-mention-directory-home.md) — `config/teams-mention-directory.json`, live `runtime/approvals/` by `xuyin`, include `nwang`, skip a missing mention and still send the card.
- [What Adaptive Card is dashboard-parity for an Attention entry?](issues/05-attention-teams-card.md) — prototype 05 FactSet, no Assign, three mention cases.
- [What does the quarter-span End-of-day view look like with split AI-proposal and QE-processing grids?](issues/06-quarter-eod-split-grids.md) — stacked grids; QE processing on top; group by processor name A–Z; processor leftmost.
- Plan approved 2026-08-27 — [2026-08-27-customer-defect-triage-ops.md](../../docs/superpowers/plans/2026-08-27-customer-defect-triage-ops.md). Implementation starts Stage 1.

## Not yet specified

- Summary archive vs live-rebuild for a quarter-length dashboard (today’s archive is 90 daily stubs).
- Whether Attention cards also go to Feishu (hourly path is Teams-only today).
- Mobile/narrow layout of the split EOD grids beyond the existing Stage 6 breakpoints (Stage 4 eyeball).
- Whether Jira mailbox ≠ Entra UPN for the five unverified names (plain-text mention, not a stage fail).

## Out of scope

- Auto-assign to Jira.
- Rewriting sealed Stage 1 five-project keys or sealed Stage 4 `0.90` / `0.85` / twelve-name universe.
- Changing the live **Current assignee** column (CSS names stay).
- Adding `nwang` to `operator-directory.json`.
- The knowledge dashboard (`tools/knowledge-dashboard`).
- Production self-training of the ranker.
