# Spec: scorecard-formal-tab — V1

Status: approved (owner, 2026-11-24, in chat) · 2026-11-24 · Module of the [capability map](capability-map.md) · Depends on
[formal-records](SPEC-formal-records.md), [plan-stage-trace](SPEC-plan-stage-trace.md),
[base-registry](SPEC-base-registry.md)

## Objective

A **Formal verification** tab in the harness scorecard. From it, the owner can judge three things at a glance:

- what TLA+ and PBT each did;
- what that cost in tokens, USD, AI time, machine time and owner time;
- whether the base model is getting better.

It reads only the records the other modules write. The scorecard stays read-only.

Acceptance:

1. **Source and lane.** A `formal` collector source and a `formal` ledger lane read four inputs:
   - `output/qa-test-plan/models/**/run.json`;
   - `output/qa-test-plan/*/formal/{runs.jsonl,coverage.json}` and each `model/coverage.md` Results table;
   - `output/qa-formal/pbt/**/summary.json`;
   - the primary checkout's `references/models/registry.json` and each surface's `backlog.md`.

   Row kinds: `tlc-run`, `coverage`, `result`, `pbt-run`, `surface`, `backlog-item`. A bad file goes to
   quarantine with a reason, never a crash. `run.sh read formal --dry-run` prints a summary.
2. **Metrics,** in `catalog.mjs` and METRICS-CATALOG.md §3. No targets (ADR 0041). Units open from a rate as
   elsewhere.
   - `formal.tla.plans` (count): plans with a model.
   - `formal.tla.arrow-coverage` (rate): covered arrows / arrows, from each plan's latest coverage record.
   - `formal.tla.results-placed` (rate): results that went to a Qn, an alignment row, a case or a `BG` row / all
     results.
   - `formal.tla.able-to-fail` (rate): plans whose able-to-fail run broke a feature rule / plans.
   - `formal.pbt.runs` (count).
   - `formal.pbt.replayed` (rate): user-visible leads that passed the replay gate / leads replayed.
   - `formal.cost.model-share` (rate): USD in `model-author`, `model-run` and `coverage` / USD of the plan
     run, for plans with a stage trace.
   - `formal.base.backlog-open` (count, per surface).
3. **Tab layout.** One `fnConfig.js` entry, `formal-verification`, with four sections, each a set of tiles plus one
   visual and its table fallback:
   - **What TLA+ did.** A per-plan *funnel* (horizontal bars): states explored → arrows → covered and not tested →
     results → where they went (Qn / alignment / case / BG). Beside it, TLC machine time and the able-to-fail
     outcome.
   - **What PBT did.** One row per run: an actions bar with violation markers, coloured by triage (real, noise, tool,
     lead) and replay result. The D6 history is shown as surface runs.
   - **Where the extra goes.** A stacked bar per plan run, one segment per step. The model steps are grouped and
     highlighted, and a toggle switches between USD, tokens and AI time. Owner time sits in its own bar (gate wall
     time vs reported minutes). Below it, a *side by side* of plans with the same key, with and without a model:
     cases, questions, alignment rows, USD and time (the pilot: `BCIN-6386` vs `BCIN-6386-formal`).
   - **Base health.** One card per surface: contract, status, probe age, build recorded or not, and backlog
     open/closed by kind as a small stacked bar, with the open rows listed.
4. **Visuals.**
   - Inline SVG from pure render functions in `ui/js/render/formal*.js`: no chart library, no new dependency.
   - Built with the `dataviz` skill's method (palette validated in light and dark).
   - Each visual has a `<table>` fallback and an accessible name.
   - Unknown values (`null`) render as "not recorded", never as 0.
5. **Overview.** The Overview gets a Formal verification card: plans with a model, PBT runs, model share of cost,
   and open backlog.

## Commands

```bash
npx vitest run skills/harness-scorecard
bash skills/harness-scorecard/scripts/run.sh --self-test
bash skills/harness-scorecard/scripts/run.sh read formal --dry-run
bash skills/harness-scorecard/scripts/run.sh collect --sources formal,skills,usage && bash skills/harness-scorecard/scripts/run.sh serve --port 8126
```

## Project structure

```text
lib/scorecard-ledger/lanes.mjs                                # + 'formal'
skills/harness-scorecard/scripts/lib/readers/formal/          # pure parsers + one I/O index
skills/harness-scorecard/scripts/lib/collector/{families,sources}.mjs
skills/harness-scorecard/scripts/lib/metrics/{catalog,functions,formal}.mjs, index.mjs
skills/harness-scorecard/scripts/lib/ui/functionsApi.mjs       # formal extras (plans, runs, surfaces, cost steps)
skills/harness-scorecard/ui/js/render/{fnConfig,fnPanel}.js, formalTla.js, formalPbt.js, formalCost.js, formalBase.js
skills/harness-scorecard/ui/styles/formal.css
skills/harness-scorecard/scripts/test/{readers/formal,metrics,ui}/...
docs/2026-11-14-claim-ledger/METRICS-CATALOG.md
```

## Testing strategy

- **Write the tests first.**
  - Reader tests on fixture trees in temp dirs, built from real pilot-shaped records.
  - Metric tests with plain rows.
  - Render tests with jsdom, as the existing UI tests do: SVG present, table fallback present, null shown as "not
    recorded".
  - The catalog test's expected list gains the new ids.
- **Playwright** against `run.sh serve`, on fixture data and then on the real pilot data. Desktop (1440×900) and
  mobile (390×844), light and dark. Screenshots go under `output/playwright/formal-tab/`.

## Boundaries

- **Always:**
  - read-only;
  - quarantine instead of guessing;
  - follow the existing tab patterns (`fnConfig`, `functionsApi`, `costSteps`).
- **Ask first:**
  - a new npm dependency;
  - changing an existing tab's metrics.
- **Never:**
  - a numeric target or a pass/fail colour on a formal metric;
  - reading raw Bombadil traces (summaries only);
  - showing secrets or local home paths.

## Success criteria

The commands exit 0. On the pilot data the tab shows all four sections with real numbers. The `BCIN-6386` vs
`BCIN-6386-formal` side by side renders. The Playwright evidence for desktop and mobile is saved. The existing tabs'
tests and screenshots are unchanged.

## Out of scope (deferred)

- Trend charts over time: one pilot is not a trend.
- Per-escape backtest panels (B4 history): they could be imported later as `surface` evidence.

## Open questions

None blocking.
