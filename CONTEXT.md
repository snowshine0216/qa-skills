# qa-skills

This repo bundles QA-focused agent skills that read Jira / Confluence / Jenkins / wiki state and produce structured artifacts (test plans, defect reports, RCAs, etc.). The language below covers the cross-functional augmentation work for `qa-plan-orchestrator`; expand as new domains are grilled.

## Language

### Wiki

**Article**:
The umbrella term for any markdown file in `knowledge/` indexed by `knowledge/_catalog.json`. Every article has frontmatter and a body and is consumed by one or more skills via tag/keyword retrieval.
_Avoid_: Page, document, entry.

**Catalog-normalized XF fields**:
The XF retrieval fields persisted in `knowledge/_catalog.json` during reindex. Article markdown remains the authoring source of truth; the catalog stores normalized retrieval fields such as derived `applies_to_keywords`, accepted `tier`, and `minimum_keyword_overlap` so `cmd-retrieve` and `loadRelevantKnowledge()` consume one deterministic shape without reparsing bodies on every lookup. QPO Phase 4.5 runs `strategy-knowledge reindex` before reservoir retrieval so stale catalog data cannot silently hide eligible XF articles.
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

### Skills and phases

**Gap-miner**:
The `qa-plan-gap-miner` skill. Reads one feature's `qa_plan_final.md` + defects report; emits XF pattern articles in `status: draft`. Pure plumbing around the `qa-gap-analyzer` subagent.

**Auditor**:
The `qa-xf-auditor` subagent invoked in QPO Phase 4.5. Reads the draft plan + feature context + reservoir; emits an apply / already_covered / skipped verdict per reservoir pattern.

**XF audit**:
The Phase 4.5 step in `qa-plan-orchestrator` between draft (Phase 4) and review (Phase 5a). Produces the "Cross-Functional Coverage Audit" section in the final plan. When enabled, it first refreshes `knowledge/_catalog.json` through `strategy-knowledge reindex`; reindex failure is a fail-visible reservoir failure and never downgrades to empty-reservoir behavior.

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
The per-run dimension matrix (`coverage_spine.json`, produced by the QPO phase 2.5 spine resolver) that declares the domain dimensions a feature must be tested across — e.g. metric data types, object types, render modes, platform legs. Expansion rule into the coverage ledger: **one ledger row per dimension value, plus one row per explicitly declared interaction** (the spine schema carries an `interactions` array naming known couplings such as subtotal×hierarchy). Never a combinatorial cross-product. Rows lacking evidence are emitted `unconfirmed` and surface as named coverage decisions in the plan's Assumptions section. The phase-6 spine-coverage validator proves a row covered deterministically (never by similarity): the Scenario Mapping Table resolves it to a live scenario title exactly, or — for platform-dimension rows — some scenario's `Applies to:` line contains the surface-coordinate/mode pair verbatim (see **Surface coordinate**), or the row carries a justified `unconfirmed` / `out-of-scope` / `deferred` disposition.
_Avoid_: Dimension matrix (ambiguous with the scenario-level surface×mode matrix), coverage matrix.

**Interrogation taxonomy**:
The fixed backstop question-set the spine resolver applies to every feature regardless of feature type. Split by ownership: the **axes** (data types × object types × structure permutations × render modes × settings & persistence × platform legs) are product-agnostic and may be enumerated in skill code; the **values** under each axis (Library, BI Web, Workstation new/old editors, iOS, Android, …) are product-specific and live in a `references/` file read by the spine-resolver agent — exempt from the forbidden-tokens guard and editable without code changes. Feature-specific couplings such as subtotal×hierarchy are NOT taxonomy axes — they are declared per-feature in the spine's `interactions` array (see **Coverage spine**), keeping the taxonomy product-agnostic.
_Avoid_: "Product-agnostic taxonomy" (only the axes are agnostic — the values are MicroStrategy-specific), checklist (overloaded with standard-qa-checklist stubs), listing feature-specific couplings (subtotal/hierarchy) as axes — those are declared interactions, not backstop axes.

