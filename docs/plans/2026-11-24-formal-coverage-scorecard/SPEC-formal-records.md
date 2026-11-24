# Spec: formal-records — V1

Status: approved (owner, 2026-11-24, in chat) · 2026-11-24 · Module of the [capability map](capability-map.md) · Depends on
[base-registry](SPEC-base-registry.md)

## Objective

Every formal activity leaves a small, versioned JSON record **written by the tool that did the work**, so the
scorecard shows what TLA+ and PBT did from data, not from prose. The records answer four questions per feature:

- What was explored?
- What broke?
- Where did each result go in the plan?
- How long did the machine take?

Acceptance:

1. **TLC run record.** `run-feature.sh` writes `<out>/run.json` (`formal-tlc-run/v1`) after every run. Fields:
   - `surface`, `module`, `cfg`, `purpose` (`check` | `able-to-fail` | `base`), `featureDir` (or null);
   - `startedAt`, `endedAt`, `wallMs`, `exit`;
   - `statesGenerated`, `distinctStates`, `depth`;
   - `rulesHeld[]`, `rulesBroken[{ name, steps }]`, `reach[{ name, steps }]`, `deadlock`;
   - `featureRulesBroken[{ name, steps }]` (additive, 2026-11-24 review): the broken rules that are not `INVARIANT`s
     of the surface's base cfg (resolved through the registry), or null when the base cfg cannot be read. It is the one
     definition of "able to fail": the coverage gate and the scorecard both read it. Records written before the field
     fall back to the broken rules minus the base cfg INVARIANTs.

   The counts come from `tlc.out` and `report.md` through a pure parser tested on real outputs (base, B3, c1).
   `featureDir` is inferred when the module sits in `<feature-dir>/model/`; `--feature-dir` and `--purpose` set it
   for the able-to-fail copy.
2. **Run index.** When `featureDir` is known, the run also appends a pointer to `<feature-dir>/formal/runs.jsonl`
   (`formal-tlc-run-pointer/v1`: `run`, `purpose`, `module`, `cfg`, `endedAt`, `exit`, `rulesBroken`,
   `featureRulesBroken`, `reach`, `deadlock`; `featureRulesBroken` is additive and absent in older lines).
3. **Coverage record.** `check-model-coverage.mjs` writes `<feature-dir>/formal/coverage.json`
   (`formal-coverage/v1`): `at`, `wallMs`, `graphStates`, `arrows`, `covered`, `notTested`, `unmapped`,
   `casesUsed[]`, `exit`.
4. **Results table.** `model/coverage.md` gains a required "Results" table, `| Result | Kind | Went to |`:
   - **Kind** is `rule-break`, `reach`, `deadlock`, `base-rule` or `base-gap`;
   - **Went to** is `Qn`, `Align n`, `TC-n`, `BG-n` or `none: <reason>`.

   `check-model-coverage` fails when a rule broken in the latest `check` run has no row, or when no
   `able-to-fail` run broke a feature rule. This makes able-to-fail and "findings become plan rows" checkable, not
   just stated.
5. **PBT run record.** `node skills/qa-test-plan/scripts/pbt-summary.mjs <run-dir>` writes `summary.json`
   (`formal-pbt-run/v1`) in a Bombadil run folder under `<main>/output/qa-formal/pbt/<UTC stamp>-<target>/`.
   Fields:
   - `surface`, `target`, `featureKey` (or null);
   - `startedAt`, `endedAt`, `wallMs`, `stop`, `actions` (`{ clicks, inputs }`);
   - `violations[{ property, userVisible, onsets, triage }]`, where `triage` is `real`, `noise`, `tool`, `lead`
     or `untriaged`;
   - `replay` (`{ attempts, reproduced }` or null).

   Counts are parsed from `run.log` (the D6 `triage-log.mjs` logic, moved into a tested pure module). Triage and
   replay are the human verdicts, passed as flags and never guessed.
6. **D6 history.** `pbt-summary.mjs --import-d6` writes M1, M1b, M2 and M3 summaries from
   `output/qa-formal-spike/2026-11-24/m-runs/`, with the triage and replay values cited from
   [measure/results.md](../2026-11-24-formal-coverage-base-model/measure/results.md). Those runs are `featureKey:
   null` (surface-level history).
7. **No secrets.** No record holds a credential, a cookie, a URL query string or a local home path. A test feeds each
   writer a secret-bearing input and asserts that the value is absent from the output.

## Tech stack

Node 22.18+ (ESM, vitest), bash. Bombadil v0.8.0 is only needed for the pilot run, not for the tests.

## Commands

```bash
npx vitest run skills/qa-test-plan/scripts/test/formal skills/qa-test-plan/scripts/test/check-model-coverage.test.mjs
bash tests/qa_test_plan_run_feature.sh            # adds run.json cases (fake statechart, as today)
RUN_TLC=1 bash tests/qa_test_plan_run_feature.sh  # real TLC: run.json counts match tlc.out
node skills/qa-test-plan/scripts/pbt-summary.mjs --import-d6 --dry-run
```

## Project structure

```text
skills/qa-test-plan/scripts/
  pbt-summary.mjs
  lib/formal/   # pure: parseTlcOut, parseReport, tlcRunRecord, coverageRecord, resultsTable, pbtLog, pbtRecord, schemas
  test/formal/  # unit tests on real captured outputs (fixtures/), subprocess smoke tests of the CLIs
skills/qa-test-plan/references/models/run-feature.sh   # calls node lib/formal/write-tlc-run.mjs after statechart
<feature-dir>/formal/runs.jsonl, coverage.json          # per plan (output, gitignored)
<main>/output/qa-formal/pbt/<stamp>-<target>/summary.json
```

## Code style

As in the [base-registry spec](SPEC-base-registry.md): pure builders that return frozen plain objects, with I/O only
in the CLI files. Each record carries `schema` and is validated by one pure `validate<Record>` before it is written.

## Testing strategy

- **Write the tests first.** Fixtures are real captured outputs (base run, B3, c1, an able-to-fail run, M2's
  `run.log`), trimmed and checked for secrets.
- **One malformed-input test per parser:** a truncated `tlc.out` gives `exit` set and counts null, never a guess.
- **Subprocess tests:** `run-feature.sh` writes `run.json` even when TLC finds a broken rule (statechart exits
  non-zero then).

## Boundaries

- **Always:** a record states unknown as `null` (with a reason field where the scorecard needs one), never as `0`.
- **Ask first:** a schema change after the pilot has written records (bump `/v2`, keep a reader for `/v1`).
- **Never:** infer a triage verdict or a replay result; write records into the base folder; store raw traces in git.

## Success criteria

The commands exit 0. A rerun of B3 writes a `run.json` whose counts equal its `tlc.out`. Importing the D6 runs
gives 4 summaries whose clicks, verdicts and replay match the results table. `check-model-coverage` fails on the
`with-model` fixture when its Results table drops a broken rule, and passes when the row is restored.

## Out of scope (deferred)

- A Bombadil runner or lane in qa-test-run (ADR 0057; Phase 2).
- Shrinking traces.
- JS coverage blocks.

## Open questions

None blocking.
