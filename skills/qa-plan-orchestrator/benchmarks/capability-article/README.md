# capability-article offline benchmark

Frozen, deterministic evaluation for the capability-matrix article's trust boundary (plan
`docs/superpowers/plans/2026-07-16-parity-capability-gaps-remediation.md`, Item 6.2; ADR 0025
§5). Scores the REAL flagship article
(`knowledge/domain/capability-matrix-advanced-sort.md`) through the REAL production parser
(`capabilityArticle.mjs`) against an **independently authored** source-fact manifest — never
derived from the article itself or the BCIN-8337 golden (Design revision 8) — plus five
synthetic article/spine fixtures exercising the parser's and provenance/fuse guards' edge
cases.

---

## Quick start — rerun it yourself

**Prerequisites:** Node 22+ (`nvm use`). No network, no credentials — fully offline and
self-contained.

From the **repo root**:

```bash
node skills/qa-plan-orchestrator/benchmarks/capability-article/run-eval.mjs
```

You'll see a gate table and a final line:

```
ALL GATES PASSED
```
or
```
GATE FAILURE -- see table above
```

- **Exit code 0** → every gate passed.
- **Exit code 1** → at least one gate failed (or the manifest itself was invalid — see
  "When the run reports BENCHMARK INVALID" below). `reports/report.json` has full detail.

It finishes in well under a second and is read-only apart from rewriting its own `reports/`
files.

### What the gates mean

| gate | passes when | why it matters |
| --- | --- | --- |
| `fact_recall` | every `confirmed` fact's (dimension,value) is found in the article's machine stanzas | the manifest isn't citing values the article doesn't even have — a corpus sanity check |
| `unsupported_confirmed` | 0 | every machine-stanza (dimension,value) pair is backed by a `confirmed` fact — an article value with no independent grounding is a real defect |
| `misplaced_unconfirmed` | 0 | no fact this manifest independently judged `unconfirmed` is still sitting in the trusted machine block |
| `article_selection_precision` / `_recall` | 1.0 | `resolveCapabilityMatrixPaths` selects the article exactly when the decided applicability/reference/slug binding says it should, never more, never less |
| `article_fixture_verdicts` | 0 mismatches | the 4 synthetic article fixtures (valid / overlap-violating / missing-source-stanza / fused-multi-feature) get the expected parse verdict from the real production parser |
| `fuse_guard_roles` | 0 failures | the real `isCapabilityMatrixEntry` guard excludes a capability-tagged entry from every target/source/archive role, and does NOT exclude an ordinary article (not vacuous) |
| `provenance_spoof_rejected` | 0 | a spine claiming a real `capability:<slug>#<stanza-id>` token but fabricated values is rejected by the real `validateCapabilityProvenance`, never credited as consumed |

Two additional pre-scoring checks gate the run before any of the above can even execute (see
"Runner integrity checks" below): **manifest integrity** and the **integrity-checker
self-test**. Both must pass or the run reports `BENCHMARK INVALID` and stops before touching
the article at all.

### Honest result as of this writing

`fact_recall`, `article_selection_precision/recall`, `article_fixture_verdicts`,
`fuse_guard_roles`, and `provenance_spoof_rejected` all pass (6 of 8 gates). **`unsupported_confirmed`
and `misplaced_unconfirmed` currently FAIL — both at 18** — against a **40**-fact manifest (19
`confirmed` / 21 `unconfirmed`, 8 dimensions). `unsupported_confirmed`=18 counts machine-stanza
values with no independent grounding; `misplaced_unconfirmed`=18 counts facts this manifest
independently judged `unconfirmed` that are still sitting in the trusted machine block — two
distinct measures that happen to coincide at the same number right now (they will not
necessarily move together). See `fixtures/source-facts.json`'s `disposition_reason` on each
corresponding fact for exactly which value and why. This is the suite doing its job, not a suite
bug — see "When a gate fails" below before touching anything, and "Baseline pin" below for how
this RED state is prevented from silently getting worse.

---

## Runner integrity checks (BEFORE any scoring)

The manifest is the suite's whole independence guarantee, so it is checked first, and a
violation stops the run before the article is even read:

