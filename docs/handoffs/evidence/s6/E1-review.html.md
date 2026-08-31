# E1 — enhanced-vs-old eval review

Plan artifact (regenerated this gate):
`/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/iteration-1/review.html`
(172027 bytes, non-empty static skill-creator viewer)

Companion benchmark (A3 this turn):
`.../iteration-1/benchmark.md`

| Metric | New skill | Old skill | Delta |
|---|---|---|---|
| Pass rate | 100% ± 0% | 23% ± 6% | +0.77 |

Discriminating content observed in `review.html` (string counts):

- `new_skill` 8 / `old_skill` 9
- `wdio-author-contract/v2` 8 vs `wdio-author-contract/v1` 4
- `procedure` 21, `coverage_map` 4, `lower_level` 11, `plan-feedback`/`plan_feedback` 20

Enhanced outputs include executable `procedure` steps, coverage dispositions, and same-run feedback revisions. The frozen baseline is v1 purpose-only depth. Assertions are discriminating (23% vs 100%).