**Canonical layers**:
The fixed enum of 10 plan section headers QPO validates: `EndToEnd, Core Functional Flows, Error Handling / Recovery, Regression / Known Risks, Compatibility, Security, i18n, Accessibility, Performance / Resilience, Out of Scope / Assumptions`. Defined in `scripts/lib/qaPlanValidators.mjs:119`. The XF pattern article's `target_category` field is drawn from this enum plus one special value, `"cross-cut AC"`. Aliases such as `Regression`, `UI`, `Functional`, `Error`, and `Export` are projection compatibility for the current corpus only; new or edited articles must use canonical values, and unknown aliases fail corpus health / selected-article projection.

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
- `'empty'` — zero articles were considered. Covers BOTH a true zero-match (reservoir was queried cleanly, just no patterns matched the feature) AND the `FQPO_XF_RESERVOIR_OPTIONAL=1` opted-in silent-degrade path for missing/unavailable knowledge setup after a successful catalog preflight but before article selection. Operationally indistinguishable on disk — that's intentional.
- `'failed'` — catalog reindex failed, retrieval failed without an allowed optional-mode downgrade, or a selected XF article could not be projected into an auditor-ready reservoir entry. The optional env var never downgrades reindex failures or malformed selected articles. The phase still completes (exit code 0, draft still written, summary still emitted); `'failed'` strictly describes the reservoir, not the phase. A companion `reservoir_failure: { category, message, source }` object is populated only when status is `'failed'`.
_Avoid_: `'unavailable'` (the pre-item-003 name; renamed for clarity — "unavailable" suggested transient outage, but the field captures retrieval/projection failure modes including missing dirs, malformed selected articles, and programming bugs).

**Reservoir failure category**:
The closed enum on `reservoir_failure.category` in `xf_audit.json`: `TIMEOUT | PARSE_ERROR | MISSING | PROGRAMMING_ERROR`. Project-specific bucketing of catalog reindex, `safeReservoirRetrieve`, and reservoir-projection failure modes — TIMEOUT covers ETIMEDOUT/ECONNRESET/AbortError/`/timeout/i`; PARSE_ERROR covers SyntaxError, wiki-article malformedness, and selected-article projection validation such as missing `target_category`; MISSING covers ENOENT + the wiki facade's `'unavailable'` return shape (knowledge dir absent); PROGRAMMING_ERROR covers TypeError/ReferenceError/RangeError + catch-all and non-zero reindex exits that do not map to a more specific category. Reindex failures use `reservoir_failure.source: "catalog_reindex_failed"` so operators can distinguish preflight failure from retrieval or projection failure. The catch-all bucket is intentional: it surfaces "this categorizer didn't anticipate this shape — file a bug" with the original error message preserved.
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
The stable identity of a QPO-authored scenario as it moves into qa-browser-test execution planning. It remains the stable planning identity, but as of Phase 2 it is **no longer the oracle join key**: vetted execution invariants bind **two-stage** — (1) by `operation_class` (a deterministic op key on both the article and the matrix), then (2) gated on a runtime-observed predicate (e.g. `co_copied`) — because the R2 scenario-id join was non-injective (see `invariants.json` + `invariantOracle.mjs`). The anti-fuzzy principle is unchanged: binding is still deterministic, never by title or semantic similarity.
_Avoid_: Scenario title as ID, fuzzy scenario match.

**Priority budget**:
The per-run scenario-volume target computed deterministically by script from the finished coverage ledger (`f(ledgerRows, spineDimensionValues)`, formula calibrated via the benchmark), written to `task.json` and injected into the 4a/4b drafting prompts. Enforcement is tolerance-banded at phase 6: count ≤ budget passes; ≤ 1.25× budget emits a visible non-blocking warning; > 1.25× hard-fails into the standard rerun loop. Over-budget keeps require a per-scenario justification visible to the reviewer. Amplifiers (lenses, per-CT quotas, minScenariosPerCanonical) propose; the budget decides what is kept.
_Avoid_: Soft budget (undersells the 1.25× rail), scenario cap (oversells — the band is soft below the rail).

