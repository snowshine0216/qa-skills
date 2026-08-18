# How does --refine bind to a v5-generated plan?

Type: grilling
Status: resolved
Blocked by: 02, 05

## Question

`--refine` diffs the hand-edited `qa_plan_final.md` against new evidence and merges. Its baseline, parse-lint, UX-evidence gate, and spine re-resolve assume a Current QPO run tree.

Once Production generator substitution ships, what does `--refine` mean on a Dynamic-template-v5 final plan? Same Current QPO refine verb against that plan? A v5-native refine? Flag-selected refine that must match the plan's stamped generator? Refuse refine until a later map?

Do not invent a second refine identity unless the replacement-boundary requires it. Do not let refine silently run the Current QPO pipeline over a v5 plan without a stamp check.

## Answer

`--refine` stays the Current QPO merge verb on the Phase 7 `qa_plan_final.md`. It does not re-run Dynamic-template-v5 analyze / draft / review / refactor. No second refine identity.

It continues the run’s `generator` stamp. Omitting `--generator` / `FQPO_GENERATOR` is fine. A disagreeing flag is refused. Refine does not change the stamp.

An unstamped finalized run is refused until `--generator comprehensive` once; then stamp and refine. Never infer `simplified`.

No `qa_execution_contract.json` on a `simplified` refine (ticket 11). Spine re-resolve stays (Phase 2.5 retained). Wiki hook stays. This ticket does not implement.

## Comments

- 2026-08-18: claimed. Grilling opened on `--refine` binding. Facts: replacement-boundary keeps `--refine` as the Current QPO verb against the Phase 7 `qa_plan_final.md`; no second refine identity. Flag stamp is `generator` on `task.json` / `run.json`; `--resume` continues the stamp, omit is fine, disagree is refused; unstamped in-flight run needs `--generator comprehensive` once. Refine today reads `latest`, parse-lints, UX-gates, diffs `refine_evidence_manifest.json`, re-resolves spine, commits in place, wiki hook; it does not mint a new run and does not re-send Feishu. `simplified` does not emit `qa_execution_contract.json`. Ticket 07 still owns the output tree.
- 2026-08-18: Round 1 agreed. Q1 = merge only, no v5 re-generate. Q2 = same stamp rule as `--resume`. Q3 = unstamped final refused until `--generator comprehensive` once. Operator confirmed. Resolved.
