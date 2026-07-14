# Item 001 Quiz — Parity capability-matrix knowledge lane

**Merge:** PR #326 → squash `9efb2e0f` (v0.15.33.0) into `autodev/parity-recall-fix-feature`.

## Change report

Item 001 closes **Loss 1** of the golden-oracle recall gap (~60 golden leaves lost to spine
under-population) by giving the phase-2.5 spine resolver the legacy Advanced Sort capability
knowledge it never had. It authors a new, legacy-source-only strategy-knowledge domain article,
`knowledge/domain/capability-matrix-advanced-sort.md`, with a machine-liftable fenced
`## Capability matrix` section (per-dimension stanzas: `id` / `values` `|`-separated / `axes` /
`source`), and backlinks the existing run-derived feature-keyed article
(`knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md`) to
it. It extends `references/parity-map.json`'s `BCIN-8337` entry with `capability_matrix` and
`sources`, and makes `upsertParityMap` (`featureTypeRouting.mjs`) merge rather than replace so
phase-7's 2-field re-persist can never drop the hand-authored pointer (ADR 0019). It plumbs the
resolved article path, `context/wiki_knowledge_<id>.md`, and `context/sibling_plans_<id>/` into
`buildSpineResolverPrompt`, demotes the resolver's remote capability-matrix fetch to a fallback in
`.github/agents/qa-spine-resolver.agent.md` (+ `.claude/agents/` mirror), adds the
`HALT_ROUTING_UNCONFIRMED` gate (new pure `routingHalt.mjs`, exit code 5, fired in `runPhase2_5`
before resolver dispatch) for T3/`type_unconfirmed` features with parity signals, and adds a pure
`sanitizeSpineValue` helper that strips `;` out of every emitted spine value as an upstream layer
in front of the existing ADR-0018 `;`-in-value lint. A fix-round-4 finding made G3 per-axis
expansion (`metric-data-type-rows`/`-columns`) mechanical via a deterministic post-pass in
`runPhase2_5` rather than resolver-prompt-only guidance.

## Intuition

The article is authored ONLY from legacy sources (KB236004/KB8453/KB220151,
`www2.strategy.com/producthelp`, Developer docs) and NEVER from `goldens/BCIN-8337.xmind` or any
golden fixture because the golden xmind is the answer key the recall gap is measured against — if
the knowledge article that feeds the resolver were built by reading the golden, "fixing recall"
would just mean copying the test answers into the fixture, which would inflate the benchmark score
without teaching the pipeline anything transferable to the next parity feature. The capability-matrix
lane exists to prevent silent spine under-population: without it, the resolver has no durable,
locally-trusted source for domain dimensions (metric data types, grid positions, object types,
hierarchical variants, Xfunc modes) and either invents thin coverage or depends entirely on a
best-effort remote fetch. Scoping trust to the `## Capability matrix` section only (never the rest of
the article, never `wiki_knowledge`) keeps this a supplementary dimension-enumeration source, not a
primary-evidence override of Jira/Confluence/GitHub. This composes with the rest of the recall-fix
arc: item 002 turns the sibling-fetch-outcome data this item merely records into a hard
`SPINE_PARITY_EVIDENCE_MISSING` validation error; item 003 reworks how the now-richer spine gets
drafted into scenarios; item 004 makes the golden-oracle credit deterministic against that richer
spine; item 005 is the live acceptance re-run that proves the whole chain actually recovers the lost
leaves.

## Comprehension questions

1. Why is the capability-matrix article forbidden from citing `goldens/BCIN-8337.xmind` or any golden
   fixture, and how is that enforced?
2. Why was a NEW sibling article created instead of extending the existing feature-keyed
   `advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md` article in place?
3. Why does the resolver sanitize `;` out of every emitted spine value with a new
   `sanitizeSpineValue` helper, given ADR 0018 already hard-fails a `;`-bearing value in
   `validateSpineShape`? Why layer instead of replace?
4. What exactly triggers `HALT_ROUTING_UNCONFIRMED`, and why does the gate check parity signals
   against `jira_issue_<id>.md` + `confluence_design_<id>.md` text rather than just the feature title
   or keyword signal?
5. Why did `upsertParityMap` need to change from a wholesale replace to a merge, and why doesn't that
   contradict ADR 0014's "a cache entry can never trap a wrong value" guarantee?
6. Per-axis dimension expansion (e.g. `metric-data-type-rows` / `metric-data-type-columns`) had to be
   added without touching the `Iterates:` grammar in `phase4a.mjs`/`graderPrompts/goldenOracle.md`.
   How is that possible, and why was a deterministic post-pass added in fix round 4 instead of relying
   on resolver-prompt instructions alone?

