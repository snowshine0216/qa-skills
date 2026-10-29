# qa-skills

This repo bundles QA-focused agent skills that read Jira / Confluence / Jenkins / wiki state and produce structured artifacts (test plans, defect reports, RCAs, etc.). The language below covers the cross-functional augmentation work for `qa-plan-orchestrator` and Library WDIO authoring for `qa-wdio-author`; expand as new domains are grilled.

> **Retired skills (2026-10-29, ADR 0051).** qa-plan-orchestrator (QPO),
> qa-browser-test, qa-plan-gap-miner, qa-artifact-map and android-jobs-analyze
> were removed. Terms below that describe their phases, stages and artifacts are
> kept as history so older runs, ADRs and knowledge articles stay readable.

## Language

### Wiki

**Article**:
The umbrella term for any markdown file in `knowledge/` indexed by `knowledge/_catalog.json`. Every article has frontmatter and a body and is consumed by one or more skills via tag/keyword retrieval.
_Avoid_: Page, document, entry.

**Catalog-normalized XF fields**:
The XF retrieval fields persisted in `knowledge/_catalog.json` during reindex. Article markdown remains the authoring source of truth; the catalog stores normalized retrieval fields such as derived `applies_to_keywords`, accepted `tier`, and `minimum_keyword_overlap` so `cmd-retrieve` and `loadRelevantKnowledge()` consume one deterministic shape without reparsing bodies on every lookup. QPO **Phase 0** refreshes the catalog once per run (reindex + pending-draft promotion), so the whole run reads a freshly reindexed base and stale catalog data cannot silently hide eligible XF articles. Phase 4.5 no longer owns a reindex preflight; `retrieve()` keeps an in-process staleness rebuild as a backstop.
_Avoid_: Catalog as source of truth, runtime body normalization.

**Snapshot article**:
An article whose body is human-prose context about a single feature. Currently lives under `knowledge/domain/` (`type: domain`) or `knowledge/operational/` (`type: operational`). Authored by `qa-plan-orchestrator` Phase 7 and read back as prose context in Phase 0 of future runs.
_Avoid_: Feature article, context article.

**XF pattern article**:
An article whose body is a reusable, parametric test pattern with machine-readable applicability guards. Lives under `knowledge/cross_functional/` with `type: cross_functional`. Authored by `qa-plan-gap-miner` from (plan, defects report) pairs, promoted by human review, and consumed by the `qa-xf-auditor` subagent in `qa-plan-orchestrator` Phase 4.5.
_Avoid_: Pattern (alone — ambiguous with general design patterns), cross-functional template.

**Source evidence**:
The `source_evidence` array on an XF pattern article's frontmatter. Each element is one provenance row identifying a (feature, plan_file) pair that contributed evidence for the pattern, plus the originating defect keys and a gap observation. Gap-miner appends one row per `reinforce_additive` finding; the array is the audit trail for "why does this pattern exist and which features have reinforced it." Conceptually a list of objects with keys `feature`, `plan_file`, `defect_keys`, `gap_observation`; on disk, today's YAML serializer renders each row as an opaque string (the parser/serializer subset does not support nested objects), so consumers that need to dedup or diff entries compare serialized forms.
_Avoid_: Provenance, evidence trail, sources.

**Pattern ID**:
The stable slug that identifies an XF pattern article across versions and `supersedes` chains. Stored in the article's frontmatter as `pattern_id` and surfaced in plans as a `[XF-<pattern_id>]` tag.
_Avoid_: Slug (used for snapshot articles), article ID.

**Reservoir**:
The per-run set of eligible XF pattern articles the auditor evaluates: `status: draft` or `status: published`, excluding `status: deprecated`, after deterministic keyword overlap is applied. It is recomputed per QPO run, not a stored object; draft-status articles are allowed during the Stage A/default-on rollout and are called out in the audit table.
_Avoid_: Pattern library, knowledge base.

### Dispatch

**Dispatch envelope**:
The wrapper on each `SPAWN_MANIFEST:` request that carries `agentName` and `args`. The canonical key is `dispatch`.
_Avoid_: openclaw (retired product name for the same wrapper).

**Grok inherit**:
On Grok, a named child uses the parent session's model and thinking effort. Claude/Copilot/Codex still use their own role pins.
_Avoid_: Cheaper child, passing haiku/sonnet/opus or gpt-5.6-* as a Grok model.

### Skills and phases

**Gap-miner**:
The `qa-plan-gap-miner` skill. Reads one feature's `qa_plan_final.md` + defects report; emits XF pattern articles in `status: draft`. Pure plumbing around the `qa-gap-analyzer` subagent.

**Auditor**:
The `qa-xf-auditor` subagent invoked in QPO Phase 4.5. Reads the draft plan + feature context + reservoir; emits an apply / already_covered / skipped verdict per reservoir pattern.

**XF audit**:
The Phase 4.5 step in `qa-plan-orchestrator` between draft (Phase 4) and review (Phase 5a). Produces the "Cross-Functional Coverage Audit" section in the final plan. Catalog refresh is **Phase 0's** responsibility, not this phase's — Phase 4.5 retrieves against the already-refreshed catalog, with an in-process staleness rebuild inside `retrieve()` as the only backstop. A genuinely unavailable catalog surfaces as `reservoir_status: failed` (source `retrieval_returned_unavailable`).

**Feature keyword bag**:
The deterministic token set used as the left side of XF retrieval. It is built by lowercasing and splitting approved Phase 4.5 inputs on non-alphanumeric characters: Jira labels, Jira components, Phase 1 Source-Family Analysis text, `task.feature_summary`, `task.feature_description`, Phase 4b draft text, and `context/coverage_ledger_<FEATURE_ID>.md`. Text sources are mechanically capped before tokenization; the final sorted bag is capped to 400 tokens and written to `xf_feature_keyword_bag.json` with fixed source metadata including `char_count` and `token_count_before_dedupe`. Matched against an XF pattern's `applies_to_keywords`; universal-tier patterns bypass this check.
_Avoid_: Feature tags, feature keywords (singular form is fine when contextually clear).

**XF keyword fields**:
`applies_to_keywords` is the canonical retrieval field on an XF pattern article. `applies_to_feature_keywords` is a compatibility source for current draft corpus articles when `applies_to_keywords` is absent; reindex persists the normalized value into `knowledge/_catalog.json` before retrieval. Projection uses the same normalization helper for validation parity. `applies_to_scenario_keywords` is optional structured prompt/debug metadata and is not mixed into the main feature-token overlap by default. New authoring templates should continue to use `applies_to_keywords`.
_Avoid_: Dual retrieval fields, scenario retrieval keywords.

**XF tier**:
The `tier` field on an XF pattern article. Accepted values are `universal`, `domain_tagged`, `core`, and `edge`. `universal` means `applies_to_keywords: []` and bypasses keyword overlap with `minimum_keyword_overlap: 0`. `domain_tagged`, `core`, and `edge` are first-class labels but share the same retrieval behavior for now: non-empty `applies_to_keywords`, keyword overlap required, and default `minimum_keyword_overlap: 2`. `core` and `edge` preserve author intent; they do not create hidden ranking or priority semantics.
_Avoid_: Severity, priority, ranking tier.

**XF corpus health**:
The repository test that checks `knowledge/cross_functional/*.md` against the active XF article contract. It validates `status: draft` and `status: published` articles because both are reservoir-eligible during Stage A/default-on rollout; it excludes `status: deprecated` articles and `_*.md` templates/scaffolding. Missing `status` is treated as `draft` for scope, matching reservoir projection's default.
_Avoid_: Promotion review, lint-all-markdown.

**Coverage spine**:
The per-run dimension matrix (`coverage_spine.json`, produced by the QPO phase 2.5 spine resolver) that declares the domain dimensions a feature must be tested across — e.g. metric data types, object types, render modes, platform legs. Expansion rule into the coverage ledger: **one ledger row per dimension value, plus one row per explicitly declared interaction** (the spine schema carries an `interactions` array naming known couplings such as subtotal×hierarchy). Never a combinatorial cross-product. Rows lacking evidence are emitted `unconfirmed` and surface as named coverage decisions in the plan's Assumptions section. The phase-6 spine-coverage validator proves a row covered deterministically (never by similarity): the Scenario Mapping Table resolves it to a live scenario title exactly, or — for platform-dimension rows — some scenario's `Applies to:` line contains the surface-coordinate/mode pair verbatim (see **Surface coordinate**), or the row carries a justified `unconfirmed` / `out-of-scope` / `deferred` disposition. As of ADR 0018 a **dimension-value** row additionally requires [[Per-value coverage proof]] — the mapped live scenario must **enumerate** or `Iterates:`-declare the value, not merely be mapped; interaction rows keep the mapping-presence rule.
_Avoid_: Dimension matrix (ambiguous with the scenario-level surface×mode matrix), coverage matrix.

**Interrogation taxonomy**:
The fixed backstop question-set the spine resolver applies to every feature regardless of feature type. Split by ownership: the **axes** (data types × object types × structure permutations × render modes × settings & persistence × platform legs) are product-agnostic and may be enumerated in skill code; the **values** under each axis (Library, BI Web, Workstation new/old editors, iOS, Android, …) are product-specific and live in a `references/` file read by the spine-resolver agent — exempt from the forbidden-tokens guard and editable without code changes. Feature-specific couplings such as subtotal×hierarchy are NOT taxonomy axes — they are declared per-feature in the spine's `interactions` array (see **Coverage spine**), keeping the taxonomy product-agnostic.
_Avoid_: "Product-agnostic taxonomy" (only the axes are agnostic — the values are MicroStrategy-specific), checklist (overloaded with standard-qa-checklist stubs), listing feature-specific couplings (subtotal/hierarchy) as axes — those are declared interactions, not backstop axes.

**Canonical layers**:
The fixed, ordered enum of 11 plan top layers QPO validates, each exactly once: `EndToEnd, Core Functional Flows, X-Func, Error Handling / Recovery, Regression / Known Risks, Compatibility, Security, i18n, Accessibility, Performance / Resilience, Out of Scope / Assumptions`, followed — when the plan has UI — by the checklist sections `Platform, Upgrade, UI Responsive, Pendo`. Defined in `scripts/lib/layeringContracts/canonicalLayeringConstants.mjs`. No other top layer is allowed. The XF pattern article's `target_category` field is drawn from this enum plus one special value, `"cross-cut AC"`. Aliases such as `Regression`, `UI`, `Functional`, `Error`, and `Export` are projection compatibility for the current corpus only; new or edited articles must use canonical values, and unknown aliases fail corpus health / selected-article projection.

**X-Func**:
The canonical layer, same tier as Core Functional Flows, that holds how the feature behaves together with *other* product functions — sort, report/view filter, page-by, move to column, drill, custom sort, export, prompt, security filter, design vs consumption. Operator-requested cross-functional checks and selected XF patterns land here. Device and platform legs (mobile, iOS/Android, Workstation) belong under Platform, not X-Func.
_Avoid_: Cross-functional section, XF layer (XF names the knowledge-article pattern, not the layer).

**Plan outline**:
The approved skeleton of a plan — every top layer and its subcategories, each with a one-line intent and the evidence items (spine rows, clarification claims, RISK IDs, operator checks, selected XF patterns) assigned to it — written before any scenario exists. Once approved it is locked: later steps may change scenarios but never the layer/subcategory tree.
_Avoid_: Draft, template, categorization.

**Outline gate**:
The deterministic check on a plan outline. It stops for the operator only on a problem — non-canonical, duplicated, or out-of-order layer; required layer empty without a written reason; an evidence item assigned to zero or several subcategories; an operator check outside X-Func; a low-confidence subcategory. A clean outline continues without asking.

**Stall**:
A retry that fails with the same phase, reason code, and set of failing finding/checkpoint IDs as the attempt before it. On the first stall QPO stops retrying and halts with one specific operator question.
_Avoid_: Stuck, loop, non-convergence.

**Cross-cut AC pattern**:
An XF pattern whose `target_category == "cross-cut AC"`. Instead of appending a new scenario to a section, the auditor attaches a one-line `[XF-<pattern_id> applies]` bullet to multiple existing scenarios; the non-empty `acceptance_invariants` text lives only in the audit table. Contrasts with **scenario-appending pattern** (the default case, which appends fully-formed scenarios to a canonical layer).

**Section auto-creation**:
When an XF pattern is APPLIED but its `target_category` layer is absent from the draft plan, the Phase 4.5 post-transformer creates that section (inserted at its canonical position) and places the injected scenario(s) inside. The created section is reviewable by Phase 5a like any other section.

**`skip_if` dominance**:
A precedence rule for the auditor: if any `skip_if` clause matches the feature context, the verdict is SKIPPED regardless of any matching `applies_when` clauses. The auditor still reports the matching `applies_when` clauses in its reasoning so the audit table shows full provenance, but the outcome is unambiguous.

**Audit drift**:
The phenomenon where two QPO runs of the same feature produce different verdicts for the same XF pattern due to LLM non-determinism. Mitigated by `temperature: 0` and a strict JSON schema that requires the auditor to quote the matching clause for every TRUE judgment. The Phase 5a reviewer also receives a "changed verdicts since last run" hint when a previous `xf_audit.json` exists.

**Placeholder**:
A typed substitution slot in an XF pattern's `scenario_template`. Declared in the article frontmatter (`placeholders:` block) with `name`, `description`, `source` (`feature_context | enumerated | constant`), `cardinality` (`one | many`), and optional enumerated `values`. The auditor must fill every declared placeholder; an unfillable placeholder produces a SKIPPED verdict with reason `"placeholder <name> unfillable"`, distinct from a `skip_if` match.

**Scenario selector** (`applies_to_scenarios`):
A frontmatter block required only when `target_category == "cross-cut AC"`. Declares which draft scenarios the auditor attaches the AC to, via `priority_min`, `categories`, and `exclude_if_scenario_text_matches`. Makes cross-cut attachment rule-driven rather than auditor-improvised.

**Audit-table anchor**:
A markdown anchor on each audit-table row (`<a id="xf-<pattern_id>"></a>`) that the inline bullet `[XF-<pattern_id> applies](#xf-<pattern_id>)` links to. Lets reviewers jump from a one-line bullet on a scenario to the full, non-empty `acceptance_invariants` text in one click, preserving the "no line bloat" rule.

**`reservoir_status`**:
The post-Phase-4.5 reservoir outcome field written into `xf_audit.json`. Closed enum: `'ok' | 'empty' | 'failed'`. Note the project-specific meanings (NOT generic):
- `'ok'` — the auditor ran against a non-empty reservoir (articles.length > 0). It does NOT mean "no error occurred"; it means "patterns were evaluated."
- `'empty'` — zero articles were considered. Covers BOTH a true zero-match (reservoir was queried cleanly, just no patterns matched the feature) AND the `FQPO_XF_RESERVOIR_OPTIONAL=1` opted-in silent-degrade path for missing/unavailable knowledge setup, taken during retrieval and before article selection. Operationally indistinguishable on disk — that's intentional.
- `'failed'` — retrieval failed without an allowed optional-mode downgrade (source `retrieve_threw` or `retrieval_returned_unavailable`), or every selected XF article failed projection into an auditor-ready reservoir entry (source `reservoir_projection_invalid`). The optional env var never downgrades projection-invalid selected articles. It has no reindex failure to downgrade either: Phase 4.5 owns no reindex step. The phase still completes (exit code 0, draft still written, summary still emitted); `'failed'` strictly describes the reservoir, not the phase. A companion `reservoir_failure: { category, message, source }` object is populated only when status is `'failed'`.
_Avoid_: `'unavailable'` (the pre-item-003 name; renamed for clarity — "unavailable" suggested transient outage, but the field captures retrieval/projection failure modes including missing dirs, malformed selected articles, and programming bugs).

**Reservoir failure category**:
The closed enum on `reservoir_failure.category` in `xf_audit.json`: `TIMEOUT | PARSE_ERROR | MISSING | PROGRAMMING_ERROR`. Project-specific bucketing of `safeReservoirRetrieve` and reservoir-projection failure modes — TIMEOUT covers ETIMEDOUT/ECONNRESET/AbortError/`/timeout/i`; PARSE_ERROR covers SyntaxError, wiki-article malformedness, and selected-article projection validation such as missing `target_category`; MISSING covers ENOENT + the wiki facade's `'unavailable'` return shape (knowledge dir absent); PROGRAMMING_ERROR covers TypeError/ReferenceError/RangeError + catch-all shapes that do not map to a more specific category. `reservoir_failure.source` distinguishes the two remaining origins — `retrieve_threw` / `retrieval_returned_unavailable` for retrieval, `reservoir_projection_invalid` for projection. There is no reindex source: the former `catalog_reindex_failed` preflight moved to Phase 0. The catch-all bucket is intentional: it surfaces "this categorizer didn't anticipate this shape — file a bug" with the original error message preserved.
_Avoid_: `UNKNOWN`, `OTHER`, `LOGIC_ERROR` (rejected names — see RD-4 in `items/003-spec.md`).

