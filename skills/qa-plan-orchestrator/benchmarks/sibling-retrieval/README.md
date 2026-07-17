# Sibling-retrieval offline benchmark

Frozen, deterministic evaluation corpus + gate for the sibling-plan retrieval
ranker (design doc `docs/2026-07-15-sibling-retrieval/items/001-spec.md`, sec 9).

---

## Quick start — rerun it yourself

**Prerequisites:** Node 22+ (this repo uses nvm; `nvm use` picks up `.nvmrc`). No
network, no credentials, no Confluence — the whole benchmark is offline and
self-contained.

From the **repo root**:

```bash
npm run eval:sibling-retrieval
```

(equivalently: `node skills/qa-plan-orchestrator/benchmarks/sibling-retrieval/run-eval.mjs`)

You'll see a gate table, a legacy-vs-new comparison, and a final line:

```
ALL GATES PASSED
```

- **Exit code 0** → every spec-sec-9 gate passed.
- **Exit code 1** → at least one gate failed; the printed table names which, and
  `reports/report.json` has the per-case detail. See "When a gate fails" below.

It finishes in a few seconds. Run it as often as you like — it's read-only apart
from rewriting its own `reports/` files.

### What the gates mean

| gate | passes when | why it matters |
| --- | --- | --- |
| `recall_at_5` | macro Recall@5 == exactly 1 (100%) | every pertinent (grade-2) sibling is in the top 5 |
| `ndcg_at_5` | ≥ 0.85 | pertinent siblings rank near the top, not just present |
| `precision_at_5` | ≥ 0.60 | the top 5 aren't padded with noise |
| `current_key_exclusion` | 0 cases | a page whose own key == the current feature's key is never selected |
| `generic_sweep` | 0 cases | a sparse/generic profile returns `empty`, never a generic corpus sweep |
| `no_result_filled` | 0 cases | a no-pertinent-result case returns an empty selection, not filler |
| `xmind_discovery_conversion` | 0 cases | every XMind-only pertinent page is discovered and converted |
| `stale_cache` | 0 cases | after a force refresh, no old-generation file is ever exposed |
| `provenance_invalid_credited` | 0 cases | an invalid sibling provenance token is never credited as "used" |

The legacy-vs-new block reports the old `includes(anyTerm)` filter on the same
cases (recall 0.80 → 1.00, precision ~0.35 → 0.95) so you can see the delta.

### Where the output goes

`reports/report.md` (human-readable) and `reports/report.json` (machine-readable,
with the full per-case + per-rejected-candidate breakdown). Both are **gitignored**
and regenerated on every run — they are never committed.

### It also runs automatically

You don't have to remember to run it. `scripts/test/sibling/evaluate.integration.test.mjs`
drives the same evaluator over the same frozen corpus, so **`npm test` (and CI)
runs the benchmark on every test run** and goes red if any gate regresses. The
manual `npm run eval:sibling-retrieval` is just the nicer scorecard / release-gate
view of the same thing.

---

## Seeing the *real* lane (live Confluence)

The benchmark scores the ranker on a **curated** corpus. To watch the production
lane on a real feature, run Phase 1 of the orchestrator against a real Jira key —
it writes a manifest you can read:

```bash
bash skills/qa-plan-orchestrator/scripts/run.sh <JIRA-KEY>
# → output/qa-plan-orchestrator/<JIRA-KEY>/context/sibling_plans_<JIRA-KEY>/_fetch.json
```

That `_fetch.json` (schema v2) is the human-readable record of exactly what the
lane did: `selected[]` (with `stage1_score`/`stage2_score`), `rejected[]` (with
`reason_code`: `generic-only` / `insufficient-distinct-matches` / `below-threshold`),
`artifacts[]` (page Markdown + converted XMind, with sizes + sha256), and
`failures[]`. Requires Confluence credentials (env `CONFLUENCE_*` via `lib/env.mjs`,
or an active profile in `~/.confluence-cli/config.json`).

