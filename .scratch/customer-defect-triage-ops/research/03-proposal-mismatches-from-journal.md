# What live ranking and assignment-journal mismatches should change the AI proposal overlay?

Ticket: `.scratch/customer-defect-triage-ops/issues/03-proposal-mismatches-from-journal.md`  
Type: research  
Looked up: 2026-08-27 from worktree `research/cdt-ops-03-proposal-mismatches`  
Production root (read-only): `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`

## Verdict

Change three live-overlay rules. Do not reseal Stage 4, do not auto-assign, do not touch the current-assignee column.

1. **Token-boundary domain matching** for short keywords (`report` at minimum). Domain today uses `haystack.includes(keyword)`; CSS already uses `hasToken`. That is the live substring collision.
2. **Add yaolli domain tokens `filter` / `filters`.** Two journal Assigns overrode `lizhu` on Mengyuan filter tickets; intersection with the Mengyuan OR-set would have both-hit `yaolli` @ 0.82.
3. **Inject BCSA → nwang only when CSS maps to nwang (Menglu) or the haystack has auth/login/sec-auth.** Keep `withoutNwang` (never propose nwang except Menglu both-hit). Cheng Qi crashes stay `lizhu` @ 0.40 with an honest why.

Keep the 2026-08-16 agreement fallback: `css_only`, multi-name OR-set, `unmapped_css`, `domain_only`, and history cap still `lizhu` @ 0.40 `human_review_required`. True both-hits already match humans (transaction → Xuejie). Capacity / test Assigns are not ranker bugs.

## Sources

| Source | Path / identity |
|---|---|
| Audit journal | `runtime/journal/assignment.jsonl` — 8 HTTP Assign events, `proposalDecisionId` always null, `writerId` `assignment-http` |
| Newest hour | `runtime/hours/run-2026-08-27T11-30/` (`ranking-summary.json` 15 ranked tops; `projection.json` 31 rows, 12 `human_review_required` / `lizhu` @ 0.40) |
| Assignment-hour projections | Pre/post rows for the eight journal keys (hour ids are Asia/Shanghai) |
| Ranker | `skills/customer-defect-triage/scripts/lib/proposal/ownership-rank.mjs` (`rankOwnership`, `CSS_RAW=0.82`, `UNMAPPED_RAW=0.4`, `HISTORY_CAP=0.55`, `withoutNwang`) |
| Signals | `ownership-signals.mjs` (`CSS_MAP` OR-sets, `DOMAIN_KEYWORDS`, `domainOwnersOf` BCSA inject, `haystackOf` = summary + latestComment excerpt + latestStatus) |
| Why | `proposal-why.mjs` (`whyCaseOf`, `agreedQeOf`, `primaryDomainOf` = first hit in `LIVE_CANDIDATE_ORDER`) |
| Agreement rule | `docs/superpowers/plans/2026-08-16-customer-defect-triage-assign-why.md` — non-`lizhu` only on CSS∩domain both-hit |

Journal `recordedOperator` is Acting-as, not Assign-to. Assigned QE is recovered from the note plus the next hour’s Jira `currentAssignee` after the write (receipt comment author is always the Jira PAT `xuyin`).

## Table

Live `human_review_required` / `lizhu` @ 0.40 from `run-2026-08-27T11-30`, then each journal Assign. Journal keys that later left the board still use the last ranked proposal.

