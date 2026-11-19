# Spec: `scorecard-areview` (harness-scorecard change for automation-review, V1)

Status: **approved 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
Depends on `review-contract`, `outcomes`. Approving this spec is the owner sign-off for the
METRICS-CATALOG additions in §4 (catalog rule: a metric not in the catalog does not exist).

## Objective

Show on the harness scorecard how good `automation-review` and its hand checks are: success,
precision, observed recall, evidence completeness, rule versus LLM accuracy, schedule adherence,
cost, tokens, model and time. Use the same settlement machinery as the Grok rows, and leave Grok
numbers unchanged except for the approved clearance rule.

## 1. Reader `readers/areview/` (read-only)

- **Sources:** `<primary>/output/automation-review/<profile>/<run>/review-summary.json`, `cases/`
  (public fields only, via `toPublic`), `hand/*.json`, `receipts/`, and the data-root
  `outcomes.jsonl`, `approvals.jsonl` and `schedule-log.jsonl`. Validated with `lib/qa-review`. A
  file that fails validation is quarantined with the validator's first error. There is no shape
  detection.
- **Rows:** lane `pipeline-tc`, id `pipeline-tc:areview:<profile>:<reviewDate>:<job>:<tcId>`,
  `facts.origin: 'areview'`. Facts:
  - `triage`: the first call mapped to the existing enum (`possible-prod`, `script`, `image`, `env`,
    `known`, `not-assessed`);
  - `hand` from local hand results (same normalization as the Grok hand parser), `inherited`;
  - `decidedBy` family, `rule`, `guardrails`, `versions`;
  - `fieldsComplete`, `visualComplete`;
  - `handTo`, `clearance` (from outcomes);
  - `source.ref` = `<case file>` and `#cN`.
- **Grok reader change:** skip `review-html/areview-*.html` (counted in receipt notes as
  `areview-publish-copy`). Existing Grok rows get `origin: 'grok'` implicitly (a missing origin =
  grok).

## 2. Settlement

- `review.*` settlement (METRICS-CATALOG §3) gains one source, for **both origins**: a
  `test-changed-only` clearance event on the TC, observed after the call → the POSSIBLE PROD call
  was false (same strength as "script fix stayed green 14 days"; placed beside it in the order), and
  a SCRIPT call was correct. `--trace` lists the event, commit range and product versions.
- A local hand verdict settles like a Grok hand verdict, including the 7-day cross-day match.
  Inherited sibling verdicts settle as well, flagged `inherited` in the trace.
- **Suspended** (owner, 2026-11-19; SPEC-outcomes "Suspended calls"): a `test-changed-only` clearance on an
  IMAGE or ENV call settles nothing and suspends the call. Suspended calls are left out of the precision
  numerator and denominator (they are not settled), and are shown as their own `suspended` count next to
  the pending count. `--trace` lists the suspending clearance. A later conclusive hand verdict or owner
  answer settles a suspended call as usual. Nothing is stored for it: the scorecard works the status out
  from the event and the call's class.
- Everything else (owner answers, Jira genuineness, fix outcomes, the queue) is reused as-is.

## 3. Metric families by origin

`metrics/pipeline.mjs` gets the `family(prefix, origin)` pattern that `fix` / `fixdirect` already
use: `review.*` = origin grok, `areview.*` = origin areview, with identical definitions. Hand
metrics get the same split: `hand.*` grok, `areviewhand.*` local.

## 4. Catalog additions (sign-off by approving this spec)

| id | Question | Unit | n | k | Pending while |
|---|---|---|---|---|---|
| `areview.coverage` / `.prod-precision` / `.prod-recall-observed` / `.misclassified` / `.unchecked-prod` | as `review.*` | as `review.*` | as `review.*` | as `review.*` | as `review.*` |
| `areview.script-precision` | When it says SCRIPT, is it script? | SCRIPT first call | settled SCRIPT calls | fix green 14 days, `test-changed-only` clearance, or hand `FAIL SCRIPT` / `PASS`; a miss is any later product evidence | none yet |
| `areview.image-precision` | When it says IMAGE, is it only a baseline change? | IMAGE first call | settled IMAGE calls | baseline updated and green, your answer, or a hand `PASS`; a miss is a hand `FAIL SCRIPT` or `FAIL PRODUCT` (raw verdict, below) or later product evidence | none yet |
| `areview.field-completeness` | Are possible-prod cards complete enough to reproduce? | POSSIBLE PROD first call | all | every STR field resolved | — |
| `areview.rule-share` | How much is decided without the LLM? (efficiency) | assessed TC | assessed TCs | `decidedBy` family `rule` | — |
| `areview.on-schedule` | Did each due slot produce a report? | due slot (`schedule-log.jsonl`) | due slots | state `rendered` or later within the slot | slot still open |
| `areviewhand.conclusive` / `.product-precision` / `.product-recall-observed` | as `hand.*` (`.product-recall-observed` added by owner answer 5 to Checkpoint E) | | | | |
| `areviewhand.blocked-by-scope` | How often does the scope guard stop a check? | hand check | hand checks | `INCONCLUSIVE (scope violation)` or `BLOCKED (owner stop)` (clarified in T21, below) | — |
| `duration.per-run:areview` | Wall time per run (median), per phase | run | completed runs | — (`kind: duration`, shows p50 / p90 and n) | run not complete |

