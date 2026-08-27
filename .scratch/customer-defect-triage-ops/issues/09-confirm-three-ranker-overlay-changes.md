# Ship the three live-overlay ranker changes from the journal research?

Type: grilling
Status: resolved
Blocked by: 03

## Question

[What live ranking and assignment-journal mismatches should change the AI proposal overlay?](03-proposal-mismatches-from-journal.md) recommended exactly three live-overlay changes, and explicitly **not** accepting css_only / OR-set first name / unmapped domain / history:

1. Token-boundary domain matching for short keywords (`report` at least) — `BCDA-10742` AutoDev `"the reported bug"` must not fake an xuyin conflict.
2. Add yaolli domain tokens `filter` / `filters` — Mengyuan filter tickets `BCDA-11170` and `BCDA-11379` both-hit yaolli @ 0.82.
3. Inject BCSA → nwang only when CSS maps to nwang (Menglu) or haystack has auth/login/sec-auth. Cheng Qi stays lizhu; `BCSA-5619` Menglu both-hit must not regress.

Ship all three as the proposal-enhancement slice, or drop/alter any?

## Answer

Operator approved 2026-08-27: **ship all three**. Keep css_only / OR-set / unmapped / domain_only / history as lizhu @ 0.40 `human_review_required`. Do not reseal Stage 4.