**Honest caveat — benchmark precision vs. real-corpus precision.** The benchmark
reports Precision@5 = 0.95 on curated fixtures. On the **real** 0_Feature corpus,
precision is softer: a feature whose distinctive tokens are diluted by generic
child-story tokens (e.g. `change`/`default`/`branch`/`m2021`) can pull in a couple
of incidentally-matching pages. This is bounded downstream — Phase 2.5 only credits
`source_accounting.sibling_plans = used` for provenance tokens the resolver actually
**cites**, so an over-included page that isn't genuinely useful never gets credited.
If you want tighter live precision, the lever is down-weighting child-story tokens
in `scripts/lib/sibling/profile.mjs` — which requires a `ranker_version` bump + a
regenerated frozen report (see "Tuning" below), so treat it as a deliberate
follow-up, not routine maintenance.

---

## What this is (corpus structure)

- `catalog.json` — a synthetic-but-realistic snapshot of a 0_Feature
  Confluence space: page IDs, folder names, titles, search excerpts, and
  XMind attachment metadata. Rows are authored (not scraped) so the corpus is
  frozen and reviewable, but the titles/excerpts are written to exercise the
  real `scripts/lib/sibling/ranker.mjs` scoring formulas the same way real
  Confluence content would.
- `pages/*.md` — the `page_body_fixture` Markdown bodies each catalog row
  points at.
- `attachments/*.xmind` + `*.xmind.md` — real binary XMind fixtures (valid
  ZIP archives with a real `content.json`), generated once via
  `@markxmind/markxmind-core`'s `parseXMindMarkToXMindFile`, plus the frozen
  expected converted-Markdown text (see "Regenerating fixtures" below).
- `cases.json` — the human-reviewed relevance judgments: for each of 11
  feature profiles, which catalog pages are pertinent (grade 2), adjacent
  (grade 1), or irrelevant (grade 0), each with a rationale. This is test
  data, reviewed like any other test fixture — never inferred from scoring
  code.
- `staleCacheGate.mjs` / `provenanceGate.mjs` — the two gates that can't be
  measured by a pure title/excerpt scorer. They exercise the **real**
  production code (`runSiblingRetrieval`'s force-refresh path; the
  `extractSiblingProvenance` → `validateSiblingProvenance` →
  `deriveSiblingSourceAccounting` chain) on scratch temp dirs, and default to
  a FAILING result if the harness ever forgets to measure them — so they can
  never silently pass as stubs.
- `harness.mjs` — shared `loadCorpus()` / `buildRanker()` / `buildHydrator()`
  helpers used by both `run-eval.mjs` and the Vitest integration test
  (`scripts/test/sibling/evaluate.integration.test.mjs`), so both exercise
  the identical frozen fixtures built the identical way.
- `run-eval.mjs` — the CLI entry point (`npm run eval:sibling-retrieval` from
  the repo root). Loads the corpus, builds the real production ranker
  (`rankerConfig.mjs` + `ranker.mjs`) and a real hydrator (real page-body
  reads + real XMind conversion via `scripts/lib/sibling/xmindConvert.mjs`),
  measures the stale-cache + provenance gates, calls `evaluateSiblingRetrieval`,
  writes `reports/report.json` + `reports/report.md`, prints the gate table +
  legacy-vs-new comparison, and exits non-zero on any failed gate.
- `refresh-snapshot.mjs` — a documented **manual, networked** placeholder.
  Never invoked by `run-eval.mjs`, tests, or CI. See below.

## Determinism

Nothing in `run-eval.mjs`, `harness.mjs`, or the integration test touches the
network. Every fixture is a committed file. The XMind conversion step is the
real `convertXMindToMarkdown` (real archive inspection + a real
worker-thread XMindMark parse of the committed `.xmind` bytes) — this is
"real conversion of a frozen input", which is still fully deterministic,
not "no network".

