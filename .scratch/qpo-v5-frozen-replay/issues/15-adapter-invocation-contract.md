# What is the Input adapter's invocation and output contract?

Type: grilling
Status: resolved
Blocked by: 02, 07, 09

## Question

[May this experiment change the recorded v5 harness?](07-harness-change-policy.md) allows an outside Input adapter and a wrapper or parameterized path whose defaults stay pinned. [How do golden-backtest-v1 frozen inputs project into a v5 six-family snapshot?](02-frozen-inputs-to-v5-snapshot.md) projects via the trial-manifest materializer. [How may the adapter satisfy v5 XF and BCFR Figma without recapture?](09-xf-and-bcfr-figma-placeholders.md) reuses matcher-visible Frozen evidence and writes Lock witnesses for XF and BCFR Figma.

Where does the adapter write the six-family snapshot, how is it invoked, and how does the wrapper feed that snapshot to recorded Dynamic-template-v5 generate without overwriting prepare defaults or writing into golden-backtest-v1?

Do not recapture. Do not use primary `frozen-inputs/`. Do not copy trial `qpo/xf_audit.json`. Do not retune the generator.

## Answer

The Input adapter is a standalone CLI outside recorded Dynamic-template-v5. Happy path is `--case <CASE>` only. Not a verb on recorded `run.mjs`. Exact script path may move when the sibling campaign dir is minted.

It reads the tracked golden-backtest-v1 corpus and that case's `trial-1.manifest.json`. It does not read primary `frozen-inputs/` or copy trial `qpo/xf_audit.json`.

It writes one tree per case, reused by all three Trials:

`/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/<CASE>/source-run/`

via `materializeFrozenEvidence` plus the two Lock witnesses. Extra families may stay. Same bytes succeed; drift fails.

It validates the six families and writes:

`/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/<CASE>/source-run.receipt.json`

with `feature_id`, `source_run_id` (`source-run`), and `sha256` from `buildSourceSnapshot` using that case as `feature_id`. It does not leave a frozen `sources/` tree.

The wrapper feeds generate by calling parameterized recorded `prepare` with `--source-run-dir` pointing at that `source-run/`, `--feature <CASE>`, and `--expected-source-sha` from the receipt. `--feature` is FEATURE: snapshot and brief `feature_id`, plan title `Feature QA Plan (<CASE>)`, prompt sentences that name the case, `validateCoverageBrief` expected id, and prepare path algebra. Replay prepare writes `output/qa-plan-orchestrator-dynamic-template-v5/<CASE>/`. Defaults stay the recorded BCIN-8194 pins. Prompt structure, gates, matchers, and the four-call ceiling stay. Do not write golden-backtest-v1 or the recorded BCIN-8194 tree.

Trial ids, attempts, and where `run_report` / `qa_plan_final.md` land stay on [What identities and commands run one Replay campaign Trial?](17-trial-command-sequence.md). No new glossary term.

## Comments

- 2026-08-17: Q7 = no new glossary term. Q8 = lock. Operator confirmed. Resolved.
- 2026-08-17: Q5 = tracked corpus + that case's `trial-1.manifest.json`; `materializeFrozenEvidence` plus Lock witnesses; do not read primary `frozen-inputs/` or trial `qpo/xf_audit.json`. Q6 = adapter receipt at `.../<CASE>/source-run.receipt.json` with `feature_id`, `source_run_id`, and `sha256`; adapter validates the six families and does not leave a frozen `sources/` tree. Round 4 asks whether a new glossary term is needed and confirms the lock.
- 2026-08-17: Q3 = `--feature` is FEATURE; replay prepare writes `output/qa-plan-orchestrator-dynamic-template-v5/<CASE>/` and leaves the recorded BCIN-8194 tree untouched. Q4 = standalone CLI, `--case` only for the happy path; derived `source-run/`; idempotent (same bytes succeed, drift fails); not a verb on recorded `run.mjs`. Q5 (Frozen-evidence pointer) was not answered. Round 3 re-asks Q5 and asks how the wrapper gets `--expected-source-sha`.
- 2026-08-17: Q1 = case-scoped Replay campaign `source-run/` reused by all three Trials (`/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/<CASE>/source-run/`). Q2 = parameterize identity pins, including the BCIN-8194 strings that are identity rather than prompt substance; optional `--feature`; defaults stay recorded; adapter stays outside; replay calls parameterized `prepare` with `--source-run-dir`, `--feature <CASE>`, `--expected-source-sha <digest>`. Prompt structure, gates, matchers, and the four-call ceiling stay. Round 2 asks whether `--feature` also relocates prepare's output path, how the adapter is invoked, and which Frozen-evidence pointer it reads.
- 2026-08-17: claimed. Grilling opened on the Input adapter's invocation and output contract. Facts: [How do golden-backtest-v1 frozen inputs project into a v5 six-family snapshot?](02-frozen-inputs-to-v5-snapshot.md) already says the adapter produces a `sourceRunDir` that `buildSourceSnapshot` + `validateSnapshot` accept, via `materializeFrozenEvidence` (`source_path` → `target_path`) plus the two Lock witnesses. [May this experiment change the recorded v5 harness?](07-harness-change-policy.md) keeps recorded `prepare` defaults pinned and allows a wrapper or parameterized path. [Does the replay get its own plan-quality campaign identity?](08-replay-campaign-identity.md) writes durable Replay campaign state under `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/` and forbids writing golden-backtest-v1. Recorded `prepare` (`dynamic-template-v5/lib/preparation.mjs`) already accepts `--source-run-dir`, `--expected-source-sha`, `--trial-id`, `--main-root`; it has no `--feature`. `FEATURE` is the module constant `BCIN-8194`. `freezeSnapshot` always passes that constant as `feature_id`. Snapshot digest includes `feature_id` and `source_run_id` (`basename(sourceRunDir)`). Default `mainRoot` from this worktree is the primary checkout. Without a parameterized FEATURE, `prepare` writes `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-dynamic-template-v5/BCIN-8194/`. `next`/`complete` already accept `--run-dir` and do not re-run prepare. There is no generate command. Plan-quality `createInputMaterializer` writes `approved-inputs/` in `source_path` layout and is not a v5 snapshot. Prompts, `validateCoverageBrief`, and `planContract` still require the literal string `BCIN-8194` (brief `feature_id`, plan title `Feature QA Plan (BCIN-8194)`). Trial identities, attempt numbering, and where `run_report` / `qa_plan_final.md` land stay on [What identities and commands run one Replay campaign Trial?](17-trial-command-sequence.md).