| Issue | CSS person | Proposed | Assigned (if any) | Why case / heuristic | Rule change |
|---|---|---|---|---|---|
| BCVE-10019 | Jing Sun | lizhu @ 0.40 | — | `unmapped_css` (no domain even if allowed; “chapter filter” only) | **keep** unmapped → lizhu |
| BCVE-10125 | Jing Sun | lizhu @ 0.40 | — | `unmapped_css`; suppressed domain `ftp` → yihu | **keep** (unmapped ignores domain by design) |
| BCVE-10020 | Junjuan Qian | lizhu @ 0.40 | — | `unmapped_css`; suppressed export/pdf **and** grid/dashboard | **keep** |
| BCVE-10230 | Jing Sun | lizhu @ 0.40 | — | `unmapped_css`; suppressed token `report` → xuyin | **keep** |
| BCVE-9510 | Jing Sun | lizhu @ 0.40 | — | `unmapped_css`; suppressed `responsive` → yaolli | **keep** |
| BCFR-5986 | Changhai Wang (unmapped) | lizhu @ 0.40 | — | `domain_only`; haystack hits **login** (nwang) **and** **dashboard** (sxiong); `primaryDomainOf` picks sxiong (earlier in `LIVE_CANDIDATE_ORDER`) | **keep** for this overlay (no journal Assign). Residual: login vs dashboard priority |
| BCFR-6155 | Xiaoning | lizhu @ 0.40 | — | `css_domain_conflict` — Xiaoning OR `bizhu or yaolli` vs `application` → bxu (“Library Applications” / “ABP Application”). Semantic application domain, not `reported`-style collision | **keep** conflict → lizhu until a human Assign |
| BCSA-4944 | Cheng Qi | lizhu @ 0.40 | — | `domain_only` + **BCSA-forced nwang domain**; summary has **no** auth/login keyword; `withoutNwang` already blocks proposing nwang | **change** inject rule (why); keep proposed lizhu |
| BCSA-4762 | Cheng Qi | lizhu @ 0.40 | — | same as 4944 (duplicate crash, same force) | **change** inject rule (why); keep proposed lizhu |
| BCED-6534 | Ran Yu | lizhu @ 0.40 | — | `domain_only` `content group` → bxu | **keep** domain_only → lizhu |
| BCVE-9337 | Yihong Xiang | lizhu @ 0.40 | — | `domain_only`; export/excel **and** grid/dashboard; primary = sxiong | **keep** (stale, no journal). Residual: export vs grid |
| BCED-6287 | Ran Yu | lizhu @ 0.40 | — | `domain_only`; `visualization` → pchen beats `widget` → bxu | **keep** |
| BCDA-10742 | Mengyuan | lizhu @ 0.40 | **miyan** (Min). Note: “Dashboard General GUI issue. Pass to Min”. Post-assign hour `run-2026-08-17T13` assignee Min | **css_domain_conflict** caused by **substring collision**: AutoDev excerpt “the **reported** bug” matches `report` via `includes` | **change** token-boundary for `report`. After the fix this becomes `css_only` / OR-set → still lizhu (Min is first of Mengyuan OR; why already lists it). Do **not** accept css_only |
| BCVE-9966 | Nshen | pchen @ 0.82 `both` (viz) | **xuyin** (operator + note `test`). Key gone by `run-2026-08-18T16-30` | test override of a correct both-hit | **keep** (not a heuristic failure) |
| BCDA-11170 | Mengyuan | lizhu @ 0.40 | **yaolli** (note: “Filter related, assign to Yaoli”). Hour `run-2026-08-19T10-30` showed assignee Xue Yin (Jira PAT) then the key left the board | **css_domain_conflict** — Mengyuan OR vs `dashboard` → sxiong. Missing **filter** domain, so yaolli never entered the intersection | **change** add yaolli `filter`/`filters` → both-hit yaolli @ 0.82 |
| BCVE-10108 | Nshen | yihu @ 0.82 `both` (export) | **sxiong** (reason **capacity**, note “Shuai please take a look”). `processedBy` includes sxiong; later CSS Yihong Xiang | correct Nshen∩export both-hit; human capacity override. Haystack also has “Modern Grid” | **keep** |
| BCDA-11389 | Mengyuan | xuezhang @ 0.82 `both` (transaction) | **xuezhang** (Xuejie). Note: “Form Transaction” | both-hit already matched | **keep** |
| BCDA-11379 | Mengyuan | lizhu @ 0.40 | **yaolli**. Note: “Assign to Yaoli since it is related with Filter.” Post-assign assignee Yaoli Li | **css_only** + **OR-set always lizhu**; “Calendar filter” is not a domain keyword | **change** same `filter`/`filters` token → both-hit yaolli @ 0.82 |
| BCDA-11390 | Mengyuan | xuezhang @ 0.82 `both` (transaction) | **xuezhang** (Xuejie). Note: “Transaction related, Assign to Xuejie.” | both-hit already matched | **keep** |
| BCDA-11386 | Mengyuan | lizhu @ 0.40 | **miyan** (Min). Note: “Dashboard Formatting related. Assign to Min.” | **css_only** / **OR-set always lizhu**. No `theme`/`formatting` hit (yatong is not in Mengyuan OR anyway) | **keep** agreement fallback. Why already lists `miyan, xuezhang or yaolli`; operator picked the first name. Do not accept css_only |

