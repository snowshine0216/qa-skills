# Spec: formal-integration, V1 (visuals, model walks, trace validation)

Status: approved (owner, 2026-11-25, in chat: "do all of them") · 2026-11-25 · follows the
[R6 pilot](../2026-11-24-formal-coverage-scorecard/r6-results.md) and its [handoff](../../handoffs/2026-11-25-r6-pilot-results.md).

## Objective

Three tools that turn the R6 pilot's TLA+ model into things a tester and a reviewer can use, plus the integration
direction the owner chose (see [ADR 0059](../../adr/0059-formal-integration-direction.md)):

1. **Show it (S3).** The scorecard's Formal verification tab gets a coverage heatmap (start state × action, old plan
   vs model plan), a rule board (each model rule in plain words, held or broken, where the break went) and a
   counterexample storyboard (the shortest break path as numbered steps).
2. **Walk it (S1).** `model-walks.mjs` turns the model's state graph into the fewest short test walks that cover
   the model arrows the plan maps to cases (or all arrows with `--all`).
3. **Check real runs against it (S2, spike).** TLA+ trace validation: an observed run (a sequence of what the screen
   shows) is accepted only if the model has a behavior that shows the same thing at every step. TLC does the check.

## Contracts (shared by the slices)

### `<feature-dir>/formal/walks.json` (formal-walks/v1), written by S1, read by S3

```json
{ "schema": "formal-walks/v1", "at": "<ISO>", "module": "XButtonRemoveOnBase", "target": "cases" | "all",
  "maxSteps": 12, "graphStates": 229095, "targetArrows": 62, "coveredArrows": 62,
  "walks": [ { "id": "W1", "fixture": [ { "path": "ext.setting", "value": "\"report\"" } ], "start": "Report closed",
      "steps": [ { "step": "you open the editor URL", "to": "Editor paused, matches saved",
                   "arrow": true, "newArrow": true, "case": "TC-17" | null } ] } ],
  "uncovered": [ { "from": "...", "step": "...", "to": "..." } ] }
```
`arrow`: the step is one of the model's base × feature arrows; `newArrow`: first time a walk covers it; `case`: the
coverage.md "Covered by" value when it is a case id, else null. `fixture` lists the variables where the walk's
start state differs from the other start states. Steps with no reader label show the TLA+ action name in brackets.

### `<feature-dir>/formal/compare.json` (formal-compare/v1), hand-made per comparison, read by S3

`{ schema, at, folder, against, method, source, arrows: [ { n, from, step, to, cases, frozen } ] }`: the arrows an
older plan without a model exercises (n = row number in model/coverage.md order). Optional. The pilot's file exists.

### Observed trace (formal-observed/v1, JSON Lines), read by S2

One line per observed screen state: `{ "i": 0, "t": <ms or null>, "action": "<label or null>", "obs": { ... } }`.
`obs` holds only the fields the observer could read; a missing field is not checked. For the report editor:
`screen` ("closed" | "consume" | "author" | "ask"), `retrieval` ("live" | "paused"), `grid` and `ro` (sorted
unit lists), `undo` (Undo enabled). The feature's `<Feature>Obs.tla` maps model variables to these fields.

## Slices

- **S1, model walks** (`skills/qa-test-plan`): graph and view loading moves out of `check-model-coverage.mjs` into a
  shared I/O module (behavior unchanged, its tests stay green); a pure greedy walk builder; the CLI
  `node skills/qa-test-plan/scripts/model-walks.mjs <feature-dir> [--all] [--max-steps n]` writes
  `model/walks.md` and `formal/walks.json` and prints a one-line JSON summary.
- **S2, trace validation spike** (`skills/qa-test-plan`): a generator writes a TLA+ trace module from an observed
  trace and runs TLC; accepted / rejected with the longest accepted prefix. A synthetic accepted trace comes from a
  TLC counterexample (ALIAS prints the observation), a mutated one must be rejected. A converter turns
  `bombadil trace --json` snapshots into an observed trace, plus a DOM observer for Bombadil and Playwright.
  Findings go to `trace-validation-spike.md` in this folder.
- **S3, visuals** (`skills/harness-scorecard`): the formal reader also reads coverage.md arrow rows, compare.json,
  walks.json, the latest check run's break paths (`out/report.md`) and the rule comments in the feature .tla; the
  tab renders the heatmap, the rule board, the storyboard and a walks summary, each with a table fallback. Desktop and
  mobile Playwright evidence under `output/playwright/formal-tab/integration/`.

## Boundaries

- Always: TDD (tests first, in the test folders), pure logic separate from I/O, no new dependency, unknown values shown
  as "not recorded".
- Ask first: any live-environment change (an application, a setting); sending anything to developers.
- Never: edit the approved BCIN-6386 plan; weaken a model rule; credentials in files or argv.

## Success criteria

`npx vitest run skills/qa-test-plan skills/harness-scorecard` green; `model-walks.mjs` covers the pilot's 62 case
arrows; the trace check accepts the synthetic trace and rejects the mutated one; the tab shows the pilot's heatmap
on real data in Playwright, desktop and mobile, light and dark.