**OVERRIDDEN_BY_REVIEW**:
A post-Phase-5b audit verdict assigned to an XF pattern whose injected scenarios were all removed during refactor. Surfaced in the reconciled audit table with the reviewer's reason; logged to `xf_audit_feedback.jsonl` for future gap-miner consumption.

**Vetted execution invariant**:
A placeholder-filled acceptance assertion that has passed QPO's XF audit gates and can be used by qa-browser-test as a fail-capable oracle. The human progress plan may display invariant IDs for review, but it does not author or canonicalize the oracle.
_Avoid_: Raw invariant, test-progress invariant, acceptance invariant (without "vetted").

**Verification recipe**:
A typed or otherwise deterministic browser-check procedure that makes a vetted execution invariant enforceable. Recipe metadata is authored with the XF pattern article, projected into the run's invariant sidecar, and executed by generic qa-browser-test / strategy-test handlers; vetted prose without a recipe is reported as unverifiable instead of forcing a scenario failure.
_Avoid_: Prose oracle, executor-improvised check.

**Source scenario ID**:
The stable `scenario-NN` identity of a QPO-authored scenario as it moves into qa-browser-test execution planning. It remains the planning/aggregation identity but is distinct from a qa-browser-test v2 **execution unit ID**, which appends the verbatim Surface coordinate and mode (`scenario-04--Library-Report--authoring`). It is also **not the oracle join key**: vetted execution invariants bind **two-stage** — (1) by `operation_class` (a deterministic op key on both the article and the matrix), then (2) gated on a runtime-observed predicate (e.g. `co_copied`) — because the R2 scenario-id join was non-injective (see `invariants.json` + `invariantOracle.mjs`). The anti-fuzzy principle is unchanged: binding is deterministic, never by title or semantic similarity.
_Avoid_: Execution unit ID, scenario title as ID, fuzzy scenario match.

**Priority budget**:
The per-run scenario-volume target computed deterministically by script from the finished coverage ledger (`f(ledgerRows, spineDimensionValues)`, formula calibrated via the benchmark), written to `task.json` and injected into the 4a/4b drafting prompts. Enforcement is tolerance-banded at phase 6: count ≤ budget passes; ≤ 1.25× budget emits a visible non-blocking warning; > 1.25× hard-fails into the standard rerun loop. Over-budget keeps require a per-scenario justification visible to the reviewer. Amplifiers (lenses, per-CT quotas, minScenariosPerCanonical) propose; the budget decides what is kept.
_Avoid_: Soft budget (undersells the 1.25× rail), scenario cap (oversells — the band is soft below the rail).

**Feature decision (ask-once)** (formerly *Feature-type routing*):
The phase-2.5 two-field decision that governs a feature's spine sources ([ADR 0025](docs/adr/0025-ask-once-feature-decisions-and-capability-applicability.md), superseding ADR 0014's reliability tiers). Two persisted fields: **`feature_type`** ∈ `parity-port | enhancement | net-new` is **descriptive only** — it seeds the applicability default and carries `legacy_reference` provenance (meaningful only for parity-port), and nothing branches on it behaviorally; **`capability_applicability`** ∈ `required | not-applicable | unconfirmed` is the **sole behavioral gate** on whether the legacy capability lane runs and whether consumption is required. There is **no inference**: the decision comes only from the operator declaration channel (`FQPO_FEATURE_TYPE` / `--feature-type` — accepts `"parity of <surface>"` storing the surface as `legacy_reference`, the friendly forms, and `feature_type=<type> [legacy_reference=…] [capability_applicability=…]`) or the persisted [[Parity-map]] shard. ADR 0014's T2 (typed Jira parity link) and T3 (keyword heuristic) are **both deleted**. Applicability defaults: `parity-port/enhancement → required`, `net-new → not-applicable`, unresolvable → `unconfirmed` → halt. Any feature without a complete decided answer halts before dispatch (exit 5, the [[Routing-unconfirmed halt|Decision halt]]) and is asked **once ever**; the answer is persisted so the next run auto-decides. Accepted cost: the **first run of every un-mapped feature halts** (~100%) — ask-once amortizes it to one declaration per feature.
_Avoid_: Feature-type routing (renamed — there is no routing/inference anymore), reliability tiers / T0–T3 (deleted), agent-judged type, keying the capability lane on `feature_type` (it keys on `capability_applicability`), collapsing `feature_type` to a boolean (loses `legacy_reference` semantics).

**Parity-map**:
The committed, in-repo record of each feature's persisted [[Feature decision (ask-once)]], stored as **per-feature shards** at `references/parity-map/<KEY>.json` (one file per feature, injectable via `FQPO_PARITY_MAP_DIR`) — ADR 0025 supersedes the former single `references/parity-map.json`. Each shard holds `{feature_type, legacy_reference, capability_applicability}` plus the **additive** capability-association fields `capability_matrix` (a [[Capability-matrix article]] slug) and `capability_reference_hash` (binds the slug to the decided reference; a retained slug is inert unless it matches). Written through **one fail-closed schema-validating store boundary** whose every write is a `writeJsonAtomic` read-modify-write; parallel feature runs touch different shards, so there is **no lock** (concurrency safety for same-shard writes is deferred — ADR 0025). It is the durable source that makes decisions ask-once: a one-time declaration becomes a permanent auto-decide on the next run of the same key. Doubles as the feature-type back-test corpus (`classify(evidence) == recorded_label`, spec §8.1) — it manufactures the labels Jira does not carry (BCIN-8337 has no parity link). Upsert **merges** additively (ADR 0019, per shard), so a re-persist of the decision fields never drops the capability association.
_Avoid_: Parity table, feature registry, a single `parity-map.json` file (it is a directory of shards now), treating a stale slug as authoritative (inert unless `capability_reference_hash` matches), calling upsert a wholesale rewrite (it merges — additive fields survive), a write lock (removed — shards are contention-free).

**Capability-matrix article**:
A strategy-knowledge domain article (`knowledge/domain/capability-matrix-<capability>.md`, e.g. `capability-matrix-advanced-sort`) that enumerates a legacy feature's testable matrix axes (metric data types, grid-structure positions, object types, hierarchical variants, Xfunc modes, platform legs) authored **only from legacy sources** (KB236004/KB8453/KB220151, `www2.strategy.com/producthelp`, Developer docs) — never from any golden fixture. Keyed **per-legacy-capability**, not per-feature (a [[Parity-map]] entry points features at it by slug). Its machine-liftable `## Capability matrix` section is a fenced stanza block, one dimension per stanza with `id` / `values` (`|`-separated, `;`-forbidden) / `axes` (`|`-separated or `-`) / `source`; a value with no citable legacy source lives under a separate `## Unconfirmed` block and is **subtracted** from the confirmed stanza before enumeration (a value in both — as `grid-metric-position:middle` was — is the Gap-3 defect). May be **hand-curated** (`source: legacy-capability-research/<slug>`) or **remote-built** (ADR 0025's ephemeral fetch lane); either way an unpromoted article is `status: draft`, is consumed for enumeration but stamps every derived row `evidence_status: draft-pending-review`, and becomes trusted **only** by explicit operator promotion (`capability-draft-admin.mjs promote`) — never by mere file existence or by a machine fuse flipping it to `reviewed`. A `capability-matrix`-tagged article is excluded from every strategy-knowledge fuse path. Distinct from a [[Snapshot article]], whose provenance is run-derived (`source: qa-plan-orchestrator/<KEY>`, golden-adjacent).
_Avoid_: Feature article, snapshot (run-derived provenance — different trust), capability doc, matrix table (the section is a fenced stanza block, not a markdown table — pipes collide with the value separator), trusting a `status: draft` matrix (pending-review until promoted), remote-vs-local draft distinction (one lifecycle — ADR 0025).

**Scoped trust**:
The trust carve-out for a [[Capability-matrix article]]: its `## Capability matrix` section is trusted by the phase-2.5 spine resolver for dimension/value **enumeration only** — it is source #1 for what dimensions and values exist. It never overrides Jira/Confluence/GitHub primary evidence, and the rest of the article plus all `wiki_knowledge` articles remain UNTRUSTED hints. A trusted enumeration is not a trusted scenario.
_Avoid_: Trusted article (it is trusted only for enumeration), fully-trusted knowledge.

**Contextual crediting** / **consumed pair** (`validateCapabilityProvenance`, `capabilityProvenance.mjs`):
How a spine dimension proves it actually consulted the [[Capability-matrix article]], replacing the old bare-id-match rule that let `object-type` (both a taxonomy axis and a stanza id) credit the article via an unrelated taxonomy-authored dimension (Gap 4). A dimension's `source` (or a `platform_matrix` entry's `provenance`) must carry a `capability:<slug>#<stanza-id>` token; the CARRYING dimension's `id` must equal that stanza's id or one of its per-axis expansions (`<stanza-id>-<axis>`); and its `values` must be a non-empty subset of that stanza's values (post-`## Unconfirmed` subtraction — an unconfirmed value can never be consumed). Only rows satisfying all three are **consumed pairs** — `{stanzaId, dimensionId, values}`, deduped by normalized value set — and `deriveCapabilityAccounting`'s `used` outcome now means "≥1 consumed pair exists," not "some id matched." A wrong-slug token, an unrelated dimension id, or fabricated values under a real token are all rejected with a typed reason (`wrong-slug` / `unknown-stanza` / `id-mismatch` / `values-not-subset` / `values-empty`), never silently dropped.
_Avoid_: `spineMatchesStanzas` (deleted — bare id-matching, the Gap-4 defect), token presence alone as proof (spoofable — a copied token on an unrelated dimension is exactly the pinned regression test), crediting on `feature_type` (crediting is `capability_applicability`-gated, ADR 0025 §3).

**Sibling-plan lane**:
The **local** phase-1 evidence lane that fetches sibling QA plans from the 0_Feature Confluence index (default page `4895441192`), discovering candidates through a bounded CQL site search rather than a raw child listing. Selection is a **deterministic two-stage ranking** by a pure ranker separated from the confluence I/O edge, not a newest-first truncation: stage 1 scores title + excerpt (phrase matches, IDF-weighted distinctive tokens, surface tokens, plus a bounded recency *bonus*) and shortlists to `hydrate_cap: 12`; stage 2 re-scores after hydration with page-body and converted-XMind signal and truncates to `select_cap: 5`. Eligibility is a conjunction — a candidate needs its stage score **and** either a phrase match or two distinct distinctive/surface tokens — so a sparse profile returns `empty` rather than padding the cap with generic overlap. Weights, caps and thresholds are frozen data (`ranker_version: sibling-ranker-v1`).

Results are published to `context/sibling_plans_<KEY>/` under a per-generation directory (`generations/<profile-hash>/<generation-id>/`), described by a **schema-v2** manifest at `context/sibling_plans_<KEY>/_fetch.json` recording `outcome` (`used` / `empty` / `unreachable`), `profile_hash`, `ranker_version`, `ranker_config_hash`, `selected[]`, `rejected[]`, and per-artifact `byte_size` + `sha256`. Publication is validated before it is written: every artifact must re-read from disk at its recorded size and hash, and must resolve beneath its own `generation_path` after symlink resolution.

Downstream consumption is by **provenance token** — `sibling:<page-id>#page` or `sibling:<page-id>#attachment:<id>@v<version>`, minted only for usable Markdown artifacts. The phase-2.5 spine resolver cites them in dimension/interaction `source` or `platform_matrix` `provenance` fields, and validation requires each token to name an artifact that is both `usable` and `selected` in the CURRENT manifest, so a stale-generation or rejected-page citation is rejected. `source_accounting.sibling_plans = 'used'` is structurally unreachable without at least one surviving consumed token — manifest outcome alone can never assert it.

**Force-refresh isolation**: `FQPO_FORCE_SIBLING_FETCH=1` skips the reuse check (normal reuse additionally requires schema 2, a `used`/`empty` outcome, and matching profile/ranker/config/index hashes plus full on-disk revalidation; `unreachable` is never reused). A forced refetch mints a brand-new generation directory instead of overwriting the old one, and the republished manifest cannot reference anything outside it — so a stale generation can survive on disk without ever reaching the resolver.

Phase 2.5 consumes the **local files only** — no mid-run remote mining by the resolver subagent. Replaces the old remote-optional "mine the 0_Feature index" resolver instruction that silently never executed.
_Avoid_: Sibling mining (implies remote at resolve time), plan corpus, the resolver fetching plans (phase 1 fetches; phase 2.5 reads local).

**Routing-unconfirmed halt** / **Decision halt** (`HALT_ROUTING_UNCONFIRMED`):
The phase-2.5 unconditional decision gate (ADR 0025 supersedes G4's parity-signal predicate): whenever a feature has **no complete decided answer** — no declaration and no [[Parity-map]] shard, a corrupt/ambiguous shard, an `unconfirmed` applicability, or a `required` decision missing a reference/mapped article — the run emits a `HALT_ROUTING_UNCONFIRMED` block (`PHASE`/`FEATURE`/`REASON`/`NEXT_ACTION`, mirroring the [[UX preflight gate]] `HALT_UX_PREFLIGHT` renderer) and stops **before** dispatching the spine resolver — modifying nothing, resumable via `--resume` + `--feature-type`/`FQPO_FEATURE_TYPE`. One halt requests type + applicability + reference/disproof together; only a complete valid answer is persisted (to the feature's shard), and it is asked **once ever** — the shard suppresses the next run's halt. Exit code 5, kept **distinct** from exit 3 (UX halt) and exit 4 (parse-lint halt). No inference means the halt no longer depends on "parity signals present" — an un-mapped feature simply halts.
_Avoid_: Routing prompt (it is a headless halt, not an interactive prompt), parity-signal gating (removed — any un-mapped feature halts), a new persist site (phase-2.5-on-answer / phase-7 finalize cover the shard write-back).

**UX preflight gate**:
The deterministic phase-0.5 step that runs only when `--figma-url` is present. It remains a plain script phase — it loads state, obtains a probe result, and applies a pure decision function — but per ADR 0026 the browser leg is now **agent-driven**, because the reachability check needs an agent-side MCP tool a script cannot call. There is **no CDP port and no script-side browser probe**.

The probe is **two-tier**: tier 1 reuses the operator's already-authenticated everyday Chrome through the `claude-in-chrome` MCP (list → select → navigate → read markers); tier 2 falls back to a headed, persistent `playwright-cli` window the operator logs into by hand, using a profile stored outside the repository and shared across features. `FQPO_UX_TIER=browser` forces tier 2 directly.

The probe agent reports **raw markers only and never decides authentication** — the pure decision function is the sole judge, and a `reached: true` result missing any required marker field (or contradicted by its own `failure`) is rejected as `probe-invalid`. Authentication is a login-wall **negative** check (login/`email_only`/logout path, email input, or the "Log in to Figma to continue" body text) **combined with a positive requirement** that the path is in the `design|file|board|proto|slides` family — it is not a positive canvas check, but it is not purely negative either. The probe artifact is single-use, claimed by atomic rename before it is read, so a `--resume` cannot re-consume a stale "unauthenticated" result and halt forever.

Any failure → `HALT_UX_PREFLIGHT`, exit 3 (distinct from exit 4 parse-lint and exit 5 routing), remediation text naming `--allow-provisional-ux`, resumable. The agent-time `BROWSER_CAPTURE_UNAVAILABLE`-and-continue path is removed — no silent degrade survives.
_Avoid_: Figma check (undersells the three-predicate contract), agent preflight (it is script-time by design).

**Provisional plan**:
A finalized plan carrying a non-empty `provisional` array in `task.json`. Set at exactly one point, by explicit operator action only: after a `HALT_UX_PREFLIGHT`, re-running with `--allow-provisional-ux` stamps `provisional: [{kind: "figma-pending", created_at}]`. This spec ships `figma-pending` as the only kind; the typed array is the extension point (spine degradation is NOT a marker — it already reports per-row via `unconfirmed` + Assumptions). The state is **visible everywhere, gates nothing**: the PROVISIONAL banner propagates to the plan header, Feishu card, portal page, and qa-summary, but no downstream consumer refuses the plan — the ubiquitous nag is the enforcement. `--refine` clears matching markers when the pending evidence arrives.
_Avoid_: Draft (overloaded with phase drafts and `status: draft` articles), incomplete plan (it is complete on ticket evidence), blocking state.