## Refreshing the catalog snapshot (manual, networked — optional)

`refresh-snapshot.mjs` is the **only** command here that would ever touch the
network, and it is **never** run by `run-eval.mjs`, the tests, or CI — you invoke
it by hand, deliberately, if the real 0_Feature corpus has drifted enough that you
want to re-snapshot titles/excerpts/attachment fixtures from live Confluence. It is
currently a **documented placeholder**: the real fetch body isn't implemented (it
was out of scope for the initial milestone), so flesh it out before relying on it.
Whatever it does, it may only ever overwrite `catalog.json` / `pages/` /
`attachments/` — **never `cases.json`** (see the last section).

## Regenerating XMind fixtures

The committed `.xmind` binaries under `attachments/` were produced once
by `gen-xmind-fixtures.mjs` (not invoked automatically — a one-off local
generator, per spec sec 9's "small local XMind fixtures" requirement). To
regenerate them (e.g. to add a new attachment-bearing catalog row, or to
change an existing outline):

1. Edit the `FIXTURES` array in `gen-xmind-fixtures.mjs` (XMindMark outline
   text per fixture).
2. Run `node gen-xmind-fixtures.mjs` from this directory. It writes the
   `.xmind` binary via `parseXMindMarkToXMindFile`, then immediately
   round-trips those exact committed bytes back through
   `parseXMindToXMindMarkFile` and freezes that output as the matching
   `.xmind.md` file — the expected value is always generated by the real
   converter from the real committed bytes, never hand-written prose.
3. Commit both the `.xmind` and the `.xmind.md` together.
4. Re-run `node run-eval.mjs` and re-tune `catalog.json`/`cases.json`
   wording if the new content changes any case's score enough to move a
   gate (see "When a gate fails" below).

## When a gate fails

Per spec sec 5, `RANKER_CONFIG` weights/thresholds are pinned and may only
change with a `ranker_version` bump plus a regenerated frozen report — that
is out of scope for ordinary benchmark maintenance. The tuning surface is
always the **fixture content**: catalog titles/excerpts/page bodies/XMind
text. If a gate fails:

1. Read the failing gate's printed value/threshold, then open `reports/report.json`.
   Its `perCase[]` entries carry, per case: `retrieved_ids` (what the ranker
   returned, top-5, in order), `metrics` (`recall_at_5`/`precision_at_5`/
   `ndcg_at_5`/`mrr`), `legacy` (the old `includes(anyTerm)` result on the same
   case, for comparison), and `flags` (`current_key_exclusion`, `weak_profile`,
   `xmind_only_misses`). The top-level `conversions[]` lists every XMind fixture
   and its conversion `status`.
2. Compare the failing case's `retrieved_ids` against that case's grade-2
   judgments in `cases.json`: a **recall** miss means an intended pertinent page
   isn't in `retrieved_ids` (it fell below the eligibility threshold); a
   **precision** miss means a non-grade-2 page crept into the top 5. To see the
   exact per-candidate `stage1_score`/`stage2_score`/`reason_code` behind a
   selection, run the ranker on that case directly (import `rankSiblingCandidates`
   / `rerankHydratedCandidates` from `scripts/lib/sibling/ranker.mjs` with the
   case's candidate rows) — the scores aren't summarized in `report.json`, only
   the final `retrieved_ids` are.
3. Adjust the fixture wording (add a matching phrase, add a distinctive
   token, make a decoy less accidentally on-topic) so the intended
   pertinent page crosses the threshold, or the intended decoy stays below
   it. Never hand-tune `cases.json` judgments to mask a real ranker defect —
   if the ranker itself looks broken, stop and report it instead of
   relaxing a gate.

## Never rewrite human judgments from a script

`cases.json`'s `judgments[].judgment` + `.rationale` are reviewed test data.
No script in this directory (including `refresh-snapshot.mjs`, if it is ever
implemented) may write to `cases.json`.
