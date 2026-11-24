# Spec: base-registry — V1

Status: approved (owner, 2026-11-24, in chat) · 2026-11-24 · Module of the [capability map](capability-map.md)

## Objective

Make the behavior-model base **one entry of a registry keyed by surface**, so a second surface (dashboards,
documents) is a new folder and a registry row, not a redesign. Give the base a **backlog** that feature runs feed and
reviewed base PRs close: that is the improvement loop. The report base keeps its exact behavior.

Users: the plan author (agent) who writes a feature module; the owner who reviews base changes; the scorecard, which
reads the registry and the backlog (module `scorecard-formal-tab`).

Acceptance:

1. The report base lives in `skills/qa-test-plan/references/models/report-editor/`. The shared tools
   (`run-feature.sh`, `dump-graph.sh`, `out-dir.sh`) stay one level up and serve every surface.
2. `references/models/registry.json` lists each surface: `id`, `module` (the base TLA+ module name), `dir`,
   `view`, `contract` (e.g. `R1`), `status` (`active` | `candidate`), `build` (`{ env, probedOn, build }`, with
   `build: null` while unknown), `probes` and `backlog` (file names).
3. The tools find the base **from the feature module's `EXTENDS` line** through the registry. Feature modules, cfgs
   and views do not change: B3, c1, c2 and c3 rerun unchanged, with the same state counts and rule results as before
   the move.
4. `check-model-coverage.mjs` and `freeze-draft.mjs` resolve the base the same way. `draft.frozen.json` `model` also
   records `surface` and `contract`. Base hashes stay keyed by file name, so the move itself is not drift. The
   existing `with-model` fixture still passes.
5. `report-editor/backlog.md` holds one table, `| ID | Opened | Kind | Item | Source | Status |`:
   - **ID** is `BG-n`; the number is never reused.
   - **Kind** is `base-gap`, `unreachable-escape`, `probe-drift`, `open-constant` or `open-question`.
   - **Status** is `open` or `closed: #<PR> <date>`.

   It is seeded from what is open today:
   - `CarriedIsUnsaved` and `AddClearsUndo`;
   - probes P8, P13, P14, P16, P19 and P21, which were never run;
   - S45 vs RA/template-and-certify.md:104;
   - INV_ASK and INV_NOLOSS;
   - the unrecorded build;
   - any B4 "Base-contract gaps" row R1 did not close.
6. `node skills/qa-test-plan/scripts/check-base-registry.mjs` (pure core in `scripts/lib/registry/`) exits 0 only
   when:
   - every registry entry's files exist and its module declares the hooks of its contract;
   - the backlog parses, with unique IDs and valid kinds and statuses;
   - the README contract version equals the registry's.

   It runs in `npm test` through a vitest wrapper.
7. **The loop** in [behavior-model.md](../../../skills/qa-test-plan/references/behavior-model.md):
   - A feature run that hits a base gap, an escape the base cannot reach, or a probe verdict change adds a backlog row
     (citing the plan folder) as well as the plan's open question.
   - A base PR names the `BG-n` rows it closes and marks them closed.
   - The scorecard counts rows by surface, kind and status.
8. **Adding a surface**, a new section in `models/README.md`:
   - the steps: source catalog, live probes, base module with the hook contract, able-to-fail, and a blind backtest
     per ADR 0058;
   - a new base enters as `candidate` and becomes `active` only with recorded backtest evidence;
   - `behavior-model.md` tells plans to use `active` bases only;
   - the tools run on a `candidate` base with a warning on stderr (for backtests).

## Tech stack

Node 22.18+ (ESM, vitest), bash, TLC through the installed `statechart` skill and mise (unchanged).

## Commands

```bash
npx vitest run skills/qa-test-plan/scripts/test/registry skills/qa-test-plan/scripts/test/model skills/qa-test-plan/scripts/test/check-model-coverage.test.mjs skills/qa-test-plan/scripts/test/freeze
node skills/qa-test-plan/scripts/check-base-registry.mjs
bash tests/qa_test_plan_run_feature.sh && bash tests/qa_test_plan_dump_graph.sh
RUN_TLC=1 bash tests/qa_test_plan_run_feature.sh && RUN_TLC=1 bash tests/qa_test_plan_dump_graph.sh
(cd skills/qa-test-plan/references/models/report-editor && bash ../run-feature.sh ReportWorkingInstance.tla ReportWorkingInstance.cfg view.ts)
npx vitest run skills/qa-test-plan lib/qa-plans
```

## Project structure

```text
skills/qa-test-plan/references/models/
  README.md            # registry rules, shared tools, adding a surface (the contract moves to report-editor/README.md)
  registry.json        # surfaces
  run-feature.sh dump-graph.sh out-dir.sh resolve-base.sh   # shared; resolve-base.sh: EXTENDS → registry entry
  report-editor/
    README.md          # the report base contract (today's models/README.md, links fixed one level deeper)
    ReportWorkingInstance.tla *.cfg view.ts probes.md report.md chart.mmd backlog.md
skills/qa-test-plan/scripts/
  check-base-registry.mjs
  lib/registry/        # pure: parseRegistry, resolveBase(extendsName, registry), parseBacklog, checkRegistry
  test/registry/       # unit tests + a subprocess smoke test of check-base-registry.mjs
```

## Code style

A pure core, with I/O at the CLI edge:

```js
// lib/registry/resolveBase.mjs
export const extendsOf = (tla) => /^\s*EXTENDS\s+([^\n]+)/m.exec(tla)?.[1].split(',').map((s) => s.trim()) ?? [];
export const resolveBase = (tla, registry) => {
  const names = new Set(extendsOf(tla));
  const hits = registry.surfaces.filter((s) => names.has(s.module));
  if (hits.length !== 1) return { error: hits.length ? 'EXTENDS_MANY_BASES' : 'EXTENDS_NO_BASE' };
  return { surface: hits[0] };
};
```

## Testing strategy

- **Write the tests first.** Unit tests for the parser, resolver and checker, with no mocks.
- **Real temp directories** for the CLI and freeze tests.
- **The bash suites** gain cases for: resolving by EXTENDS, an unknown base (exit 2), and a `candidate` warning.
- **Behavior must not change:** `RUN_TLC=1` reruns of the base, B3 and the c1–c3 ports (from
  `output/qa-formal-spike/2026-11-24/r1/`) must report the same states and rule results as before the move. Record
  both runs.

## Boundaries

- **Always:**
  - `git mv`, so history follows the files;
  - fix every relative link that the move breaks (check with a link grep);
  - keep the base TLA+ text byte-identical.
- **Ask first:** any change to the base's behavior, actions or hooks (that is a contract bump, not this module).
- **Never:**
  - patch base variables from a feature module;
  - let a plan folder edit the base or the backlog's closed rows;
  - vendor `statechart`.

## Success criteria

All commands above exit 0. The base and the four feature ports give identical TLC results before and after the move.
`check-base-registry` fails on each crafted break: a missing file, a duplicate `BG` id, a bad kind, a contract
mismatch, and an `EXTENDS` with no base. A reviewer can add a surface by following the README section alone.

## Out of scope (deferred)

- A second surface base: Phase 1B-sized work, decided later.
- Moving old plan folders: none has a `model/` today, apart from fixtures.
- Automatic backlog rows from TLC output: the agent writes them; `formal-records` makes the result data available.

## Open questions

None blocking. Proposed default: the surface id is `report-editor`, matching the map.