**Feature-type routing**:
The phase-2.5 classification of a feature as `parity-port | enhancement | net-new`, which selects the spine resolver's sources (parity → legacy capability matrix from KB/community is primary). Decided deterministically by an **ordered evidence hierarchy keyed to signal *reliability*, not to whether a rule fired** (a keyword can fire and be wrong — BCIN-8337's description says "enhancements" yet it is a parity-port). The agent never decides; the operator does, directly or by prior record. Tiers, highest first: **T0 operator declaration** in the run invocation / `--feature-type` (`"parity of <surface>"` also stores the named surface as `legacy_reference`) — authoritative, suppresses the prompt; **T1 parity-map hit** (`references/parity-map.json`, `feature_key → {feature_type, legacy_reference}`, seeded by prior answers) — suppresses the prompt; **T2 typed Jira parity link** (`replaces`/`clones`/custom) — reliable but empirically usually absent (BCIN-8337 has zero issue links); **T3 keyword/label heuristic** — LOW, never auto-decides, only seeds the pre-filled default: interactive → prompt to confirm/correct, non-interactive → `type_unconfirmed` + PROVISIONAL/Assumptions nag (no silent `net-new` default). Every T0/T3-answered resolution is persisted to `parity-map.json` + `coverage_spine.json`, so a T3 prompt today becomes a T1 auto-decide tomorrow — the map *is* the Stage-B byproduct and the back-test corpus (`classify(evidence) == recorded_label`).
_Avoid_: Feature classification (too generic), agent-judged type, "parity" alone (say parity-port — parity is also a scenario-level assertion word), confidence-by-rule-fired (it is confidence-by-evidence-reliability).

**Parity-map**:
A committed, in-repo `references/parity-map.json` mapping `feature_key → {feature_type, legacy_reference}`, written only by the phase-2.5 spine resolver at finalize (and updatable by `--refine`). It is the durable high-confidence source for [[Feature-type routing]] tier T1: seeded by operator declarations (T0) and prompt answers (T3), so a one-time answer becomes a permanent auto-decide on the next run of the same key. Doubles as the feature-type back-test corpus (`classify(evidence) == recorded_label`, spec §8.1) — it manufactures the labels Jira does not carry (BCIN-8337 has no parity link). Same committed-artifact pattern as ADR 0009's object inventory; recorded as ADR 0014.
_Avoid_: Parity table, feature registry (it is keyed by feature, valued by legacy reference), treating a stale entry as authoritative (T0 always overrides and rewrites it).

**UX preflight gate**:
The deterministic phase-0.5 script step (no agent) that runs only when `--figma-url` is present. Three predicates, each with its own failure message: CDP endpoint answers on 9222; the Figma URL navigates without network error; the loaded page is authenticated — a **negative check** for login-wall markers (login form selector / redirect to figma.com/login) maintained in `references/ux-evidence-preflight.md`, not a positive canvas check. Any failure → `HALT_UX_PREFLIGHT`, non-zero exit, remediation text, resumable. The agent-time `BROWSER_CAPTURE_UNAVAILABLE`-and-continue path is removed — no silent degrade survives.
_Avoid_: Figma check (undersells the three-predicate contract), agent preflight (it is script-time by design).

**Provisional plan**:
A finalized plan carrying a non-empty `provisional` array in `task.json`. Set at exactly one point, by explicit operator action only: after a `HALT_UX_PREFLIGHT`, re-running with `--allow-provisional-ux` stamps `provisional: [{kind: "figma-pending", created_at}]`. This spec ships `figma-pending` as the only kind; the typed array is the extension point (spine degradation is NOT a marker — it already reports per-row via `unconfirmed` + Assumptions). The state is **visible everywhere, gates nothing**: the PROVISIONAL banner propagates to the plan header, Feishu card, portal page, and qa-summary, but no downstream consumer refuses the plan — the ubiquitous nag is the enforcement. `--refine` clears matching markers when the pending evidence arrives.
_Avoid_: Draft (overloaded with phase drafts and `status: draft` articles), incomplete plan (it is complete on ticket evidence), blocking state.

**Refine** (`--refine` verb):
The idempotent diff-then-merge QPO verb that absorbs late-arriving evidence into a finalized plan. Baseline = the current `qa_plan_final.md` **including hand-edits** (never the drafts). Step 0 is a **parse-lint gate**: the baseline is parsed with the same scenario-entry parser the validators use; unparseable regions → `HALT_REFINE_PARSE` with per-region line numbers, resumable — hand-edits are never reformatted. No-op detection is by **evidence-hash manifest** (`refine_evidence_manifest.json`: content hashes of `context/` files, figma captures, spine inputs — written at phase 7 and each refine); an identical hash set exits 0 with a `REFINE_NOOP` marker. Hand-edits to the baseline are explicitly not evidence. On new evidence, `--refine` also re-resolves `coverage_spine.json` via the same `qa-spine-resolver` dispatch/resume machinery as phase 2.5 (Task 5.5b), merging `operator_overrides` forward; a spine failure degrades to a `REFINE_SPINE_STALE` warning and never blocks the round. Dispositions (`add | merge-into | supersede | no-change`) apply under the §4 validators; the pre-refine plan archives as `qa_plan_final_pre-refine_<ts>.md`. A merge-into/supersede on a scenario a Journey Synthesis Table chain references verbatim hard-fails (`REFINE_VALIDATION_FAILED`, baseline left untouched) — refine has no refactor agent to update the JST itself, so the operator must hand-edit the stale chain reference in `qa_plan_final.md`'s Journey Synthesis Table before re-running `--refine`.
_Avoid_: Regenerate (refine never rebuilds from drafts), update round (overloaded with 5a rounds).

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

