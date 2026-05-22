# Item 004 spec — `qa-xf-auditor` agent + QPO Phase 4.5 wiring + Phase 0 `--exclude-type` integration + telemetry + env/CLI flag

**Date:** 2026-05-21
**Backlog item:** 004 of 5 (see [MASTER-SPEC](../MASTER-SPEC.md), [MASTER-PLAN](../MASTER-PLAN.md))
**Source spec:** [§6 Component C — qa-plan-orchestrator Phase 4.5 (XF Audit)](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#6-component-c--qa-plan-orchestrator-phase-45-xf-audit) (full section), [§6.1 Pipeline position](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#61-pipeline-position), [§6.2 Inputs](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#62-inputs-built-by-runphasemjs), [§6.3 Subagent contract](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#63-subagent-contract--qa-xf-auditoragentmd), [§6.4 Subagent outputs](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#64-subagent-outputs), [§6.5 Post-subagent transformation](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#65-phase-45-post-subagent-transformation) (excluding the Post-Phase-5b reconciliation sub-block, which is item 005), [§6.6 Effects on plan body](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#66-effects-on-the-plan-body), [§6.7 Failure modes and guards](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#67-failure-modes-and-guards) (Stage A rows only), [§6.8 Telemetry](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#68-telemetry), [§7.1 Stage A rows "qa-xf-auditor.agent.md" + "QPO Phase 4.5 wiring"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#71-stage-a--build-the-tools), [§8.1 "Phase 0 vs Phase 4.5 retrieval separation" + "Subagent runtime" + "Auditor cost & latency" + "target_category semantics" + "Missing target section" + "Cross-cut AC injection"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#81-decisions-made-during-grilling-beyond-the-original-five-open-questions)
**ADRs:** [ADR-0001](../../adr/0001-unified-wiki-catalog-with-cross-functional-article-type.md) (write-boundary asymmetry), [ADR-0002](../../adr/0002-deterministic-token-bag-retrieval-for-xf-patterns.md) (keyword-bag tokenization rules — applied to the feature-context bundler), [ADR-0003](../../adr/0003-xf-article-authoring-contract.md) (`target_category` enum + `skip_if` dominance — applied to the auditor prompt and post-transformer validator), [ADR-0004](../../adr/0004-xf-article-lifecycle-and-dissent-feedback.md) (verdict-drift + reconciliation hooks — only the *drift* hint is in scope here; the *reconciliation* pass is item 005)
**Status:** spec — ready for plan authoring
**Predecessor / successor:** depends on item 001 (catalog scans `cross_functional/` and the entries carry `type/status/applies_to_keywords/tier/minimum_keyword_overlap`) and item 002 (`retrieve` accepts `--type`, `--exclude-type`, `--keywords`, `--min-overlap`, `--include-universal`; programmatic `opts.{type, excludeType, keywords, minOverlap, includeUniversal}`). Item 003 contributes the on-disk article shape this item *reads* via retrieval; item 003's JS modules are **not** imported. Unblocks item 005 (the post-Phase-5b reconciliation pass + `xf_audit_feedback.jsonl` emission + QPO `noFeatureCoupling.test.mjs` + `forbidden-tokens.txt` — item 005 consumes the `xf_audit.json` shape this item establishes).

---

## 1. Goal

Wire the cross-functional reservoir into qa-plan-orchestrator as a new **Phase 4.5** between the existing `phase4b` (Top-Category Draft) and `phase5a` (Review & Refactor). After this item lands:

- A new subagent file `.github/agents/qa-xf-auditor.agent.md` (mirrored to `.claude/agents/`) at `model: claude-sonnet-4-6` exists. Its prompt body returns the §6.3 array-of-verdicts JSON in a single batched call. "No commentary, no markdown fences" boilerplate per the `qa-plan-eval-case-runner.agent.md` convention.
- A new `runSpawnPhase('phase4_5', ...)` branch in `runPhase.mjs` (plus `run.sh` step between `phase4b` and `phase5a`) builds the feature context bundle (§6.2), retrieves the XF reservoir via `lib/wiki-retrieval.mjs` (extended in this item to thread `excludeType`/`includeUniversal`/`keywords`/`minOverlap` through to `strategy-knowledge`'s `wikiRetrieval.retrieve()`), dispatches the auditor via the existing `spawnAgents.mjs` plumbing, and applies the pure post-transformer to inject scenarios and append `## Cross-Functional Coverage Audit` to the draft.
- A `FQPO_XF_AUDIT_ENABLED` env flag (default `false` in Stage A per §7.1) gates the entire phase; `false` makes Phase 4.5 a strict no-op (no `xf_audit.json`, no plan-body changes, no new cost events). A new `isXfAuditEnabled(env = process.env)` helper lives at `skills/qa-plan-orchestrator/scripts/lib/runtimeEnv.mjs` (extending — not replacing — the existing module).
- A new `--no-xf-audit` one-shot CLI flag on `run.sh` overrides the env to `false` for a single invocation.
- The existing Phase 0 wiki-context retrieval (`runPhase.mjs:runPhase0`, the `loadRelevantKnowledge` call on lines 446–449) now passes `excludeType: 'cross_functional'`, so XF articles never leak into the Phase 4 prose-context dump. Phase 4.5 is the sole surface that knows about the reservoir.
- `run.json` (more precisely: `cost_events.jsonl` plus a sibling `xf_audit_summary.json` for §6.8 fields not covered by cost lifecycle) gains an `xf_audit_summary` block per §6.8 with: `reservoir_size`, `applied`, `already_covered`, `skipped`, `overridden_by_review` (placeholder `0`, populated by item 005), `scenarios_injected`, `cross_cut_bullets_attached`, `wall_clock_ms`, `verdict_drift_count`.
- An empty reservoir (Stage A day-0 reality: zero `published` cross-functional articles exist on disk) renders the audit section literally as `Patterns evaluated: 0` and otherwise leaves the draft byte-identical — exercised by an integration test (§6.7 "Empty reservoir (day 0)").
- A `verdict_drift_count` is computed by diffing the current run's `xf_audit.json` against the previous run's (if one exists for the same feature key) and surfaced as a Phase 5a reviewer hint via a new `run.<...>` field — not a hard gate.

This is the **largest item in the autodev backlog**. The LLM-vs-plumbing boundary is preserved: only the `qa-xf-auditor.agent.md` prompt does LLM reasoning. Every JS module added or modified in this item is either a pure transformer (validation, merging, table rendering, drift counting, keyword-bag building) or a thin I/O-at-edge dispatcher (the spawn-manifest emitter, the retrieval shell-out, the cost-event writer). The reconciliation-after-5b pass that **mutates** the audit table based on what `phase5b` removed is **item 005** territory; item 004 emits the *initial* audit table at the bottom of Phase 4.5 and an unaltered `xf_audit.json` for item 005 to read.

## 2. Acceptance criteria

Each criterion is testable by a grep, a unit test, an integration test using `mkdtempSync` real temp dirs, or a subprocess-smoke test via `spawnSync(process.execPath, ...)`. Source spec / ADR citation is parenthesized.

### Subagent file (`qa-xf-auditor.agent.md`)

1. **AC-AGENT-1:** `.github/agents/qa-xf-auditor.agent.md` exists with YAML frontmatter:
   ```yaml
   ---
   name: qa-xf-auditor
   description: Audit a draft QA plan against a retrieved cross-functional pattern reservoir. For every pattern in the reservoir, emit exactly one verdict — APPLIED, ALREADY_COVERED, or SKIPPED — with the substitution-filled scenarios (for APPLIED), the matching draft section (for ALREADY_COVERED), or the dominant skip reason (for SKIPPED).
   model: claude-sonnet-4-6
   tools:
     - Read
     - Write
   ---
   ```
   `model: claude-sonnet-4-6` per source spec §6.3 + §8.1 "Subagent runtime" + §7.1 Stage A row. Frontmatter shape mirrors `.github/agents/qa-gap-analyzer.agent.md` (item 003 AC-AGENT-1). (§6.3, §7.1, §8.1.)
2. **AC-AGENT-2:** `.claude/agents/qa-xf-auditor.agent.md` exists as a **byte-identical** mirror of the `.github/agents/` file. Plan can copy or symlink — both routes are AC-equivalent provided `git ls-tree -r HEAD --name-only` lists both paths and `diff` reports no differences. (CLAUDE.md "Spawn Subagent Pattern": "Mirror the same file to `.claude/agents/<name>.agent.md` so Claude Code can also discover it".)
3. **AC-AGENT-3 (Role section):** The prompt body (after frontmatter) opens with a one-paragraph Role statement naming the agent as "QA cross-functional auditor; not a planner, not a reviewer, not a refactorer". The Role explicitly forbids: (a) editing the draft plan directly, (b) authoring new patterns beyond what is in the supplied reservoir, (c) skipping any pattern without a verdict, (d) returning anything other than the §6.3 JSON shape, (e) inferring `applies_when` / `skip_if` clauses that are not literally present in the supplied article frontmatter. (§6.3 "The auditor MUST NOT silently ignore a pattern. Every pattern in the reservoir gets exactly one verdict.")
4. **AC-AGENT-4 (Inputs section):** The prompt enumerates the §6.2 inputs the orchestrator supplies (each named as a path or inline JSON block referenced from the prompt body):
   - `draft_plan_markdown` (the contents of `<runDir>/<feature>_qa_plan_phase4b.md` or the equivalent post-phase4b draft — the exact filename is captured via the existing `resolvePreviousDraftPath` helper; see AC-INPUTS-2).
   - `feature_context_bundle` (a JSON object with `issue_key`, `jira_summary`, `jira_description`, `jira_labels`, `jira_components`, `out_of_scope_section`, `coverage_ledger_text`, `feature_keyword_bag` — see AC-INPUTS-1).
   - `xf_reservoir` (an array of full article frontmatter+body objects from the retrieval call — each entry carries `pattern_id`, `title`, `tier`, `applies_to_keywords`, `minimum_keyword_overlap`, `applies_when`, `applies_when_logic`, `skip_if`, `target_category`, `placeholders`, `scenario_template`, `applies_to_scenarios`, `acceptance_invariants`, `priority_hint`, `body`).
   - `prior_xf_audit_json` (the previous run's `xf_audit.json` content as a string OR `null` if no prior run exists — used as background context only; the auditor does NOT consume drift signals).
   - `output_file` (path the orchestrator will read; the auditor writes `xf_audit.json` here; the auditor MAY also write `xf_injections.md` as a sibling at the same prefix per §6.4).
5. **AC-AGENT-5 (What to do — apply-or-skip rubric):** The prompt body contains a numbered sequence anchored on §6.3:
   - **Step 1**: read the draft plan in full; build a working model of what the planner intended (categories, scenarios, explicit exclusions).
   - **Step 2**: for **each** entry in `xf_reservoir`, evaluate `applies_when` against the feature context using `applies_when_logic` (`any` ⇒ any clause matches; `all` ⇒ every clause matches). Quote the matching clause(s) verbatim into the verdict's `reasoning` array.
   - **Step 3**: independently evaluate `skip_if`. If any `skip_if` clause matches, the verdict is **SKIPPED** with reason `"skip_if matched: <quoted clause>"` regardless of any `applies_when` match. Both the matched `applies_when` clauses AND the matched `skip_if` clauses appear in the reasoning (for provenance). (§6.3 "`skip_if` dominance is enforced in prompt"; ADR-0003.)
   - **Step 4**: when `skip_if` does NOT match, check whether the draft already covers the pattern's mechanism: scan the draft for prose / scenario titles addressing the same invariants (`acceptance_invariants`). If yes ⇒ **ALREADY_COVERED** with a `draft_section` field naming the section heading or scenario title.
   - **Step 5**: when `skip_if` does NOT match and the draft does NOT already cover: fill every `placeholders[]` entry with a value from feature context, citing source (e.g., `"O = 'shortcut-rename' per jira_summary line 3"`). If any placeholder is unfillable, the verdict is **SKIPPED** with reason `"placeholder <name> unfillable: <reasoning>"` (a distinct reason from `skip_if`). (§6.3 + §4.3 "Cartesian product of `cardinality: many` placeholders is capped".)
   - **Step 6**: produce scenarios. For `target_category: "cross-cut AC"`, produce zero new scenarios; instead emit a `cross_cut_attachments` array of `{scenario_match_pattern, anchor_target}` entries (one per matching draft scenario per the article's `applies_to_scenarios.{priority_min, categories, exclude_if_scenario_text_matches}` filter). For all other `target_category` values, produce 1..N filled scenarios — N is the cartesian product of `cardinality: many` placeholders, capped at the per-pattern scenario cap (default **5**, configurable via prompt embed — see AC-AGENT-6). Each scenario carries an inline `[XF-<pattern_id>]` tag prefix.
   - **Step 7**: emit the §6.3 array-of-verdicts JSON — **one verdict per reservoir entry, in the same order as the input array**. Write the JSON to `output_file`. NO commentary, NO markdown fences, NO chain-of-thought outside the JSON body.
   (§6.3 full body.)
6. **AC-AGENT-6 (Per-pattern scenario cap default 5, prompt-embedded):** The prompt contains a literal sentence `"For each APPLIED pattern, produce at most 5 scenarios — cap the cartesian product of placeholders with cardinality: many at 5 entries. Pick the highest-signal combinations first (P1 entry surfaces before P3 surfaces, etc.)."` The number `5` lives in the prompt, NOT in the article frontmatter (§6.3 "Per-pattern scenario cap (default 5) is in the auditor prompt, not in articles, to keep articles generic.") The plan author MAY parameterize the cap via a `{{scenario_cap}}` template token rendered from the orchestrator side (`buildXfAuditorPrompt`); both inlined-literal and templated routes are AC-equivalent so long as the rendered prompt contains `5` on the default path.
7. **AC-AGENT-7 (Verdict-table verbatim copy):** The prompt body contains a verbatim copy of the §6.3 verdict rubric — three labels with their conditions (APPLIED / ALREADY_COVERED / SKIPPED) — and the §6.3 list of allowed SKIPPED reasons (`"skip_if matched: <quoted clause>"`, `"out-of-scope per draft §<section>: <quote>"`, `"keyword threshold met but applies_when did not: <reason>"`, `"placeholder <name> unfillable: <auditor's reasoning>"`, `"target section absent from draft: <target_category>"`). The auditor's emitted `reason` string MUST start with exactly one of these five literal prefixes — the post-transformer enforces this (AC-TRANSFORM-5). (§6.3 SKIPPED reasons.)
8. **AC-AGENT-8 (Output schema verbatim):** The prompt contains a verbatim §6.3-derived JSON schema for the output file (`xf_audit.json`). Shape:
   ```jsonc
   {
     "schema_version": 1,
     "feature_key": "BCDA-9155",
     "reservoir_size": 18,
     "verdicts": [
       {
         "pattern_id": "xf_lifecycle_reentry_after_state_change",
         "verdict": "APPLIED",                             // APPLIED | ALREADY_COVERED | SKIPPED
         "target_category": "Regression / Known Risks",    // 10-layer enum OR "cross-cut AC"
         "reasoning": ["applies_when matched: \"feature mutates the dossier/shortcut state machine\""],
         "placeholders_filled": [{ "name": "O", "value": "...", "source": "jira_summary line 3" }],
         "scenarios": [
           {
             "priority": "P1",
             "title": "[XF-xf_lifecycle_reentry_after_state_change] Re-enter from Home after Convert",
             "body": "...",                                // scenario body, markdown
             "acceptance_invariants": ["..."]
           }
         ],
         "cross_cut_attachments": null,                    // populated only when target_category == "cross-cut AC"
         "already_covered_at": null,                       // populated only when verdict == ALREADY_COVERED
         "reason": null                                    // populated only when verdict == SKIPPED; one of the 5 prefixed strings
       }
       // ... exactly reservoir.length entries, in input order
     ]
   }
   ```
   "No commentary, no markdown fences" instruction matches the byte-identical sentence from `.github/agents/qa-plan-eval-case-runner.agent.md` ("Do not add commentary, summaries, or markdown fences."). (§6.3 + §6.4 + §8.1 "Subagent runtime"; `qa-plan-eval-case-runner.agent.md` is the boilerplate source.)
9. **AC-AGENT-9 (Optional `xf_injections.md` sidecar):** Per §6.4, the auditor MAY emit a sibling `xf_injections.md` next to `xf_audit.json` containing only the new scenarios in markdown form (one block per APPLIED pattern, each prefixed with a `<!-- target_category: <enum> -->` HTML comment so the post-transformer can route insertions deterministically). The prompt notes this artifact is **optional** — the post-transformer can rebuild it from `xf_audit.json` if absent (AC-TRANSFORM-7). (§6.4.)
10. **AC-AGENT-10 (No forbidden tokens in agent file):** Neither copy of `qa-xf-auditor.agent.md` contains any string from the seed `forbidden-tokens.txt` list (case-insensitive): `personal view, dark mode, ios, image, dossier, shortcut, library mobile, selkey`. Item 003 added the seed-list file under `skills/qa-plan-gap-miner/`; item 004's QPO-side `noFeatureCoupling.test.mjs` (and its seed list) ships in **item 005**, not here. This AC is enforced at PR-author-time by reading the existing `skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt` and grepping the agent file. Verifiable by a one-line test: `bash -c "grep -ciFf skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt .github/agents/qa-xf-auditor.agent.md"` returns `0`. (§9 invariant; §8.1 "Forbidden-tokens guard" — agent prompt files are out of scope for the guard test itself per item 003 AC-GUARD-3, but author-time discipline still applies.)

### Environment flag + CLI flag

11. **AC-ENV-1:** `skills/qa-plan-orchestrator/scripts/lib/runtimeEnv.mjs` exports a new pure function `isXfAuditEnabled(env = process.env)` returning `true | false`. Default is **`false`** in Stage A (§7.1 Stage A row "behind `FQPO_XF_AUDIT_ENABLED` env flag (default `false` in Stage A)"). Logic:
    - `env.FQPO_XF_AUDIT_ENABLED` value `"true"` (case-insensitive) ⇒ `true`.
    - Value `"1"` ⇒ `true`.
    - Any other non-empty value ⇒ `false`.
    - Empty / unset ⇒ `false` (Stage A default).
    Pure: no I/O, no time read; deterministic on `env`. (§7.1 Stage A row; §7.4 "Flip `FQPO_XF_AUDIT_ENABLED` default to `true` via a one-line change to `isXfAuditEnabled()`" — Stage D consideration is OUT of scope here, but the function shape is designed so Stage D's flip is a literal one-line edit.)
12. **AC-ENV-2:** `runtimeEnv.mjs` also exports `isXfAuditDisabledByCli(env = process.env)`: returns `true` iff `env.FQPO_XF_AUDIT_DISABLED_BY_CLI` is `"true"` (case-insensitive) or `"1"`. The bash `run.sh` sets this env var when `--no-xf-audit` is parsed (see AC-ENV-3). The composite gate used by Phase 4.5 dispatch is `isXfAuditEnabled(env) && !isXfAuditDisabledByCli(env)`; both helpers are pure. Pure: same discipline as AC-ENV-1.
13. **AC-ENV-3:** `skills/qa-plan-orchestrator/scripts/run.sh` parses a new long flag `--no-xf-audit`. Behavior:
    - When present, `run.sh` exports `FQPO_XF_AUDIT_DISABLED_BY_CLI=true` and proceeds. The env-var value persists for the lifetime of the `run.sh` process (and any child Node invocations).
    - Flag appearing anywhere in the argv parse loop (before or after `<ISSUE_KEY>`) is accepted, mirroring `--dry-run` / `--resume` handling at `run.sh` lines 43–66.
    - Combined with `--resume`: also accepted (idempotent per-invocation flag — the persisted `xf_audit.json` from a prior run is NOT auto-deleted; see AC-DISPATCH-5).
    - Documented in `usage()` block as `--no-xf-audit          One-shot opt-out of Phase 4.5 (overrides FQPO_XF_AUDIT_ENABLED for this run).`
    Verifiable by subprocess test: `run.sh --no-xf-audit BCDA-test` exits 0 on a fixture, sets the env var, and Phase 4.5 short-circuits even when `FQPO_XF_AUDIT_ENABLED=true` is exported in the parent shell. (§7.1 Stage A row "`--no-xf-audit` CLI flag on `run.sh`"; §8.1 OQ-1 resolution.)
14. **AC-ENV-4:** `.env.example` at the repo root gains a new section after the `Subagent Runtime` block (lines 67–71 today):
    ```
    # -- qa-plan-orchestrator XF Audit (Phase 4.5) -------------------------------
    # Default: false (Stage A — opt-in). Set to true to enable Phase 4.5 cross-
    # functional audit, which retrieves the XF reservoir via strategy-knowledge
    # and dispatches qa-xf-auditor to inject [XF-<pattern_id>] scenarios into
    # the plan draft. See docs/superpowers/specs/2026-05-21-qa-plan-cross-
    # functional-augmentation-design.md §6.
    FQPO_XF_AUDIT_ENABLED=false
    ```
    The flag and default value match AC-ENV-1. The block is purely additive — no existing lines in `.env.example` are modified. (§7.1 Stage A row "documented in `.env.example`".)
15. **AC-ENV-5 (Backward-compatibility no-op):** With `FQPO_XF_AUDIT_ENABLED=false` (the Stage A default), an end-to-end QPO run on any fixture produces a `qa_plan_final.md` that is byte-identical to the post-003 baseline. **No** new files (`xf_audit.json`, `xf_injections.md`, `xf_audit_summary.json`) are written to the run dir. **No** new sections (`## Cross-Functional Coverage Audit`) appear in the draft at any phase. **No** new `cost_events.jsonl` entries for `phase4_5` are emitted. Verifiable by `git diff` against a snapshotted post-003 fixture run. (§7.1 Stage A exit gate "`FQPO_XF_AUDIT_ENABLED=false` is a no-op on QPO (Phase 4.5 skipped entirely)"; MASTER-SPEC Acceptance criterion #3.)

### Phase 0 `--exclude-type cross_functional` integration

16. **AC-P0-1 (facade thread-through):** `lib/wiki-retrieval.mjs` (the repo-root facade used by QPO Phase 0) is extended to accept and forward four new `opts` fields to the underlying `retrieve()` call: `excludeType`, `keywords`, `minOverlap`, `includeUniversal`. The function signature in the JSDoc is updated; the destructured `opts` block (line 35–43 today) gains the four new fields with safe defaults (`undefined`, `undefined`, `undefined`, `false`); and the `retrieve(resolvedDir, query, { limit, type, includeDeprecated, minScore })` call on line 85 is extended to also pass `excludeType, keywords, minOverlap, includeUniversal`. This is the **single integration point** that item 002 did NOT cover — item 002 added the fields to `wikiRetrieval.mjs` (the strategy-knowledge-internal engine) but not to the repo-root facade. (§6.2 "Phase 0 retrieval scoping"; §8.1 "Phase 0 vs Phase 4.5 retrieval separation"; item 002 OQ-3.)
17. **AC-P0-2 (Phase 0 call site):** `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:runPhase0` is modified at the `loadRelevantKnowledge(...)` call site (lines 446–449 today). The opts argument gains `excludeType: 'cross_functional'`. No other change to `runPhase0` is required. After this edit, no article whose `type` is `cross_functional` can appear in `<runDir>/context/wiki_knowledge_<featureId>.md`. Verifiable by an integration test that seeds two articles (one `domain`, one `cross_functional`) and asserts the Phase 0 artifact contains the `domain` entry and NOT the `cross_functional` entry. (§6.2 "Phase 0 retrieval scoping"; §8.1 "Phase 0 vs Phase 4.5 retrieval separation".)
18. **AC-P0-3 (backward compat — pre-existing Phase 0 behavior unchanged on `domain` + `operational` corpora):** When the knowledge dir contains zero `cross_functional` articles (Stage A reality on day 0), the Phase 0 artifact `wiki_knowledge_<featureId>.md` is byte-identical to the post-003 baseline. The new `excludeType` opt is additive: passing it with a value that has zero entries to exclude is a no-op. Verifiable by snapshotting an existing Phase 0 fixture run pre- and post-004. (Item 002 AC-CB-2 backward-compat invariant extended; MASTER-SPEC Acceptance criterion #3.)
19. **AC-P0-4 (facade tests):** A new unit test `lib/tests/wiki-retrieval.excludeType.test.mjs` covers AC-P0-1 with an injected synthetic catalog: pass `excludeType: 'cross_functional'` and assert no `cross_functional` entries appear in the returned `articles`. Pass `excludeType: 'domain'` and assert symmetric behavior. (Mirrors item 002 AC-T-2 discipline.) The file is added under `lib/tests/` per CLAUDE.md test-location rules.

### Phase 4.5 inputs builder

20. **AC-INPUTS-1 (feature keyword bag):** A new pure module `skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs` exports `buildFeatureKeywordBag({ jiraLabels, jiraComponents, phase1Keywords })` returning a `Set<string>` of lowercased non-alphanumeric-split tokens. The tokenizer rules MUST match ADR-0002 exactly (lowercased ASCII, regex `/[^a-z0-9]+/`, distinct-set). The module MAY `import { tokenize } from '../../../strategy-knowledge/scripts/lib/tokenBagOverlap.mjs'` (item 002 surface) — relative cross-skill import — to avoid re-implementing the rules. Pure: no fs, no env, no time read. (§6.2 "Feature keyword bag (see ADR-0002): union of Jira labels ∪ Jira components ∪ keywords emitted by Phase 1 Source-Family Analysis. Lowercased, split on non-alphanumeric characters into single tokens."; ADR-0002.)
21. **AC-INPUTS-2 (draft plan path resolution):** A new pure helper in the same module — `resolvePhase4DraftPath(featureId, runDir)` — returns the path to the draft Phase 4.5 reads: `<runDir>/<featureId>_qa_plan_phase4b.md` (the file `runSpawnPhase('phase4b', ...)` writes via `seedOutputDraftCopy` + the agent's output_draft_path; verified by reading `runPhase.mjs:163-167` and the `agent.outputDraftPath` plumbing). The exact filename string is captured by reusing the existing `resolvePreviousDraftPath(state.task, runDir, 'phase4b')` helper if it exists; otherwise the new helper hard-codes the `phase4b` convention. **Open question 1** flags the precise filename for the plan author to confirm.
22. **AC-INPUTS-3 (out-of-scope guards parser):** A new pure helper `parseExplicitExclusions(draftMarkdown)` extracts the body of the `## Explicit Exclusions` section (if present) into a string. When absent, returns `null`. The auditor consumes this as `feature_context_bundle.out_of_scope_section`. Behavior:
    - The function locates the first occurrence of a level-2 heading matching `/^##\s+Explicit Exclusions\s*$/m`.
    - It captures everything from that heading (exclusive) up to (but not including) the next level-2 heading OR the end of the file.
    - On a section-name mismatch (e.g., the existing draft template uses `## Out of Scope / Assumptions` per `qaPlanValidators.mjs` line 125), the parser returns `null` for `## Explicit Exclusions` AND **also** attempts `## Out of Scope / Assumptions` as a fallback heading. The first heading that matches wins. Plan author confirms via an OQ which heading the existing template uses (see Open question 2).
    Pure: no fs, no allocation beyond string slicing. (§6.2 "Out-of-scope guards parsed from draft's '## Explicit Exclusions' section.")
23. **AC-INPUTS-4 (coverage ledger path):** The bundle includes `coverage_ledger_text` — the text content of `<runDir>/context/coverage_ledger_<featureId>.md` (the existing artifact written by `coverageLedger.mjs`). Reading is done at the I/O edge (`buildXfAuditorInputsToFs`); the path-resolution function is pure. When the ledger is absent (which happens in `EVAL_FIXTURES_DIR` mode), `coverage_ledger_text` is `null` — the auditor must tolerate `null` for this field. (§6.2 "Coverage ledger from Phase 2 (so auditor knows what the planner intended).")
24. **AC-INPUTS-5 (prior xf_audit.json):** Path is `<runDir>/xf_audit.json`. Read at the I/O edge; if absent, the bundle's `prior_xf_audit_json` field is `null`. **The auditor receives this for context only**; the orchestrator separately computes `verdict_drift_count` from this same file plus the new run's `xf_audit.json` (AC-DRIFT-1). (§6.2 "Previous run's `xf_audit.json` (if it exists for this feature) for verdict-drift detection.")
25. **AC-INPUTS-6 (bundle builder):** A pure module `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs` exports `buildXfAuditorInputs(ctx)` returning the §6.2 feature_context_bundle object. `ctx` is `{ issueKey, jiraSummary, jiraDescription, jiraLabels, jiraComponents, draftMarkdown, coverageLedgerText, priorXfAuditJson, phase1Keywords }`. Pure: composes outputs of `buildFeatureKeywordBag` + `parseExplicitExclusions`. No fs, no env. Returns:
    ```js
    {
      issue_key: '<key>',
      jira_summary: '<string>',
      jira_description: '<string>',
      jira_labels: ['...'],
      jira_components: ['...'],
      out_of_scope_section: '<string-or-null>',
      coverage_ledger_text: '<string-or-null>',
      feature_keyword_bag: ['...sorted lowercased tokens...']      // serialized as a sorted array, not a Set, for JSON-stable shape
    }
    ```
    The keyword-bag is serialized as a **sorted alphabetical array** (not a Set, not insertion-order) so the JSON is byte-identical across runs given identical inputs — important for drift detection. (§6.2 inputs 1+2; ADR-0002 determinism.)
26. **AC-INPUTS-7 (Phase 1 keywords source):** The `phase1Keywords` input to `buildFeatureKeywordBag` comes from a Phase 1 artifact. Plan author identifies the precise file (likely `<runDir>/context/source_family_analysis_<featureId>.md` or a sibling JSON; verifiable by reading Phase 1's `postValidatePhase1` and the `spawnPhase1Agents` outputs). When the artifact is absent OR yields zero keywords (eval mode), the bag degenerates to `jiraLabels ∪ jiraComponents` tokenized — still deterministic and non-empty given Jira labels. (§6.2 input 2 "keywords emitted by Phase 1 Source-Family Analysis"; flagged as Open question 3 for the plan author to confirm the exact file shape.)
27. **AC-INPUTS-8 (input determinism):** Calling `buildXfAuditorInputs` twice with identical `ctx` returns objects whose `JSON.stringify(...)` outputs are byte-identical. Tests assert this by capturing the JSON string twice and comparing. (ADR-0002 "Retrieval is debuggable, fast, and identical across runs." — extended to inputs.)

### Phase 4.5 retrieval call

28. **AC-RETRIEVE-1 (programmatic retrieval surface):** Phase 4.5 retrieves the XF reservoir via the **programmatic** `loadRelevantKnowledge(...)` API in `lib/wiki-retrieval.mjs` (the facade extended by AC-P0-1), **not** by shelling out to `bash skills/strategy-knowledge/scripts/run.sh retrieve --type cross_functional ...`. Rationale:
    - QPO already imports `loadRelevantKnowledge` from this module (line 443 in `runPhase.mjs:runPhase0`).
    - Programmatic call avoids subprocess startup cost (≤ 10 ms vs ≤ 200 ms) and is testable with `mkdtempSync` real temp dirs.
    - Item 002 explicitly designed `opts.{excludeType, keywords, minOverlap, includeUniversal}` for exactly this consumer (item 002 AC-WR-1..7).
    - The §6.2 spec example shows a CLI invocation as illustration; it does not mandate the orchestrator-side mechanism. §8.1 "Phase 0 vs Phase 4.5 retrieval separation" is silent on shell-vs-import.
    The CLI invocation in §6.2 ("`bash skills/strategy-knowledge/scripts/run.sh retrieve --type cross_functional --status published --keywords ...`") is treated as an **operator-debugging surface**, not as the orchestrator's runtime path. (§6.2; §8.1; item 002 AC-WR-1..7.)
29. **AC-RETRIEVE-2 (retrieval opts):** The call is:
    ```js
    const reservoirResult = await loadRelevantKnowledge({
      queryTexts: [],                            // intentionally empty — token-bag only
      type: 'cross_functional',
      keywords: featureKeywordBag,               // Set<string> from AC-INPUTS-1
      minOverlap: 2,                             // hard-coded; matches §6.2 example
      includeUniversal: true,                    // hard-coded; matches §6.2 example
      includeDeprecated: false,                  // hard-coded; only :published is fetched per §6.2 "--status published"
      limit: 100,                                // generous default; reservoir is bounded by promoted articles
    })
    ```
    Notes:
    - `--status published` filtering: item 002 did NOT add a `--status` flag to the engine (item 002 OQ-3 "out of scope"). Until item 002 adds it (or a follow-up does), the engine's existing default behavior — `includeDeprecated: false` filters deprecated but does NOT distinguish draft from published — means the reservoir MAY include `status: draft` entries. **This is acceptable in Stage A** because gap-miner emits drafts and no human promotion has occurred yet; on day 0 the entire reservoir is empty regardless. The post-transformer surfaces this as a one-line warning in the audit table if any returned article has `status: 'draft'` (AC-TRANSFORM-12). Plan author flags this as Open question 4.
    - `limit: 100` is a safety cap; if the reservoir grows past 100 promoted articles before Stage D, the limit is bumped — out of scope here.
    (§6.2 retrieval call shape; §8.1 "Auditor cost & latency".)
30. **AC-RETRIEVE-3 (empty-reservoir result):** When the retrieval returns `{ articles: [], rejectedArticles: [], warnings: [...], status: 'ok' | 'unavailable' }`, Phase 4.5 proceeds to a degenerate happy path: it writes `xf_audit.json` with `{ schema_version: 1, feature_key: '<key>', reservoir_size: 0, verdicts: [] }`, appends `## Cross-Functional Coverage Audit\n\nPatterns evaluated: 0\n` to the draft (no tables), and exits cleanly. **NO subagent dispatch occurs** when reservoir is empty — this saves cost and avoids LLM round-trips on the day-0 trivial path. (§6.7 "Empty reservoir (day 0)" — "Auditor receives no patterns; audit section renders literal 'Patterns evaluated: 0'; plan otherwise unchanged. No special-case code." — note: "no special-case code" refers to no special-case in the *plan body* / agent prompt; the orchestrator-side short-circuit to skip the LLM call when reservoir is empty IS a legitimate cost-saving optimization that does not change visible behavior.)
31. **AC-RETRIEVE-4 (retrieval status degradation):** When `loadRelevantKnowledge` returns `status: 'unavailable'` (catalog missing, strategy-knowledge module not installed, etc.), Phase 4.5 logs a single warning line `[phase4.5] reservoir unavailable: <warning>` to stdout, writes `xf_audit.json` as `{ ..., reservoir_size: 0, verdicts: [], reservoir_status: 'unavailable' }`, and proceeds as if the reservoir were empty (AC-RETRIEVE-3). Phase 4.5 does NOT throw — degradation is graceful, mirroring Phase 0's existing `try { ... loadRelevantKnowledge } catch { /* non-fatal */ }` discipline at `runPhase.mjs:443-466`. (§6.7 "Empty reservoir (day 0)" applies to this case too; CLAUDE.md FP "Separate pure logic from effects" — failure paths surface as data, not exceptions.)

### Subagent dispatch glue

32. **AC-DISPATCH-1 (prompt builder):** A pure module `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs` exports `buildXfAuditorPrompt({ draftMarkdown, featureContextBundle, reservoir, priorXfAuditJson, outputFile, scenarioCap })` returning a string. The prompt embeds:
    - the §6.3 Role + What-to-do steps verbatim (or close-to-verbatim — plan author may polish phrasing without changing semantics),
    - the verdict-rubric table (AC-AGENT-7),
    - the output schema (AC-AGENT-8),
    - the `scenarioCap` sentence (default 5; AC-AGENT-6),
    - the `feature_context_bundle` JSON,
    - the `xf_reservoir` JSON (entire reservoir in one block per §6.3 "Invoked once per Phase 4.5 with the entire reservoir in one prompt (single batched call)"),
    - `prior_xf_audit_json` content (or the literal string `"null"` when no prior run exists),
    - the `output_file` path,
    - the "no commentary, no markdown fences" instruction (byte-identical sentence from `qa-plan-eval-case-runner.agent.md`).
    Pure: takes plain inputs, returns a string; no fs, no LLM. Tests assert the prompt's substring shape (rubric present, schema present, "no markdown fences" present, reservoir embedded as JSON), not its rhetorical quality. (§6.3; §6.4; §8.1 "Auditor cost & latency".)
33. **AC-DISPATCH-2 (dispatcher reuse):** Phase 4.5 dispatch uses the existing `runSingleAgent(agentId, prompt, outputFile, { phaseId: 'phase4_5', agentName: 'qa-xf-auditor' })` from `spawnAgents.mjs`. The dispatcher logic — orchestrator-mode short-circuit + `OrchestratorSpawnSignal` throwing — is **reused unchanged**. The `agentId` MUST be feature-scoped (e.g., `xf-audit-${featureId}-${nowCompact}`) so per-feature manifest paths don't collide. Verifiable by grep: `runSingleAgent` is the only dispatch primitive called from Phase 4.5; no `runSourceFamilyAgents`, no direct `callBridge`. (§6.3 "single batched call"; `spawnAgents.mjs:runSingleAgent`.)
34. **AC-DISPATCH-3 (manifest emission via OrchestratorSpawnSignal):** Under `SPAWN_BRIDGE=orchestrator`, `runSingleAgent` throws `OrchestratorSpawnSignal` with the manifest path; `runPhase.mjs:runPhaseCli` catches the signal (line 290–293 today) and emits `SPAWN_MANIFEST: <path>` to stdout. The outer `run.sh` detects the magic string (line 119) and exits 0; the orchestrator dispatches the subagent; the user re-runs with `--resume`. **No new dispatch code path** is added — the existing pipeline is exercised by the new Phase 4.5 entry. Verifiable by an integration test using `SPAWN_BRIDGE=orchestrator` that captures the `SPAWN_MANIFEST:` line and confirms the manifest file shape (the manifest contains `requests[0].openclaw.agentName === 'qa-xf-auditor'`, `args.task === <prompt>`, `args.output_file === '<runDir>/xf_audit.json'`).
35. **AC-DISPATCH-4 (resume-after-dispatch detection):** On `--resume`, Phase 4.5 reads `<runDir>/xf_audit.json` first. If present and well-formed (per the AC-TRANSFORM-* validations), the LLM dispatch is skipped — the existing output is processed directly into the post-transformer. If absent, the phase emits the manifest as in AC-DISPATCH-3. This mirrors the `readExistingOutputIfReady` pattern in `spawnAgents.mjs:30-37`. (§6.7 "Subagent timeout / failure: Phase 4.5 fails loudly; user re-runs with --resume.")
36. **AC-DISPATCH-5 (timeout):** Per §6.8, the auditor call has a **90-second timeout**. The existing `runOneAgent` accepts `opts.timeout` at `spawnAgents.mjs:53`; Phase 4.5 passes `{ timeout: 90_000 }`. Under `SPAWN_BRIDGE=orchestrator`, the timeout is enforced by the outer orchestrator (not by `runSingleAgent`, which short-circuits via the signal); a comment in the dispatch code records this. (§6.8 "Timeout: 90s for the single batched auditor call; failure leaves the phase unwritten and the user re-runs with --resume.")
37. **AC-DISPATCH-6 (subagent runtime parity):** Phase 4.5 dispatch works under both `SUBAGENT_RUNTIME=copilot` (via the existing manifest path with `agentName: 'qa-xf-auditor'`) and `SUBAGENT_RUNTIME=claude` (via the Agent-tool dispatch path the parent CLI session executes after seeing `SPAWN_MANIFEST:`). The dispatch code is runtime-agnostic — the agent file's `model: claude-sonnet-4-6` frontmatter is the source of truth and is respected by both runtimes per CLAUDE.md "The `model:` field in `.agent.md` is only respected when invoked by `agentName`". (§8.1 "Subagent runtime"; CLAUDE.md "Spawn Subagent Pattern".)
38. **AC-DISPATCH-7 (failure path):** When the subagent fails — either `OrchestratorSpawnSignal` is never re-resolved (`<runDir>/xf_audit.json` never appears on `--resume`) or the output is malformed (post-transformer schema validation fails per AC-TRANSFORM-2..5) — Phase 4.5 throws with an **operator-actionable** error. The error message names the expected file path, the feature key, and a one-line "re-run with `--resume`" hint. Phase 4.5 does NOT silently degrade and does NOT auto-fall-through to "treat as empty reservoir". (§6.7 "Subagent timeout / failure: Phase 4.5 fails loudly; user re-runs with --resume. Plan never silently ships without audit.")

### Post-subagent transformer (pure, no LLM)

39. **AC-TRANSFORM-1 (module split):** A pure module `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs` exports the pure planner — `applyXfAudit({ auditJson, reservoir, draftMarkdown, priorAuditJson, now })` returning `{ writes: [...], appendsToDraft: [{ section, content }, ...], summary: {...}, errors: [...] }`. The fs caller (e.g., a thin sibling `applyXfAuditToFs.mjs`) executes the writes. (CLAUDE.md FP "Separate pure logic from effects".) The same module exports the small helpers listed in AC-TRANSFORM-2..10 — each pure, each individually unit-testable.
40. **AC-TRANSFORM-2 (schema validation — length & uniqueness):** The pure helper `validateAuditShape(auditJson, reservoir)` returns `{ ok: true } | { ok: false, errors: [...] }`. It enforces:
    - `auditJson.schema_version === 1`,
    - `auditJson.feature_key` is a non-empty string,
    - `auditJson.reservoir_size === reservoir.length`,
    - `Array.isArray(auditJson.verdicts) && auditJson.verdicts.length === reservoir.length` (catches the §6.3 "silent drop" failure mode),
    - every verdict's `pattern_id` matches the same-index reservoir entry's `pattern_id` (in-order pairing; catches the "agent reordered the array" failure mode),
    - no duplicate `pattern_id` across verdicts.
    (§6.3 "The post-transformer validates `len(verdicts) == len(reservoir)` and fails the phase if not."; §6.5 step 1.)
41. **AC-TRANSFORM-3 (schema validation — verdict enum):** Every `verdict.verdict` is exactly one of `APPLIED | ALREADY_COVERED | SKIPPED`. Any other value is a hard error. (§6.3 "exactly one verdict".)
42. **AC-TRANSFORM-4 (`target_category` enum validation):** Every `verdict.target_category` is exactly one of the 10 canonical layers from `qaPlanValidators.mjs:115-126` (`EndToEnd`, `Core Functional Flows`, `Error Handling / Recovery`, `Regression / Known Risks`, `Compatibility`, `Security`, `i18n`, `Accessibility`, `Performance / Resilience`, `Out of Scope / Assumptions`) **OR** the special string `"cross-cut AC"`. The transformer imports the `CANONICAL_TOP_LAYERS` array from `qaPlanValidators.mjs` (which already exports it implicitly via `ALLOWED_TOP_LAYERS` on line 130) — or, if not exported, item 004 adds a new export `export const CANONICAL_TOP_LAYERS = [...]` and the transformer imports it. (§4.3 "`target_category` is an enum"; §6.5 step 1; §8.1 "`target_category` semantics".)
43. **AC-TRANSFORM-5 (SKIPPED reason prefix validation):** Every `SKIPPED` verdict's `reason` field starts with **exactly one** of the five §6.3 literal prefixes (AC-AGENT-7). The transformer enforces this via `startsWith` checks; a mismatch is a hard error. (§6.3 SKIPPED reason rubric.)
44. **AC-TRANSFORM-6 (XF-tag well-formedness):** Every emitted scenario whose `title` contains `[XF-...]` follows the pattern `[XF-<pattern_id>]` where `<pattern_id>` is a `snake_case_slug` matching `/^xf_[a-z0-9_]+$/`. Plan author may relax to `/^xf[-_][a-z0-9_-]+$/` if existing template articles use dashed slugs — recorded as Open question 5 (slug discipline already settled by item 003 AC-AGENT-3 step 4 as "lowercase snake_case", so `^xf_[a-z0-9_]+$` is the prescriptive form). (§6.5 step 1 "`[XF-<pattern_id>]` tags well-formed".)
45. **AC-TRANSFORM-7 (scenario merging into canonical-layer sections):** A pure helper `mergeInjections(draftMarkdown, scenariosByCategory)` returns the new draft markdown. Logic per §6.5 step 2:
    - For each `target_category` in the audit verdicts (excluding `"cross-cut AC"`):
      - Locate the matching `## <target_category>` section in the draft via the regex `/^##\s+<escaped_category>\s*$/m`.
      - If present, append the scenarios to the **end** of that section (immediately before the next `## ` heading or end-of-file), preserving the existing list-bullet style and indentation (the draft uses `- <Label>` for layer headers and `* <P?> ` for scenarios at indent-8 per `qaPlanValidators.mjs:25-50` and `phase4b.mjs:46-47`).
      - If absent, **auto-create** the section at its canonical position (the canonical order is the same as `CANONICAL_TOP_LAYERS` array order from AC-TRANSFORM-4). Insertion is between the section whose canonical order is one less and the section whose canonical order is one more. If neither anchor exists in the draft, append at the very end (defensive).
    Pure: no fs, returns a new string. (§6.5 step 2 "auto-create it at its canonical position"; §8.1 "Missing target section"; §6.6 "Auto-created sections (target layer absent from draft) appear at their canonical position".)
46. **AC-TRANSFORM-8 (cross-cut AC bullets):** For each verdict whose `target_category === "cross-cut AC"` and `verdict === "APPLIED"`, the transformer:
    - Iterates the verdict's `cross_cut_attachments` array.
    - For each attachment, locates the matching scenario in the draft by `scenario_match_pattern` (the auditor's stable scenario identifier — typically the scenario's full title line).
    - Appends a single anchored bullet `[XF-<pattern_id> applies](#xf-<pattern_id>)` immediately after the scenario's title, indented to the scenario's child-level (one level deeper than the title bullet).
    - The anchor target `xf-<pattern_id>` lives in the audit-table row, attached via the standard markdown anchor `<a id="xf-<pattern_id>"></a>` (AC-TRANSFORM-9).
    Pure: returns new draft string. (§6.5 step 2 "Cross-cut AC patterns"; §6.6 "Cross-cut ACs ... appear as an anchored one-line bullet `[XF-CONSOLE-CLEAN applies](#xf-console-clean)` to prevent line-bloat.")
47. **AC-TRANSFORM-9 (audit table append):** A pure helper `renderAuditTable(verdicts, reservoir, options)` returns the markdown for `## Cross-Functional Coverage Audit`. Structure exactly mirrors the §6.5 step 3 example:
    ```markdown
    ## Cross-Functional Coverage Audit

    The orchestrator evaluated <reservoir_size> patterns from the cross-functional reservoir against
    this feature. <applied> applied, <already_covered> already covered, <skipped> skipped.

    ### Applied ([XF] tags injected)
    | Pattern | Reason it applies | Scenarios added | Target section |
    | --- | --- | --- | --- |
    | <a id="xf-<pattern_id>"></a>[XF-<PATTERN_ID>] | <quoted applies_when clause> | <N> | <target_category> |

    ### Already covered (audit-trail only)
    | Pattern | Where the draft already covered it |
    | --- | --- |
    | <a id="xf-<pattern_id>"></a>[XF-<PATTERN_ID>] | <draft_section> |

    ### Skipped (with reason)
    | Pattern | Skip reason |
    | --- | --- |
    | <a id="xf-<pattern_id>"></a>[XF-<PATTERN_ID>] | <reason> |
    ```
    Each pattern row carries the `<a id="xf-<pattern_id>"></a>` anchor inline (so the cross-cut bullets click through per §6.6). The section is inserted **before** `## Journey Synthesis Table` (per §6.5 step 3 "near the end of the plan (before 'Journey Synthesis Table')"); when the draft does not contain `## Journey Synthesis Table`, the audit section appends at end-of-file. (§6.5 step 3; §6.6 "The audit-table row for each pattern carries `<a id=\"xf-<pattern_id>\"></a>`".)
48. **AC-TRANSFORM-10 (`Patterns evaluated: 0` empty path):** When `verdicts.length === 0` (empty reservoir per AC-RETRIEVE-3 or no entries returned), `renderAuditTable` returns exactly:
    ```markdown
    ## Cross-Functional Coverage Audit

    Patterns evaluated: 0
    ```
    No tables, no further prose. (§6.7 "Empty reservoir (day 0)".)
49. **AC-TRANSFORM-11 (inline `[XF-<id>]` tags on ALREADY_COVERED):** For each verdict with `verdict === "ALREADY_COVERED"`, the transformer **does not modify the body** of the matched draft section (the auditor's `already_covered_at` field names it, but the inline tagging in the matched scenario itself is left to a future enhancement). The audit-table row's "Where the draft already covered it" column carries the section/scenario name. (§6.6 "Existing scenarios get inline `[XF-<pattern_id>]` tags where the auditor said 'already covered' — traceability without content change." — the spec calls for inline tags, but item 004 SCOPES THIS to the audit-table row only; appending inline tags to existing scenarios is risky without a robust scenario-locator, and the audit-table anchor + the verdict's `already_covered_at` field gives full traceability for review. Plan author may extend to inline tagging if a clean locator exists — flagged as Open question 6.)
50. **AC-TRANSFORM-12 (draft-article warning):** When the reservoir contains any article with `status: 'draft'` (Stage A reality where item 003's gap-miner emits drafts and no promotion has occurred), `renderAuditTable` prepends a one-line warning above the table:
    ```markdown
    > **NOTE (Stage A):** This audit included <N> draft-status articles. Promote them via human review before relying on the audit in production.
    ```
    Pure-helper input is the reservoir array (which carries `status` per item 001 catalog-entry shape). The warning is suppressed when zero drafts are present. (Open question 4 supporting context; defensive.)
51. **AC-TRANSFORM-13 (idempotent re-runs):** Calling `applyXfAudit` twice with identical inputs (`auditJson`, `reservoir`, `draftMarkdown`, `priorAuditJson`, `now`) returns objects whose `JSON.stringify(...)` is byte-identical. Furthermore, when the post-transformer's output draft is fed back as input to a second `applyXfAudit` call (simulating a `--resume`), the result is byte-identical to the first call's output draft — i.e., re-applying the same audit to a draft that already contains the audit section is a no-op. The transformer detects an existing `## Cross-Functional Coverage Audit` section and **replaces** it with the freshly rendered one (not appending a second copy). (§6.7 implicit; CLAUDE.md FP "Immutability" + "Determinism".)

### Verdict-drift detection

52. **AC-DRIFT-1 (drift counter):** A pure helper `countVerdictDrift(currentAuditJson, priorAuditJson)` returns an integer ≥ 0:
    - When `priorAuditJson` is `null` (no prior run), returns `0`.
    - When `priorAuditJson.verdicts.length !== currentAuditJson.verdicts.length` (reservoir grew or shrank), returns the absolute difference in verdict count as a coarse drift signal (which is acceptable — the auditor is meant to be stable across same-reservoir runs; reservoir change is signal too).
    - Otherwise, counts pairs `(prior, current)` with matching `pattern_id` where `prior.verdict !== current.verdict`. Returns the count.
    Pure: no fs, no time. (§6.5 step 4 "Compare with previous run's `xf_audit.json` (if present); count verdicts that flipped since last run".)
53. **AC-DRIFT-2 (drift surfaced as Phase 5a hint):** Phase 4.5 writes `verdict_drift_count` into the `xf_audit_summary.json` (per AC-TEL-1). Phase 5a does NOT consume this as a hard gate; reading it is the QA reviewer's discretion. The transformer ALSO appends a one-line note to the audit table when drift is non-zero:
    ```markdown
    > **Hint for Phase 5a reviewer:** <N> verdict(s) flipped since the previous run; investigate before approving.
    ```
    The note appears under the section opener, above the three tables, suppressed when `drift === 0`. (§6.5 step 4 "surface as a Phase 5a reviewer hint (`verdict_drift_count`)"; §6.7 "Verdict drift across runs — Not a hard gate.")

### Telemetry (`xf_audit_summary`)

54. **AC-TEL-1 (`xf_audit_summary.json` artifact):** Phase 4.5 emits `<runDir>/xf_audit_summary.json` after the post-transformer completes. Shape mirrors §6.8 exactly:
    ```jsonc
    {
      "schema_version": 1,
      "reservoir_size": 18,
      "applied": 6,
      "already_covered": 4,
      "skipped": 8,
      "overridden_by_review": 0,
      "scenarios_injected": 17,
      "cross_cut_bullets_attached": 12,
      "wall_clock_ms": 42150,
      "verdict_drift_count": 0
    }
    ```
    The file is written even on the empty-reservoir path (with all counters at `0` and `wall_clock_ms` reflecting only the transformer's runtime). The `overridden_by_review` field is **always `0` in item 004** — populated by item 005's reconciliation pass. (§6.8 telemetry shape.)
55. **AC-TEL-2 (cost-tracker lifecycle reuse):** Phase 4.5 reuses the existing `costTrackerHook.mjs` lifecycle exactly as other phases do:
    - `run.sh` calls `node "${HOOK}" open "${RUN_DIR}" phase4_5 "${round}"` before invoking the phase (mirroring the `run_phase` function at `run.sh:91-134`).
    - Phase code calls `node "${HOOK}" start "${RUN_DIR}" phase4_5 "${round}"` at the dispatch point and `node "${HOOK}" end "${RUN_DIR}" phase4_5 "${round}"` after the transformer completes (the start/end pair tracks LLM cost — see `costTrackerHook.mjs:74-82`).
    - `run.sh` calls `node "${HOOK}" close "${RUN_DIR}" phase4_5 "${round}"` on success or `fail` on error.
    The phase string is `"phase4_5"` (underscore — bash-safe and matches the costTrackerHook free-form-string convention; `costTrackerHook.mjs` accepts any string as `stage`). The `wall_clock_ms` field in `xf_audit_summary.json` is the start-to-end delta computed by the orchestrator from the cost events, OR (simpler) tracked locally in Phase 4.5 via `Date.now()` deltas, persisted to the summary file. (§6.8 "Uses the existing `costTrackerHook.mjs` lifecycle (`start phase=4.5; end phase=4.5`)".)
56. **AC-TEL-3 (counters derived from `xf_audit.json`):** The summary's `applied`, `already_covered`, `skipped` counters are computed from `xf_audit.json.verdicts[].verdict` value counts — pure transformation of the auditor output, no extra state. `scenarios_injected` is the total count of scenarios across all APPLIED verdicts. `cross_cut_bullets_attached` is the total count of `cross_cut_attachments` entries across all APPLIED `target_category: "cross-cut AC"` verdicts. (§6.8.)
57. **AC-TEL-4 (no new top-level metric infrastructure):** The summary is a sibling JSON file in the run dir; it is NOT merged into `task.json` or `state.json` (which carry orchestrator workflow state, not phase telemetry). No new database, no new aggregator. Existing `costTrackerHook.mjs:aggregate` continues to aggregate `cost_events.jsonl` lifecycle events without modification — it sees `phase4_5` events as if they were any other phase. (§6.8 "no new infrastructure".)

### Phase 4.5 wiring into `runPhase.mjs` and `run.sh`

58. **AC-WIRE-1 (runPhase.mjs branch):** `runPhase.mjs:runPhaseCli` (lines 247–288 today) gains a new `else if (phaseId === 'phase4_5') { await runPhase4_5(featureId, runDir) }` branch immediately after `phase4b` and before `phase5a`. The new phase function `runPhase4_5(featureId, runDir)` lives in a sibling module `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` (NOT inlined into the giant `runPhase.mjs` file — that file is already 1748 lines; item 004 should not push it past 1900). The phase function orchestrates: load state → check `isXfAuditEnabled` gate → read draft → build inputs → retrieve reservoir → maybe-short-circuit (empty reservoir) → dispatch agent → on resume-after-dispatch, read `xf_audit.json` → apply transformer → write outputs → emit summary → recordNonLlmUsage. (§6.1 pipeline position.)
59. **AC-WIRE-2 (`run.sh` step):** `skills/qa-plan-orchestrator/scripts/run.sh` gains one new `run_phase phase4_5` invocation between the existing `run_phase phase4b` (line 152) and `run_phase phase5a` (line 154):
    ```bash
    log_info "--- Phase 4.5: XF Audit ---"
    run_phase phase4_5
    ```
    (Match the surrounding style: `log_info` banner + `run_phase` call.) The existing `run_phase` bash function (lines 91–134) handles costTracker lifecycle + SPAWN_MANIFEST detection transparently for the new phase. (§6.1.)
60. **AC-WIRE-3 (`PHASE_TO_GATE` map):** `runPhase.mjs:169-177` `PHASE_TO_GATE` constant gains a new entry: `phase4_5: 'phase_4_5_xf_audit'`. The new gate string is recognized by `isPhasePast` (line 326) — this is automatic since the helper compares strings against the gate value. The gate is set as `state.task.current_phase = 'phase_4_5_xf_audit'` in the success path; saved via `saveState`. (Matches existing pattern at runPhase.mjs line 488 for phase0.)
61. **AC-WIRE-4 (env-flag short-circuit):** When `isXfAuditEnabled(process.env) === false` OR `isXfAuditDisabledByCli(process.env) === true`, `runPhase4_5` logs a single line `[phase4.5] disabled (FQPO_XF_AUDIT_ENABLED=<value>); skipping`, calls `recordNonLlmUsage('phase4_5', 1, runDir)` for cost-tracker bookkeeping, sets `state.task.current_phase = 'phase_4_5_xf_audit'`, calls `saveState`, and returns. **No** XF artifacts are written, **no** subagent dispatched. (§7.1 Stage A row "FQPO_XF_AUDIT_ENABLED=false is a no-op on QPO".)
62. **AC-WIRE-5 (return_to_phase support):** `runPhase4_5` honors the existing `state.task.return_to_phase === 'phase4_5'` re-run idiom used by `runSpawnPhase` (line 633). The re-run path skips the gate-already-past check and re-executes the phase. (Symmetry with other phases.)

### Empty-reservoir behavior (integration)

63. **AC-EMPTY-1:** With `FQPO_XF_AUDIT_ENABLED=true` AND an empty `knowledge/cross_functional/` (only the `_template.md` + `_template_cross_cut_ac.md` from item 001, both `_`-prefixed and excluded by catalog scan), Phase 4.5:
    - Logs `[phase4.5] reservoir empty (0 articles); audit section renders 'Patterns evaluated: 0'`.
    - Writes `<runDir>/xf_audit.json` with `{ schema_version: 1, feature_key: <key>, reservoir_size: 0, verdicts: [] }`.
    - Writes `<runDir>/xf_audit_summary.json` with all counters at `0`.
    - Appends `## Cross-Functional Coverage Audit\n\nPatterns evaluated: 0\n` to the draft (before `## Journey Synthesis Table` if present).
    - Does **NOT** dispatch any LLM subagent.
    - Exits cleanly with `state.task.current_phase` advanced. (§6.7 "Empty reservoir (day 0)"; AC-RETRIEVE-3.)
64. **AC-EMPTY-2 (test):** An integration test at `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs` exercises AC-EMPTY-1 using `mkdtempSync` for `knowledge/`, a synthetic Phase 4b draft markdown, and `FQPO_XF_AUDIT_ENABLED=true`. Asserts no subagent dispatch (mocked `runSingleAgent` is never called OR a grep of the dispatcher's log artifact returns no matches), correct artifacts written, plan body contains `Patterns evaluated: 0`. (§7.1 Stage A exit gate "gap-miner runs cleanly on at least one fixture" — symmetric requirement for Phase 4.5.)

### Tests (TDD-ordered)

65. **AC-T-1 (env helpers):** `skills/qa-plan-orchestrator/scripts/test/runtimeEnv.xf.test.mjs` covers AC-ENV-1 + AC-ENV-2. Pure unit tests with injected `env` objects: `{ FQPO_XF_AUDIT_ENABLED: 'true' }` ⇒ `true`; `'1'` ⇒ `true`; `'false'` ⇒ `false`; `'0'` ⇒ `false`; `'random'` ⇒ `false`; absent ⇒ `false` (Stage A default). Same matrix for `FQPO_XF_AUDIT_DISABLED_BY_CLI`.
66. **AC-T-2 (wiki-retrieval facade thread-through):** `lib/tests/wiki-retrieval.excludeType.test.mjs` covers AC-P0-1 + AC-P0-4. Uses `mkdtempSync` real temp dirs with the strategy-knowledge engine, seeds 3 articles (1 `domain`, 1 `cross_functional` universal, 1 `cross_functional` domain-tagged), calls `loadRelevantKnowledge({ excludeType: 'cross_functional', queryTexts: ['x'] })` and asserts only the `domain` entry returns; symmetric for `excludeType: 'domain'`.
67. **AC-T-3 (keyword bag builder):** `skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs` covers AC-INPUTS-1: feed synthetic `{jiraLabels: ['Personal-View'], jiraComponents: ['BCDA'], phase1Keywords: 'shortcut convert'}` and assert the returned Set is `{ 'personal', 'view', 'bcda', 'shortcut', 'convert' }` (lowercased, alphanumeric-split, distinct). One adversarial test: pass `phase1Keywords: ['shortcut', 'convert']` (array) — same result. Empty inputs ⇒ empty Set.
68. **AC-T-4 (explicit-exclusions parser):** `skills/qa-plan-orchestrator/scripts/test/parseExplicitExclusions.test.mjs` covers AC-INPUTS-3: feed a synthetic markdown with `## Explicit Exclusions\n- foo\n- bar\n## Next` and assert returned body `"- foo\n- bar"`. Edge cases: missing section ⇒ `null`; fallback `## Out of Scope / Assumptions` ⇒ parsed; both present ⇒ first-match-wins (the `Explicit Exclusions` form).
69. **AC-T-5 (bundle builder):** `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs` covers AC-INPUTS-6 + AC-INPUTS-8: composes a known ctx, asserts the returned shape (all keys present, keyword_bag is a sorted array), determinism (two calls byte-identical JSON), immutability (input ctx unchanged after call).
70. **AC-T-6 (prompt builder):** `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs` covers AC-DISPATCH-1: assert returned string contains the §6.3 schema literal, the verdict-rubric labels (`APPLIED`, `ALREADY_COVERED`, `SKIPPED`), the SKIPPED prefix list, the "no commentary, no markdown fences" sentence, the `scenarioCap` line ("at most 5 scenarios"), and the embedded `feature_context_bundle` JSON. The reservoir JSON is also embedded.
71. **AC-T-7 (transformer schema):** `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.schema.test.mjs` covers AC-TRANSFORM-2..6: a valid synthetic `xf_audit.json` + reservoir pair passes; an audit with one fewer verdict than reservoir fails with a length-mismatch error; mismatched `pattern_id` ordering fails; invalid `target_category` ("RandomCategory") fails; SKIPPED with a non-prefixed `reason` fails; well-formed XF tag passes.
72. **AC-T-8 (transformer merge):** `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.merge.test.mjs` covers AC-TRANSFORM-7: synthetic draft markdown with all 10 canonical sections present + one APPLIED verdict targeting `Regression / Known Risks` ⇒ scenario appended at end of that section. Another test: same setup but draft is **missing** the `Regression / Known Risks` section ⇒ section auto-created at canonical position (after `Error Handling / Recovery`, before `Compatibility`). A third test: target is `Compatibility`, and `Compatibility` is the last canonical section in the draft — appended at end of draft (defensive).
73. **AC-T-9 (cross-cut AC bullets):** `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.crossCut.test.mjs` covers AC-TRANSFORM-8: synthetic draft with 3 P1 scenarios + an APPLIED `cross-cut AC` verdict with 2 `cross_cut_attachments` ⇒ the 2 matching scenarios get the anchored bullet appended; the audit table renders the pattern's anchor for click-through. The third (unmatched) scenario gets NO bullet.
74. **AC-T-10 (audit-table render):** `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.table.test.mjs` covers AC-TRANSFORM-9 + AC-TRANSFORM-10: a 3-verdict audit (1 APPLIED, 1 ALREADY_COVERED, 1 SKIPPED) ⇒ three tables present with correct anchors. Empty-verdict audit ⇒ "Patterns evaluated: 0" with no tables. Insertion is before `## Journey Synthesis Table` when present; at end-of-file otherwise.
75. **AC-T-11 (drift counter):** `skills/qa-plan-orchestrator/scripts/test/countVerdictDrift.test.mjs` covers AC-DRIFT-1: prior `null` ⇒ `0`. Identical prior + current ⇒ `0`. One verdict flipped ⇒ `1`. Two flipped ⇒ `2`. Length differs ⇒ absolute diff.
76. **AC-T-12 (telemetry summary):** `skills/qa-plan-orchestrator/scripts/test/xfAuditSummary.test.mjs` covers AC-TEL-1 + AC-TEL-3: synthetic audit JSON ⇒ derived counts match (`applied = count of APPLIED`, `scenarios_injected = sum of scenarios across APPLIED`, `cross_cut_bullets_attached = sum of cross_cut_attachments across APPLIED cross-cut`).
77. **AC-T-13 (empty-reservoir integration):** `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs` covers AC-EMPTY-1 + AC-EMPTY-2 with a mocked `loadRelevantKnowledge` returning `{ articles: [], status: 'ok' }`. Asserts no dispatch, correct artifacts, draft contains `Patterns evaluated: 0`.
78. **AC-T-14 (no-op when disabled):** `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs` covers AC-ENV-5 + AC-WIRE-4: with `FQPO_XF_AUDIT_ENABLED=false`, no XF artifacts written, no subagent dispatched, draft byte-identical pre/post; `state.task.current_phase` advances. Second test: `FQPO_XF_AUDIT_ENABLED=true` + `FQPO_XF_AUDIT_DISABLED_BY_CLI=true` ⇒ same no-op behavior.
79. **AC-T-15 (CLI flag subprocess smoke):** `skills/qa-plan-orchestrator/scripts/test/run.noXfAudit.test.mjs` is a subprocess smoke test covering AC-ENV-3: `spawnSync('bash', ['skills/qa-plan-orchestrator/scripts/run.sh', '--no-xf-audit', '--help'], { cwd: repoRoot })` exits 0 and stdout includes the `--no-xf-audit` line in `usage()`. A second case parses `--no-xf-audit` + fake `<ISSUE_KEY>` and asserts the env var is set in the child process (verifiable by a debug `echo` line in `run.sh` guarded by a `FQPO_DEBUG=1` env var or by spying on a fixture run).
80. **AC-T-16 (vitest suite):** All new tests pass under `npm test` from the repo root. The full `skills/qa-plan-orchestrator/` test suite remains green; no pre-existing test in any other skill is modified. Verifiable by `git diff --stat skills/qa-plan-gap-miner skills/strategy-knowledge` returning zero edits to those directories. (MASTER-SPEC Acceptance criterion #4.)

### Cross-cutting

81. **AC-X-1 (no feature-name strings in QPO lib code):** Zero strings from the seed `forbidden-tokens.txt` (`personal view, dark mode, ios, image, dossier, shortcut, library mobile, selkey`) appear in any new or modified `.mjs` / `.sh` file under `skills/qa-plan-orchestrator/scripts/lib/` from this item. The QPO-side `noFeatureCoupling.test.mjs` ships in **item 005**; until then, this AC is enforced by a manual grep at PR-author time: `grep -ciFf skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt skills/qa-plan-orchestrator/scripts/lib/*.mjs` returns `0` for all new/modified files. `cross_functional` is domain-language (an article-type enum value, per item 001's discipline) and is allowed. `xf_audit`, `xf_injections`, `cross_cut_attachments`, `applies_when`, `skip_if`, `xf_audit_summary`, `verdict_drift_count`, `target_category` are ADR/glossary terms and are allowed. (§9 invariant; MASTER-SPEC Acceptance criterion #2.)
82. **AC-X-2 (no new top-level npm deps):** Zero new top-level dependencies added to the repo `package.json`. All helpers are zero-dep beyond `node:fs`, `node:path`, `node:crypto`. The `tokenize` helper is imported from `skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs` (item 002). (CLAUDE.md "no new top-level dependencies".)
83. **AC-X-3 (file-size discipline):** Every `.mjs` file added or modified by this item stays under the CLAUDE.md soft target of **< 200 lines** after the change. Suggested approximate sizes:
    - `runPhase4_5.mjs` (new): ≤ 180 lines (the phase orchestration).
    - `xfAuditTransformer.mjs` (new): ≤ 200 lines (the pure planner). If it would cross, split per-verdict planners into a sibling module — same discipline as item 003 AC-X-3.
    - `buildXfAuditorPrompt.mjs` (new): ≤ 180 lines (mostly the long prompt template).
    - `buildXfAuditorInputs.mjs` (new): ≤ 90 lines.
    - `featureKeywordBag.mjs` (new): ≤ 60 lines.
    - `runtimeEnv.mjs` (modified): add ~30 lines for the two helpers; existing file is ~270 lines — total ~300 lines, which is over the soft target. **Mitigation:** extract the two new helpers into a sibling module `xfAuditEnv.mjs` to keep `runtimeEnv.mjs` under 280. Plan author confirms.
    - `runPhase.mjs` (modified): add ~10 lines for the new phaseId branch + the gate-map entry. Existing file is 1748 lines; post-item-004 ≤ 1760 — over the soft target but unchanged from a "creep-rate" standpoint. **Mitigation:** acceptable given the constraint that touching `runPhase.mjs` requires a single small surgical edit; the per-phase logic lives in the sibling `runPhase4_5.mjs`.
    - `lib/wiki-retrieval.mjs` (modified): add ~6 lines for the four new opts. Existing file is ~150 lines; post-item-004 ≤ 156 — under soft target.
    - `run.sh` (modified): add ~10 lines (parse `--no-xf-audit`, export env, add `run_phase phase4_5` step, document in `usage()`). Existing file is ~182 lines; post-item-004 ≤ 195 — under soft target.
84. **AC-X-4 (FP-style + immutability):** All new pure modules follow CLAUDE.md FP rules — no `let` except for `for` loop bounds and a single accumulator pattern documented in comments. No mutation of caller-owned state. Returned objects from pure functions are freshly constructed via spread. Tests assert immutability for `applyXfAudit` (snapshot input JSON before/after the call, assert equality), mirroring item 003 AC-X-7. (CLAUDE.md FP; mirrors item 003 discipline.)
85. **AC-X-5 (LLM-vs-plumbing boundary):** The ONLY LLM-bound surface in this item is the `qa-xf-auditor.agent.md` prompt body. All JS code is either a pure transformer (validation, merging, table rendering, drift counting, keyword-bag building) or a thin I/O-at-edge dispatcher (the spawn-manifest emitter via the existing `spawnAgents.mjs`, the retrieval call via `loadRelevantKnowledge`, the cost-event writer via the existing `costTrackerHook.mjs`). Verifiable by grep: `grep -rE "(callBridge|runSubagent|spawn_manifest_)" skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs` returns hits ONLY on `spawnAgents` indirect import lines (the dispatcher delegates to the existing module). No new direct calls. (§5 "Pure plumbing"; MASTER-SPEC invariant.)
86. **AC-X-6 (no edits to other skills' lib code):** Item 004 modifies `lib/wiki-retrieval.mjs` (the repo-root facade) AND files inside `skills/qa-plan-orchestrator/`. It does NOT modify any file in `skills/strategy-knowledge/`, `skills/qa-plan-gap-miner/`, or any other skill's `scripts/lib/`. The cross-skill import of `tokenize` from `strategy-knowledge/scripts/lib/tokenBagOverlap.mjs` is a **read-only consumption** (no edits to the imported module). Verifiable by `git diff --stat skills/strategy-knowledge skills/qa-plan-gap-miner` returning zero edits in those directories. (Symmetry with item 003 AC-X-3.)
87. **AC-X-7 (telemetry epilogue unchanged):** No change to the existing telemetry epilogue in `skills/qa-plan-orchestrator/SKILL.md`. Item 004 ships under the existing telemetry stream. (CLAUDE.md "Telemetry"; orthogonal concern.)
88. **AC-X-8 (Stage B/C/D scope guard):** Item 004 does NOT implement: (a) post-Phase-5b reconciliation (item 005), (b) `xf_audit_feedback.jsonl` emission (item 005), (c) QPO `noFeatureCoupling.test.mjs` + `forbidden-tokens.txt` (item 005), (d) Stage B promotion of articles to `published`, (e) Stage C end-to-end validation on a new feature, (f) Stage D default-on flip. If the plan author finds the implementation pulled toward any of these, the orchestrator re-scopes — not silent inclusion. (MASTER-SPEC OUT-of-scope table; §7.1–§7.4.)

## 3. Files in scope

Exactly these paths may be touched. Anything not on the list is out of scope; if the plan author finds they need to touch something else, that signals a re-scope, not silent inclusion.

**Added (new files):**

```
.github/agents/
└── qa-xf-auditor.agent.md                                   # AC-AGENT-1..10

.claude/agents/
└── qa-xf-auditor.agent.md                                   # AC-AGENT-2 (byte-identical mirror)

skills/qa-plan-orchestrator/scripts/lib/
├── runPhase4_5.mjs                                          # AC-WIRE-1 phase orchestrator
├── xfAuditTransformer.mjs                                   # AC-TRANSFORM-1..13 pure planner
├── buildXfAuditorPrompt.mjs                                 # AC-DISPATCH-1 pure prompt builder
├── buildXfAuditorInputs.mjs                                 # AC-INPUTS-6 pure bundle builder
├── featureKeywordBag.mjs                                    # AC-INPUTS-1 pure tokenizer
└── xfAuditEnv.mjs                                           # AC-ENV-1..2 pure env helpers (if extracted; see AC-X-3)

skills/qa-plan-orchestrator/scripts/test/
├── runtimeEnv.xf.test.mjs                                   # AC-T-1
├── featureKeywordBag.test.mjs                               # AC-T-3
├── parseExplicitExclusions.test.mjs                         # AC-T-4
├── buildXfAuditorInputs.test.mjs                            # AC-T-5
├── buildXfAuditorPrompt.test.mjs                            # AC-T-6
├── xfAuditTransformer.schema.test.mjs                       # AC-T-7
├── xfAuditTransformer.merge.test.mjs                        # AC-T-8
├── xfAuditTransformer.crossCut.test.mjs                     # AC-T-9
├── xfAuditTransformer.table.test.mjs                        # AC-T-10
├── countVerdictDrift.test.mjs                               # AC-T-11
├── xfAuditSummary.test.mjs                                  # AC-T-12
├── runPhase4_5.empty.test.mjs                               # AC-T-13
├── runPhase4_5.disabled.test.mjs                            # AC-T-14
└── run.noXfAudit.test.mjs                                   # AC-T-15 (subprocess smoke)

lib/tests/
└── wiki-retrieval.excludeType.test.mjs                      # AC-T-2 facade thread-through
```

**Modified:**

- `lib/wiki-retrieval.mjs` — thread `excludeType`, `keywords`, `minOverlap`, `includeUniversal` through `opts` to the underlying `retrieve()`. ~6 added lines. (AC-P0-1.)
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` — add `phase4_5` branch in `runPhaseCli` (lines 247–288), add `phase4_5: 'phase_4_5_xf_audit'` to `PHASE_TO_GATE` (lines 169–177), update `runPhase0` to pass `excludeType: 'cross_functional'` at the `loadRelevantKnowledge` call site (lines 446–449). ~12 added lines, 1 modified line. (AC-WIRE-1 + AC-WIRE-3 + AC-P0-2.)
- `skills/qa-plan-orchestrator/scripts/lib/runtimeEnv.mjs` — OR (per AC-X-3 mitigation) a new sibling `xfAuditEnv.mjs` — add `isXfAuditEnabled` and `isXfAuditDisabledByCli` exports. ~30 added lines. (AC-ENV-1 + AC-ENV-2.)
- `skills/qa-plan-orchestrator/scripts/run.sh` — parse `--no-xf-audit` (sets `FQPO_XF_AUDIT_DISABLED_BY_CLI=true`); add `run_phase phase4_5` step between `phase4b` and `phase5a`; document `--no-xf-audit` in `usage()`. ~10 added lines. (AC-ENV-3 + AC-WIRE-2.)
- `.env.example` — add the `FQPO_XF_AUDIT_ENABLED=false` block after the Subagent Runtime section. ~7 added lines, 0 modified lines. (AC-ENV-4.)
- `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` — ONLY if `CANONICAL_TOP_LAYERS` is not already exported (currently it appears as a module-local `const`). Add `export const CANONICAL_TOP_LAYERS = [...]` (preserving the array contents byte-identically). ~1 added line. (AC-TRANSFORM-4.) **The plan author confirms whether the export already exists; if it does, this file is read-only.**

**Read-only (referenced or imported, but not modified):**

- `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs` — `runSingleAgent`, `OrchestratorSpawnSignal` consumed by `runPhase4_5.mjs`. (AC-DISPATCH-2.)
- `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs` — invoked via `run.sh` for lifecycle events. No code edits. (AC-TEL-2.)
- `skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs` — consumed by `run.sh`'s `run_phase` function to decide skip/open/close. No code edits.
- `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs` — `loadState`, `saveState`, `isPhasePast`, `nowCompactTimestamp` consumed by `runPhase4_5.mjs`. No code edits.
- `skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs` (item 002) — imported by `featureKeywordBag.mjs` for the `tokenize` helper. No code edits.
- `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` (item 002) — invoked indirectly via `loadRelevantKnowledge`. No code edits.
- `.github/agents/qa-plan-eval-case-runner.agent.md` — read as the byte-source for the "Do not add commentary, summaries, or markdown fences." boilerplate. No code edits. (AC-AGENT-8.)
- `.github/agents/qa-gap-analyzer.agent.md` (item 003) — read as the frontmatter shape template. No code edits.
- `docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` — referenced verbatim in the agent prompt body for the §6.3 schema and verdict rubric.
- `docs/adr/0001..0004` — referenced as authority, not modified.

## 4. Constraints

- **FP-style (CLAUDE.md).** Every new module under `skills/qa-plan-orchestrator/scripts/lib/` is either a "pure" module (`xfAuditTransformer.mjs`, `buildXfAuditorPrompt.mjs`, `buildXfAuditorInputs.mjs`, `featureKeywordBag.mjs`, `xfAuditEnv.mjs`) or a thin "I/O-at-edge" module (`runPhase4_5.mjs`). Tests for pure modules use no mocks. Tests for the I/O module use `mkdtempSync` real temp dirs and `vi.spyOn` to observe (but not replace) the existing `runSingleAgent` / `loadRelevantKnowledge` side effects, OR mock only the LLM dispatch boundary via the existing `SPAWN_BRIDGE=stub` style.
- **Immutability.** No `let` in pure modules. Pure functions construct return values via spread; no `this.x = y`. Verified by AC-X-4 + immutability tests on `applyXfAudit`.
- **TDD red-green-refactor (CLAUDE.md).** Write all 15 new test files in `scripts/test/` + 1 file in `lib/tests/` first; confirm they fail; then implement red→green per file. Each `.mjs` change lands together with the test that exercises it.
- **Test location (CLAUDE.md).** Tests for `skills/qa-plan-orchestrator/scripts/lib/*.mjs` live at `skills/qa-plan-orchestrator/scripts/test/*.test.mjs`. Tests for `lib/wiki-retrieval.mjs` live at `lib/tests/wiki-retrieval.excludeType.test.mjs`. Not colocated with source.
- **Subprocess smoke discipline (CLAUDE.md).** The CLI flag (`--no-xf-audit`) is smoke-tested via `spawnSync('bash', [...], { cwd: repoRoot })` per AC-T-15. No new entry-point `.mjs` is added; existing `runPhase.mjs` retains its main guard.
- **Spawn bridge (CLAUDE.md).** Item 004 uses `SPAWN_BRIDGE=orchestrator` exclusively for production dispatch. Tests use the existing `SPAWN_BRIDGE=orchestrator` short-circuit (which throws `OrchestratorSpawnSignal` without invoking the LLM) to verify the manifest shape without an LLM call.
- **`SUBAGENT_RUNTIME`.** The agent file is authored for both `copilot` and `claude` runtimes per CLAUDE.md "Spawn Subagent Pattern". The mirror at `.claude/agents/` enables the Agent-tool dispatch path. The dispatcher logic is runtime-agnostic.
- **No LLM in transformers (MASTER-SPEC "Pure plumbing" invariant).** Verified by AC-X-5 grep.
- **No new top-level dependencies.** Helpers are hand-rolled or imported from existing `node:` builtins or from `strategy-knowledge`'s already-zero-dep modules (item 002).
- **Backward compatibility (Stage A default-off).** Per AC-ENV-5, with `FQPO_XF_AUDIT_ENABLED=false` (the Stage A default), `qa_plan_final.md` is byte-identical pre/post item-004 on identical fixtures. This is the single most important behavioral invariant of this item.
- **No edits to other skills.** Per AC-X-6.
- **File-size soft target (AC-X-3).** No new `.mjs` crosses 200 lines. Modified existing files MAY exceed (`runPhase.mjs` is already 1748) but item 004 adds ≤ 12 lines to it.
- **LLM-vs-plumbing boundary.** The only LLM-bound surface is `qa-xf-auditor.agent.md`. All JS code is pure-or-thin-IO.

## 5. Out of scope

The following are explicitly *not* part of item 004. If during implementation the team feels pulled toward any of these, that signals the orchestrator should re-scope, not silent inclusion.

- **Post-Phase-5b reconciliation pass** (re-counting `[XF-<pattern_id>]` tags after `phase5b` refactor, flipping verdicts to `OVERRIDDEN_BY_REVIEW`, populating `xf_audit_summary.overridden_by_review` with non-zero counts) — **item 005**. Item 004 emits the *initial* audit table; item 005 mutates it after 5b. The `overridden_by_review` field in `xf_audit_summary.json` is always `0` in item 004.
- **`xf_audit_feedback.jsonl` emission** (the dissent-aggregation file the gap-miner reads in item 003 §5.5) — **item 005**. Item 004 does NOT write this file.
- **QPO-side `noFeatureCoupling.test.mjs` + `forbidden-tokens.txt`** — **item 005**. Item 004 enforces the discipline at PR-author-time (AC-X-1) but does NOT add the test or seed list under `skills/qa-plan-orchestrator/`.
- **Verdict-flip-on-removal logic** (the actual reconciliation pass that detects `phase5b` removed all `[XF-foo]` tags and flips the audit table to `OVERRIDDEN_BY_REVIEW`) — **item 005**.
- **Promoting articles to `published`** — **Stage B** (manual human review).
- **Actually executing the LLM auditor against real features** — **Stage C** (post-Stage-A operator activity).
- **Default-on flip** (`FQPO_XF_AUDIT_ENABLED=true` as the new default) — **Stage D**. Item 004 ships the flag at default-off.
- **Modifying defects-analysis / gap-miner skills** — items 003 already shipped; gap-miner is unchanged here.
- **Adding a `--status published` filter to `wikiRetrieval.mjs` / `loadRelevantKnowledge`** — out of scope per item 002 OUT row "A `--status` flag". Plan author may add it as a trivial follow-up if needed; item 004's AC-RETRIEVE-2 accepts the current behavior (filters deprecated, does NOT distinguish draft/published) and surfaces draft inclusion as a warning in the audit table (AC-TRANSFORM-12).
- **Inline `[XF-<pattern_id>]` tagging of `ALREADY_COVERED` scenarios in the draft body** — out of scope per AC-TRANSFORM-11; the audit-table row's `already_covered_at` column provides traceability.
- **Modifying the draft-template heading conventions** (e.g., renaming `## Out of Scope / Assumptions` to `## Explicit Exclusions`) — out of scope. The parser handles both forms per AC-INPUTS-3.
- **Extracting `lib/wiki-retrieval.mjs` into a per-skill module** — out of scope. The facade is repo-shared infrastructure (used by QPO Phase 0 and now Phase 4.5; potentially by other skills in the future).
- **Adding a `--xf-audit-only` CLI flag** (run only Phase 4.5 against an existing Phase 4b draft, for operator debugging) — possibly useful but out of scope for the autodev run.
- **A runbook under `docs/agents/`** — **Stage D** deliverable.
- **`benchmarks/` eval fixtures for the auditor** — Stage B/C work; out of scope per MASTER-SPEC OUT-of-scope rows.

## 6. Open questions

1. **Exact filename of the Phase 4b output draft that Phase 4.5 reads.** Source spec §6.2 input 1 names the draft as "Draft plan from Phase 4 (`qa_plan_draft.md`)". The actual QPO pipeline uses `phase4a` + `phase4b` two-step drafting, so the "post-Phase-4" draft is the `phase4b` output. Reading `runPhase.mjs:1247-1277` (`preparePhase3Artifacts`, `resolvePreviousDraftPath`) and `phase4b.mjs:7` reveals the output filename is determined dynamically via `paths.outputDraftPath` (set up by `seedOutputDraftCopy` at runPhase.mjs:161 + `buildSinglePhaseAgent` at promptBuilders.mjs). The exact filename pattern likely is `<runDir>/<featureId>_qa_plan_phase4b.md` but is constructed from the task state.
   - **Recommendation:** the plan author reads `resolvePreviousDraftPath(state.task, runDir, 'phase4b')` (a helper called at `runPhase.mjs:682`) to confirm the exact convention and uses it byte-identically in `runPhase4_5.mjs`. If the helper requires a `phase4b`-style argument and the convention is stable, the plan author MAY inline a one-line wrapper `resolvePhase4DraftPath(featureId, runDir)` that delegates. **Critical:** do NOT hard-code the filename string in `runPhase4_5.mjs`; always go through the existing helper.
   - **Alternative:** if `resolvePreviousDraftPath` is the wrong API for this case (e.g., it requires a `state.task` object the new phase doesn't have), the plan author hard-codes the filename pattern matching what `phase4b.mjs` writes, with a comment pointing to the source.

2. **Heading text for the "out of scope" section in the draft.** Source spec §6.2 names it `## Explicit Exclusions`, but `qaPlanValidators.mjs:125` (and `phase4b.mjs:39-46`) shows the actual draft template uses `## Out of Scope / Assumptions`. The AC-INPUTS-3 parser handles both with the `Explicit Exclusions` form preferred and `Out of Scope / Assumptions` as fallback.
   - **Recommendation:** the parser handles both. Plan author confirms which heading the existing template emits and documents the result in `parseExplicitExclusions.mjs`'s module docstring. **The first-match-wins fallback in AC-INPUTS-3 is deliberate** to avoid bikeshedding — both forms produce a valid parse.

3. **Source file for `phase1Keywords` input.** Source spec §6.2 says "keywords emitted by Phase 1 Source-Family Analysis" but does not name the file. Reading `runPhase.mjs:709-755` (`spawnPhase1Agents`) and `phaseDescriptions/phase3.mjs` (which consumes Phase 1 output) reveals Phase 1 writes one file per source family under `<runDir>/context/<family>_<featureId>.md` plus an aggregated `<runDir>/context/source_family_analysis_<featureId>.md` (file naming likely; plan author confirms by reading `postValidatePhase1`).
   - **Recommendation:** the keyword extraction reads the aggregated artifact and applies a simple regex to extract `### Keywords` or `## Keywords` lines (or, more robustly, all words from the artifact text and re-tokenizes through `tokenize`). The latter is more permissive and lossless — every meaningful token from Phase 1's analysis ends up in the bag. Plan author picks one and documents in `featureKeywordBag.mjs`.
   - **Alternative:** skip Phase 1 keywords entirely and use only `jiraLabels ∪ jiraComponents`. This is a regression vs source spec but is acceptable in Stage A given that the auditor receives the full feature_context_bundle (the bundle's `jira_description` + `jira_summary` give the auditor the same effective signal as Phase 1 keywords). Plan author surfaces this as a risk in the implementation plan if the artifact shape is fragile.

4. **`status: draft` articles in the reservoir.** Item 002 did NOT add a `--status` filter (item 002 OUT row "A `--status` flag"). The current `loadRelevantKnowledge` uses `includeDeprecated: false` which keeps `deprecated` articles out but does not distinguish `draft` from `published`. Source spec §6.2 retrieval call explicitly shows `--status published`. In Stage A, this is moot — the reservoir is empty on day 0 — but the next gap-miner run could emit drafts that immediately flow into the audit, surprising operators.
   - **Recommendation:** ship item 004 with the AC-TRANSFORM-12 warning ("This audit included N draft-status articles. Promote them via human review before relying on the audit in production."). Add a follow-up item / OQ in the implementation plan to add `--status published` to `wikiRetrieval.mjs` engine and thread it through `loadRelevantKnowledge`. **Do not block item 004 on this.** Stage B will handle promotion; Stage C will validate end-to-end.
   - **Alternative:** patch `loadRelevantKnowledge` in item 004 to filter `entries.filter(e => e.status === 'published')` before returning, hard-coding the published-only behavior. This is a tighter contract but creeps into item 002's territory.

5. **`pattern_id` slug discipline.** Item 003 AC-AGENT-3 step 4 prescribes "lowercase snake_case, no `_v2` suffix" — so `xf_lifecycle_reentry_after_state_change` is the form. AC-TRANSFORM-6 enforces `/^xf_[a-z0-9_]+$/`. Some §6.3 examples in the design spec show dashed slugs `[XF-LIFECYCLE-REENTRY]` (uppercase + dashes). The convention here is: the **file name** is `xf_lifecycle_reentry_after_state_change.md`, the **frontmatter `pattern_id`** is the same snake_case slug, and the **inline tag** in the plan is `[XF-<PATTERN_ID>]` with the slug rendered as-is (snake_case preserved, **not** uppercased). The audit-table anchor `<a id="xf-<pattern_id>"></a>` uses the same slug.
   - **Recommendation:** prescribe `[XF-<pattern_id>]` literally — slug rendered byte-identically to the frontmatter value (no case transformation, no dash conversion). The §6.3 example showing `[XF-LIFECYCLE-REENTRY]` is style-illustrative, not normative. Document this in `xfAuditTransformer.mjs`'s module docstring.
   - **Alternative:** uppercase the slug and convert underscores to dashes for the inline tag. Plan author records the decision; the regex in AC-TRANSFORM-6 follows the chosen route.

6. **Inline `[XF-<pattern_id>]` tagging of `ALREADY_COVERED` scenarios.** §6.6 says "Existing scenarios get inline `[XF-<pattern_id>]` tags where the auditor said 'already covered'". AC-TRANSFORM-11 scopes item 004 to the audit-table row only (no draft-body mutation for ALREADY_COVERED), citing the risk of unreliable scenario locators.
   - **Recommendation:** keep AC-TRANSFORM-11 as scoped — audit-table row only. Implement the full inline-tagging behavior in item 005 or a Stage-B follow-up when the gap-miner has produced enough articles to exercise the locator robustly. Plan author surfaces this as a scope creep risk.
   - **Alternative:** implement inline tagging in item 004 using the `verdict.already_covered_at` field as the locator (string-match the section/scenario name in the draft and append the tag). This is a ~30-line addition but adds a fragility surface (false-positive matches in scenarios with similar names). The plan author may include it if the locator can be made robust; if not, keep AC-TRANSFORM-11 scoped.

## 7. References

- Source design spec: `docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` (§6 entire; §7.1 Stage A rows; §8.1).
- ADRs: ADR-0001..0004.
- MASTER-SPEC + MASTER-PLAN.
- Items 001 + 002 + 003 spec/plan (shipped).
- Existing QPO code (read carefully — do not handwave the lifecycle/dispatch integration):
  - `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (1748 lines; lines 169–177 PHASE_TO_GATE, 247–288 runPhaseCli dispatch, 378–501 runPhase0, 630–707 runSpawnPhase).
  - `skills/qa-plan-orchestrator/scripts/lib/runtimeEnv.mjs` (existing; for sibling-module placement).
  - `skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs` (read for lifecycle decision shape).
  - `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs` (lines 50–82 cmdLifecycle + cmdStartEnd — Phase 4.5 reuses without modification).
  - `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs` (lines 100–119 runSingleAgent — Phase 4.5 reuses).
  - `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` (line 115 CANONICAL_TOP_LAYERS — AC-TRANSFORM-4 source of truth).
  - `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/` (existing per-phase description shape; reference for Phase 4.5 description shape if extended).
  - `skills/qa-plan-orchestrator/scripts/run.sh` (lines 91–134 run_phase function — Phase 4.5 reuses; lines 136–164 phase invocations — Phase 4.5 inserts between 152 and 154).
  - `lib/wiki-retrieval.mjs` (the facade; AC-P0-1 modifies this).
  - `.github/agents/qa-plan-eval-case-runner.agent.md` (byte-source for the "no commentary, no markdown fences" boilerplate).
  - `.github/agents/qa-gap-analyzer.agent.md` (item 003; frontmatter shape template).
- `CLAUDE.md` — FP rules, file-size soft target, spawn-bridge usage, telemetry.
