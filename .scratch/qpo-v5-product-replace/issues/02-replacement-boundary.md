# What does the replacement-boundary name as v5-owned vs Current QPO-retained?

Type: grilling
Status: resolved
Blocked by:

## Question

The destination is generator substitution, not whole-skill replacement. The Dynamic-template-v5 final report already recommended: retain coverage spine, XF audit, review/refactor, checkpoint, and quality refactor; only partially replace the coverage ledger; keep publishing and sign-off outside the reduced generator. Live capture, `--refine`, and the spawn loop were not in that table.

For each responsibility, lock one disposition — v5-owned, Current QPO-retained, or hybrid — and file the spec at `docs/superpowers/plans/evidence/qpo-v5-product-replace/replacement-boundary.md` (not in the Replay campaign go-no-go).

Responsibilities to name: live capture (Phase 0–1), UX preflight, feature decision / coverage spine (2.5), coverage ledger (3), Dynamic-template-v5 analyze/draft/conditional review/refactor, XF audit (4.5), checkpoint (5b), quality refactor (6), finalization / Feishu (7), `--refine`, wiki injection.

Do not delete a Current QPO responsibility by silence. Do not treat the Replay Input adapter as the live capture path.

## Answer

`simplified` sequence: `0 → 0.5 → 1 → 2 → 2.5 →` Dynamic-template-v5 analyze / draft / conditional review / refactor `→ 4.5 → 5b → 7`. Does not run 3 / 4a / 4c / 4b / 5a / 6.

Current QPO-retained: live capture, UX preflight, Phase 2 index, Phase 2.5 spine, XF 4.5 after the v5 draft, checkpoint 5b, Phase 7 (header / `latest` / Feishu), wiki hook, `--refine`. v5-owned: analyze / draft / conditional review / refactor (replaces 4a–4b, 5a, 6). Phase 3 ledger does not run.

No `qa_execution_contract.json` on `simplified`. Dashboard is production `qa-plan-orchestrator` with wall time and every trace for this sequence. qa-browser-test is not rewritten; `--qa-plan` at `latest`. `comprehensive` is untouched.

Spec: `docs/superpowers/plans/evidence/qpo-v5-product-replace/replacement-boundary.md`.

## Comments

- 2026-08-18: claimed. Grilling opened on the replacement-boundary. Facts: destination is generator substitution, not whole-skill deletion; `simplified` is Dynamic-template-v5, `comprehensive` is the Current QPO pipeline. V5 final report recommended retain spine, XF, review, checkpoint, quality; ledger only partially replaced. Ticket 04: live `runDir` is `sourceRunDir`; Phase 0–1 never writes xf; v5 `prepare` fail-closes on a missing family. Ticket 05: recorded v5 `verify` writes nothing; Phase 7 must still promote a headered `qa_plan_final.md` plus `latest`. Replay Input adapter is not the live path. Spec path: `docs/superpowers/plans/evidence/qpo-v5-product-replace/replacement-boundary.md` — file on resolve, not this round.
- 2026-08-18: Round 1 agreed. Q1 = live capture + UX preflight Current QPO-retained. Q2 = Phase 2.5 spine Current QPO-retained. Q3 = v5 replaces 4a/4c/4b/5a/6. Q4 = after v5 draft run XF 4.5 + checkpoint 5b + Phase 7; Phase 3 ledger does not run (`request_fulfillment_*` is Phase 0, so skipping 3 does not remove that Phase 7 gate). Missing xf before v5 `prepare` stays ticket 10. Execution-contract-without-ledger stays ticket 11.
- 2026-08-18: Round 2 agreed. Q5 = `--refine` Current QPO-retained (details ticket 06). Q6 = wiki injection Current QPO-retained via Phase 7 / refine hook. Q7 = `comprehensive` is untouched fourteen-stage Current QPO. Q8 = file spec as table + `simplified` sequence only. Operator added three extras: dashboard wall-time/traces; `qa_execution_contract.json`; qa-browser-test impact.
- 2026-08-18: Round 3 agreed. Q9 = dashboard on production skill, wall time + every trace, pipeline = `simplified` sequence. Q10 = do not emit `qa_execution_contract.json`; ticket 11 closes as that. Q11 = no qa-browser-test rewrite. Operator confirmed the lock. Spec filed. Resolved.