**Surface coordinate**:
A fully-qualified, parser-opaque token naming exactly one testable rendering surface, composed as `<Platform>-<Object>[-<SubObject>[-Variant]]` — PascalCase segments, `-`-joined, open-ended depth, no `/` and no spaces. Delivery platform (Library, BIWeb, Workstation, iOS, Android… — segments are hyphenless, so the product's "BI-Web" becomes the `BIWeb` segment because `-` is the token delimiter), object/sub-object (Report, Dashboard-GridViz…), and render variant (ModernGridViz vs ClassicGridViz, new vs old editor) all live in the token path; the orthogonal interaction context is the separate `mode` axis (`authoring | consumption`, a frozen binary — a token declares its legal subset, singletons allowed). The authoritative set of legal coordinates is enumerated per run in the spine's `platform_matrix` as `[{token, modes, def}]`, each entry carrying its legal `modes` subset and a one-line `def` gloss that keeps arbitrary depth legible. Replaces the pre-redesign "surface", which silently conflated delivery platform with object/container type and made the phase-6 validator reject correct-but-unexpressible coordinates.
_Avoid_: Surface (the pre-redesign name; ambiguous), fixed-depth `{platform, object, subobject}` fields (re-introduces empty-slot cross-products the enumerated menu exists to kill).

**Manual execution unit**:
A per-surface execution unit expanded from a matrix row whose Surface coordinate's **platform** (the token's first `-`-segment) is outside qa-test-planner's browser-executable platform allowlist. Library and BIWeb expand to browser lanes; Workstation, Developer, iOS, and Android expand to manual units. qa-test-planner keys the allowlist on that first segment alone — a stable naming contract, never a read of QPO's `platform_matrix`/registry (qa-browser-test stays decoupled from QPO run artifacts). Marked `execution: manual` in `test_progress.md`: visible, counted in coverage accounting, listed in a Manual Execution section of the run report, and never dispatched to a browser lane. Exists so non-automatable platform legs are neither silently dropped nor dispatched as permanently blocked scenarios.
_Avoid_: Skipped scenario (skip implies a decision not to test), blocked scenario (blocked implies automation tried and failed).

**Execution scope metadata**:
The scheduler-facing description of what a qa-browser-test scenario touches and whether it can mutate durable state. It is derived from structured run inputs when available; planner text can propose it only when structure is missing, and unresolved scope runs exclusively.
_Avoid_: Planner-owned scope, best-effort lane metadata.

**Parallel-safety canary**:
A pre-execution proof that the target MicroStrategy build tolerates the specific same-dashboard concurrency shape the scheduler wants to use. Without a passing canary, qa-browser-test degrades same-dashboard mutating scenarios to serial execution while preserving read-only parallelism.
_Avoid_: Assume page-disjoint edits are safe, dashboard-level conflict forever.

**Execution track**:
A serialization group for qa-browser-test scenarios that must reuse ordering because they share state. The default is page-local when scope proves page-local, escalating to chapter or dashboard for cross-page/chapter operations, shared selector/target mutations, layout-container mutations, or persistence.
_Avoid_: Chapter as the universal track, lane (lane is a worker assignment, not the dependency group).

**Execution lane**:
A qa-browser-test worker slot with its own Playwright browser session. Tracks may be pinned to lanes to reuse state, but lanes are not themselves dependency groups.
_Avoid_: Shared run browser session, track.

**Wave journal**:
The qa-browser-test ledger for parallel execution leases and in-flight scenario assignment. It owns assigned/dispatched/lease state; `task.json` owns only committed terminal scenario state after serial commit.
_Avoid_: Parallel writes to task.json, scenario meta as lease source.

