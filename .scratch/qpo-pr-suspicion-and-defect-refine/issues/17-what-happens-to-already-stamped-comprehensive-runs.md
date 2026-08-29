# What happens to already-stamped comprehensive runs after new ones are refused?

Type: grilling
Status: resolved
Blocked by: 05

## Question

[Which generators does this ship on?](05-which-generators-does-this-ship-on.md) locks the live ship-set as `simplified` only and **narrow-deprecates** `comprehensive`: new runs refuse the token; this map does not delete Current QPO.

Three leftover paths still exist in code and operator docs. They must not stay silent.

1. **Already-stamped `comprehensive` `--resume` / `--refine`.** Stamp is sticky. A finalized Current QPO plan can still be refined. Does that path keep today’s pipeline (no new suspicion / Automation / defects-analysis ingest), refuse until the feature is regenerated on `simplified`, or restamp?

2. **Unstamped in-flight or finalized runs.** Today they are refused until `--generator comprehensive` once; never inferred as `simplified`. After new `comprehensive` is a usage error, that recovery line cannot stay. Replacement: refuse until `--generator simplified` once; refuse with “regenerate on simplified”; or something else. Do not infer `simplified` unless you explicitly overturn that rule.

3. **Golden-backtest-v1** still pins `--generator comprehensive` so frozen Current QPO trials keep a real `qpo-binding.json`. That is a measurement corpus, not a live generator. Does the pin stay as a backtest-only exception, move to a later deletion map, or change now?

Do not weaken `--as-of` / `--exclude-defects`. Do not treat this ticket as permission to delete Phase 3 / 4a / 5a / 6. Do not re-open the live ship-set (`simplified` only).

## Answer

[Which generators does this ship on?](05-which-generators-does-this-ship-on.md) still refuses **new live** `--generator comprehensive` and `FQPO_GENERATOR=comprehensive`. Current QPO is not deleted. `comprehensive` stays a **parseable** [[Generator token]] (`resolveGeneratorToken` still accepts it). Refuse-new is **not** a parse-time usage error of the word — that would break matching keep and the golden-backtest pin.

**Already-stamped `comprehensive` `--resume` / `--refine`.** Keep today’s Current QPO pipeline. Stamp sticky. Omit continues. Matching live token keeps. Disagree refuses. No restamp onto `simplified`. No [[Change-impact finding]] / [[Automation suggestions]] insertion (still map Out of scope for comprehensive insertion points). `qa-wdio-author` still fail-closes those plans ([How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md)). A stamped-comprehensive omit-keep does **not** need `PLAN_QUALITY_ORCHESTRATOR_RECEIPT`.

**Golden-backtest-v1 pin stays** as a backtest-only exception in this map. Do not “fix” `buildQpoCommand`’s `--generator comprehensive` as part of refuse-new. Evaluate still needs a real `qpo-binding.json`. Replay / Reduced-generator binding is a different corpus.

**First-entry `comprehensive` (new run, `current_phase` null).** Legal only when **CLI** `--generator comprehensive` **and** `PLAN_QUALITY_ORCHESTRATOR_RECEIPT` is a non-empty string. First-entry **env-only** `FQPO_GENERATOR=comprehensive` is refuse even if the receipt env is set (campaign uses CLI). Frozen-manifest alone is **not** the door. An operator who exports the receipt env can forge a live Current QPO generate (accepted). Live operator first-entry without that pair is the ticket 05 usage error.

**Unstamped** (`current_phase` set and `generator` absent or not a token — including a non-enum stored value). `--generator comprehensive` is refuse. The campaign receipt env does **not** unlock this path. Overturns “never infer simplified” for this leftover only:

- **`--resume` in the shared prefix** (`phase_0` … `phase_2_5`): omit infers `simplified` (or `--generator simplified` stamps the same) and continues so v5 can still run.
- **`--resume` after 2.5** (comprehensive-only 3 / 4a / 4c / 4b / 5a / 6 **or** shared tail 4.5 / 5b / 7): refuse even with `--generator simplified`. Start a **new** run identity (omit `--generator` → first-entry `simplified`). No skip-v5 hybrid. There is no way to finish that tree as Current QPO.
- **`--refine` of an unstamped finalized plan:** infer `simplified`, then live simplified Refine **must derive** [[Change-impact findings]] and [[Automation suggestions]] (insert headings if missing). Asymmetry vs stamped-comprehensive Refine is intended.

**Docs.** SKILL / README / `--help` drop “pass `--generator comprehensive` once” as unstamped recovery. `--as-of` / `--exclude-defects` unchanged. Do not delete Phase 3 / 4a / 5a / 6.

`CONTEXT.md` [[Production generator substitution]] / [[Generator token]] now describe leftover-stamp + campaign-pinned `comprehensive`, not a live new-run choice.

## Comments

- 2026-08-28: claimed for frontier grilling (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Round 1 in progress. [Which generators does this ship on?](05-which-generators-does-this-ship-on.md) already refused **new** `--generator comprehensive` / `FQPO_GENERATOR=comprehensive`; this ticket is leftover resume/refine, unstamped recovery, and the golden-backtest-v1 pin. Do not re-open the live ship-set. Do not delete Current QPO. Do not insert [[Change-impact findings]] / [[Automation suggestions]] on comprehensive. Do not weaken `--as-of` / `--exclude-defects`. Unstamped recovery (path 2) waits on stamped continuation (path 1).
- 2026-08-28: Round 1 agreed Q1 option 1 (already-stamped `comprehensive` `--resume` / `--refine` keeps today’s pipeline: sticky stamp, omit continues Current QPO, matching live token keeps, disagree refuses, no restamp, no CIF / Automation insertion). Q2 option 1 (golden-backtest-v1 `--generator comprehensive` pin stays a backtest-only exception in this map; do not “fix” it as part of refuse-new). Derived: `comprehensive` stays a parseable token (`resolveGeneratorToken` still accepts it). Refuse-new is **not** a parse-time usage error of the word — that would break matching keep and the pin. Unstamped recovery and the first-entry exception recognizer wait on this round.
- 2026-08-28: Round 2 — Q3 rejected option 1 (do not keep `--generator comprehensive` as unstamped recovery). Operator: simplified has been released a long time; unstamped in-flight/finalized recovery should fall back to simplified. Overturns “never infer simplified” unless Round 3 picks “new run” instead of infer/one-shot. Q4 agreed option 2 (first-entry `--generator comprehensive` is campaign-runner-only, not frozen-manifest). Round 3 probes the fallback mechanism and the campaign-env recognizer.
- 2026-08-28: Round 3 agreed Q5 option 1 (unstamped omit infers `simplified`; `--generator simplified` stamps the same; `--generator comprehensive` on unstamped is refuse). Q6 option 1 (first-entry `--generator comprehensive` legal only with CLI plus non-empty `PLAN_QUALITY_ORCHESTRATOR_RECEIPT`; env-only still refuse; stamped-comprehensive omit-keep does not need the env; forge hole accepted). Round 4 binds in-flight current_phase past 2.5, and whether unstamped finalized `--refine` owes CIF / Automation.
- 2026-08-28: Round 4 agreed Q7 option 2 (unstamped `--resume` infers `simplified` only in the shared prefix `phase_0`…`phase_2_5`; any later phase refuses — start a new `simplified` run; no skip-v5 hybrid). Q8 option 1 (unstamped finalized `--refine` honors the new `simplified` stamp: live Refine must derive CIF / Automation). Frontier empty; awaiting shared-understanding confirm before resolve.
- 2026-08-28: Shared-understanding confirm: resolve as recommended. Resolved.
