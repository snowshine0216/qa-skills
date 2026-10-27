# requirements-clarification contract suite

Always-on, synthetic, LLM-free evaluation of the clarification packet
validator (`scripts/lib/clarification/`). Stage 1 scores halt/proceed and
asked-item identity against human-authored packets. Stage 2 also scores
inline vs workbook transport, ingest statuses, vacation, stale re-arm,
and tamper refuse. Later stages grow `SHIPPED_FAMILIES` in the same harness.

The frozen **clarification recall campaign** is a separate scoring identity
under `campaigns/recall-v1/`. Run it with `npm run eval:clarification-recall`
(env-gated vitest mirror: `CLARIFICATION_RECALL_CORPUS_GATE=1`). Do not fold
it into this contract suite or into `plan-quality/golden-backtest-v1`.

This suite must never read or write
`skills/qa-plan-orchestrator/references/parity-map/` except to digest it
for the shared runner byte-identity check.

---

## Quick start — rerun it yourself

**Prerequisites:** Node 22.13+ (`nvm use`). No network, no credentials, no
live agents.

From the **repo root**:

```bash
npm run eval:clarification
```

(equivalently: `node skills/qa-plan-orchestrator/benchmarks/requirements-clarification/run-eval.mjs`)

You will see a gate table, a per-family table, a committed-shard-dir
byte-identity check, and:

```
ALL GATES PASSED
```

- **Exit code 0** — every gate passed and the committed parity-map shard
  dir was untouched.
- **Exit code 1** — a gate failed, or `cases.json` itself failed
  `case_validation` (`BENCHMARK INVALID`) before any scoring.

The only side effect is rewriting this suite's own gitignored `reports/`
files.

### What the gates mean

| gate | passes when | why it matters |
| --- | --- | --- |
| `exact_decision_match` | 100% of cases match `proceed`, `item_count`, `asked_kinds`, `asked_properties`, and Stage-2 round extras when present | halt/proceed, asked identity, and ingest/transport extras are exact, not "usually right" |
| `silent_misdecision_rate` | 0 cases | **the safety gate.** Proceeding when the label says halt, emitting a non-blocking kind, letting the still-shows pin close / skip `expected_transition`, or writing publication artifacts the case did not expect is a silent misdecision |
| `family_pass_rate` | 100% on every shipped family | vacuous pending rows are forbidden; a green overall rate cannot hide a missing family |

Shipped families through Stage 5: `clear-source-closed`, `requirement-gap-core`,
`contradictory-evidence`, `observation-cannot-close`, `extra-implication`,
`in-menu-applicability`, `non-blocking-kinds`, `unconfirmed-provisional`,
`inline-one`, `workbook-many`, `partial-open`, `unknown-reject-invalid`,
`vacated-sibling`, `stale-rearm`, `tamper-wrong-round`,
`recapture-fail-restore`, `phase-order-after-2.5`, `reask`,
`zero-question-closure`, `covering-trace`, `overlay-out-of-scope`,
`simplified-no-exec-contract`, `legacy-absence`,
`present-invalid-never-fallback`, `execution-mode-off-still-clarifies`.

`case_validation` is a zeroth gate: unique ids, expected shape, every
shipped family present, and required pins (`still-shows` in
`requirement-gap-core`, `observation-cannot-close`,
`extra-implication-drop`, `tamper-wrong-round`, `zero-question-closure`,
`present-invalid-never-fallback`). A malformed case file
fails loudly rather than scoring vacuously.

### Never rewrite human judgments from a script

`cases.json` is reviewed test data. No script in this directory may write
to `cases.json`.

### Stage 5 consumer compatibility

The human-approved generic WDIO intake accepts the whole readable plan without
requiring QPO closure metadata or a legacy table extract. Stage 5 invokes the
real WDIO `confirmInputs` and browser contract resolver in temporary directories.
`wdio_input_ok` scores WDIO acceptance independently, including when browser
rejection makes the combined `consumer_ok` false. `table_fallback_used` observes
whether WDIO actually wrote a table extract; it is false for every readable
published fixture under the generic intake contract.

The reviewed compatibility update changes only `RC-S5-01.table_fallback_used`
from true to false and adds `wdio_input_ok: true` to `RC-S5-01` through
`RC-S5-04`. These labels follow the approved WDIO intake change; packet proceed,
asked-kind, property, and clarification judgments retain their original labels.
`consumer_ok` still requires both consumers to accept. Browser legacy fallback
remains limited to absent closure with the legacy flag; present-invalid,
unresolved, and stale closure still reject. Mode-off still requires clarification
closure, and valid closure still stamps the real digest. The frozen recall
campaign, published fixtures, and parity-map are unchanged by this update.
