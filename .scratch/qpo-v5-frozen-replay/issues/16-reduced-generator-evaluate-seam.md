# How does the reduced-generator evaluate seam bind a v5 plan?

Type: grilling
Status: resolved
Blocked by: 01, 08, 13

## Question

[Can plan-quality evaluate score a v5-generated plan?](01-evaluate-score-v5-plan.md) forbids minting a fake Current QPO `qpo-binding.json` and requires a reduced-generator evaluate seam. [Does the replay get its own plan-quality campaign identity?](08-replay-campaign-identity.md) isolates scores on Replay campaign `dynamic-template-v5-replay`. [How does official vs analyst labeling apply on the Replay campaign?](13-official-vs-analyst-label.md) makes those scores official only as Replay campaign scores; Current QPO `phase_completeness` and `model_receipts` are not required. [What may the Replay campaign declare for model policy and stop gates?](12-replay-campaign-model-policy.md) already locked the sibling `campaign.json` fields; that file is not minted yet.

What command, binding, and skip-set let evaluate emit a Replay campaign official score from a Dynamic-template-v5 `qa_plan_final.md`? This is the first ticket that may mint the sibling `campaign.json`.

Do not write golden-backtest-v1. Do not mint a synthetic 14-phase binding.

## Answer

Same `evaluate` verb on Replay campaign `dynamic-template-v5-replay`. No `--plan-path`. No new verb. No standalone scorer.

```
npm run eval:plan-quality -- evaluate --campaign dynamic-template-v5-replay \
  --case <CASE> --lane unified --trial <N> --attempt <M>
```

Evaluate opens a Reduced-generator binding, not a Current QPO `qpo-binding.json`. File: `generator-binding.json` under this campaign's `trials/<CASE>/unified/trial-N/attempt-N/`. Journal: `generator_bound` then `generator_completed`, with a SHA-256 `binding_digest`. Additive stages; golden-backtest-v1's `qpo_*` projection stays.

The binding holds the Replay campaign five-tuple, `sources.plan` (`qa_plan_final.md` bytes), `sources.input_lock` (this campaign's `inputs.lock.json`), and a snapshot of the `verifyRun` inputs (`run.json`, `task.json`, `source_snapshot.json`, `run_report.json`, `trace.jsonl`). Evaluate hashes that file and re-runs recorded `verifyRun` on the snapshot directory (adapter-receipt source SHA + recorded template SHA `7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2`). It does not trust a stale `ok` bit and does not read the live v5 run tree. How generate publishes the snapshot and emits the stages stays on [What identities and commands run one Replay campaign Trial?](17-trial-command-sequence.md).

There is no skip-set. When `model_policy.generator === "dynamic-template-v5"`, evaluate substitutes the Current QPO cluster (`phase_completeness`, `model_receipts`, `qpo-binding.json` Phase-7 / 14-row / child-receipt proofs, `feature_identity`'s `child_receipt_validation.ok`) with `generator_completeness` (`verifyRun.ok`) and `generator_receipts` (measurable tokens + `run_report` experiment metadata, already inside `verifyRun`). The other 11 exact checks stay. Golden-backtest-v1 keeps the old 13 names. Full exact-then-semantic path; `--exact-only` is not a Replay campaign official score.

Minted: `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/dynamic-template-v5-replay/campaign.json` (id, output root, cases, `unified` / 3 / `retrospective`, empty canaries, ticket-12 `model_policy` / `stop_gates`, pointer-copied `answer_sets` / `design_sources` / `capture_contracts`). Do not mint a synthetic 14-phase binding. Do not write golden-backtest-v1. This ticket does not implement the evaluate code path.

## Comments

- 2026-08-17: operator confirmed the lock (Q10). Glossary: Reduced-generator binding. Minted the sibling `campaign.json`; `readCampaignConfig` loads it; pointer fields match golden-backtest-v1. Resolved.
- 2026-08-17: Q7 = snapshot the `verifyRun` inputs into the trial tree; evaluate re-runs `verifyRun` on that campaign-owned directory, not the live v5 run dir. Q8 = mint the sibling `campaign.json` on this ticket after lock confirm. Q9 = glossary term Reduced-generator binding. Operator agreed all. Confirmation asked before resolve.
- 2026-08-17: Q3 = `generator-binding.json` under this campaign’s `trials/.../` plus journal stages `generator_bound` / `generator_completed`; evaluate hashes that file, not `qpo-binding.json`. Q4 = replace the two Current QPO check names on this campaign with `generator_completeness` and `generator_receipts`. Q5 = reuse recorded `verifyRun` (adapter-receipt source SHA + recorded template SHA); evaluate re-runs it against bound coordinates. Q6 = select the seam from `model_policy.generator === "dynamic-template-v5"`; no skip-set field; no campaign-id hardcode. Operator agreed. Round 3 asks whether the binding snapshots the `verifyRun` inputs, whether this ticket mints the sibling `campaign.json`, and whether a glossary term is needed.
- 2026-08-17: Q1 = same `evaluate` verb on Replay campaign `dynamic-template-v5-replay` with the five-tuple; no `--plan-path`; no new verb; no standalone scorer. Q2 = substitute, not skip: the Current QPO binding cluster (`phase_completeness`, `model_receipts`, `qpo-binding.json` Phase-7 / 14-row / child-receipt proofs, and `feature_identity`’s `child_receipt_validation.ok`) is replaced by a v5 provenance object. The other 11 exact checks stay. Operator agreed all. Round 2 asks the binding object, the lifecycle stage that replaces `qpo_completed`, whether the two check names stay, and what evaluate re-proves.
- 2026-08-17: claimed. Grilling opened on the reduced-generator evaluate seam. Facts from [Can plan-quality evaluate score a v5-generated plan?](01-evaluate-score-v5-plan.md): `evaluate` is a same-attempt command (`--campaign --case --lane --trial --attempt`); there is no `--plan-path`. `openEvaluation` requires `qpo_completed` plus a SHA-256 `binding_digest`. Production `openEvaluation` hashes `trials/.../qpo-binding.json`. `readExactAttempt` then fails closed unless that file is `ok`, Phase-7 hook terminal, `child_receipt_validation.ok`, seven Current QPO sources, two archives, and campaign `inputs.lock.json`. The 13 exact checks all must be valid or semantic judges never run. `phase_completeness` is 14 terminal `QPO_PHASE_ROWS`; `model_receipts` is Codex Sol/high plus child receipts. `feature_identity` also requires `derivedSources.child_receipt_validation.ok`. `--exact-only` is not a Plan-quality score. [Does the replay get its own plan-quality campaign identity?](08-replay-campaign-identity.md) isolates scores on Replay campaign `dynamic-template-v5-replay`; `readTrackedCampaign` loads `campaigns/<id>/campaign.json` (file not minted). [How does official vs analyst labeling apply on the Replay campaign?](13-official-vs-analyst-label.md) makes those scores official only as Replay campaign scores; Current QPO `phase_completeness` and `model_receipts` are not required. [What may the Replay campaign declare for model policy and stop gates?](12-replay-campaign-model-policy.md) already locked the sibling `campaign.json` fields. Loader has no skip-set field today. [What is the Input adapter's invocation and output contract?](15-adapter-invocation-contract.md) is a standalone CLI because recorded `prepare` is v5; evaluate is plan-quality campaign machinery. Where `qa_plan_final.md` lands stays on [What identities and commands run one Replay campaign Trial?](17-trial-command-sequence.md). Do not write golden-backtest-v1. Do not mint a synthetic 14-phase binding.