**Wave request**:
A one-scenario execution request selected as part of a parallel wave and pinned to a recorded execution lane. Waves batch scheduler decisions, not subagent context; each subagent still receives exactly one scenario.
_Avoid_: Multi-scenario agent prompt, one request means one wave.

**Lane bootstrap**:
The per-lane browser initialization that establishes authenticated state independently for that execution lane. Lanes do not share a writable browser profile; any future storage-state reuse must be copied into lanes rather than shared.
_Avoid_: Shared persistent profile, run-level browser session.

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
The `benchmarks/qa-plan-v2` scoring path that measures a generated plan against a human golden reference (xmind or human QA plan). The fixture is the **raw xmind** — no per-fixture hand annotation, so new goldens ingest with zero prep. Metrics: **spine-dimension recall** and **duplicate rate** are LLM-judged (temperature 0, pinned versioned rubric under `perPhase/graderPrompts/`, structured per-leaf `covered|missed` verdicts with quoted evidence, overlapRatio-prefiltered pairs for duplicates); **plan size** is counted. Every score record carries the judge model id + rubric version; scores are comparable only within the same pair.
_Avoid_: Golden file (undersells the judged pipeline), ground truth (the xmind is one senior QA's view, not exhaustive truth).

**Judge calibration set**:
A one-time hand-labeled sample (~15–20 BCIN-8337 xmind leaves marked covered/missed) that every benchmark scoring run replays against the judge before its scores are trusted; agreement below threshold (~90%) flags the run's scores untrusted. Exists so the raw-xmind/LLM-judged golden oracle stays drift-detectable without per-fixture annotation — calibrate the judge once, not every golden.
_Avoid_: Golden labels (they label the judge, not the plan), eval set (overloaded with the benchmark cases themselves).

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
A per-environment, committed JSON catalog of **reusable** testable MicroStrategy objects (reports, dashboards, documents, prompts, personal views, users, …) at repo-root `environments/<env-id>/inventory.json`, owned by the `strategy-object-inventory` skill. It exists so browser QA reuses existing objects instead of re-creating a fresh fixture for every feature. Consumers only **query** it (`qa-plan-orchestrator` Phase 7 seed block, `qa-browser-test` Stage 2/3 advisory, `strategy-test` Topic-Map); the skill is the sole writer. An object is `source: "scanned"` (found by a browser walk) or `source: "created"` (synced back from a `qa-browser-test` run). v1 only adds/updates — never auto-deletes. See ADR 0009.
_Avoid_: "object cache" (implies eviction/TTL — it doesn't auto-expire), "object registry" (overloaded with the machine-local secret `profiles.json` registry).

**env-id**:
The first DNS host label of an environment URL (e.g. `tec-l-1183620` from `https://tec-l-1183620.labs.microstrategy.com/...`), derived by the shared `lib/env-id.mjs` `envIdFromUrl()`. It keys the inventory file (`environments/<env-id>/inventory.json`) so every consumer that knows the env's library/web URL resolves the same store. Overridable with `--env-id`.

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

**Terminal build**:
The pair of MicroStrategy-internal Jenkins jobs that turn a merged web-dossier bump into shippable artifacts for one release line: the **war job** (`web-dossier-.-<release>-.-stage-1-dev`, war version = the build's `APPLICATION_VERSION` env, fallback `BUILD_TAG`) and the **image job** (`container-web-dossier-.-<release>-.-stage-1-docker`, image version = the docker tag; x86 is canonical, `-arm64`/`-cgr` are optional variants). A tracked fix is **Built** only when *both* jobs whose git checkout includes the web-dossier merge commit have completed `SUCCESS`. Runs on the `mstr_internal` `jenkins.mjs` instance (`jenkins.internal.microstrategy.com`), distinct from `web_dossier_ci` (the tec-l WDIO controller).
_Avoid_: "the Jenkins build" (there are two jobs), "artifact" (war/image are not Jenkins-archived artifacts — they go to Nexus / a registry).

**Build correlation**:
The rule that picks *which* terminal build belongs to a tracked fix: the first build of the war/image job whose `changeSet` (git checkout) contains the web-dossier merge commit. Necessary because one build **batches many merges** (auto-version-bump commits by `svc-corp-jenkins` plus human pushes), so build number alone does not identify a fix.
_Avoid_: "latest build", "the build after the merge" (timestamp order is unreliable — builds batch).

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