**Refine** (`--refine` verb):
The idempotent diff-then-merge QPO verb that absorbs late-arriving evidence into a finalized plan. On a live run, that includes a fresh Jira tree and a fresh [[GitHub change impact]] search over the tree plus [[Operator extra key]]s, not only files already in `context/`. It does not consume `defects-analysis` output — in-tree defect PRs are [[GitHub change impact]]; plan-vs-defects learning stays with [[Gap-miner]]. A frozen-bound Refine does not recapture Jira or GitHub ([[Frozen evidence]]); a new Operator extra key on a frozen-bound run is refuse. Baseline = the current `qa_plan_final.md` **including hand-edits** (never the drafts). Step 0 is a **parse-lint gate**: the baseline is parsed with the same scenario-entry parser the validators use; unparseable regions → `HALT_REFINE_PARSE` with per-region line numbers, resumable — hand-edits are never reformatted. No-op detection is by **evidence-hash manifest** (`refine_evidence_manifest.json`: content hashes of `context/` files, figma captures, spine inputs — written at phase 7 and each refine); an identical hash set exits 0 with a `REFINE_NOOP` marker. Hand-edits to the baseline are explicitly not evidence. On new evidence, `--refine` also re-resolves `coverage_spine.json` via the same `qa-spine-resolver` dispatch/resume machinery as phase 2.5 (Task 5.5b), merging `operator_overrides` forward; a spine failure degrades to a `REFINE_SPINE_STALE` warning and never blocks the round. Dispositions (`add | merge-into | supersede | no-change`) apply under the §4 validators; the pre-refine plan archives as `qa_plan_final_pre-refine_<ts>.md`. A merge-into/supersede on a scenario a Journey Synthesis Table chain references verbatim hard-fails (`REFINE_VALIDATION_FAILED`, baseline left untouched) — refine has no refactor agent to update the JST itself, so the operator must hand-edit the stale chain reference in `qa_plan_final.md`'s Journey Synthesis Table before re-running `--refine`.
_Avoid_: Regenerate (refine never rebuilds from drafts), update round (overloaded with 5a rounds).

**Refine UX-evidence gate**:
The step-0.5 gate `--refine` runs **after** the parse-lint gate and **before** the evidence-hash no-op gate, mirroring the main workflow's phase-0.5 UX practice so a refine can no longer silently strip the PROVISIONAL banner while Figma is still behind the auth wall. It skips entirely when `task.provisional` carries no `figma-pending` marker; otherwise it satisfies on capture arrival, else falls back to the phase-0.5 probe. A `halt` prints `HALT_UX_PREFLIGHT`, **exits 3**, modifies nothing on disk, and retains the marker; `--allow-provisional-ux` proceeds with the marker retained and the banner intact. Exit 3 (UX halt, parity with phase 0.5) stays **distinct** from exit 4 (parse-lint halt) — the UX gate must never collapse into or shadow the parse-lint exit.
_Avoid_: Refine preflight (undersells the arrival-first design), figma gate, conflating exit 3 with exit 4.

**Capture-arrival recognizer**:
The pure, browser-free predicate the [[Refine UX-evidence gate]] runs first to decide whether real Figma evidence has landed, from the manifest diff (current `context/` file hashes vs `refine_evidence_manifest.json`) plus, for the metadata file only, a marker-presence read. Arrival is TRUE iff some new-or-changed `context/` file's basename matches `/figma/i`, **excluding** `figma_metadata_<featureId>.md` while its body still carries the [[DEFERRED-EVIDENCE sentinel]]. It performs no I/O and never opens a browser — so a capture the operator made in their own already-authenticated Chrome satisfies the gate without any browser probe at all; the two-tier agent-driven probe (ADR 0026) is attempted only when the recognizer reports no arrival.

**Marker clearing is gated on evidence ARRIVAL and nothing else** (ADR 0016, transport-amended but not weakened by ADR 0026). One predicate — `markerPresent && captureArrived` — guards the single `clearMatchingProvisional` call site, and `captureArrived` becomes true on exactly two branches: the pure recognizer observing arrival, or a **successful** pass-path re-dispatch. A passing probe whose capture then fails to land returns `halt` with `captureArrived: false`, so it never clears. `--allow-provisional-ux` **retains** the marker (it returns `proceed` with `captureArrived: false`), as does the halt path; neither can drop the PROVISIONAL banner without evidence behind it. When the clear does fire, the plan header is re-rendered before commit so `qa_plan_final.md` cannot contradict the cleared marker.
_Avoid_: Figma probe / preflight check (that is the browser leg — see [[UX preflight gate]]), capture detector, arrival check as a browser step.

**DEFERRED-EVIDENCE sentinel**:
The single shared constant token (`DEFERRED EVIDENCE`, matched case-insensitively) that a PROVISIONAL `figma_metadata_<featureId>.md` carries verbatim: emitted by the phase-1 provisional Figma writer prompt (`promptBuilders.mjs` `isFigmaProvisional` branch) and keyed on by the [[Capture-arrival recognizer]]'s exclusion clause. One source of truth imported by both sides — a second literal would let writer and recognizer drift and mis-read a still-provisional placeholder as a real capture (the silent-strip bug). The non-provisional Figma writer omits it, so a pass-path re-dispatch that rewrites the metadata file without the token reads as arrival.
_Avoid_: Deferred marker (overloaded with the `figma-pending` marker), placeholder string, pending token.

**Clear-on-arrival contract**:
The invariant (design G4) that a `figma-pending` provisional marker is cleared by Figma evidence arrival **and nothing else** — never merely because a refine round succeeded. Enforced structurally by routing every clear through the pure predicate `shouldClearFigmaPending({markerPresent, captureArrived})`, whose `captureArrived` input is set only by the [[Capture-arrival recognizer]] or a successful pass-path capture. Replaces the pre-item behavior that stripped the marker unconditionally after any successful `--refine`.
_Avoid_: Unconditional clear (the removed behavior), stale-marker cleanup, clear-on-refine.