1. **Manifest integrity** (`lib/manifestIntegrity.mjs`, `validateFactManifest`) — every
   `confirmed` fact must have a real `source_snapshot` resolving to a checked-in
   `fixtures/sources/*.txt` file, its `assertion_span` must occur **verbatim** in that file,
   `polarity` must be `supports`, both a dimension-relevant concept token and the value itself
   must be present in the assertion span (word-boundary-prefix substring checks — see the
   module's comments for exactly why plain `.includes()` isn't good enough), and a `reviewed_by`
   id must be set. Every `unconfirmed` fact must carry a `disposition_reason` and must NOT claim
   a supporting span/excerpt/source. Duplicate `fact_id`s are rejected.
2. **Integrity-checker self-test** (`fixtures/source-facts-negative-controls.json`) — 7
   deliberately invalid facts (a real historical mis-citation replay, a substring-only-mention
   trap, a real-word-wrong-topic trap, a mislabeled-polarity negation, an unconfirmed fact
   smuggling a span, a missing reviewer, a nonexistent source file) are fed through the exact
   same checker used on the real manifest, and every single one must be caught. This is what
   proves the integrity checker is not a rubber stamp — see "Never rewrite the negative
   controls" below.

## What this is (fixture structure)

- `fixtures/sources/*.{html,txt}` — 13 **recorded** legacy-source snapshots (KB236004, KB8453,
  KB220151, and 10 `www2.strategy.com/producthelp` pages), fetched once and checked in. The
  `.txt` files are HTML-stripped plain text — read/cite those, not the `.html`. No live network
  ever touches this suite.
- `fixtures/source-facts.json` — the independent fact manifest (Part A / Design revision 8):
  one row per value in every one of the real article's 8 capability-matrix stanzas, plus its 3
  `## Unconfirmed` rows. Hand-authored by reading the `.txt` excerpts directly — see each fact's
  `assertion_span` (a verbatim quote) and `disposition_reason` (for every `unconfirmed` fact, and
  for two `confirmed` facts carrying an honest caveat — see "The grid-metric-position finding"
  below).
- `fixtures/source-facts-negative-controls.json` — the integrity-checker self-test corpus (never
  scored against the article, never merged into `source-facts.json`).
- `fixtures/articles/*.md` — 5 synthetic article fixtures (`valid`, `overlap-violating`,
  `missing-source-stanza`, `fused-multi-feature`) matching the real article's exact stanza
  grammar, built to exercise specific parser/guard behaviors — never real content.
- `fixtures/spines/spoofed-token-spine.json` — a spine claiming a real citation token with
  fabricated values, for the provenance-spoof gate.
- `fixtures/selection-cases.json` — 10 decision/parityMapEntry pairs for the article-selection
  gate; hashes are computed at run time via the real `hashCapabilityReference`, never
  hand-computed.
- `lib/` — pure scoring/checking modules, one responsibility each (`manifestIntegrity.mjs`,
  `factScoring.mjs`, `selectionGate.mjs`, `fixtureArticleChecks.mjs`, `fuseGuardGate.mjs`,
  `provenanceSpoofGate.mjs`, `baselinePin.mjs`, `digest.mjs`, `reportFormat.mjs`).
- `baseline.json` — the Task 7 gate-table pin (see "Baseline pin" below).
- `run-eval.mjs` — the CLI entry point. Wires everything above, prints the gate table, writes
  `reports/report.json` + `reports/report.md`, exits non-zero on any failure.

## Baseline pin (Task 7, `docs/2026-07-17-capability-evidence-acquisition/plan.md`)

`unsupported_confirmed`/`misplaced_unconfirmed` failing is expected and accepted authorship debt
— but the suite's exit code alone cannot tell a reviewer "the SAME known debt" from "the debt
just got worse", because both print `GATE FAILURE` and exit 1. **`baseline.json`** pins the
CURRENT gate table (all 8 gates' `ok`/`value`, plus the fact-manifest's own
total/confirmed/unconfirmed/dimensions counts, since those are the denominator every gate value
is measured against), and **`lib/baselinePin.mjs`**'s `diffBaseline()` diffs every run against it,
printing a distinct "baseline pin" section and folding into the report's `baselinePin` field.

This is deliberately **not** `qa-plan-v2/.fixture-baseline.json`'s schema — that file is a
source-hash staleness guard for fixture-*generating* scripts (`scripts/generate-fixture.sh`
etc. — see `npm run check:fixtures`), not a scored-value pin. Mirroring it here would not stop 18
becoming 19, which is the actual goal.

The comparison is **direction-aware per gate**, never a bare not-equal check:
`unsupported_confirmed`/`misplaced_unconfirmed`/`article_fixture_verdicts`/`fuse_guard_roles`/
`provenance_spoof_rejected` are "lower is better" (a count of bad things, threshold 0);
`fact_recall`/`article_selection_precision`/`article_selection_recall` are "higher is better" (a
ratio, threshold 1). A regression is flagged when:

- an already-failing "lower is better" gate's value goes UP (18 → 19) — the exact case this task
  exists to catch, even though the gate was already FAIL before and after;
- a currently-passing gate flips to FAIL in either direction — e.g. a silent
  `provenance_spoof_rejected` PASS → FAIL, which the plan's controller addendum calls out as
  mattering far more than 18 → 19, and which was previously indistinguishable from "business as
  usual" in the exit code alone;
- a gate appears in one side but not the other (schema drift — never silently skipped);
- the fact-manifest's own counts drift (a fixture edit changing the denominator without an
  intentional baseline refresh).

A value moving in the GOOD direction (18 → 10, or a gate fully passing) is recorded as an
`improvement`, never flagged — this pin only ever stops silent WORSENING, it never blocks
legitimate progress on fixing the article. `run-eval.mjs` folds `baselinePin.ok` into the
suite's `overallPassed`, alongside the existing gate-table and shard-digest checks — today this
changes nothing observable (the suite is already exit 1 from the two known-red gates), but it
means the day every gate finally passes, an un-refreshed `baseline.json` still blocks a false
"ALL GATES PASSED" until someone deliberately updates the pin.

**Never loosen `baseline.json` to silence a real regression.** If a gate genuinely got worse,
the fix belongs in the article or the manifest (see "When a gate fails" above), not in the
baseline. Only intentionally re-capture the baseline (after independently verifying the new
numbers via a real `npm run eval:capability-article` run) when the underlying gate values have
legitimately changed.

## The grid-metric-position finding (an example of what this suite is FOR)

