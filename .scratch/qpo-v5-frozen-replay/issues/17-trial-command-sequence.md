# What identities and commands run one Replay campaign Trial?

Type: grilling
Status: resolved
Blocked by: 11, 14, 15, 16

## Question

[Is the first replay one case or the full three-case cohort?](11-one-case-or-full-cohort.md) locked Case-gated early stop and "evaluate Trial *n* before generating Trial *n+1*". [When may a Trial be closed without a score-eligible attempt?](14-trial-close-without-score.md) locked Operator close. The Input adapter and reduced-generator evaluate seam are the two preceding tickets.

What identities and commands run one Replay campaign Trial: attempt numbering, where the Dynamic-template-v5 `run_report` and `qa_plan_final.md` land, how a failed generate becomes a new attempt, and how an Operator close is recorded so the next session does not mint another attempt?

Do not add a tenth un-scored identity. Do not treat the first case as a canary.

## Answer

One Replay campaign Trial is the five-tuple `dynamic-template-v5-replay` / `<CASE>` / `unified` / `--trial <N>` / `--attempt <M>`. `--attempt` is operator-supplied and starts at 1. There is no auto-increment and no attempt cap. Dynamic-template-v5 `--trial-id` is deterministic `replay-<CASE>-t<N>-a<M>`.

Generate is the recorded Dynamic-template-v5 loop. Binding publish is a separate Replay campaign command. Evaluate stays the later same-five-tuple command already locked.

Per case, once: Input adapter `--case <CASE>` (reuse `source-run/` across the three Trials).

Per Trial *n*, attempt *m*:

```
node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs prepare \
  --source-run-dir /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/<CASE>/source-run \
  --feature <CASE> --expected-source-sha <receipt.sha256> \
  --trial-id replay-<CASE>-t<n>-a<m>
# next / complete until the router returns complete, then verify

npm run eval:plan-quality -- bind --campaign dynamic-template-v5-replay \
  --case <CASE> --lane unified --trial <n> --attempt <m>

npm run eval:plan-quality -- evaluate --campaign dynamic-template-v5-replay \
  --case <CASE> --lane unified --trial <n> --attempt <m>
```

Live generate writes `run_report.json` and `qa_plan_final.md` under `output/qa-plan-orchestrator-dynamic-template-v5/<CASE>/runs/dynamic-template-v5-replay-<CASE>-t<n>-a<m>/`. `prepare` of that `--trial-id` cannot be reused, so a failed generate after `prepare` consumes `--attempt m` even if bind never ran.

Mid-loop `next` / `complete` is the same attempt. A failed generate, failed bind-`verifyRun`, or invalid evaluate is a new `--attempt` and new `--trial-id` under the same `--trial`. Evaluate Trial *n* before generating Trial *n+1*.

`bind` takes only the five-tuple (no `--run-dir`). It refuses if the Trial has `operator_closed`, if that five-tuple is already bound, if the live run dir is missing, or if `qa_plan_final.md` plus the five `verifyRun` inputs are not all present. It copies those files into `trials/<CASE>/unified/trial-N/attempt-N/generator/`, re-runs recorded `verifyRun` on the copies (adapter-receipt source SHA + template SHA `7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2`), and only then writes sibling `generator-binding.json` and journal `generator_bound` / `generator_completed`. No live-tree paths. No `qpo/` tree. No `qpo-binding.json`. First successful `bind` writes a pointer lock at `output/plan-quality/dynamic-template-v5-replay/inputs.lock.json` if absent (source = golden-backtest-v1 tracked lock / corpus, plus this campaign id); later binds require the same bytes. Stock `prepare --campaign dynamic-template-v5-replay` is not in the sequence.

Operator close is recorded by:

```
npm run eval:plan-quality -- operator-close --campaign dynamic-template-v5-replay \
  --case <CASE> --lane unified --trial <n>
```

No `--attempt`. The command appends Trial-scoped journal event `operator_closed`. No receipt file. The next session refuses a new attempt when that event exists. Do not reuse `operatorDecision`, `attempt_terminal`, or `per-trial-terminal`.

Do not add a tenth un-scored identity. Do not treat the first case as a canary. This ticket does not implement `bind`, `operator-close`, the evaluate seam, or the additive projector those events need. No new glossary term.

## Comments