**Coverage-preservation audit**:
The per-round JSON sidecar (`coverage_preservation_audit_<phaseId>_r<N>.json`, phase-qualified — phase5a/5b/6 each restart their round counter at 1, so a bare `_r<N>.json` name would let one phase's round-1 write collide with another's) that qa-refactor must emit alongside each new draft round, recording every removed scenario as `{removed_title, disposition, target_title, reason}`. Dispositions: `merged-into` (behavior absorbed into the surviving scenario — union of steps/matrix rows), `superseded-by` (replaced by a differently-scoped scenario covering the behavior in another form), and `out-of-scope` (a whole scenario removed because a Case-B REJECT ruled its only Surface coordinate out of scope — `target_title` is null). `validateDraftCoveragePreservation` loads it — audited disappearances pass, unaudited ones still fail as silent coverage regressions. Schema-validated (`validateAuditSidecar`, wired at phase5a/5b/6 post-validation) like other agent outputs; phase 5b reconciliation surfaces the round's merges to the operator. The coverage ledger stays phase-3-owned.
_Avoid_: Merge log (undersells the validator contract), mapping table (that's the phase-3 ledger artifact).

**Common Setup block**:
A named, numbered step sequence (`CS-1`, `CS-2`, …) in the plan's Pre-Requisites section holding shared sign-in/open/setup preambles. Scenario steps reference blocks (`From Common Setup CS-1 …`) instead of restating them — the dedup win lives in `qa_plan_final.md`. References are resolved by **qa-test-planner at expansion time**: it inlines the concrete CS steps into each execution unit in `test_progress.md`, so every executor subagent stays self-contained (one scenario, no plan document). Executors never see unresolved CS references.
_Avoid_: Preamble (the repeated pattern being removed), setup macro (implies runtime expansion).

**Budget-cut disposition**:
The recorded outcome of a scenario cut at the priority-budget line. Two distinct values — `covered-by: <survivor>` (behavior subsumed by a surviving scenario; nothing lost) and `deferred: below-budget` (real coverage consciously not taken). Recorded in the coverage ledger's Scenario Mapping Table, not the plan body; deferred items additionally surface as one-line named decisions in Out of Scope / Assumptions. The two are never conflated: a deferred item that the golden reference covers is the benchmark's budget-too-tight signal.
_Avoid_: covered-by for genuine priority cuts (corrupts the audit trail and the calibration signal), "dropped" (implies no record).

**Scenario matrix** (`Applies to:` line):
The optional first level-3 line of a QPO scenario declaring the surface-coordinate/mode pairs the behavior must pass on (`Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/consumption`). Each pair is one **Surface coordinate** token, a single `/`, and a mode. The matrix IS the roll-up — "consistent across surfaces" roll-up scenarios are banned. Vocabulary is closed per run: the spine's `platform_matrix` is the authoritative `[{token, modes, def}]` menu; the 4a/4b contract requires the drafter to **select from it verbatim**, and a phase-6 QPO validator hard-fails any `(token, mode)` pair not in the menu. `parseQaPlan.mjs` stays vocabulary-agnostic: it splits each pair on the single `/` into `matrix: [{surface, mode}]`, treating the surface as an opaque blob (never parsing its internal `-` structure), so qa-browser-test remains decoupled from QPO run artifacts; qa-test-planner expands matrix rows into per-surface execution units.
_Avoid_: Roll-up scenario (banned pattern the matrix replaces), platform matrix (that's the spine-level vocabulary object, not the per-scenario line), bare "surface" for the token (use Surface coordinate — the old name conflated platform with object).

**Coverage execution manifest**:
The immutable, content-addressed qa-browser-test v2 contract (`coverage_execution_manifest.json`) generated deterministically before Stage 3 from the parsed source plan, exact Stage-2 fixture bindings, environment/build identity, and run-local coverage policy. It owns source/execution identities, master-mode selection, typed dependencies, fixture groups, required/conditional check IDs, hashes, and expected counts. `test_progress.md` is a human-readable projection validated against this manifest; planner prose can enrich actions/oracles but cannot originate, remove, or rename contract entries. A source or fixture change creates a new manifest revision rather than mutating the active one.
_Avoid_: Planner manifest, Markdown-as-contract, mutable execution plan.

**Coverage contract version**:
The explicit run compatibility boundary carried by the coverage execution manifest and progress artifacts. Version 2 means manifest-owned execution units, typed fixture/dependency bindings, stable check IDs, granular journals, and master-full/secondary-parity status semantics. Version-1 in-flight runs retain their one-`scenario-NN` aggregate model and are never silently migrated; only fingerprint-compatible terminal evidence may be carried into a newly generated v2 manifest revision.
_Avoid_: Schema version (too generic), best-effort migration.

**Execution unit ID**:
The stable qa-browser-test v2 identity derived as `<source-scenario-id>--<verbatim-Surface-coordinate>--<verbatim-mode>` for one logical `Applies to:` row. It is filesystem-safe because Surface coordinates contain no slash/spaces, remains stable across unrelated plan insertions, and is distinct from both the source scenario ID and a batched AI dispatch. Compatible secondary units may share a dispatch without merging their IDs, check journals, evidence, or statuses.
_Avoid_: Renumbered scenario ID, dispatch ID, source scenario ID.

**Master mode**:
The browser mode in which qa-browser-test v2 performs exhaustive `Iterates:` execution on every declared browser Surface coordinate. Authoring is the deterministic default when present; otherwise consumption is master. A run-local per-source override may change the selection with a persisted reason. "Master" applies to mode, never to one favored surface: all browser surfaces in the master mode receive full value coverage.
_Avoid_: Primary surface, primary scenario, implicit planner choice.

**Secondary fixture group**:
The tuple `(Surface coordinate, secondary mode, reusable fixture)` used to reduce non-master coverage without pretending it is exhaustive. The manifest selects one highest-priority parity canary per group (source order breaks ties), plus `secondary_required` and operator-promoted behaviors; omitted checks remain conditional. A failed/flaky canary activates the group's full conditional set, while a master-value failure activates the matching secondary diagnostic first.
_Avoid_: Random sample, passed omitted checks, per-value secondary explosion.

**Secondary parity canary**:
The AI-executed representative check for a secondary fixture group. It proves the fixture's key behavior on that secondary surface/mode but does not credit every omitted source/value combination. A successful run with exhaustive master coverage and all required canaries passing is `pass_with_parity`, not an unqualified pass. Failure/flakiness is an automatic full-group expansion signal.
_Avoid_: Secondary pass, spot-check pass, human verification.

**Iteration fixture binding**:
The exact Stage-2 mapping `(source scenario ID, dimension, value) -> fixture name`, backed by that object's exact `covers_iterates` declaration. One immutable report/dashboard template may cover many or all values and may be reused across browser surfaces; authoring/consumption chains operate on isolated scratch clones. Missing or referentially-invalid bindings block Stage 3 — the planner never guesses a fixture from prose or delegates a value to a human.
_Avoid_: Fixture hint, planner-selected fixture, fuzzy object match.

**Iteration check**:
The smallest credited qa-browser-test v2 coverage observation for one exact source/execution/dimension/value tuple (or one explicit interaction). Its stable `check_id` fingerprints the coverage-contract version and exact tuple; it names the fixture, mode-specific action, value-specific observable oracle, evidence method, and terminal evidence. Identical dimension/value declarations deduplicate within a source scenario by exact membership only; separate dimensions never cross-product unless the source explicitly declares an interaction.
_Avoid_: Step count, checkbox position, declaration-is-pass.

**Checkpoint presentation**: A digest-bound unit/check-to-prose mapping for v2 progress.
The frozen manifest owns identity; reviewed wording owns human action/result labels, and
source_refs use original resolved source-step indices. Legacy ID rows remain supported;
v3 projects action/oracle directly. See [ADR 0050](docs/adr/0050-qa-browser-checkpoint-presentation.md).

**Check journal**:
The append-only, attempt/generation-fenced event ledger for iteration/base check state (`pending | in_progress | pass | fail | blocked | flaky | invalidated | conditional`). It is authoritative for granular progress and fingerprint-gated resume; Markdown checkboxes, `steps_pass`, `check_results[]`, and reports are derived views. A value-specific failure is non-blocking by default, and a terminal state requires redacted evidence.
_Avoid_: First-N checkbox reconciliation, mutable shared progress file, aggregate-only result.

**Artifact-ready dependency**:
A typed `requires_artifact` execution edge satisfied when an authoring producer emits `artifact_ready` with the expected scratch fingerprint, even if a later value assertion fails. It is the default authoring-to-consumption relationship, allowing runnable parity/diagnostic checks to continue after an isolated master failure. `requires_pass` is the separate edge for behavior that genuinely depends on the producer's full success.
_Avoid_: All dependencies require pass, Notes-only dependency, artifact exists by implication.

**Surface coordinate**:
A fully-qualified, parser-opaque token naming exactly one testable rendering surface, composed as `<Platform>-<Object>[-<SubObject>[-Variant]]` — PascalCase segments, `-`-joined, open-ended depth, no `/` and no spaces. Delivery platform (Library, BIWeb, Workstation, iOS, Android… — segments are hyphenless, so the product's "BI-Web" becomes the `BIWeb` segment because `-` is the token delimiter), object/sub-object (Report, Dashboard-GridViz…), and render variant (ModernGridViz vs ClassicGridViz, new vs old editor) all live in the token path; the orthogonal interaction context is the separate `mode` axis (`authoring | consumption`, a frozen binary — a token declares its legal subset, singletons allowed). The authoritative set of legal coordinates is enumerated per run in the spine's `platform_matrix` as `[{token, modes, def}]`, each entry carrying its legal `modes` subset and a one-line `def` gloss that keeps arbitrary depth legible. Replaces the pre-redesign "surface", which silently conflated delivery platform with object/container type and made the phase-6 validator reject correct-but-unexpressible coordinates.
_Avoid_: Surface (the pre-redesign name; ambiguous), fixed-depth `{platform, object, subobject}` fields (re-introduces empty-slot cross-products the enumerated menu exists to kill).

**Unsupported execution unit**:
A qa-browser-test v2 execution unit expanded from a matrix row whose Surface coordinate's platform (the token's first `-`-segment) is outside the browser-executable allowlist. Library and BIWeb route to browser lanes; Workstation, Developer, iOS, and Android are currently unsupported. Unsupported units remain visible and required for honest accounting but are never dispatched, delegated to a human, marked pass, or disguised as skipped/blocked. Any required unsupported unit makes the run `partial`; automating it requires a separate desktop/mobile execution adapter.
_Avoid_: Manual execution unit (v2), skipped scenario, fake-blocked browser scenario.

**Manual execution unit (v1 legacy)**:
The pre-v2 name for a non-browser matrix row listed in `test_progress.md`'s Manual Execution section and left for external manual testing. Retained only to describe version-1 artifacts and ADR 0012 history; version 2 replaces it with **Unsupported execution unit** so qa-browser-test never implies that human completion belongs to its AI execution result.
_Avoid_: Using this term for a v2 run.

**pass_with_parity**:
The qa-browser-test v2 success status meaning every required master-mode browser check passed exhaustively and every required secondary fixture-group canary passed, while conditional secondary checks remained unactivated. It is weaker than plain `pass` (all required browser modes exhaustive), stronger than `partial` (unsupported or explicitly filtered required coverage), and never hides fail/blocked results, review waivers, or conditional counts.
_Avoid_: Pass (unqualified), partial pass, sampled pass.

**Execution scope metadata**:
The scheduler-facing description of what a qa-browser-test scenario touches and whether it can mutate durable state. It is derived from structured run inputs when available; planner text can propose it only when structure is missing, and unresolved scope runs exclusively.
_Avoid_: Planner-owned scope, best-effort lane metadata.

**Dispatch gate**:
The qa-browser-test orchestrator rule that refuses to spawn a scenario executor (and, for do-not-create objects, an object creator) when the unit is charter-excluded, create-forbidden, or missing an Environment Pool slot. It writes a synthetic result with `out_of_scope` or result-status `unsupported`. It is not an [[Unsupported execution unit]], not frozen `--scenario` exclusion, and not `blocked`.
_Avoid_: Blocked with no result.json, title-regex skip, provisioning the missing slot.

**Proven-absence stamp**:
The qa-browser-test run-scoped record that a control was proven absent. Later matching pause-only units do not spawn; mixed units still spawn with that edge dropped. It is not the [[Dispatch gate]], not `knowledge_save`, and not a run-wide pause.
_Avoid_: Skip stamp, known_failure, circuit-break, [[Dispatch gate]].

**Capture failure**:
A qa-browser-test finding capture that did not store. It is instrumentation, not a scenario fail.
_Avoid_: Treating FINDING NOT STORED as a product fail, dropping the failed payload.

**Parallel-safety canary**:
A pre-execution proof that the target MicroStrategy build tolerates the specific same-dashboard concurrency shape the scheduler wants to use. Without a passing canary, qa-browser-test degrades same-dashboard mutating scenarios to serial execution while preserving read-only parallelism.
_Avoid_: Assume page-disjoint edits are safe, dashboard-level conflict forever.

**Execution track**:
A serialization group for qa-browser-test scenarios that must reuse ordering because they share state. The default is page-local when scope proves page-local, escalating to chapter or dashboard for cross-page/chapter operations, shared selector/target mutations, layout-container mutations, or persistence.
_Avoid_: Chapter as the universal track, lane (lane is a worker assignment, not the dependency group).

**Execution lane**:
A qa-browser-test worker slot with its own Playwright browser session. Tracks may be pinned to lanes to reuse state, but lanes are not themselves dependency groups.
_Avoid_: Shared run browser session, track.

**Silent-child stall**:
A qa-browser-test bound wait on a dispatched unit whose current-generation result file has not gained bytes. Expiry frees the [[Execution lane]] slot; silence is not a product failure.
_Avoid_: Envelope timeout, [[Dispatch envelope]] (the spawn wrapper), wave-journal lease, unused `--scenario-timeout`.

**Wave journal**:
The qa-browser-test ledger for parallel execution leases and in-flight scenario assignment. It owns assigned/dispatched/lease state; `task.json` owns only committed terminal scenario state after serial commit.
_Avoid_: Parallel writes to task.json, scenario meta as lease source.

**Run-level usage**:
The qa-browser-test token total at the run-root `run_usage.json`, aggregated from per-unit sidecars after each unit commit and at Stage 8. Nested strategy-test `cost_report.json` stage rows are timing-only in v1 and are not this total. Under [[Grok inherit]] the counts are estimated from prompt and response length, not a child session meter; USD is omitted when the dispatched model has no rate.
_Avoid_: cost_report.json (when meaning QBT token totals), nested strategy-test tokens, copying run_usage onto every stage row, treating Grok estimates as an Opus bill.

**Wave request**:
A scheduler dispatch request selected as part of a parallel wave and pinned to a recorded execution lane. Version 1 carries one scenario. Version 2 normally carries one master execution unit, but may batch compatible secondary parity units that share Surface coordinate/mode, reusable fixture, dependency readiness, and scratch-safety scope; the subagent still reports each manifest-owned check/unit independently. A wave batches lane decisions, while a request defines one safely executable context.
_Avoid_: Merged unit identity, mixed scratch scopes, one request means one wave.

**Lane bootstrap**:
The per-lane browser initialization that establishes authenticated state independently for that execution lane. Lanes do not share a writable browser profile; any future storage-state reuse must be copied into lanes rather than shared.
_Avoid_: Shared persistent profile, run-level browser session.

**Executor preamble**:
The run-invariant slice of a qa-browser-test Stage 6 executor `task`. It is concatenated into every unit; it is not a cached prefix, a system message, or a file pointer.
_Avoid_: Preamble (that is [[Common Setup block]]), cache_read prefix, system prompt.

**Per-unit stub**:
The unit-varying slice of that same concatenated `task` (scenario body, lane session name, paths, gated GAP-2607 / C2 / C1, and a [[Proven-absence stamp]] citation when matching Pause-family checks were dropped). Leftovers are not a field of this stub.
_Avoid_: Second dispatch, cached suffix.

**Reclaimable scenario**:
A dispatched qa-browser-test scenario whose expired lease can be retried after a proven lane reset because it has not persisted durable product state. Persisting scenarios are not reclaimable after an unknown outcome; they fail visibly and require manual review or a fresh fixture.
_Avoid_: Blind retry, all leases are reclaimable.

**Persisting scenario**:
A qa-browser-test scenario that intentionally saves or otherwise changes durable product state. Persisting scenarios run in a final serial pass by default, except when an explicit later scenario depends on that persisted state.
_Avoid_: Exclusive wave only, ordinary mutating scenario.

**Probe precondition**:
The concrete product state that must exist before an adversarial qa-browser-test probe can produce a meaningful verdict. Known product gaps may suppress redundant affordance discovery, but they do not stop unrelated probes whose preconditions are satisfied.
_Avoid_: Probe everything, known gap means stop.

**Correlated error-channel defect**:
A non-allowlisted console or network failure observed inside the significant-operation window of a qa-browser-test scenario and tied to the operation under test. Severe correlated signals fail the scenario and also produce a product-defect record; weak or unattributed signals remain report-only candidates.
_Avoid_: Console noise, report-only error signal (when operation-correlated and severe).

**Lifetime allowlist**:
The qa-browser-test baseline rule list that drops Library-lifetime [[Correlated error-channel defect]] rows from the [[Product defect]] feed. It is not env-keyed, not a fingerprint catalog, and not a strategy-test topic.
_Avoid_: env-keyed C3 catalog, fingerprint allowlist, strategy-test allowlist.

**Product defect**:
A suspected product bug discovered during qa-browser-test execution and preserved as report evidence in the current design. It is distinct from a GitHub issue for qa-skills automation work or improvement suggestions; ticket creation is a separate future workflow.
_Avoid_: GitHub issue (when referring to product bugs), automation suggestion.

**Product-defect report-only boundary**:
The current qa-browser-test boundary that records product defects with evidence but does not create Jira or GitHub tickets. Filing is deferred to a separate explicit workflow after evidence review.
_Avoid_: Auto-file, hidden ticket creation, filing gate.

**Product-defect evidence redaction**:
The qa-browser-test rule that preserves internal reproduction context such as hosts, paths, status codes, and console/network signals while removing secret-bearing values. Credentials, cookies, session tokens, authorization headers, and passwords are never valid evidence payloads.
_Avoid_: No redaction, host-only redaction.

**Regression-eval fixture**:
A deterministic offline fixture used to measure qa-browser-test oracle behavior against expected defect fingerprints and negative controls. Live MicroStrategy browser runs can validate confidence, but they are not the default commit gate.
_Avoid_: Live-only benchmark, coverage claim.

**Golden oracle**:
The `benchmarks/qa-plan-v2` scoring path that measures a generated plan against a human golden reference (xmind or human QA plan). The fixture is the **raw xmind** — no per-fixture hand annotation, so new goldens ingest with zero prep. Metrics: **spine-dimension recall** and **duplicate rate** are LLM-judged (temperature 0, pinned versioned rubric under `perPhase/graderPrompts/`, structured per-leaf `covered|missed` verdicts with quoted evidence, overlapRatio-prefiltered pairs for duplicates); **plan size** is counted. Every score record carries the judge model id + rubric version; scores are comparable only within the same pair. As of ADR 0023 the run's judge-trust gate is the three-trial calibration contract (see [[Calibration replay]]): judge-credited recall is trusted only when all three trials pass 0.90 under one valid common contract AND the live `recall-main` judge's resolved execution identity matches the calibrated one. Deterministic recall is trusted by construction and is accepted independent of that gate.
_Avoid_: Golden file (undersells the judged pipeline), ground truth (the xmind is one senior QA's view, not exhaustive truth).

**Judge calibration set**:
A one-time hand-labeled sample (~15–20 BCIN-8337 xmind leaves marked covered/missed, plus one [[Injected negative control]]) that every benchmark scoring run replays against the judge before its scores are trusted; agreement below threshold (0.9) flags the run's scores untrusted. Exists so the raw-xmind/LLM-judged golden oracle stays drift-detectable without per-fixture annotation — calibrate the judge once, not every golden. As of rubric v3 the replay is a dedicated [[Calibration replay]] invocation over a pinned [[Plan-snapshot pinning|plan-snapshot]], NOT a reuse of the main-recall verdicts, so the gate measures judge quality and never plan drift. Labels are human ground truth and are never relabeled on regeneration (the one operator-approved `multi-form` covered→missed amendment is the sole exception, carrying a documented reconciliation clause).
_Avoid_: Golden labels (they label the judge, not the plan), eval set (overloaded with the benchmark cases themselves), calibration re-uses main-recall verdicts (the pre-v3 behavior this design removes).

### Golden-oracle calibration (rubric v3)

**Rubric v3**:
The versioned `perPhase/graderPrompts/goldenOracle.md` judge rubric whose crediting rules were bumped from v2 to match the human labeling basis. The version single-source-of-truth stays the rubric's `"rubric_version": "v3"` JSON literal (read by `extractRubricVersion`, regex `/"rubric_version":\s*"([^"]+)"/` — NOT the heading), and the calibration fixtures' `rubric_version` must equal it. v3 carries exactly three named rule changes: the [[Mandatory-verdict rule]], the [[Binding-constraint ancestor-path rule]], and the [[Declaration-credit rule]].
_Avoid_: New rubric (say v3 — the version string is load-bearing), heading-version (the literal, not the `— v3` heading, is what the extractor reads).

**Mandatory-verdict rule** (rubric v3 rule 1):
The rule that the judge emits exactly one verdict for EVERY `GOLDEN_LEAVES` entry; an entry that looks unrelated to the feature, or for which no evidence is found, is `missed` — never skip, never drop, never merge entries. Fixes the unscored [[Injected negative control]]: a compliant judge scores every row, so an omitted leaf can only be judge disobedience, not harness absence.
_Avoid_: Skip-if-unrelated, optional verdict.

**Binding-constraint ancestor-path rule** (rubric v3 rule 2):
The rule that xmind ancestor segments are organizational filing by default; an ancestor is a **binding constraint** (each cell needs evidence on its own branch) only when the golden repeats the same sub-branch **by name, at any depth**, under two or more sibling ancestors — name-based and depth-agnostic, because the BCIN-8337 golden repeats at misaligned depths. Otherwise the judge credits equivalent behavior wherever the plan exercises it, including a sibling axis/path, quoting the evidence and setting [[path_variant]] on that verdict. Path-qualified identity is retained for *distinctness* (leaves never collide); only *matching* loosens.
_Avoid_: Full-path identity (the v2 behavior — it made the whole ancestor chain both identity AND matching constraint), cross-path credit always (only when the ancestor is not a binding constraint).

**path_variant**:
An optional boolean field (`"path_variant": true`) on a `per_leaf` verdict in the judge's Output JSON, set when the [[Binding-constraint ancestor-path rule]] credits a golden leaf from evidence on a **sibling axis/path** rather than its own branch. It marks that the credit is cross-path-equivalent, not same-branch; the leaf's path-qualified identity is unchanged.
_Avoid_: Cross-path flag (name it `path_variant` — it is a literal schema key), path override.

**Declaration-credit rule** (rubric v3 rule 3):
The rule that a scenario's declaration lines are covering evidence. The rubric embeds **both** declaration grammars verbatim — `- Applies to: <token>/<mode>; …` and `- Iterates: <dimension-id> = <value>; <value>; …` — and credits a golden leaf `covered` when its terminal value (and any binding ancestors) is a declared member of a scenario's declaration line **and** that scenario's steps instruct executing the declared members. A declaration line on a scenario whose steps never iterate is NOT evidence — the judge says so and marks `missed`. The `Iterates:` grammar is embedded as judge-facing prose only; rule 3 does not depend on item 003's `Iterates:` parser/validator landing first.
_Avoid_: Declaration-is-coverage (the refusal half — a non-iterating declaration is `missed` — is load-bearing), Applies-to-only credit.

**Plan-snapshot pinning**:
The architecture that freezes calibration replay against the exact plan the human labels were made against, committed as a `goldens/<KEY>.plan-snapshot.md` fixture — for BCIN-8337 the **pre-fix 76-scenario baseline** (byte-identical to `output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/qa_plan_final.md`, 60667 B), which every label's `basis` line number cites. The calibration set carries `"plan_snapshot": "<KEY>.plan-snapshot.md"`. Because the judge replays against this frozen snapshot, regenerating the current plan can no longer change the calibration outcome. See ADR 0017.
_Avoid_: Pin to the current plan (that is the drift bug this removes), golden snapshot (overloaded with the xmind golden).

**Calibration replay**:
The **separate, small judge invocation** — distinct from the main [[Golden oracle]] recall manifest — that judges the pinned [[Plan-snapshot pinning|plan-snapshot(s)]] against ALL labeled rows (including the [[Injected negative control]]) to compute the trust gate. It is one manifest with a `requests[]` array, one request per pinned snapshot: (a) the BCIN-8337 baseline snapshot × all labeled leaves, (b) the [[Rule-3 certification fixture]] mini-snapshot × its ~5 leaves; each request writes its own result file and neither carries the current plan or the 96 real golden leaves. `untrusted` is derived from agreement (`judgeAgreement`, threshold 0.9) over the **union** of returned verdicts vs the union of labels, computed independently of the main-recall verdicts. Absence of a replay result is "pending" (`calibration` and `untrusted` stay `null`), unchanged. As of ADR 0023 (`bundle_version: 3`) the replay runs **three identical trials** — six requests with stable ids `trial-1-feature` … `trial-3-rule3` — and each dispatcher writes a receipt sidecar row `{provider_route, resolved_model_id, inference_settings}`. `calibration.agreement` is the **minimum** of the three trial agreements; `calibration.replay_trusted` requires all three `>= 0.90` under one valid common contract; and `calibration.trusted = replay_trusted && recall_execution_matches`, where the live `recall-main` receipt's canonical execution identity must equal the calibrated one. A missing/invalid/mismatched receipt keeps raw numbers readable but untrusted.
_Avoid_: Calibration reuse (the pre-v3 path that looked up main-recall verdicts by leaf), replay over the current plan (it targets the pinned snapshot only), single-replay trust (the pre-ADR-0023 point estimate).

**Injected negative control**:
A fictional path-qualified calibration leaf (`Marketing Analytics > Dashboard Widgets > unrelated marketing dashboard`, labeled `missed`) whose job is to catch a judge that hallucinates coverage of a leaf that does not exist in the golden. It was previously never shown to the judge — the recall manifest carries only the 96 real leaves, so it registered as disagreement-by-absence — and is now **injected** into the [[Calibration replay]] against the pinned snapshot only, never into the recall manifest. Distinct from the qa-browser-test [[Regression-eval fixture]]'s negative controls.
_Avoid_: Fake leaf (undersells its gate role), recall-manifest control (it belongs only to the replay).

**Rule-3 certification fixture**:
A second, feature-agnostic mini plan-snapshot fixture pair (`goldens/rubric-rule3.plan-snapshot.md` + `goldens/rubric-rule3.calibration.json`, `rubric_version: "v3"`) carrying **both** declaration line shapes plus iterating steps and ~5 one-time labels covering: credit via declared member + iteration step (`covered`); declaration without iteration steps (`missed`); undeclared value (`missed`); a negative-control analog (`missed`). It certifies the [[Declaration-credit rule]] independent of any feature — the pinned BCIN-8337 baseline predates the declaration grammar and cannot exercise rule 3 — so it is loaded as a **rubric-level constant**, not by `featureId`, and its leaf strings are globally distinct from the BCIN-8337 set so the `judgeAgreement` `Map` never collides.
_Avoid_: BCIN-8337 rule-3 labels (embedding under the feature set violates the GENERIC constraint), rule-3 test case (it is a committed judge-facing fixture, not a unit test).

**Deterministic oracle credit**:
The pre-judge crediting lane (ADR 0022, item 004) that awards a golden terminal leaf `covered` in pure, tested code — never by the LLM judge — so mechanical matches are trusted **by construction**. Two pre-passes: the [[Declaration-expansion credit]] and the [[Header-evidence credit]]. A credited leaf carries `credited_by` (`"declaration-expansion"` / `"header-ux-evidence"` / `"header-design-doc-evidence"`) and verbatim-line `evidence`; the judge then scores only the residual (`goldenLeaves \ credited`). Distinct from the judge's [[Declaration-credit rule]] (rubric v3 rule 3), which reasons over prose — the deterministic lane replaces that reasoning for exact-normalized matches and hands the rule-2/rule-3 residual to the judge.
_Avoid_: pre-pass (unqualified — name which of the two), rule-3 credit (that is the judge's fragile path this replaces).

**Declaration-expansion credit**:
The deterministic pre-pass that credits a golden leaf `L` from a plan `- Iterates: <dimension-id> = <value>; …` line iff all three hold under D4 exact-normalization (`lowercase`, collapse `[\s-]+`→space, `trim`): (1) some declared value ≡ `L`'s terminal value; (2) the declaration's `base` (dimension-id minus a recognized `-rows`/`-columns` axis suffix) ≡ `L`'s immediate-parent segment; (3) for a leaf whose parent segment is in the [[Binding-branch precompute|binding-branch set]], the declaration's axis token must appear as a normalized token in some ancestor. Near-misses (wrong dimension, wrong axis, non-axis id on a matrix dimension) are refused and fall to the judge. `credited_by: "declaration-expansion"`.
_Avoid_: fuzzy match (exact normalized only), Iterates expansion (that is the executor-side per-value browser expansion, a different, out-of-scope concept).

**Header-evidence credit**:
The deterministic pre-pass (D6) that credits the golden's two non-behavioral URL leaves — `UX design > <figma url>` and `SE design > <design-doc url>` — from the plan header's `UX / Figma` and `Design Document` table rows. The match is **URL host equality** (both `www.figma.com` / both the atlassian wiki host), not full-URL equality, because the figma `node-id`/`t` tokens differ between plan and golden. Absent row, non-URL value, or host mismatch → the leaf stays in the residual for the judge; the golden is only read, never edited. `credited_by: "header-ux-evidence"` / `"header-design-doc-evidence"`.
_Avoid_: full-URL match (hosts only), design-doc scraping (it reads the header table, nothing remote).

**Binding-branch precompute**:
The pure function `computeRepeatedBranches(goldenLeaves)` that mechanizes the judge's [[Binding-constraint ancestor-path rule]] (rubric v3 rule 2) as **data**: it keys every path segment (terminal values included) by its normalized name and marks a name **binding** iff it appears under ≥2 distinct normalized parent segments. On the real BCIN-8337 golden this yields exactly `{metric data type, multi-form}`. The set is injected into the recall manifest via the rubric's one additive `## Inputs` line, `REPEATED_BRANCHES: {{repeated_branches}}` (`fillRubric` default `[]`), so the judge is handed rule 2's answer instead of inferring it. Because the credit gate reads a leaf's parent-segment membership only, a spuriously-binding name can only push a leaf to the judge, never mint a false credit.
_Avoid_: rule 2 (that is the judge-facing prose rule; this is its precomputed data input), sibling-repeated set (acceptable informally, but "binding-branch set" is canonical).

**Split recall** (`bundle_version: 2`):
The golden-oracle score bundle's post-item-004 `recall` shape: an object `{ total_golden_leaves, deterministic_covered, judge_covered, residual_count, deterministic, judge, combined }` where `deterministic` is trusted by construction, `judge`/`combined` carry the `untrusted` flag from the unchanged [[Calibration replay]], and `combined = (deterministic_covered + judge_covered) / total`. `deterministicCredits[]` is the audit trail. `bundle_version: 2` is the comparability key: recall numbers are comparable only within the same `(bundle_version, rubric_version, judge_model_id)` triple, so the 2026-07-12 scalar-`recall` bundle (implicitly v1) is never silently diffed against a v2 split bundle. See ADR 0022. As of ADR 0023, new runs emit **`bundle_version: 3`**, which keeps this exact split-recall shape over the full **96-leaf raw denominator** and adds the three-trial `calibration` contract (`replay_trusted`, `trusted`, `recall_execution_matches`, `contract_sha256`, `contract_valid`, `contract_errors[]`, `trials[]`, `recall_execution_sha256`); v3 is **calibration semantics only, not a scoped-recall version**. The comparability key extends to `(bundle_version, rubric_version, judge_model_id, calibration.policy_version, calibration.contract_sha256, calibration.recall_execution_sha256)`. `bundle_version: 2` (and implicit v1) bundles remain **historical inputs only** — a v3 reader never reinterprets them as carrying three-trial/execution-identity trust.
_Avoid_: recall (unqualified — say scalar recall for the v1 number, split recall for v2/v3), rubric v4 (the crediting rules are byte-identical; the version signal lives on the bundle, not the rubric), v3 = scoped recall (v3 is calibration trust only; the denominator is always 96).

**Write-boundary**:
Only `qa-plan-gap-miner` writes to `knowledge/cross_functional/`. QPO Phase 7 never does. Enforced at the API boundary: `strategy-knowledge compile --target <domain|operational>` rejects `cross_functional`.

**reinforce_additive vs reinforce_mutating**:
Two gap-miner verdicts that disambiguate the spec's single `reinforce` path. Additive appends only to `source_evidence`, stays `published`, bumps `version`. Mutating (any other frontmatter change) emits a NEW article with `supersedes: [<old_id>]` in `status: draft`; the old article stays `published` until the new one is promoted, at which point the old flips to `deprecated`. During the Stage A/default-on rollout, auditor retrieval includes both `draft` and `published` articles and excludes `deprecated`; promotion still marks human confidence, while deprecation remains the cutover mechanism that removes superseded articles from the reservoir.

**Forbidden-tokens guard**:
A small CI test per skill (`scripts/test/noFeatureCoupling.test.mjs`) that greps `scripts/lib/**/*.{mjs,sh}` against a curated `forbidden-tokens.txt` list. Mechanically enforces the §9 invariant that skill code is pure plumbing. Out of scope: tests, fixtures, benchmarks, agent prompt files, references.

**Stage B byproduct fixtures**:
Eval fixtures for both gap-miner and the auditor are derived from Stage B human-review outcomes (promote / edit / delete), not from independent cold labeling. Each review decision contributes a one-line reason; the resulting tuple (plan, defect report, reviewed-and-promoted articles + reasons) is snapshotted as the fixture. Schema migrations bring fixture migrations along under the same workflow.

**`_`-prefix exclusion**:
A project-specific filter convention applied to `.md` files inside `knowledge/{domain,operational,cross_functional}/` (and `knowledge/cross_functional/` again when scanned by gap-miner): any file whose name begins with `_` is intentionally excluded from the catalog and from pattern-id scans. Implemented in two places — `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs:30` (`.filter(f => f.endsWith('.md') && !f.startsWith('_'))`) and `skills/qa-plan-gap-miner/scripts/lib/loadExistingPatterns.mjs:13` (same filter). Such files are templates or scaffolding (`_template.md`, `_template_cross_cut_ac.md`, `_index.md`), not articles. The exclusion is **silent** — no warning is emitted when a file is filtered, because the templates in `cross_functional/` are intentionally excluded by this rule and a per-build warning per template would pollute the `warnings` array. To add an article, do NOT use a leading underscore; a leading `_` causes the file to vanish from search results without any operator-visible signal at runtime. The convention is project-specific (does not exist in standard `find`/`readdir` semantics) and collides with the Unix expectation that `_*` is a private-name or glob marker rather than a per-tool catalog-exclusion rule. The invariant is pinned at test time by `skills/strategy-knowledge/scripts/test/catalogBuilder.invariant.test.mjs` (no `_*.md` in `domain/` or `operational/`) — `cross_functional/` is exempt from that test because it is the one subdir where the filter is operating as designed.
_Avoid_: Hidden-file convention (collides with dot-file Unix semantics), private files (overloaded), draft files (overloaded with `status: draft`).

### Object inventory

**Object inventory**:
A per-environment, committed catalog of **reusable** testable MicroStrategy objects (reports, dashboards, documents, prompts, personal views, users, …) at repo-root `environments/<env-id>/inventory/`, owned by the `strategy-object-inventory` skill. Since 2026-07-20 it is a **v2 shard directory** of exactly six files — `metadata.json` plus `report.json`, `dashboard.json`, `document.json`, `user.json`, `others.json` — whose `{ position, object }` entries reassemble into the one aggregate order; every production read/write goes through that skill's locked repository, never the files directly. It exists so browser QA reuses existing objects instead of re-creating a fresh fixture for every feature. Consumers only **query** it (`qa-plan-orchestrator` Phase 7 seed block, `qa-browser-test` Stage 2/3 advisory, `strategy-test` Topic-Map); the skill is the sole writer. An object is `source: "scanned"` (found by a browser walk) or `source: "created"` (synced back from a `qa-browser-test` run). It only adds/updates — never auto-deletes. See ADR 0009 (including its 2026-07-20 v2 amendment).
_Avoid_: "object cache" (implies eviction/TTL — it doesn't auto-expire), "object registry" (overloaded with the machine-local secret `profiles.json` registry).

**env-id**:
The first DNS host label of an environment URL (e.g. `tec-l-1183620` from `https://tec-l-1183620.labs.microstrategy.com/...`), derived by the shared `lib/env-id.mjs` `envIdFromUrl()`. It keys the inventory store (`environments/<env-id>/inventory/`) so every consumer that knows the env's library/web URL resolves the same store. Overridable with `--env-id`.

**Inventory merge key**:
The case-insensitive `(folder_path, name)` pair (joined by a U+0000 separator so it stays injective when paths/names contain spaces) used to dedupe inventory rows. A re-scan updates a matching row in place and refreshes `last_seen_at`; a `source: "created"` row is **never** clobbered by a scan. `feature_tags` (e.g. `["BCED-4819"]`) derive from the leaf folder name at every write path and drive feature-keyed reuse lookups.

### qa-browser-test re-verification

**Re-verification report**:
The `reverification_report.md` artifact a `qa-browser-test` run produces alongside `final_report.md`, covering every failed and blocked scenario. Where `final_report.md` is the aggregated 5-minute read, the re-verification report is the per-issue, re-checkable surface: a header, a defect-cluster index, and one re-verification dossier per scenario. Built from on-disk run artifacts only.
_Avoid_: Repro report (filename-ish), defect report (overloaded with the dormant product-defect store), failure summary.

**Re-verification dossier**:
The self-contained per-scenario unit inside a re-verification report. Carries Setup/Preconditions, a Reproduce step list, Expected, an Expected-vs-Actual table for the failing/blocked steps, a Conclusion with a re-verify instruction, and ordered screenshot evidence. One dossier per failed/blocked scenario, cross-referencing its defect cluster.
_Avoid_: Failure entry, defect card, repro block.

**Defect cluster**:
A set of failed/blocked scenarios that share one root cause (e.g. BCIN-8099 scenario-67/70/74 all being the same Data Explorer incremental-fetch defect). Clusters are **reused from** the `final_report.md` `### Root cause:` groupings so the two reports agree, not re-derived; the cluster index lets a human re-verify once per cluster instead of once per scenario. Each cluster carries an agent-judged **Type** (product defect / product divergence / environment-or-fixture block).
_Avoid_: Root cause (the final-report term — a cluster is the scenario *set*, not the cause text), defect group, bucket.

**Join sidecar**:
The `reverification_data.json` file the deterministic builder writes before the agent runs. It is the tested join of `test_progress.md` step text + `result.json` `errors[]`/`observations[]` + resolved objects + screenshot paths, with all text passed through `redactEvidenceObject`. The agent reads the sidecar (not the raw artifacts) and writes prose, so the error-prone join lives in tested code rather than agent improvisation.
_Avoid_: Defect record (reserved for the dormant `productDefect.mjs` schema), intermediate JSON, scratch file.

### fix-tracker

**Tracked fix**:
The atomic unit the `fix-tracker` skill follows — one **root PR** and the single version-propagation chain it starts. Keyed by `owner/repo#number` (e.g. `mstr-modules/react-object-browser#457`), **not** by the Jira issue. Per-fix state lives at `output/fix-tracker/state/<owner>__<repo>__<number>.json`.
_Avoid_: "tracked issue", "tracked ticket" (a Jira issue is a grouping label, not the unit).

**Root PR**:
The pull request in an upstream module repo that carries the actual code fix and bumps its own package `version`, starting a chain. Discovered from a Jira issue's comments or supplied directly by URL. One Jira issue may yield several root PRs (a fix spanning independent modules) — each is its own tracked fix.
_Avoid_: "the fix PR" (ambiguous with downstream bump PRs), "source PR".

**Grouping label**:
A Jira issue key as it appears on the board — it groups one or more tracked fixes visually but is never itself a tracked unit. `fix-tracker add <KEY>` enqueues every root PR found in the issue's comments; a fix added by PR URL has no grouping label.
_Avoid_: "parent issue", "tracked issue".

**Hop**:
One repo-to-repo edge in a chain: the upstream module's published package version and the downstream change that bumps that dependency to consume it. A hop's downstream change is either a **human PR** (e.g. an SE manually bumping `@mstr/react-object-browser` in `react-report-editor#1584`) or an **automated commit** (e.g. `svc-corp-jenkins` auto-bumping `@mstr/react-report-editor` in web-dossier — no PR). Resolved by exact **version-string match** in the downstream's `package.json` at a repo-specific manifest path (e.g. `production/src/react/package.json`), never by semantic guess. The upstream's published version is read from its own `package.json` `version` field at the hop's merge commit; versions are opaque strings — object-browser is semver (`3.16.73`), report-editor calendar (`1.2607.22`) — the tracker never parses or compares them, only equality-matches.
_Avoid_: "link", "step" (overloaded with pipeline stages), "dependency edge".

**Human-gated hop vs automated hop**:
A hop whose downstream bump requires a person (the SE creating/merging a bump PR) versus one performed by CI automation. In the canonical chain the root PR and the `react-report-editor` bump are **human-gated** (the only places a fix can wait on a person); the web-dossier bump and everything after (terminal builds) are **automated**. The distinction drives the **Stalled** signal: a fix parked at a human-gated hop past threshold is a person-nudge; a fix parked at an automated hop is a CI/build problem.
_Avoid_: "manual step" (a hop is a state, not an action), conflating the two stall causes.

**Version trail**:
The ordered list of intermediate upstream package versions a tracked fix has reached, one per resolved hop (e.g. `react-object-browser@3.16.73 → react-report-editor@1.2607.22`). It is the "intermediate version" half of the tracked fix's output; the terminal WAR + image versions are separate.
_Avoid_: "version chain" (chain is the topology), "version history".

**Terminal target**:
A route-declared shippable build or image. A tracked fix is **Built** only when every required target has a successful containing match. Source builds use checkout ancestry; container images use their checkout's `artifacts_info.json` embedded-artifact record, so an image tag is never treated as its WAR version. The tracker retains every visible match and unions matches observed by prior sweeps.
_Avoid_: "the Jenkins build" (there are two jobs), "artifact" (war/image are not Jenkins-archived artifacts — they go to Nexus / a registry).

**Build correlation**:
The route's evidence rule for deciding containment. For direct/package routes it is Git ancestry; for images it is the configured embedded artifact. MojoJS crosses artifacts through the web-dossier manifest → BIWeb manifest → MojoJS version/commit chain (JFrog), then requires the terminal web-dossier WAR and x86 image.
_Avoid_: "latest build", "the build after the merge" (timestamp order is unreliable — builds batch).

### Dimension iteration (`Iterates:` grammar)

**`Iterates:` declaration**:
A scenario declaration leaf line — `- Iterates: <dimension-id> = <value>; <value>; …` — that names the [[Coverage spine]] content-dimension values the scenario's steps genuinely iterate. Sibling to the [[Scenario matrix]] `Applies to:` line, placed with (after) it before the atomic action chain: one dimension per line, repeatable per scenario, semicolon-separated values, `<dimension-id>` and every `<value>` selected VERBATIM from this run's `coverage_spine.json` `dimensions[]` (`{id, values[]}`) — the drafter SELECTS from the per-run menu, never invents (off-menu is a hard fail, exactly as an off-menu surface/mode tuple is). Where `Applies to:` carries surface×mode (platform legs), `Iterates:` carries content dimensions — the two grammars together make every spine row declarable. `parseQaPlan.mjs` recognizes it leniently (ADR 0012, alongside `APPLIES_TO_RE`) and emits `iterates: [{dimension, values[]}]` on the scenario object (empty `[]` when none, additive to `matrix`); a malformed line (no `=`, empty dimension, zero non-empty values) degrades to a plain step, never a parse error. The grammar string is byte-identical across five sites — rubric v3 rule 3 (`goldenOracle.md`, already merged; see [[Declaration-credit rule]]), the phase-4a mandate, the phase-4a/6 reference contracts, the phase-4b preservation clause, and the phase-6 validator help text — because a drift between what the drafter/parser produces and what the judge credits silently breaks the recall-credit loop. See ADR 0018.
_Avoid_: iterate loop, for-each line, sampling declaration (bare sampling is the banned anti-pattern this replaces).

**Dimension iteration mandate** (enumerate | iterate | disposition):
The phase-4a drafting contract (`phaseDescriptions/phase4a.mjs` `## Dimension iteration` block + `references/phase4a-contract.md`) that forces the draft to resolve every [[Coverage spine]] dimension into exactly one of: **enumerate** (per-value scenarios, when behavior materially differs per value), **iterate** (one scenario carrying an [[`Iterates:` declaration]] whose steps instruct executing each declared value — a "for each declared value" step), or **disposition** (a justified `unconfirmed` / `out-of-scope` / `deferred: below-budget` ledger row). Bare representative sampling — steps exercising one value while the mapping table claims the whole row — is a contract violation, and the roll-up ban extends: prose like "repeat for all data types" WITHOUT an `Iterates:` line is banned (an `Iterates:` line IS the iteration mechanism), parallel to the `Applies to:` prose-roll-up ban.
_Avoid_: representative sample, coverage-by-example, invisible sampling.

**Per-value coverage proof**:
The tightened phase-6 `validateSpineCoverage` predicate (ADR 0018) for a dimension-value row `${d.id}:${v}`: covered iff (a) a justified disposition, OR (b) its id named verbatim in the Applies-to blob (unchanged platform-row shortcut), OR (c) the Scenario Mapping Table resolves it to a title matching a **live scenario exactly** (`scenario.title === mapping[id]`) AND that scenario **proves the value** — *enumerated* (`v` is a verbatim substring of the scenario title or any step action/expected text, the anti-fuzzy substring rule of ADR 0012) or *iterated* (an `iterates` entry with `dimension === d.id` whose `values` include `v` exactly). Replaces the pre-item-003 "`mapping[id]` merely present ⇒ covered" check (`spineCoverageValidator.mjs:58`) that let a bare mapping entry — no live scenario, no per-value execution — pass silently (the invisible-sampling hole; live recall 8/96). Interaction rows (`spine.interactions[].id`, no per-value semantics) keep the "`mapping[id]` present ⇒ covered" rule; the per-value proof applies only to dimension-value rows. Off-menu enforcement is `validateVocabulary`'s job (symmetric with off-menu surface/mode), fed `spine.dimensions` as a third argument at the `runPhase.mjs:1524` call site.
_Avoid_: mapping presence, row-is-mapped (the loose pre-item check this tightens).

**Enumerate-vs-iterate guard**:
The single phase-5a reviewer rubric check line (`references/review-rubric-phase5a.md`) that challenges any [[`Iterates:` declaration]] on a dimension whose spine `rationale` / design evidence shows **per-value behavioral differences**, demanding enumeration or a written justification. It is **human-judgment guidance** — the reviewer is the layer that reads the evidence — NOT a mechanical validator gate. Rationale: iterate is always cheaper and the oracle credits declared members, so a lazily-collapsed dimension with genuine per-value differences is invisible to the recall metric while looking covered; only a human reading the design evidence can catch it. Backstops the drafter's enumerate/iterate choice at the existing 5a gate.
_Avoid_: iteration validator, mechanical collapse check (it is a reviewer prompt line, not a gate).

**Spine `;`-in-value lint**:
The `validateSpineShape` (`runPhase2_5.mjs:97`) check that pushes an error for any `coverage_spine.json` `dimensions[].values[]` entry containing a `;` — unrepresentable in the semicolon-separated [[`Iterates:` declaration]] grammar. Because a non-empty `errors[]` throws `PHASE_2_5_INVALID_SPINE` **before** phase 3/4 consume the spine, a `;`-bearing value fails the run visibly at phase 2.5, not silently downstream. Reuses the already-exported structural gate, so `refine.mjs`'s re-resolution leg (`:512`) inherits it. The error names the dimension id and the offending value. As of item 001 it is the **hard backstop** below the upstream [[Spine value sanitizer]]: sanitized resolver output should no longer trip it, but hand-edited or off-pipeline spines still do. Unchanged by item 001 — ADR 0018 stays byte-intact.
_Avoid_: value sanitizer (the lint rejects, never rewrites — the sanitizer is the separate upstream layer), downstream escaping.

**Spine value sanitizer** (`sanitizeSpineValue`):
The pure helper that strips `;` from a single emitted spine value (`/;\s*/g` → single space, then trim + collapse whitespace) applied as a mechanical pass over the resolver's `dimensions[].values` **before** the [[Spine `;`-in-value lint]] runs — the upstream belt to the lint's suspenders, closing the filed `REFINE_SPINE_STALE` follow-up. Space-replacement (not split, not `|`) is correct because it runs AFTER the capability-matrix article's `|`-split, so each value is already an atomic enumeration token and a stray `;` is intra-token noise. It rewrites; it does not reject. Distinct from the lint, which rejects and never rewrites.
_Avoid_: the `;`-in-value lint (that one rejects), splitting on `;` (values are already atomic at sanitize time).

### Spine completeness contract (item 002)

**Spine completeness contract**:
The v2 regime `validateSpineShape` enforces on a freshly-authored [[Coverage spine]]: every interrogation-taxonomy axis is accounted for ([[Taxonomy disposition]]), every contract source has an honest outcome ([[Source accounting]]), and a parity-port routing that consumed no capability evidence is caught ([[Parity evidence gate]]). Turns a silently-skipped contract source or an unaccounted taxonomy axis into a validation error instead of an invisible recall gap (the BCIN-8337 failure — the sibling miner never ran, no source recorded it, a thin spine passed shape-validation silently). Gated by [[Spine contract version]] `>= 2`, so pre-002 spines are grandfathered.
_Avoid_: Spine shape check (the v1 structural-only lint this supersets), spine coverage validation (overloaded with the phase-6 `validateSpineCoverage`).

**Taxonomy axis coverage**:
The MECHANICAL, orchestrator-computed decision that a fixed [[Interrogation taxonomy]] axis is exercised: ≥1 normalized value-overlap between that axis's product-specific values and the spine's value pool — the union of `dimensions[].values` AND the `-`-split segments of `platform_matrix[].token` (so the `platform-leg` axis is covered by the Library/BIWeb/Workstation platform segments of the surface tokens, never by a content dimension). Normalized comparison = lowercase, strip non-alphanumeric. Authoritative over any agent declaration: a resolver cannot HIDE an uncovered axis, only disposition it.
_Avoid_: Declared coverage (coverage is computed, never declared by the resolver), dimension-only overlap (platform legs live in `platform_matrix`, not `dimensions`).

**Taxonomy disposition**:
An AXIS-granularity accounting row in the spine's `taxonomy_dispositions[]` (≤6 rows, one per [[Interrogation taxonomy]] axis). Every axis is either [[Taxonomy axis coverage|mechanically covered]] OR carries a row whose `disposition ∈ {covered, not-applicable, deferred}` (`TAXONOMY_DISPOSITION_VALUES`), with a non-empty `reason` on the non-`covered` values — the resolver authors only those reasons (the one semantic bit; coverage itself is mechanical). Complementary to the row-granularity dispositions (`SPINE_DISPOSITION_KEYS` = `unconfirmed`/`out-of-scope`/`deferred`, at `dimension:value` / interaction granularity), never an alternative to them.
_Avoid_: Coverage declaration (the orchestrator computes coverage; the resolver only reasons about uncovered axes), taxonomy row (say axis disposition — it is per-axis, not per value-row).

**Source accounting**:
The spine's `source_accounting[]` block: exactly one entry per contract source (`CONTRACT_SOURCES` = `capability_matrix`, `sibling_plans`, `taxonomy_backstop`) — no missing, no duplicate — each `{source, outcome, evidence, reason?}` with `outcome ∈ {used, empty, unreachable, not-applicable}` (`SOURCE_ACCOUNTING_OUTCOMES`) and a non-empty repo-relative `evidence` pointer, MECHANICALLY derived by the orchestrator from data it already holds (the sibling `_fetch.json` manifest, the resolved [[Capability-matrix article]] + stanza-id overlap, the taxonomy reference). `validateSpineShape` REQUIRES the block, so a silently-skipped source (the exact BCIN-8337 sibling-miner failure) becomes a validation error rather than an invisible gap.
_Avoid_: Source ledger (overloaded with the coverage ledger), attempt log, agent-authored accounting (it is derived, never asked of the resolver).

**Required-consumption gate** (`CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED`; formerly the *Parity evidence gate* / `SPINE_PARITY_EVIDENCE_MISSING`):
The hard gate inside `finalizeSpineContract`'s pipeline: keyed on the DECIDED `capability_applicability === 'required'` (parity ports **and** enhancements alike, per ADR 0025 §3) — never on `feature_type === 'parity-port'`. `validateRequiredCapabilityConsumption` fires whenever the required decision's capability accounting is not `used`, and admits **no downgrade**: an `unconfirmed[]` admission row does not soften it, `empty`/`unreachable` cannot finalize, and there is no warning-only tier. Fresh authoring hard-fails; refine retains the prior spine's bytes. This is a genuinely different rule from the pre-ADR-0025 P-lane check it replaces, not a rename: the old gate *could* be satisfied by documenting the gap, this one cannot.

`SPINE_PARITY_EVIDENCE_MISSING` still exists in `spineCompletenessContract.mjs`, but only as a pure DIAGNOSTIC string emitted to stderr alongside the hard gate — it is never itself a verdict and never governs `ok`. Keeping two gates that could disagree about whether an `unconfirmed[]` admission suffices was the exact shape of ambiguity ADR 0025 §3 closes; the message survives purely so the failing reason stays human-visible in logs.
_Avoid_: Parity halt (neither gate `process.exit`s — the pre-dispatch [[Routing-unconfirmed halt]] / G4 does that, at exit 5, before this gate ever runs), treating an `unconfirmed[]` row as sufficient (it satisfied the old gate; it does not satisfy this one), keying on `feature_type` (superseded).

**Spine contract version**:
The self-describing `spine_contract_version` integer stamped onto `coverage_spine.json` (`SPINE_CONTRACT_VERSION = 2`) by phase 2.5's FRESH-authoring path only — keyed on the phase-2.5 finalize gate not yet crossed (`!wasFinalized`), so a first run and a `--resume` both stamp, but a re-entry into an ALREADY-FINALIZED plan (a `return_to_phase=phase2_5` regen) never newly stamps. `refine.mjs`'s spine re-resolution leg never stamps a pre-002 spine either, but it DOES carry an existing v2 stamp forward from the stale spine and re-derives `source_accounting` from current inputs (ship-review fix, item 002 round 1 P0-C) — without that, one `--refine` round would silently strip the stamp and permanently revert the plan to pre-002 enforcement. `validateSpineShape` hard-enforces the [[Spine completeness contract]] only at `>= 2`; a spine with no stamp is grandfathered with a loud `SPINE_CONTRACT_PRE_002` warning and its `ok` stays governed solely by the pre-existing v1 checks, so no pre-002 `--refine`/resume newly hard-fails (mirrors item 001's degrade-a-halt-to-a-warning-on-refine pattern). See ADR 0020.
_Avoid_: Schema version (overloaded with the xf-audit schema version), stamping on the resolver-dispatch branch (the dominant `--resume` flow reloads the written spine and skips that branch — the stamp keys on finalize-state, not on whether the resolver was dispatched this invocation).

### Pipeline inversion (item 003)

**Exhaustive draft**:
The flag-on (`FQPO_EXHAUSTIVE_DRAFT=1`) phase-4a output: one candidate scenario per coverage-ledger row per [[Coverage spine]] dimension value, per repeated axis id (G3) — value-only, NO value×surface cross-product — each candidate carrying its `Applies to:` line and one [[`Iterates:` declaration]] from the start. Coverage becomes a mechanical consequence of the spine rather than a function of drafter restraint: the [[Priority budget]] directive and the "state a behavior ONCE" / roll-up-ban / bare-sampling-ban mandates are REMOVED from the flag-on 4a builder and MOVE to [[Compress phase (4c)]]'s output contract. Authored by parallel per-ledger-section shards (D1) and assembled mechanically into `drafts/qa_plan_phase4a_r<round>.md` (the [[Coverage-preservation audit]] candidate set). Rendered by a SEPARATE builder, leaving `phase4a.mjs` byte-untouched so its snapshot test stays green; the flag-off path is byte-identical to pre-003. The `Iterates:`/`Applies to:` grammar renders from the SAME shared ADR-0018 constant — a new rendering site introducing no new literal, so the byte-pin test extends to it.
_Avoid_: Full enumeration (it is value-only per axis, never value×surface), budgeted draft (the budget no longer feeds it).

**Exhaustive-mode phase sequence** (4a → 4c → 4b):
The flag-on phase order — sharded [[Exhaustive draft|exhaustive 4a]] → [[Compress phase (4c)]] → 4b canonical grouping → 4.5 → 5a/5b → 6 ("c" = compress, not sequence position; D1). Compress precedes the single-agent 4b rewrite so 4b and every review phase stay at today's draft scale. Flag-off is the byte-identical legacy `4a → 4b → 4.5 → 5a → 5b → 6` with NO 4c. The [[Scenario matrix|Journey Synthesis Table]] is DEFERRED out of exhaustive 4a (its pre-compress titles are transient) and authored post-compress in 4b, so the flag-on 4b builder authors the JST from the compressed draft AND flag-on 4b post-validation adds `validateJourneySynthesisTablePresent`: the presence check MOVES from 4a to 4b, it is never dropped. `validateJourneySynthesisTablePreservation` alone returns `ok` when both sides lack a JST (`qaPlanValidators.mjs:2237`), so preservation can never substitute for presence.
_Avoid_: "c is the third phase" (compress runs second, before 4b), dropping the JST-present check (deferral relocates it — the exhaustive-mode correction to criterion 6).

**Compress phase (4c)**:
The new flag-on phase between [[Exhaustive draft|exhaustive 4a]] and 4b that mechanically groups same-behavior candidates (`groupDuplicateCandidates(findDuplicateCandidates(scenarios, COMPRESS_GROUP_THRESHOLD=0.8))` → connected components; single-member groups inert) and dispatches one [[qa-compress agent]] per group (one group per call, distinct non-empty per-group `output_file`, parallel, phase-1 attempt accounting). Merges apply mechanically via the pure `applyCompressGroups` (survivor block kept, its `Iterates:` line rewritten to the union of the group's values verbatim, merged blocks removed), one [[Coverage-preservation audit]] row (`merged-into`, target = survivor) per merged candidate into `context/coverage_preservation_audit_phase4c_r<round>.json`, re-proven by the EXISTING validators over the 4a→4c boundary (`validateDraftCoveragePreservation` with `allowTopLayerChange: false`, `validateSpineCoverage` [[Per-value coverage proof]], `validateAuditSidecar`, parse-lint, dup ≤ threshold). Nothing is ever dropped — only merged (audited) or moved out-of-scope (audited).
_Avoid_: Dedup phase (dedup-at-drafting is the inverted #316 machinery this replaces), a phase that drops scenarios (it merges under audit, never drops).

**Steps-identical merge licence** (G2):
The ONLY condition under which [[Compress phase (4c)]] may merge a candidate group into one scenario: steps + expected results identical modulo the iterated value (pure substitution). Divergent expected results stay separate scenarios. The [[qa-compress agent]] is the judge (emits `keep-separate` on divergence); the mechanical grouping is advisory hints only (higher `0.8` threshold than the 5a `0.6` gate because compress candidates differ only by the iterated value); [[Enumerate-vs-iterate guard|phase-5a's enumerate-vs-iterate challenge]] remains the human backstop (ADR 0018).
_Avoid_: Similarity merge (merge is licensed by identical steps, not by overlap score), threshold-as-authority (the agent decides; the threshold only groups).

**Compress disposition**:
The JSON group-disposition a [[qa-compress agent]] emits per candidate group: `{ group_id, disposition: "merge"|"keep-separate", survivor_title, merged_titles[], iterated_dimension, iterated_values[], new_applies_to?[], reason }`, schema-validated by the pure `validateCompressDispositionShape` before any apply. Distinct from a [[Refine]] disposition (`add|merge-into|supersede|no-change`) — refine's schema cannot express "edit the survivor's `Iterates:` line," so 4c uses this bespoke GROUP schema while REUSING refine's extracted block primitives ([[Scenario-block engine]]) and the existing audit-sidecar shape.
_Avoid_: Refine disposition (different schema), scenario-level disposition (it is per GROUP).

**Scenario-block engine** (`scenarioBlockEngine.mjs`):
The shared pure module the block-location + edit primitives MOVE to out of `refine.mjs` (`findScenarioBlock`, `scenarioBlockBounds`, `matchingScenarioLines`, `removeScenarioBlock`, `computeBaseIndent`, `PRIORITY_TAG_RE`/`stripPriorityTag`/`isScenarioLine`) so both `refine.mjs` (via import, behaviour unchanged — its snapshot/apply tests are the regression guard) and `applyCompressGroups` reuse them. A pure MOVE, not a reimplementation (plan step 2 "extract reusable merge engine"); the primitives were module-private in `refine.mjs`, so the extraction only adds an export surface.
_Avoid_: Refine engine (it is the extracted primitive layer, not refine's diff/apply verb), a new merge engine (the primitives are moved, not rewritten).

**Priority-budget diagnostic**:
The post-compress telemetry that replaces the [[Priority budget]]'s drafting role in the exhaustive path: `computePriorityBudget` feeds NO prompt; the orchestrator recomputes it AFTER 4c and writes `task.priority_budget_diagnostic = { candidate_count, compressed_count, band, budget, formula, computed_at }` to `task.json` + run telemetry (`candidate_count = countScenarioTags(phase4aCandidateDraft)`, `compressed_count = countScenarioTags(phase4cDraft)`, `band = classifyBudgetBand(compressed_count, budget)`). This IS the §8.1 calibration-data collection run over real usage — the formula stays byte-identical (diagnostic only, no retune). The phase-6 tolerance rail (`validateBudgetBandForPhase6`, unchanged) applies to the COMPRESSED count because its input is already the post-compress-descended draft. Lens-amplifier demotion is REMOVED in the exhaustive path (the 9-lens audit is always blocking — no `overBudget` computed/passed); the flag-off path retains the legacy `isDraftOverPriorityBudget`-keyed demotion for byte-equivalence, and the now-dead legacy branch is a NAMED follow-up removed when Item 005 flips the default (D3+Q4, ADR 0021).
_Avoid_: Priority budget as a cap (it no longer gates drafting — it is recorded telemetry), a new phase-6 gate (the existing rail is reused on the compressed count).

**qa-compress agent**:
The new `.github/agents/qa-compress.agent.md` (+ byte-identical `.claude/agents/` mirror) modeled on [[Refine|qa-refine-diff]]: `model: sonnet`, `tools: [Read, Write]`, input is ONE candidate group (verbatim scenario blocks) + spine dimension context + the [[Steps-identical merge licence]], output is ONE [[Compress disposition]] JSON to the non-empty per-group `output_file` named in the task prompt, prompt states "Do NOT spawn or dispatch any subagents." The two spawn-bridge invariants bind it: a non-empty `output_file` (else the orchestrator re-emits the spawn forever) and no sub-spawn (else chains stall 3–4 deep).
_Avoid_: refine-diff agent (different schema + role), an agent that reads the whole draft (it sees ONE group per call).

### Plan-quality and reduced workflows

**Dynamic-template-v5**:
The four-call experiment workflow (mandatory analyze and draft, then review and refactor only when deterministic gates fail) that drafts a QA plan from a pinned six-family snapshot and the coverage boilerplate. It is a reduced generator, not a product feature.
_Avoid_: Dynamic workflow (that name already means the DDA + Dynamic dashboard execution path, e.g. BCFR-4963), v5 (alone), adaptive workflow.

**Current QPO pipeline**:
The production fourteen-stage `qa-plan-orchestrator` generator that produced the measured golden-backtest-v1 trials.
_Avoid_: Control (ambiguous with the BCIN-8194 ablation control), current workflow, full QPO.

**Frozen evidence**:
Hash-bound intake already captured and locked for a case. Replay reads it; it does not recapture Jira, Confluence, GitHub, Figma, wiki, or XF.
_Avoid_: Snapshot (overloaded with wiki snapshot articles and v5 source snapshots), captured evidence (vague about lock/hash identity).

**GitHub change impact**:
The product pull requests, and their diffs, that belong to this feature's change set for plan generation.
_Avoid_: GitHub evidence (ambiguous with filing product issues), PR search.

**Operator extra key**:
A well-formed Jira key the operator stamps onto a live QPO run (`--extra-key`, one or many) so it joins the GitHub search set without Jira tree membership. Live membership checks do not apply to it; a frozen-bound run that receives a new extra key is refuse.
_Avoid_: supporting issue, extraKeys, include-key, second hop, extra-defect-key (type is not checked).

**Generator-visible**:
[[GitHub change impact]] the plan generator is allowed to read. On a live run, searched keys are the Jira tree plus [[Operator extra key]]s. Search may find more than this; citability (whether a change may prove collapse or shipped equivalence) may be narrower still.
_Avoid_: included (frozen disposition name), searched, matched.

**Change-impact finding**:
A planner-surfaced, evidence-backed obligation taken from [[Generator-visible]] [[GitHub change impact]] that the promoted plan must carry as distinct coverage. Closed kinds: named-coordinate drop, collapsed transition, unbound oracle, unexercised fallback.
_Avoid_: suspicious part, suspicion, risk vector, change_id.

**Change-impact findings**:
The dedicated `## Change-impact findings` section of the promoted plan: an index table of [[Change-impact finding]]s plus pointers to covering scenarios, not a Coverage Draft layer, not [[Automation suggestions]], and not a second heading on the Phase 7 completion card (open-unmet rows are listed there as a nag).
_Avoid_: suspicion section, GitHub change impact (the evidence family), Change Impact Inventory (Current QPO Phase 3), warn section, open-PR findings heading.

**Automation suggestions**:
The dedicated `## Automation suggestions` section of the promoted plan: always-present `### Unit-coverage suggestions` ([[Unit-coverage suggestion]] rows) and `### E2e-coverage suggestions` ([[E2e-coverage suggestion]] rows), not a Coverage Draft layer, not `EndToEnd`, and not [[Change-impact findings]].
_Avoid_: Automation plan, Automation section, EndToEnd as this heading.

**Unit-coverage suggestion**:
A planner-surfaced reminder that a [[Generator-visible]] production-logic change shipped with no paired unit-test path. A row of `### Unit-coverage suggestions` under [[Automation suggestions]]; not a Coverage Draft scenario and not a [[Change-impact finding]].
_Avoid_: missing-test finding, unit test (the product test QPO does not author), PR added no test file (the mint, not a heading).

**E2e-coverage suggestion**:
A planner-surfaced suggestion that `qa-wdio-author` should author a Library WDIO case (`skip` is `—`, meaning will author; consume is 1:1 with `selected_cases`) or skip a GitHub-named non-Library coordinate with a non-empty skip reason. A row of `### E2e-coverage suggestions` under [[Automation suggestions]]; not a Coverage Draft scenario, not `EndToEnd`, and not a [[Change-impact finding]].
_Avoid_: selected_cases, WDIO spec, EndToEnd as this row, Automation section, skip-with-reason as a third heading, skip: — as skipped.

**Plan-quality score**:
The golden-backtest exact-before-semantic evaluation: Golden recall, P0/P1 recall, post-cutoff defect recall, unsupported rate, contamination, judge disagreement, and trial variance. This is the comparison instrument for a v5 replay against existing measured trials.
_Avoid_: Analyst retention (the v5-vs-control gap-miner score on BCIN-8194), unofficial score, quality (unqualified), unqualified official (Replay campaign scores are official only on that campaign).

**Frozen-evidence substitute**:
A later production change that would run Dynamic-template-v5 in place of the Current QPO pipeline only when intake is already Frozen evidence. Live capture, checkpoint, and publishing stay outside that substitute.
_Avoid_: Replace QPO (unscoped), production replacement (implies shipping in the measurement effort).

**Production generator substitution**:
The product change that makes Dynamic-template-v5 the live `qa-plan-orchestrator` generator (`simplified`, unset default). New live runs refuse `comprehensive`. Current QPO remains in-tree for leftover `comprehensive` stamps and golden-backtest-v1.
_Avoid_: Frozen-evidence substitute (frozen-intake only), replace QPO (unscoped), deleting Current QPO, selectable comprehensive (live new-run), dynamic workflow.

**Generator token**:
The closed enum `simplified` | `comprehensive` on `FQPO_GENERATOR`, `--generator`, and the run stamp `generator`. `simplified` is Dynamic-template-v5 (unset default). `comprehensive` is Current QPO: leftover stamp continuation, or campaign-pinned first-entry, not a live new-run choice.
_Avoid_: current-qpo, dynamic-template-v5 (as flag values), legacy, `--comprehensive` (no alias).

**Similarity bar**:
The predeclared Plan-quality score floors that count as a go for a Frozen-evidence substitute: per case, contamination 0, and a Case score whose Golden recall is at least that case's pooled baseline minus 0.05 and whose unsupported rate is at most that case's pooled baseline plus 0.05. One case missing a gate is a no-go. Cost is the Cost bar, which can only produce Go-with-caveat.
_Avoid_: Similar quality, close enough, unofficial threshold.

**Case score**:
The eligibility-official pooled Golden recall and unsupported rate of one case's three score-eligible trials on the campaign that owns them: (sum covered)/(sum eligible), with needs-human-review rows out of the recall denominator. It exists only when those three trials exist. It is the object that faces the Similarity bar. Contamination is not part of it.
_Avoid_: Trial score, case average, pooled rate (unqualified), campaign score, unqualified official.

**Cost record**:
The generate-time pair from a scored attempt's `run_report`: exact `llm_calls_total` and `llm_tokens_total` kept with its `llm_tokens_source` badge. Wall clock is reported beside the pair and is not part of it.
_Avoid_: cost_report.json totals, billed tokens, dollar cost, usage-sidecar sum (Current QPO pipeline writes only phase 4a).

**Cost bar**:
The predeclared cheaper check for a Frozen-evidence substitute: every scored v5 trial's Cost record is at most that case's measured golden-backtest-v1 maximum on both calls and estimated tokens. Missing or unmeasured tokens cannot pass. One case missing the bar caveats the cohort go; it is never a no-go.
_Avoid_: Cost gate (that would flip go to no-go), cheaper (unqualified money).

**Go-with-caveat**:
A Frozen-evidence substitute verdict that cleared the Similarity bar but missed the Cost bar. The write-up must say savings were not demonstrated and the substitute should not be shipped for cost.
_Avoid_: Qualified go, soft go, go-with-notes.

**Trial**:
A scored generate-and-evaluate identity for one case. An attempt is a retry inside that identity and does not replace a missing trial. An Operator close ends that identity with no score-eligible attempt.
_Avoid_: Repeat (the Dynamic-template-v5 BCIN-8194 harness name), run, generate (when you mean the identity), canary or pilot (an extra un-scored identity; this replay does not use one).

**Input adapter**:
The only allowed change when replaying Dynamic-template-v5 on Frozen evidence: a projection onto the recorded six-family snapshot. It may wrap or parameterize identity pins; it does not retune the generator, the family set, or the recorded prepare defaults.
_Avoid_: harness change, family-set change, prepare rewrite.

**Replay campaign**:
The plan-quality campaign `dynamic-template-v5-replay` that holds Dynamic-template-v5 Trial identities for this Frozen-evidence substitute go/no-go, isolated from golden-backtest-v1. Official scores on this campaign are eligibility-official here only.
_Avoid_: golden-backtest-v2, v5 campaign (that is the Dynamic-template-v5 run tree), unqualified official Plan-quality score.

**Reduced-generator binding**:
The digest-bound proof that a reduced generate finished, which Replay campaign evaluate opens instead of a Current QPO `qpo-binding.json`.
_Avoid_: qpo-binding, v5-binding, synthetic binding.

**Case-gated early stop**:
The replay rule that generates and scores one case at a time and treats a Similarity-bar no-go as the cohort verdict without generating later cases. An Operator close of any Trial on the current case is one such no-go.
_Avoid_: Full-cohort-then-look, canary case, one-case pilot.

**Operator close**:
The operator's explicit, final statement that a Replay campaign Trial will receive no score-eligible attempt. Case-gated early stop then treats that case as unable to clear the Similarity bar.
_Avoid_: attempt cap, auto-close, abort identity, per-trial-terminal, operator decision.

**Lock witness**:
A matcher-satisfying file the Input adapter writes so a required Dynamic-template-v5 family is present, whose only claim is a fact already in Frozen evidence or the lock.
_Avoid_: Placeholder (an XF template substitution slot), absence witness, family presence file, dummy evidence.

### WDIO authoring

**qa-wdio-author**:
The skill that authors Library WebdriverIO automation from Library [[E2e-coverage suggestion]] rows on `qa_plan_final.md` into `web-dossier/tests/wdio`. It does not execute product tests the way qa-browser-test does; it authors specs, page objects, config XML, and a CI job checklist, then gates on local and CI green.
_Avoid_: qa-wdio, wdio-author (as the skill id), qa-browser-test (sibling; executes Playwright against a plan), whole-plan inference as the case source.

**Automation environment**:
The Library URL WDIO runs against. Distinct from the [[Feature test environment]]. Printed default is `u6btx` (`https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/`). Alternate listed choice is `pq2sm` (`https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/`). See [ADR 0030](docs/adr/0030-automation-environment-is-not-feature-test-environment.md).
_Avoid_: Feature test environment, QBT env, tec-l-1183620 as the default.

**Feature test environment**:
The Library env a qa-plan-orchestrator / qa-browser-test run used to plan or execute the feature (e.g. `tec-l-1183620`). Never the qa-wdio-author default.
_Avoid_: Automation environment.

**Automation user**:
A Library user the operator provisions on the Automation environment. For description-edit TCs this user must satisfy `selectCanRenameOrEditDescription`: Web Manage Folder Objects, object-type create, write ACL, and folder management supported. The skill never creates users. No printed username default; halt until the operator types one. Lab password is empty (`--params.credentials.password=`); never stored in artifacts; there is no `TESTER_PASSWORD`.
_Avoid_: editor-eligible, mstr1, tester_auto as implied default, QBT lane user, `yaqzhu` (wdio.conf default).

**Automation ineligible user**:
A Library user the operator provisions on the Automation environment who can open item-info but fails `selectCanRenameOrEditDescription` (tracer strip: Web Manage Folder Objects). Asked at `inputs` when the QA plan has in-scope Library P0/P1 privilege-hide scenarios — no printed username default; the skill never creates users. Authored WDIO bakes the username; specs do not read the skill flag at runtime. Username only — no Library user id. See [ADR 0035](docs/adr/0035-ineligible-username-is-transcribed-into-suite-local-users-js.md).
_Avoid_: editor-ineligible as a WDIO default account, stripping create privilege (type-specific and brittle across Report/Dashboard/Document), detecting the need from the Automation plan (it does not exist yet at `inputs`), fleet `constants/` as the proving-run home, `testData/users.json` as login, CLI `Tester` as this user.

**Bind map**:
The operator-supplied JSON of object identities on the [[Automation environment]] for one `qa-wdio-author` run. Distinct from authored WDIO literals transcribed from it. Specs do not read it at runtime. See [ADR 0033](docs/adr/0033-bind-map-is-transcribed-into-authored-wdio.md).
_Avoid_: QBT shard GUIDs as defaults, `constants/library.js` as the tracer bind, a file specs read at runtime, Feature-lab inventory IDs.

**Description restore**:
Returning a bound object's description to the text it had when the mutating TC started, after that TC. Privilege TCs do not restore. See [ADR 0034](docs/adr/0034-description-restore-is-rest-not-item-info-ui.md).
_Avoid_: restoring through the item-info UI under test, dossier snapshot restore, leaving the mutated description.

**Automation plan**:
The human markdown projection (`work/automation_plan.md`) of the Automation contract: selected TCs, why, one Skips bullet per non-Library [[E2e-coverage suggestion]], and tradeoffs. It cites [[Bind map]] roles and display names, not GUIDs; `--approve-plan` attests the contract digest, not these bytes.
_Avoid_: QA plan (that is `qa_plan_final.md`), [[Automation suggestions]] (a section of that plan), test progress, JSON sidecar, bind GUIDs in the plan.

**Tracer suite**:
The BCED-5250 proving-run slice this map's exit gate requires: one feature folder, two specs (eligible + privilege), getters on existing page objects (no new POM class), one config XML, one [[CI job destination]], five TCs — not the full Library-applicable plan.
_Avoid_: Full BCED-5250 suite, one-TC-only, one-spec-only, PR full regression.

**CI job destination**:
The Jenkins job name the operator authors by copying a job on `tec-l-1081462` (`web_dossier_ci`). Prompted once when putting the suite on CI, not at run start. The skill does not create the job.
_Avoid_: Jenkinsfile (the Groovy template), ConfigFile (the WDIO XML name), createItem.

**CI-green**:
The `ci_run` gate: this proving-run trigger's queue item on the [[CI job destination]] is Jenkins `SUCCESS` with ParametersAction `Branch` = the [[WDIO branch]], tracer `ConfigFile`, and empty `tcList`. Distinct from local-green (five `👉✅` + WDIO exit 0). See [ADR 0032](docs/adr/0032-ci-green-is-this-trigger-success-plus-suite-identity.md).
_Avoid_: lastSuccessfulBuild, Allure presence as the gate, console `👉✅` as the CI bar.

**WDIO branch**:
The web-dossier git branch the skill authors onto and opens a PR from. Distinct from `m2021`. Named `<FEATURE>-<suite-slug>` (tracer: `BCED-5250-item-info-description`). Proving-run CI GetCode uses this name as trigger `params.Branch`; the copied job's stored default stays `m2021`. See [ADR 0031](docs/adr/0031-proving-run-ci-checks-out-the-wdio-branch.md).
_Avoid_: authoring on `m2021`, a run-id in the branch name, a PR ref as Jenkins `Branch`.

**TC title prefix**:
The `it('[BCED-5250_NN] …')` identity `selectTC` already accepts. Pilot suites are XML-only; they are not added to `featureMapping.json`.
_Avoid_: TC##### as required for the pilot, featureList registration.

**Reserved stage**:
One row in `qa-wdio-author`'s TRACE_PIPELINE. Gate id equals stage id. The ten ids in order are `init`, `inputs`, `bind`, `plan`, `author`, `local_run`, `pr`, `ci_job`, `ci_run`, `finalize`. The run dashboard shows every reserved stage even when `not_run`. Operator waits are `phase_halt` / `spawn_pause` steps on a parent stage, not extra rows. There is no post-completion tail.
_Avoid_: phase (QPO dual vocabulary), halt stage, local_green / ci_green as pipeline rows.

### Customer defects

**Retirement status**: Customer Defect Trends is retired. Its dedicated sources,
operations, and documentation are no longer active; see
[`docs/retirements/customer-defect-trends.md`](docs/retirements/customer-defect-trends.md).
Trend-specific terms below preserve historical vocabulary only. Customer Defect,
Customer Defect Triage, and shared clock definitions remain in force.

**BI Customer Issue**:
A customer-reported issue recorded in Jira project `BI`, which may describe a defect or an enhancement request. Its project alone does not establish ownership by an in-scope product team.
_Avoid_: Customer Defect as a blanket synonym, every BI work item as a customer issue.

**Customer Enhancement**:
A customer request for new or changed product behavior. It is distinct from a defect in existing expected behavior, even when the request identifies a capability gap.
_Avoid_: Proven regression, confirmed defect solely because support reproduced the current behavior.

**Scope Verdict**:
An assessment of whether a customer issue belongs to the managed product/team scope, supported by the available ownership evidence. Unclear ownership is distinct from confirmed exclusion.
_Avoid_: Root cause, regression verdict, Jira project membership as proof of ownership.

**Others**:
The group of customer issues confirmed outside the managed product/team scope or whose scope remains unclear. An unclear issue is not a confirmed exclusion.
_Avoid_: Internal BI backlog, confirmed out-of-scope as a synonym for all Others.

**Others notice**:
A Teams card for one Others issue. Its heading is that issue's Scope Verdict: Out of scope, or Needs scope review.
_Avoid_: Out-of-scope notification as the name for every Others card, In Triage attention card.

**Customer Defect**:
A Jira Defect in `BCFR`, `BCED`, `BCDA`, `BCVE`, or `BCIN` whose Affected Customers field is not empty. Open vs Done and Release are dimensions of a Customer Defect, not part of its identity.
_Avoid_: Customer issue, customer ticket, Product defect (that is a qa-browser-test finding, not a Jira customer ticket), treating Done as “not a customer defect.”

**Escalated**:
A Customer Defect whose Executive Escalation field is Yes. Historically, a chart split, not a membership gate for the retired Trends population.
_Avoid_: High priority as a proxy, treating Escalated as the whole population.

**Regression**:
A Customer Defect whose Jira Regression field is Yes. Any other value (No, TBD, Found by new feature testing, empty) is not Regression. Historically, a chart split, not a membership gate for the retired Trends population.
_Avoid_: Customer Defect Analysis `changeStatus`, qa-browser-test Product defect, treating TBD as Yes.

**Regression rate**:
The share of Customer Defects in a Defect Release bucket whose Regression field is Yes. Denominator is bucket volume (open and Done).
_Avoid_: Done-only rate, Attention-set rate, treating rate as Fix lead time.

**In Triage**:
The operational membership Customer Defect Triage uses: an open, in-scope Customer Defect or BI Customer Issue that is Escalated, or Unscheduled with only support-account comments. Others is separate. The retired Trends population historically did not use In Triage as its population.
_Avoid_: In Triage as a synonym for all Customer Defects.

**Defect Release**:
The current Jira Release version field on a Customer Defect, including Unscheduled and empty as distinct values. Empty is missing data, not Unscheduled.
_Avoid_: Release (bare — collides with knowledge inventory), GitHub release, created-in or closed-in train, Fix Version as this axis.

**Calendar-shaped Defect Release**:
A Defect Release whose current name is `YY.MM`, optionally with a `.PP` patch suffix and/or a parenthetical alias.
_Avoid_: train, calendar train, release train.

**Standing Defect Release**:
A Defect Release that is not calendar-shaped, including Never, Urgent Research, Patch, Roadmap, Unscheduled, 27-H1, empty, and any future name that fails the calendar-shaped pattern.
_Avoid_: non-train, Other, no train, parking lot.

**Delivery surface** (retired Trends overlay):
Historically, an overlay token on a Customer Defect named one manager-grain rendering place. Same grammar as Surface coordinate (`Library-Report`, `Workstation-Dashboard-Metric-Editor`) but not that identity: no authoring/consumption mode, not the per-run platform_matrix, not the QPO registry. Multi-label; empty list was Unknown. Jira has no such field.
_Avoid_: Surface (bare), Surface coordinate (the QPO token), Jira project as this axis, Cross-surface as a bucket, hyphen roll-up, Issue Category.

**Capability** (retired Trends overlay):
Historically, an overlay tag on a Customer Defect named the product feature the defect hit (export, advanced sort, prompt, …). The open registry was multi-label; an empty list was Unknown. This overlay is retired.
_Avoid_: Issue Category, Functionality/Performance as this axis, Jira project, treating a Capability-matrix article as required before a tag may exist, Feature (Jira/QPO identity).

**Issue Category**:
The Jira defect-class select (`customfield_10043`) on a Customer Defect (Functionality, Performance, Stability, …). It was copied onto the retired Trends record as-is. Not Delivery surface, not Capability, not RCA class.
_Avoid_: Category (bare), using it as the ranking surface or as RCA class.

**RCA class** (retired Trends overlay):
Historically, a closed single-label overlay on a Customer Defect named why it reached the customer — the governing test-attention reason. Values were `missed-test`, `no-test`, `spec-gap`, `environment-bound`, `unsupported`, `upgrade-path`, and `process-gap`. Empty was Unknown. An assigned class required an RCA gist. Display labels were `missed-test` → Missed existing test; `no-test` → No coverage. These overlay values are retired. Not Issue Category, Customer Defect Analysis `scopeDomain`, or Jira resolution.
_Avoid_: Category, Issue Category as this axis, scopeDomain, root cause (the prose), escape class, Functionality/Performance as this axis, storing Unknown as a member, CDA tokens as values, merging `no-test` into `missed-test`.

**RCA gist** (retired Trends overlay):
Historically, a sanitized 1–2 sentence pointer stored with an assigned RCA class and was absent when RCA class was Unknown. This overlay is retired.
_Avoid_: CDA `root-cause.md`, Stage 5 `lessons.rootCause`, pasting Jira comments, customer names, ServiceNow ids.

**Overlay accept** (historical):
The former human action that persisted Delivery surface, Capability, and/or RCA class (with RCA gist when a class was set) onto the retired Trends record. This operation is retired; a model draft was not an accept.
_Avoid_: Silent persist, auto-assign, Jira field write, treating a draft as the overlay, putting overlay accept on the Manager page.

**Trends record** (retired):
Historically, one durable row per Customer Defect held overlay fields, copied Jira dimensions (current Defect Release name, Escalated, Regression, Issue Category, project, statusCategory), and clocks needed to recompute Fix lead time. It has no active source. It was not the Manager page or a store of customer names, ServiceNow ids, summary, hasServiceNowCase, or derived Fix lead time.
_Avoid_: Treating the Manager page as the overlay store, persisting Affected Customers text, storing derived Fix lead time instead of clocks, Attention-set-only rows.

**Manager page** (retired):
The former Customer Defect Trends view for managers. Historically it projected the Trends record plus a standing Customer ranking from the live customer index and live fields on Issue detail. The view and overlay-accept surface are retired.
_Avoid_: Triage board, knowledge dashboard, treating the page as the overlay store, putting Overlay accept on this page, an always-on corpus issue table, a page-level customer filter.

**Manager-ready** (retired milestone):
The former implementation milestone when Delivery surface, Capability, and RCA class each had unlabeled rate under 50% of the Customer Defect population. This milestone and workflow are retired; it was not a code ship gate or a requirement to label every row.
_Avoid_: Ship gate, requiring all 936 labeled, treating unlabeled remainder as out of the dashboard.

**Bucket list** (retired Manager view):
Historically, the filtered key list opened from a Manager page chart bar or RCA mix row (Keys view of the drawer). It showed dimensions of the keys in that mark, not RCA gist, Affected Customers text, hasServiceNowCase, or summary. Customer ranking bars opened this list for matching keys.
_Avoid_: Roster, always-on issue table, showing names or gist on this list.

**Customer ranking** (retired):
Historically, a Manager page chart of parsed Affected Customers display names (Jira-as-is textarea parse, not an overlay). It was multi-label, showed top 15 + “N more” with Escalated / Regression splits, and used gitignored `live/customer-index.json`. This chart is retired.
_Avoid_: Treating customer as a third overlay, putting names on the Trends record, a page-level customer filter, an Escalated-style customer split on every chart, ServiceNow ids on the bars.

**Customer breakdown** (retired Manager view):
Historically, the drawer Customers view ranked parsed names for **the clicked mark's keys only**. It was not a Bucket list column or the whole population.
_Avoid_: Showing names on the Keys columns, fetching Jira per key from serve, dumping the full index.

**Issue detail** (retired):
Historically, the one-key view opened from a Bucket list and could show RCA gist and live fields (stripped Affected Customers text, hasServiceNowCase, Issue Category, status) not stored on the Trends record. That view and live-index lookup are retired.
_Avoid_: Putting names on the Bucket list or the Trends record, showing ServiceNow ids.

**Trends operator** (retired role):
The former human who could perform an overlay accept. This role and operation are retired; it was not a Jira role or Jira assignee change.
_Avoid_: Manager as clerk, CSS closer as this role, any-engineer, Jira assignee.

**Attention set** (retired):
The former first overlay-accept queue for Escalated Yes or Regression Yes Customer Defects. This queue and the subsequent Manager-ready labeling workflow are retired; they were not a membership cut or ship gate.
_Avoid_: Population filter, In Triage, treating unlabeled remainder as out of the dashboard, treating this set as the completeness bar.

**Fix lead time**:
Elapsed calendar time from a Customer Defect's Jira `created` to its first changelog transition into a Done-category status, falling back to `resolutiondate` when that transition is missing. Computed only for currently Done tickets, every resolution. Aggregated as median and p75 per Defect Release. Open tickets are excluded. Waiting time is not subtracted.
_Avoid_: Age (now minus created), CSS SLA, Time to first response, business days, mean as the primary series, subtracting waiting-on-customer, In Triage enteredAt, Escalated-at as the start, `statuscategorychangedate`, Defect Release set as the end, a `Fixed` resolution (that name is not used).

### QA progress PR, RTT and RCA evidence (T13, ADR-0044–0049)

#### 2026-10-28 AI Validation Metrics amendment (specification #1146)

The older terms below remain glossary history where this amendment supersedes
them. AI Validation Metrics reviews four areas: RTT verification, Script fix,
RCA and Feature testing. RTT uses authoritative timed
`ai-verify-pass`/`ai-verify-failed`/`ai-verify-blocked` outcomes; untimed or
identity-qualified evidence remains a separate gap. Candidate quality applies to
the selected span as `true / (true + false)`, with awaiting separate and a zero
denominator unavailable. Owner-edited targets are effective-dated; an unset
target has no judgment. Dashboard reporting bot posts, schedules, reply grammar
and handoffs are retired.

This amendment preserves central RCA ownership, immutable source originals,
identity and revision history, unrelated QA execution, and independent
manual-session cleanup. ADR-0041 and ADR-0044–0049 retain their historical
lineage. Target saving and complete area-specific projections remain owned by
their later implementation tickets.

These terms replace the T11 Track A terms (fix task, fix attempt, rerun batch, flaky (Track A), human verdict, accepted fix, false fix, safety flag), which are retired by ADR-0044. The Track B terms below still stand.

#### PR work

**In-scope PR**:
A `mstr-kiai/web-dossier` pull request authored by `xuyin_mstr` with the GitHub label `Test Automation`, merged on or after 2026-10-01 00:00 (UTC+8).
_Avoid_: automation PR, MR

**AI-fix PR**:
An in-scope PR whose confirmed kind is `ai-fix`: an AI agent repaired failing existing WDIO automation (qa-wdio-fix-jobs; habitually titled `QAC-569; …`, branch `fix/…`).
_Avoid_: fix, repair task, maintenance PR

**New-automation PR**:
An in-scope PR whose confirmed kind is `new-automation`: an AI agent authored new WDIO coverage (qa-wdio-author; habitually titled `<KEY>: WDIO coverage …`, branch `qa/…`).
_Avoid_: new feature PR, authored PR

**Other PR**:
An in-scope PR the owner confirms as neither kind (for example hand-written work). Listed, never counted.

**Results block**:
The single machine-readable `ai-qa` block that the AI writes into the body of every PR it opens, listing the TCs fixed or covered, the TCs not fixed, and the Jenkins builds.
_Avoid_: PR summary, AI-QA section

**Suggested tag**:
A tag value the collector derives for a PR (kind, human-assisted, TCs fixed / not fixed, LOC). It never counts in a metric on its own.
_Avoid_: guess, auto tag

**Confirmed tag**:
The owner's accepted or corrected tag value for a PR, as of its latest confirmation revision. Only confirmed tags count.
_Avoid_: final tag, verified tag

**Human-assisted**:
A confirmed PR flag meaning the owner contributed to the change beyond review (diagnosis, code, direction). It starts as `false`.
_Avoid_: edited, joint, human verdict

**TCs fixed**:
For an AI-fix PR, the test cases the PR makes pass. For a new-automation PR, the test cases it adds. Identified by TC id.
_Avoid_: tests fixed, specs fixed

**TCs not fixed**:
Test cases in the PR's scope that the AI attempted and left failing, each with a reason.
_Avoid_: failed fixes, false fixes

**LOC**:
A PR's additions plus deletions across all files, as GitHub reports them.
_Avoid_: lines changed (ambiguous), diff size

**Confirmation batch**:
The numbered list of open questions (PR tags and AI-close candidates) that QA Progress Reporter posts once a day after the 07:00 collect.
_Avoid_: review card, review queue

**Confirmation coverage**:
Confirmed in-scope PRs over all in-scope PRs in the period (and the same for AI-close candidates).

#### RTT

**AI close**:
A defect closed under the owner's Jira account by an AI agent after its own fix confirmation, whatever the resolution.
_Avoid_: AI fix, AI-verified fix, auto-close

**RTT (count)**:
The number of confirmed AI closes in a period.
_Avoid_: fix-confirmation population, rtt-eligible

**AI-close candidate**:
A Done defect that the owner's account transitioned and that lacks the `ai-fix-confirmation` label. It counts only once the owner confirms it as an AI close.

#### RCA

**RCA candidate**:
A customer defect (Affected Customers set; BCFR, BCED, BCDA, BCVE or BCIN) that is Done with a resolution other than Will Not Fix, Duplicate or Not Reproducible, and has no RCA yet.
_Avoid_: requires_rca item

**Approved RCA**:
An RCA draft the owner approved word for word. Only approved RCAs are posted as Jira comments and collected into strategy-knowledge.
_Avoid_: published RCA, final RCA

**RCA stage**:
How far one RCA candidate has got: `candidate-approved`, `draft-approved`, `posted`, `knowledge-collected`.

### QA progress Track B (T11, ADR-0041–0043)

**Baseline period**:
The time before owner-approved targets (until the first quarterly review). Reports show trends only.

**Golden shard**:
The Track B set of human-found defects, each with its exposing scenario, on one fixed build.

**Plan recall / Execution recall**:
The share of golden defects whose scenario the plan covers / the share caught when executed (k = 3).

## Flagged ambiguities

None yet. Future ones go here with a resolution.

## Example dialogue

> **Dev**: Phase 4.5 just injected three scenarios tagged `[XF-LIFECYCLE-REENTRY]`. Why?
>
> **QA**: The reservoir held an eligible XF pattern article called `xf_lifecycle_reentry_after_state_change`. Its `applies_when` matched — the feature mutates the dossier state machine via Convert. The auditor filled the `scenario_template` placeholders from the Jira context and emitted scenarios. They appear under "Regression / Known Risks" per the article's `target_category`.
>
> **Dev**: Why not just a snapshot article?
>
> **QA**: Snapshot articles describe one feature; they're not reusable. XF pattern articles are the generalized failure mechanism — the same article fires for any feature whose `applies_when` matches. That's the whole point of the closed loop with gap-miner.