The real article's `grid-metric-position` stanza (`values: top | bottom`) cites
`hierarchical-sorting.txt`'s *"Sort rows by this column or Sort columns by this row depends on
the metric's location in the grid"* as its source. That sentence is genuinely in the corpus —
but it is about ROW-vs-COLUMN AXIS selection, and contains neither the word "top" nor "bottom".
The literal words **do** appear elsewhere in the corpus, in `advanced-sorting.txt`, under a
different control entirely: the "Total Position" dropdown (subtotal placement for a sorted row),
where the options are `Top`/`Bottom`/`Inherit`/`Mixed` for rows. `fixtures/source-facts.json`
cites the REAL supporting passage for `top`/`bottom` (not the article's own wrong citation) and
records the mis-model as a `disposition_reason` on both facts. This is a plan-acknowledged,
explicitly out-of-scope-to-fix mis-model (`grid-metric-position: top|bottom` vs `axes:
rows|columns` may conflate two different UI controls) — recorded, not resolved, per the plan's
Item 3 "Live follow-up" note.

The same conservative, read-the-source-yourself methodology surfaced 17 more independently
unconfirmed values across `metric-data-type` (DateTime/Text/HTML), `grid-attribute-count` (2,
3), `grid-metric-count` (1, 2), `object-type` (derived metric, metric (OP)),
`hierarchical-variant` (all 5 values — none of `flat`/`cross-tab`/`hierarchical-nested`/
`subtotaled`/`with-page-by` occur verbatim anywhere in the 13 recorded sources), and
`platform-leg` (Library-Report, BI-Web-Report, Workstation, old-Web). See each fact's
`disposition_reason` for the specific reasoning.

## Determinism

Nothing in `run-eval.mjs` or any `lib/` module touches the network. Every fixture is a committed
file. The 13 `fixtures/sources/*.txt` snapshots were recorded once (network fetch already done,
outside this suite) and are read-only inputs from here on.

## The shared runner invariant

This suite's own logic never reads or writes any parity-map shard dir at all —
`resolveCapabilityMatrixPaths` takes `decision`/`parityMapEntry` as plain in-memory objects and
only consults an injected `KNOWLEDGE_DIR` for the article file path. The digest check on the
COMMITTED `skills/qa-plan-orchestrator/references/parity-map/` shard dir is still captured
defensively (before/after, in a `try`/`finally`, refusing to start if `FQPO_PARITY_MAP_DIR` were
ever set to the committed dir) — matching every other suite under `benchmarks/`, so a future
regression that DID reach for the committed dir would be caught here instead of silently
corrupting it.

## When a gate fails

1. Read the failing gate's printed value/threshold, then open `reports/report.json`. For
   `unsupported_confirmed`/`misplaced_unconfirmed`, the `detail` array on the gate names every
   offending `dimension:value` pair.
2. **Do not loosen the manifest to force a pass.** A `disposition_reason`-carrying `unconfirmed`
   fact whose value is still in the article's machine block means the ARTICLE has a real
   grounding gap — that is exactly the signal this suite exists to produce (see "The
   grid-metric-position finding" above). The fix belongs in the article (re-research and either
   find a real citation or move the value to `## Unconfirmed`), not in the manifest.
3. If you genuinely find your own manifest fact was mis-graded (wrong dimension, wrong value,
   transcription error against the `.txt` source), fix that specific fact and re-run — but the
   correction must still satisfy every runner integrity rule above, and the reasoning must hold
   up to the same "would I bet on this being genuinely, verbatim, on-topic sourced" bar the rest
   of the manifest was held to.
4. If `article_selection_precision`/`_recall` fails, the regression is in
   `resolveCapabilityMatrixPaths` (`scripts/lib/spineResolverInputs.mjs`) or
   `capabilityAssociationMatchesDecision` (`scripts/lib/featureTypeRouting.mjs`) — this suite
   does not modify either.

## Never rewrite the negative controls

`fixtures/source-facts-negative-controls.json` exists to prove the checker catches bad facts. No
script in this directory may "fix" a negative control to make it pass — that would defeat the
self-test's entire purpose. If a negative control stops being caught, the checker itself
regressed; fix `lib/manifestIntegrity.mjs`, not the fixture.

## Scope note — what this suite deliberately does NOT touch

`capabilityArticle.mjs` (the production module under test) was found to have one observed gap
during this suite's construction: `parseCapabilityMatrixStanzas` does not flag a stanza with no
`source:` field as malformed (it parses `source: null` and returns `readStatus: 'ok'`). This is
recorded as a fixture (`fixtures/articles/missing-source-stanza.md`) and a benchmark-only
detector (`stanzaMissingSourceIds` in `lib/fixtureArticleChecks.mjs`) rather than a change to
production code, per this suite's mandate not to modify `capabilityArticle.mjs`. Report it
upstream if it should become a hard parse failure.

## How this suite is run

`npm run eval:capability-article`, on demand.

It is deliberately **not** wired into `Jenkinsfile`. The plan's Item 6.4 called for a mandatory
Jenkins stage, but the only Jenkinsfile in this repo is the weekday-08:00 Daily RCA **cron** — not
a per-commit/PR gate. A benchmark has no reason to run on a daily schedule, and a declarative
pipeline aborts on the first failed stage, so wiring this suite there would have stopped the
unrelated Daily RCA job every morning for as long as the article stays ungrounded (see below).
Operator decision, 2026-07-17: run the benchmarks on demand instead.

### Does it join `npm test`? (Task 7 decision)

**No.** `npm test` (`vitest run` + the bash suites) is expected to be green — that is what makes
a red `npm test` mean "something regressed" rather than "check whether this is the known red
one". `eval:capability-article` is RED by design (`unsupported_confirmed`/`misplaced_unconfirmed`
= 18, on purpose, authorship debt in the article — see "Honest result" above) and a RED suite
cannot join a green gate without either (a) permanently red-lighting `npm test`, training
everyone to ignore its failure, or (b) someone quietly loosening the manifest to force a pass,
which defeats the whole suite (see "Never loosen `baseline.json`..." above and "When a gate
fails"). Neither is acceptable.

The alternative the plan's controller addendum floated — splitting the 6 currently-passing gates
into their own `npm test`-eligible command, leaving only the 2 red gates in
`eval:capability-article` — was considered and rejected: it would fragment one cohesive gate
table (and its shared manifest-integrity pre-check + shard-digest invariant) across two runners
for no safety gain, since the **baseline pin above already protects the 6 passing gates**
end-to-end — a silent regression on any of them (including a PASS → FAIL flip) is caught by
`diffBaseline()` in the SAME run, without needing a second command. Splitting would add
maintenance surface (two report formats, two invariant checks, two things to keep in sync)
without catching anything the pin does not already catch.

So: `eval:capability-article` stays a standalone `npm run` command, run on demand (and whenever
Task 7's baseline pin or the article changes), never part of `npm test`. If the article is ever
fully re-grounded (both red gates reach 0) **and** `baseline.json` is deliberately re-captured to
reflect it, revisit this decision — an all-green, baseline-current suite would then be a
reasonable `npm test` candidate.