- 2026-08-17: Q7 = bind derives the run dir, fail-closes, copies, re-runs `verifyRun`, then writes the binding and journal (option 1). Q8 = first successful `bind` writes the pointer lock if absent (option 1); stock campaign `prepare` stays out. Q9 = no new glossary term. Q10 = lock the Trial sequence. Operator confirmed. Resolved.
- 2026-08-17: facts for round 3. `campaignProjection` keys `case/lane/trial/attempt` and throws on unknown types, so `generator_bound` / `generator_completed` / Trial-scoped `operator_closed` need an additive projector — implementation after lock, not a re-open of Q3 or [How does the reduced-generator evaluate seam bind a v5 plan?](16-reduced-generator-evaluate-seam.md). `prepare` of a v5 `--trial-id` cannot be reused, so a failed generate after `prepare` always consumes that `--attempt` even if bind never ran. Stock plan-quality `prepare --campaign dynamic-template-v5-replay` is the capture loop; do not put it in this Trial sequence. [Does the replay get its own plan-quality campaign identity?](08-replay-campaign-identity.md) still owes an output-root lock; ticket 16 cites this campaign's `inputs.lock.json` on the binding.
- 2026-08-17: Q4 = deterministic `--trial-id` `replay-<CASE>-t<N>-a<M>` (option 1). Q5 = `bind` and `operator-close` are plan-quality verbs (option 1); close event is Trial-scoped `operator_closed` with no `--attempt`. Q6 = bind copies `qa_plan_final.md` and the `verifyRun` inputs into `trials/<CASE>/unified/trial-N/attempt-N/generator/`; `generator-binding.json` sits beside that directory; no live-tree paths, no `qpo/` tree. Round 3 asks bind preconditions and any leftover command-sequence slots.
- 2026-08-17: Q1 = recorded `next` / `complete` / `verify` then a separate Replay campaign bind command (option 1). Generate stays the recorded loop; binding publish is campaign machinery next to `evaluate`. Q2 = operator-supplied `--attempt` from 1 (option 1). Mid-loop `next` / `complete` is the same attempt; failed generate, failed `verify`, or invalid evaluate is a new `--attempt` under the same `--trial`. Q3 = explicit Replay campaign command writes a Trial-scoped journal event; no receipt file (option 1). Do not reuse `operatorDecision`, `attempt_terminal`, or `per-trial-terminal`. Round 2 asks the Dynamic-template-v5 `--trial-id` mapping, which CLI family bind and Operator close belong to, and where `run_report` / `qa_plan_final.md` sit relative to the binding snapshot.
- 2026-08-17: claimed. Grilling opened on the identities and commands for one Replay campaign Trial. Facts: [How many v5 trials per case?](05-trials-per-case.md) treats a failed generate as a new attempt under the same Trial, not a fourth identity. [Is the first replay one case or the full three-case cohort?](11-one-case-or-full-cohort.md) evaluates Trial *n* before generating Trial *n+1*. [When may a Trial be closed without a score-eligible attempt?](14-trial-close-without-score.md) locked Operator close as explicit, final, anytime, and did not mint a receipt schema — this ticket records how the next session sees it. [What is the Input adapter's invocation and output contract?](15-adapter-invocation-contract.md) is a standalone `--case` CLI; parameterized recorded `prepare` takes `--source-run-dir`, `--feature <CASE>`, `--expected-source-sha`; replay prepare writes `output/qa-plan-orchestrator-dynamic-template-v5/<CASE>/`. [How does the reduced-generator evaluate seam bind a v5 plan?](16-reduced-generator-evaluate-seam.md) locked `evaluate --campaign dynamic-template-v5-replay --case --lane unified --trial --attempt`; binding file `trials/<CASE>/unified/trial-N/attempt-N/generator-binding.json`; journal `generator_bound` then `generator_completed`; evaluate does not read the live v5 run tree. Recorded Dynamic-template-v5 has no `generate` verb: `prepare` / `next` / `complete` / `verify` / `compare`. `prepare` refuses an existing `--trial-id`. Live artifacts land at `runs/dynamic-template-v5-<trial-id>/{run_report.json,qa_plan_final.md,run.json,task.json,source_snapshot.json,trace.jsonl}`. v5 `attempt: 1` on traces is not a plan-quality attempt. Plan-quality has no `generate` or `bind` verb: golden-backtest-v1 generate is `run`/`resume` (Current QPO), and `bindQpo` is in-process after QPO completes. Attempts are operator-supplied `--attempt` (≥1, no cap); re-`run` of the same five-tuple fails; a new attempt is a new `--attempt`. `operatorDecision.mjs` authorizes same-attempt resume only. `attempt_terminal` is understood by `campaignProjection` and has no production emitter; `per-trial-terminal` is a stored `stop_gates` name with no executor. Do not reuse those names for Operator close. Do not implement the evaluate code path on this ticket. Do not add a tenth un-scored identity.
- 2026-08-17: [How does the reduced-generator evaluate seam bind a v5 plan?](16-reduced-generator-evaluate-seam.md) resolved. This ticket must record how generate publishes the Reduced-generator binding snapshot into `trials/.../generator-binding.json` and emits `generator_bound` / `generator_completed` so evaluate can run.
