# What live ranking and assignment-journal mismatches should change the AI proposal overlay?

Type: research
Status: resolved
Blocked by:

## Question

The Audit journal is live HTTP Assign events only (`runtime/journal/assignment.jsonl`, eight rows, `proposalDecisionId` always null). Live ranking is `rankOwnership` (meeting-note CSS∩domain, 80% both-hit) written to `runtime/hours/<hour>/ranking-summary.json`. Sealed `decideProposal` 0.90 stays unused for `:4319` overlay.

Read the audit journal, the newest ranking-summary, and assignment notes. For each live row that is `human_review_required` / lizhu @ 0.40, or that a human assigned to someone other than the proposal, name the **concrete heuristic failure** (css_only, domain_only, css_domain_conflict, unmapped_css, BCSA-forced nwang domain, substring collision, OR-set always lizhu, history capped).

Recommend a **minimal live-overlay change set** (signals/ranker/why only). Do not propose resealing Stage 4, auto-assign, or changing the current-assignee column.

Primary sources: production root journal + newest hour ranking-summary + projection rows + `scripts/lib/proposal/ownership-rank.mjs` / `ownership-signals.mjs` / `proposal-why.mjs` + the eight assignment events’ `assignmentReason` / `assignmentNote`.

## Answer

Hour `run-2026-08-27T11-30`: 12 lizhu @ 0.40 HRR rows. Journal: 8 Assigns, `proposalDecisionId` always null. Transaction both-hits already matched Xuejie. Capacity/test Assigns are not ranker bugs.

Minimal live-overlay change set (do not reseal Stage 4, do not auto-assign, do not change current-assignee):

1. Token-boundary domain matching for short keywords (`report` at least) so AutoDev `"the reported bug"` cannot fake an xuyin `css_domain_conflict` (`BCDA-10742`).
2. Add yaolli domain tokens `filter` / `filters` so Mengyuan filter tickets both-hit yaolli @ 0.82 (`BCDA-11170`, `BCDA-11379`).
3. Inject BCSA → nwang only when CSS maps to nwang (Menglu) or the haystack has auth/login/sec-auth; keep `withoutNwang`. Cheng Qi stays lizhu with an honest why; `BCSA-5619` Menglu both-hit must not regress.

Keep: `css_only`, multi-name OR-set, `unmapped_css`, `domain_only`, and history cap still lizhu @ 0.40 HRR.

Findings: [03-proposal-mismatches-from-journal.md](../research/03-proposal-mismatches-from-journal.md) on `research/cdt-ops-03-proposal-mismatches` (`319d5f4b25d4592ff71c9dc884dca784f43f7610`).