## Answer key

1. Because the article's job is to seed the resolver's *input* knowledge, and the golden xmind is the
   *answer key* the golden-oracle benchmark scores against — sourcing the article from the golden
   would leak the answer into the pipeline and invalidate the recall measurement (benchmark integrity,
   spec "Constraints > Domain"). It's enforced by a grep gate confirming the article's provenance
   references contain no `goldens/`, `BCIN-8337.xmind`, or `qa_plan_final.md` string (acceptance
   criterion 3), plus the requirement that every dimension/value carry a legacy-source citation (KB
   article, `www2.strategy.com/producthelp/*.htm`, or Developer docs) with a last-verified date, with
   uncitable values routed to an `## Unconfirmed` block rather than emitted as confirmed (G5).

2. The feature-keyed article's provenance is `source: qa-plan-orchestrator/BCIN-8337` — i.e.
   run-derived and golden-adjacent — so it cannot carry the clean legacy-only provenance the scoped-trust
   contract requires. Resolved as OQ-A/Q6: author a NEW `knowledge/domain/capability-matrix-advanced-sort.md`
   with legacy-source-only citations, and leave the feature-keyed article as run-history, adding a
   `[[capability-matrix-advanced-sort]]` wikilink in its existing `## Related` section (acceptance
   criterion 5) rather than merging the two.

3. The sanitizer is a defensive mechanical pass, not a replacement for the lint. Q4/OQ-D verified the
   existing lint at `runPhase2_5.mjs:104-106` already hard-fails a `;`-bearing value, so
   `sanitizeSpineValue` runs *upstream* of `validateSpineShape` (over the resolver's emitted
   `dimensions[].values`, and in the `--refine` re-resolution leg) to catch lift/source noise before
   it ever reaches the lint, which then remains the unchanged, byte-intact hard backstop for
   hand-edited or off-pipeline spines. It replaces `;`+adjacent whitespace with a single space (not a
   split), because article values are already atomic `|`-split enumeration tokens by the time
   sanitize runs.

4. A pure predicate (in `routingHalt.mjs`) scans for parity signals
   (`parity|port|replicat*|developer|workstation|old[-\s]?web|legacy`, case-insensitive — later
   word-bounded per a post-merge fix to stop matching inside "report"/"export"/"disparity") in the
   feature's keyword signal plus the concatenated Jira/Confluence design text. When routing lands at
   tier T3/`type_unconfirmed` AND those signals are present, phase-2.5 emits the
   `HALT_ROUTING_UNCONFIRMED` block (mirroring the `HALT_UX_PREFLIGHT` pattern:
   `PHASE`/`FEATURE`/`REASON`/`NEXT_ACTION`, manual-resume handshake, exit code 5) before dispatching
   the resolver; a non-parity-looking T3 proceeds with only a loud warning. The scan targets the Jira
   issue and Confluence design text (OQ-E) rather than the title alone because BCIN-8337's parity
   nature lives in the design doc / child tickets, not the ticket title, so a title-only scan would
   miss the very features the gate exists to catch.

5. `upsertParityMap` previously wholesale-replaced the target entry (`featureTypeRouting.mjs:79-82`),
   and phase-7 persists only `{feature_type, legacy_reference}` (`runPhase.mjs:783-786`) — so any
   re-run of BCIN-8337's routing resolution would silently drop the hand-authored `capability_matrix`
   and `sources` fields. Making the upsert merge (spread the existing entry under the incoming one, per
   ADR 0019) fixes this without weakening ADR 0014, because `feature_type`/`legacy_reference` are
   always present in the incoming entry and therefore always overwrite — ADR 0014's "never traps a
   wrong value" guarantee is scoped to those two routing fields; only the *additive* fields
   (`capability_matrix`, `sources`) are preserved when omitted from the incoming write.

6. Per-axis ids are just different `<dimension-id>` string tokens plugged into the unchanged
   `- Iterates: <dimension-id> = <value>; …` grammar (source-plan FIXED, G3/Q10) — only the id differs,
   never the grammar shape, so ADR 0018's byte-pinned grammar stays untouched. A deterministic,
   idempotent post-pass was added in `runPhase2_5` (fix round 4) because the live resolver run emitted
   a single `metric-data-type` dimension with `axes: null` despite the article's `axes: rows|columns`
   field — prompt instructions alone weren't reliably mechanical, so the post-pass parses the
   capability-matrix stanzas and replaces each >1-axes dimension with sanitized per-axis dims
   (`<id>-<axis>`) before `validateSpineShape` runs, confirmed live with `metric-data-type-rows`/`-columns`
   (10 values each) persisting and a second run being a no-op.