- Breakdown dimensions `layer` (rule / llm / guardrail / owner) and `rule` (rule id), available on
  every `areview.*` rate.
- Cost (Stage 2 machinery, unchanged rules): skills `{ key: 'areview', runSkill:
  'automation-review', success: 'areview.coverage' }` and `{ key: 'areviewhand', runSkill:
  'automation-review-hand', success: 'areviewhand.conclusive' }`. `RECEIPTS_SINCE` already precedes
  the first run.

### Owner answers to Checkpoint E (2026-11-19)

- **IMAGE reads the raw hand verdict** (T22a). `areview.image-precision` maps the Test Bot verdict
  itself, not the shared normalizer that folds `FAIL SCRIPT` into hand-pass: `PASS` = hit,
  `FAIL SCRIPT` = miss, `FAIL PRODUCT` = miss. This holds for the call's own verdict, an inherited
  sibling verdict and a verdict on the same TC within 7 days. A row without a raw verdict settles
  nothing for this metric. `review.*`, `hand.*`, `areview.script-precision` and the shared
  normalizer are unchanged.
- **"Baseline updated and green"** (T22b, approved and built 2026-11-19, see SPEC-outcomes "Baseline updated"). An IMAGE call
  whose clearance event carries `baseline.updated: true` (every Spectre shot's baseline was set at or
  after the failure, and the TC then passed) is a **hit**, traced in `--trace` with the outcomes line,
  the baseline keys, test ids and `updated_at`. Order for IMAGE: your answer, hand verdicts (raw), a
  suspending clearance (unchanged: left out), later product evidence or a known issue (**miss**, it
  outranks the baseline), then baseline updated and green (**hit**), else pending. `baseline.updated`
  false or null settles nothing.
- **`areviewhand.product-recall-observed`** (T22c). The `hand.product-recall-observed` definition over
  local hand rows, scored on the executor's own verdict like the rest of `areviewhand.*` (a
  person-recorded verdict does not stand in for the hand check). The hand-check row's Recall cell shows it.

### Clarified in T21 (2026-11-19)

- **`areviewhand.blocked-by-scope` vocabulary.** The row was written when a step needing permission
  stopped with `BLOCKED (owner stop)`. Owner decision C (SPEC-hand-check, 2026-11-19) removed that
  stop for scripted actions; the scope guard now acts in two ways, and both count as a stop: the
  scope audit voids an action outside the script's Actions list to `INCONCLUSIVE (scope violation)`,
  and an agent told the spec action list is UNRESOLVED (hand/manifest.mjs) still stops with
  `BLOCKED (owner stop)`. `BLOCKED (unresolved account)` is not the scope guard and does not count.
  The population is the hand checks of `areviewhand.conclusive`.
- **Person-recorded hand verdicts** (`outcome add`) settle calls for `areview.*` (§2), but
  `areviewhand.*` score only the executor's own verdict.
- **Executor verdicts without a hand file.** The reader's hand source is the final `hand/<slug>.json`
  plus, for calls no hand file covers, the `hand-check` hand-verdict events in `outcomes.jsonl`
  (BLOCKED at once, no output, invalid output never get a file). A file and its duplicate event count
  once; inherited sibling events follow the same precedence as files.

## 5. UI

The per-skill scorecard gets two rows (`automation-review`, `automation-review hand check`) with
success, precision and recall cells from the catalog, plus cost columns. The evidence viewer opens a
row's case file and the run's `report.html#cN`. The server's read-only file allowlist adds
`output/automation-review/`, excluding `cases/` (secrets) and `hand/secrets/`.

## Testing strategy

- Reader: table tests over the example run; quarantine on an invalid summary; publish-copy skip.
- **Regression guard:** the signed Grok answer-key reconciliation still matches exactly (the
  fixtures have no clearance events).
- Settlement: a clearance fixture settles a Grok call and an areview call, each visible in
  `--trace`.
- Metric tests for every catalog addition (ok, pending, unavailable states). Breakdown by `layer`
  and `rule`.
- UI: rows render with live data; desktop and mobile Playwright evidence under `output/playwright/`
  (CLAUDE.md frontend rule).

## Success criteria

1. CAPABILITY-MAP criterion 4: both rows show real values (k/n or pending) after the first
   scheduled runs, and Grok `review.*` values change only through traced clearances.
2. `status --metric areview.prod-precision --breakdown layer` separates rule, LLM and guardrail
   calls.
3. No secret field reaches the ledger (test over a fixture with secrets).