Live both-hits on the same hour (not mismatches; do not regress): `BCED-6593` Qiong∩dashboard → sxiong; `BCDA-11406` Mengyuan∩search box → miyan; `BCSA-5619` Menglu∩BCSA force → nwang. The BCSA inject change must still fire for Menglu so 5619 stays accepted.

No live row is `css_only`, `below_60_unmapped`, or history-capped (`HISTORY_CAP=0.55` cannot clear the 0.80 live gate). **History cap: keep.**

## Why the three changes are the minimum

**Substring / `report`.** `cssOwnershipOf` tokenizes; `domainOwnersOf` does `keywords.some((keyword) => haystack.includes(keyword))`. On `BCDA-10742` the summary has no report domain; Gamma AI AutoDev wrote “the reported bug”. That single include flipped Mengyuan from css_only into a fake xuyin conflict. `hasToken('the reported bug', 'report')` is false. Xiaoning + “Report dashboard” fixtures stay valid because `report` is a real token there.

**Filter → yaolli.** Mengyuan maps to `miyan, xuezhang or yaolli`. Journal notes on `BCDA-11170` and `BCDA-11379` both say filter → Yaoli. Today 11170 conflicts with `dashboard` (sxiong ∉ Mengyuan OR) and 11379 is css_only. Adding token `filter`/`filters` puts yaolli in `domainOwners`; `agreedQeOf` returns yaolli; overlay becomes `accepted` @ 0.82 without relaxing agreement. `BCVE-10019` “chapter filter” stays lizhu because Jing Sun is `unmapped_css` and unmapped still zeros domain.

**BCSA inject.** `domainOwnersOf` appends nwang whenever `project === 'BCSA'`. That is load-bearing for Menglu crashes with no auth words (`BCSA-5619` summary is `shi_allocSmall2.cold`). For Cheng Qi it only produces a `sec auth (nwang)` domain_only sentence while `withoutNwang` still proposes lizhu. Narrow the inject: add nwang if CSS `mappedQes` includes nwang **or** the haystack already has auth/login/sec-auth. 5619 unchanged; 4944/4762 become `below_60_unmapped` lizhu.

## Explicit keep (do not do)

- Do **not** accept `css_only` or pick `mappedQes[0]` as `proposedQePOC` for OR-sets. That reopens the 2026-08-16 agreement rule. The why sentence already names the OR list; `BCDA-11386` is an operator using that list, not a missed both-hit.
- Do **not** let unmapped CSS (Jing Sun, Junjuan Qian, …) propose from domain. Meeting note: unmapped → lizhu until named.
- Do **not** raise `HISTORY_CAP` or propose from history priors.
- Do **not** propose nwang on domain_only / BCSA-without-Menglu (`withoutNwang` stays).
- Do **not** retune `primaryDomainOf` order (login vs dashboard, export vs grid) in this overlay; no journal Assign supports it.
- Do **not** reseal `decideProposal` 0.90 / 0.85, auto-assign, or change the current-assignee column.

## Files that would change later (not this ticket)

Live overlay only: `ownership-signals.mjs` (token match + `filter`/`filters` + BCSA inject guard), `ownership-rank.test.mjs` / signals tests, `proposal-why.mjs` only if BCSA-without-Menglu why case becomes `below_60_unmapped`. No Stage 4 seal, no `decision.mjs`.

## What this does not prove

- Journal does not store `selectedAccountId`. Assign-to is inferred from note + next-hour Jira assignee. `BCDA-11170` note says Yaoli while one hour listed Xue Yin (PAT); intent is treated as yaolli.
- `BCVE-9966` is an operator test, not product signal.
- Stale `inTriage: false` HRR rows are ranked but not live-card material; they only constrain “do not regress why honesty” (BCSA).
- No evidence for adding `formatting`/`font`/`search` as domain tokens.
