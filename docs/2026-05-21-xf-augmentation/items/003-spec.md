# Item 003 spec — `qa-plan-gap-miner` skill scaffolding + Phase 0/2 plumbing + `qa-gap-analyzer` agent + forbidden-tokens guard + benchmarks dir

**Date:** 2026-05-21
**Backlog item:** 003 of 5 (see [MASTER-SPEC](../MASTER-SPEC.md), [MASTER-PLAN](../MASTER-PLAN.md))
**Source spec:** [§5 Component B — qa-plan-gap-miner](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#5-component-b--qa-plan-gap-miner-skill), [§5.1 Invocation](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#51-invocation), [§5.2 Inputs](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#52-inputs-resolved-automatically-from-issue-key), [§5.3 Phases](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#53-phases), [§5.4 Subagent contract](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#54-subagent-contract--qa-gap-analyzeragentmd), [§5.5 Phase 2 transformer](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#55-phase-2-transformer), [§5.6 Dedup](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#56-dedup-strategy), [§5.7 Boundaries](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#57-boundaries), [§5.8 Test strategy (Stage A subset)](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#58-test-strategy), [§7.1 Stage A row "qa-plan-gap-miner skill scaffolding"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#71-stage-a--build-the-tools), [§8.1 "Subagent runtime" + "Forbidden-tokens guard" + "Eval fixtures"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#81-decisions-made-during-grilling-beyond-the-original-five-open-questions), [§9 invariant](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#9-acceptance-criteria-for-the-closed-loop)
**ADRs:** [ADR-0001](../../adr/0001-unified-wiki-catalog-with-cross-functional-article-type.md), [ADR-0003](../../adr/0003-xf-article-authoring-contract.md), [ADR-0004](../../adr/0004-xf-article-lifecycle-and-dissent-feedback.md)
**Status:** spec — ready for plan authoring
**Predecessor / successor:** depends on item 001 (`ARTICLE_TYPES`, `isValidArticleType`, `_template.md`, `_template_cross_cut_ac.md`, `cross_functional/` subdir scan) and item 002 (retrieval flags, used here only to optionally locate existing pattern IDs — see OQ-1). Unblocks item 004 (QPO Phase 4.5 wiring), which consumes the `gap_findings.json` schema this item establishes as a stable contract by reading published articles emitted from gap-miner runs.

---

## 1. Goal

Stand up the entire new `qa-plan-gap-miner` skill as pure plumbing around a single LLM subagent. After this item lands, the skill:

- Has a routable `SKILL.md` and a `scripts/run.sh` entrypoint accepting `<ISSUE_KEY>`, `<ISSUE_KEY> --resume`, `--backfill <file>`, and `--help` exactly as source spec §5.1 prescribes.
- Performs **Phase 0** (input resolution + validation + run-dir scaffolding) and **Phase 2** (pure transformer from `gap_findings.json` to article files + run summary) deterministically with no LLM in those phases.
- Dispatches **Phase 1** via a spawn manifest aimed at the new `qa-gap-analyzer` subagent under `SUBAGENT_RUNTIME ∈ {copilot, claude}`. The dispatch *glue* is in scope; the LLM's actual reasoning quality is NOT exercised by this item's tests (those eval fixtures are Stage B byproducts per §5.8, out of scope for the autodev run).
- Has a working `qa-gap-analyzer.agent.md` at `.github/agents/` mirrored to `.claude/agents/` with `model: opus` and a prompt body that fully describes the §5.4 contract (`gap_findings.json` schema, verdict-classification table, dedup expectations, `non_gaps` requirement).
- Carries a CI-enforced `noFeatureCoupling.test.mjs` guard plus a committed `forbidden-tokens.txt` seed list per source spec §9 / MASTER-SPEC acceptance criterion #2.
- Has a `benchmarks/fixtures/` directory tracked with a README describing the Stage B byproduct convention; **no fixtures are added** in this item.

This item is the foundational scaffolding for the closed loop's "gap-miner" half. Item 004 consumes nothing this item exports at the JS module level — instead it consumes the **emitted XF articles** at `knowledge/cross_functional/` (writes produced by Phase 2). The two skills are deliberately decoupled at the code level; the only shared contracts are the article frontmatter shape (item 001) and the retrieval flags (item 002).

## 2. Acceptance criteria

Each criterion is testable by a grep, a unit test, an integration test using `mkdtempSync` real temp dirs, or a subprocess-smoke test via `spawnSync(process.execPath, ...)`. Source spec / ADR citation is parenthesized.

### Skill discovery and metadata (SKILL.md)

1. **AC-SK-1:** `skills/qa-plan-gap-miner/SKILL.md` exists with frontmatter containing:
   - `name: qa-plan-gap-miner`
   - A one-line `description:` matching the source spec §5 phrasing — close-to-verbatim "Mines cross-functional pattern gaps from a feature's QA plan and defect report and emits draft XF wiki articles under `knowledge/cross_functional/`. Standalone — no LLM in retrieval, no LLM in the transformer; one subagent (`qa-gap-analyzer`) does all the reasoning."
   - `command: bash skills/qa-plan-gap-miner/scripts/run.sh`
   (CLAUDE.md "Skill structure": frontmatter must include `name`, `description`, `command`. Source spec §5 + §7.1 Stage A row.)
2. **AC-SK-2:** The body of `SKILL.md` follows the conventions of `skills/rca/SKILL.md`: an Overview, a Usage block showing all three invocation forms from source spec §5.1, an Output block naming `knowledge/cross_functional/<pattern_id>.md` and `output/qa-plan-gap-miner/<KEY>/summary.md`, an Environment Variables table (including `SUBAGENT_RUNTIME`, `SPAWN_BRIDGE`), and the canonical Preamble + Epilogue telemetry blocks copied byte-for-byte from `skills/rca/SKILL.md` substituting the skill name. (CLAUDE.md telemetry section requires the epilogue.)
3. **AC-SK-3:** Grep `skills/qa-plan-gap-miner/SKILL.md` for `qa-plan-gap-miner` returns ≥ 1 hit and ≥ 1 hit for `qa-gap-analyzer`. No occurrence of any string in `forbidden-tokens.txt` (case-insensitive) in `SKILL.md`. (§9 invariant; SKILL.md is documentation, not source — but we hold it to the same standard since it ships with the skill.)

### CLI surface (`scripts/run.sh`)

4. **AC-CLI-1:** `bash skills/qa-plan-gap-miner/scripts/run.sh --help` exits 0 and prints a usage block listing the three invocation forms from source spec §5.1 verbatim:
   ```
   bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY>
   bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY> --resume
   bash skills/qa-plan-gap-miner/scripts/run.sh --backfill <file>
   ```
   Plus a one-line description of `--resume` ("re-use partial state from a prior run") and `--backfill` ("path to a text file with one issue key per line; `#` comments and blank lines tolerated"). (§5.1.)
5. **AC-CLI-2:** `run.sh` with zero args exits non-zero (exit code `1`) with a stderr error referencing missing `<ISSUE_KEY>` or `--backfill` flag, then prints usage. (MASTER-SPEC Acceptance criterion #5 — "running it without args exits non-zero with a clear error".)
6. **AC-CLI-3:** `run.sh <ISSUE_KEY>` invokes the Node dispatcher under nvm (mirrors `skills/rca/scripts/run.sh` shape — `export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"; node "$(dirname "$0")/runPhase.mjs" "$@"`). Single-feature mode runs Phase 0 → Phase 1 dispatch → Phase 2 transformer in sequence. Sub-script structure mirrors `skills/qa-plan-orchestrator/scripts/run.sh`. (CLAUDE.md "Always reuse existing skill" guidance; FP "Composition" — small composable shell + Node split.)
7. **AC-CLI-4:** `run.sh <ISSUE_KEY> --resume` is recognized at argv-parse time; the dispatcher reads the existing `output/qa-plan-gap-miner/<KEY>/run.json` (if present) and skips already-complete phases. If neither `run.json` nor any prior partial state exists, `--resume` proceeds as a fresh run (no error). (§5.1 — "existing per-feature run dir is detected; partial state is skipped".)
8. **AC-CLI-5:** `run.sh --backfill <file>` is parsed; missing `<file>` value (i.e., `--backfill` with no trailing arg) exits with code `1` and stderr `Error: --backfill requires a file path`. Non-existent / unreadable file exits with code `1` and stderr `Error: --backfill file not found at <path>` or `Error: --backfill file at <path> is unreadable`. (§5.1 "If the backfill file is missing, unreadable, or has zero non-comment lines, the skill exits with a clear error.")
9. **AC-CLI-6:** A backfill file containing only blank lines and `#` comments exits with code `1` and stderr `Error: --backfill file at <path> contains zero issue keys`. (§5.1.)
10. **AC-CLI-7:** A backfill file with three valid keys runs them **sequentially** in file order. Each key produces its own per-feature run dir under `output/qa-plan-gap-miner/<KEY>/`. Sequential ordering is verifiable by a subprocess test that records the order of `run.json` `started_at` timestamps. No parallel dispatch. (§5.1 "Sequential processing (dedup depends on order)". §5.6 — within-batch dedup depends on each feature seeing prior runs' outputs.)
11. **AC-CLI-8:** `<ISSUE_KEY>` that fails the Jira-key regex `^[A-Z][A-Z0-9]+-\d+$` (reuse the constant from `cmd-compile.mjs`) exits with code `1` and stderr `Error: invalid issue key '<key>'. Expected Jira key format.`. (Hygiene; matches strategy-knowledge convention.)
12. **AC-CLI-9:** No mutually-exclusive flag combination is silently ignored: `--backfill <file> <KEY>` (mixing backfill + positional key) exits with code `1` and stderr `Error: --backfill cannot be combined with a positional issue key`. `--backfill <file> --resume` exits with code `1` and stderr `Error: --resume is per-feature and cannot be combined with --backfill` (within-batch resume is left to per-key dispatcher behavior — backfill is itself an idempotent runner over the file). (Defensive; the spec leaves this implicit so we make it explicit.)

### Phase 0 — Setup & validation (pure JS, no LLM)

13. **AC-P0-1:** `scripts/lib/resolveInputs.mjs` exports a pure function `resolveInputs(issueKey, repoRoot)` returning an object:
    ```js
    {
      issueKey: 'BCDA-9155',
      planPath: '<repoRoot>/output/qa-plan-orchestrator/BCDA-9155/qa_plan_final.md',
      defectsPath: '<repoRoot>/output/defects-analysis/BCDA-9155/BCDA-9155_REPORT_FINAL.md',
      ledgerPath: '<repoRoot>/output/qa-plan-orchestrator/BCDA-9155/coverage_ledger_BCDA-9155.md',
      knowledgeDir: '<repoRoot>/knowledge/cross_functional',
      runDir: '<repoRoot>/output/qa-plan-gap-miner/BCDA-9155',
    }
    ```
    Pure: derives paths only, performs no I/O, throws on bad input shape. (§5.2; CLAUDE.md FP "Pure Functions".)
14. **AC-P0-2:** `scripts/lib/validateInputs.mjs` exports a pure function `validateInputs(paths, fs)` accepting a paths object (AC-P0-1) plus an injected `fs`-like interface (`{ existsSync }`). Returns `{ ok: true, warnings: [] }` when both required files exist (plan, defects). Returns `{ ok: false, error: '<message>' }` on first missing required file. Optional `ledgerPath` missing → warning only, not an error. Knowledge dir missing → warning only (allowed to be empty on day 0 per §6.7). Pure: no fs side effects; the caller injects `fs`. (§5.2 "If a required file is missing, the skill exits with a clear error. No inference, no fallback.")
15. **AC-P0-3:** `scripts/lib/loadExistingPatterns.mjs` exports `loadExistingPatterns(knowledgeDir, fs)`: returns `{ patternIds: string[], statuses: { [id]: 'draft' | 'published' | 'deprecated' } }` — a deduplicated list of `pattern_id` values found in `knowledge/cross_functional/*.md` (parsing each file's frontmatter via the existing `articleFrontmatter.parse`). Excludes any `_`-prefixed files (matches the catalog builder convention from item 001 AC-FS-3). Returns `{ patternIds: [], statuses: {} }` for a missing directory. (§5.6 dedup pass 1 needs this; §5.4 deprecated-chain check needs `statuses`.)
16. **AC-P0-4:** Phase 0 writes `output/qa-plan-gap-miner/<KEY>/run.json` containing:
    ```jsonc
    {
      "schema_version": 1,
      "issue_key": "<KEY>",
      "started_at": "<ISO-8601>",
      "phases": { "phase0": "complete", "phase1": "pending", "phase2": "pending" },
      "inputs": { "plan_path": "...", "defects_path": "...", "ledger_path": "..." },
      "existing_patterns": ["xf_..."],
      "resume_from": null
    }
    ```
    On `--resume`, a pre-existing `run.json` is read; phases marked `complete` are skipped on the next pass. Re-running without `--resume` and an existing `run.json` proceeds fresh (overwrites). (§5.1 — "existing per-feature run dir is detected; partial state is skipped".)
17. **AC-P0-5:** Phase 0 creates the per-feature run dir at `output/qa-plan-gap-miner/<KEY>/` if absent (using `mkdirSync({ recursive: true })`). The `output/qa-plan-gap-miner/` parent is created if absent — mirrors CLAUDE.md "Per-issue shell skills: Output goes to `output/<skill-name>/<issue_key>/` at repo root".

### Phase 1 — LLM dispatch glue (no LLM call in tests)

18. **AC-P1-1:** `scripts/lib/buildGapMinerManifest.mjs` exports a pure function `buildGapMinerManifest(ctx)` accepting `ctx = { issueKey, planPath, defectsPath, ledgerPath, knowledgeDir, existingPatternIds, outputFile, prompt }` and returning the spawn-manifest shape that mirrors `compileManifestBuilder.mjs`:
    ```js
    {
      requests: [{
        openclaw: {
          agentName: 'qa-gap-analyzer',
          args: {
            label: `gap-miner-${issueKey}`,
            task: prompt,
            output_file: outputFile,            // <runDir>/gap_findings.json
            output_format: 'json',
          },
        },
      }],
    }
    ```
    No `model:` field on the manifest entry per CLAUDE.md "The `model:` field in `.agent.md` is only respected when invoked by `agentName`". Pure: no fs, no spawn. (CLAUDE.md "Spawn Subagent Pattern" — Copilot route via `agentName`. Source spec §5.4 + §8.1 "Subagent runtime".)
19. **AC-P1-2:** `scripts/lib/buildGapMinerPrompt.mjs` exports a pure function `buildGapMinerPrompt(ctx)` returning a string. The prompt body is **constructed from a template** plus per-feature data; the template itself MUST NOT contain any string from `forbidden-tokens.txt`. The prompt embeds:
    - the contents of the plan file (read by the caller; passed in as `planMarkdown`),
    - the contents of the defects report,
    - the contents of the coverage ledger when present,
    - the list of existing `pattern_id` values with their `status` values for dedup awareness,
    - a verbatim copy of the §5.4 JSON schema (gap_findings.json),
    - a verbatim copy of the §5.4 verdict classification table,
    - a "no commentary, no markdown fences" instruction matching the convention used by `qa-plan-eval-case-runner.agent.md` (referenced in source spec §6.3) so the output is parseable JSON.
    Pure: takes plain inputs, returns a string; no fs, no LLM. Tests assert the prompt's substring shape (schema text present, verdict table present, "no markdown fences" present), not its rhetorical quality. (§5.4 contract; §8.1 "Auditor prompt copies … boilerplate" applied transitively.)
20. **AC-P1-3:** Phase 1 dispatcher `scripts/lib/dispatchGapAnalyzer.mjs` performs the I/O:
    - reads the input files (plan, defects, ledger),
    - calls `buildGapMinerPrompt`,
    - calls `buildGapMinerManifest`,
    - writes the manifest to `<runDir>/spawn_manifest_gap_miner.json`,
    - prints `SPAWN_MANIFEST: <manifestPath>` to stdout (mirroring `cmd-compile.mjs` line 97),
    - exits 0 leaving Phase 2 to be re-invoked on `--resume` after the orchestrator dispatches the subagent and the LLM has written `<runDir>/gap_findings.json`.
    Under `SUBAGENT_RUNTIME=claude` (no orchestrator harness), `dispatchGapAnalyzer.mjs` instead uses the Agent tool's task-prompt path: it still emits the manifest file (auditable), then signals to the caller (`run.sh`) that the Claude Code Agent tool is the dispatcher — per CLAUDE.md "Claude Code (SUBAGENT_RUNTIME=claude)" section. The dispatcher itself does NOT call the LLM in tests; tests assert the manifest file and the SPAWN_MANIFEST log line. (§5.4; CLAUDE.md "Spawn Subagent Pattern".)
21. **AC-P1-4:** Phase 1 dispatcher writes a `_meta.json` sidecar at `<runDir>/_meta.json` recording:
    ```jsonc
    {
      "subagent_runtime": "copilot",                // process.env.SUBAGENT_RUNTIME || 'copilot'
      "agent_name": "qa-gap-analyzer",
      "model": "opus",                              // documentation only; the .agent.md is the source of truth
      "manifest_path": "<runDir>/spawn_manifest_gap_miner.json",
      "expected_output": "<runDir>/gap_findings.json",
      "input_byte_counts": { "plan_md": N, "defects_md": N, "ledger_md": N | null },
      "existing_pattern_count": N
    }
    ```
    This sidecar exists for operator-debug and for the QA-phase adversarial check in MASTER-PLAN row 003. Tests assert its presence and shape after a dispatcher run on a fake fixture.
22. **AC-P1-5:** Phase 1 dispatcher updates `run.json` with `"phase1": "manifest_emitted"` once the manifest file is written. After the subagent has run and `gap_findings.json` is present on disk, `--resume` flips `"phase1": "complete"` before invoking Phase 2. Phase 1 "complete" state is gated on existence of `<runDir>/gap_findings.json`, not on the manifest alone. (§5.1 "partial state is skipped".)
23. **AC-P1-6:** No `dispatchGapAnalyzer.mjs` codepath invokes the actual LLM or `callBridge` from `lib/spawn-bridge.mjs`. The dispatcher is pure plumbing — it emits a manifest and exits; the orchestrator or Agent tool performs the subagent call. Verifiable by grep: `grep -E "callBridge|runManifest|runSubagent" skills/qa-plan-gap-miner/scripts/lib/dispatchGapAnalyzer.mjs` returns zero matches. (§5 "Pure plumbing — all reasoning happens inside one LLM subagent." MASTER-SPEC "Pure plumbing" invariant.)

### Phase 2 — Pure transformer (`gap_findings.json` → article files)

24. **AC-P2-1:** `scripts/lib/phase2Transformer.mjs` exports a pure function `applyGapFindings(findings, existing, now, randomId)` returning a `{ writes: [...], appends: [...], errors: [...], summary: {...} }` plan, NOT performing any fs writes. `findings` is the parsed `gap_findings.json`; `existing` is `{ patternIds, statuses }` from Phase 0; `now` is an ISO-8601 string for `created_at` / append timestamps; `randomId` is an injectable token-generator (for reproducible tests via passing a fixed value). Caller — `applyGapFindingsToFs(plan, fs)` — performs the fs writes. (CLAUDE.md FP "Separate pure logic from effects".)
25. **AC-P2-2 (`verdict: new`):** For each finding with `verdict: 'new'`, the planner returns one `writes` entry:
    ```js
    {
      kind: 'write_new',
      path: '<knowledgeDir>/<pattern_id>.md',
      content: '<serialized frontmatter + body from finding.if_new>',
      refuseReason: null,
    }
    ```
    `content` is built by calling `articleFrontmatter.serialize(frontmatter, body)` from item 001's module. The frontmatter MUST include `type: 'cross_functional'`, `status: 'draft'`, `created_by: 'qa-plan-gap-miner'`, `version: 1`, and `created_at: now`. Any conflicting values from `finding.if_new` are overwritten by these four invariants (defense against a misbehaving subagent). (§5.5 "verdict: new" + §4.1 frontmatter shape.)
26. **AC-P2-3 (refuse-overwrite):** If `existing.patternIds.includes(pattern_id)` AND `verdict === 'new'`, the planner returns:
    ```js
    {
      kind: 'write_new',
      path: '<knowledgeDir>/<pattern_id>.md',
      content: null,
      refuseReason: 'pattern_id <id> already exists; subagent classified as verdict:new but should have used reinforce_additive or reinforce_mutating',
    }
    ```
    The fs caller surfaces this as a soft error (logged in `summary.md` under a "Refusals" section; non-zero exit only if **every** finding refused). (§5.5 "Refuse to overwrite an existing file with the same path (clean error — operator inspects).")
27. **AC-P2-4 (`verdict: reinforce_additive`):** For each finding with `verdict: 'reinforce_additive'` AND `existing.patternIds.includes(pattern_id)` AND `existing.statuses[pattern_id] !== 'deprecated'`, the planner returns one `appends` entry:
    ```js
    {
      kind: 'append_source_evidence',
      path: '<knowledgeDir>/<pattern_id>.md',                            // existing article
      sourceEvidenceEntry: finding.if_reinforce_additive.source_evidence_block,
      bumpVersionFrom: <currentVersion>,                                  // read from the existing file
      bumpVersionTo:   <currentVersion + 1>,
      preserveStatus:  '<unchanged>',
      refuseReason: null,
    }
    ```
    The fs caller reads the article, parses frontmatter, splices the new `source_evidence:` array entry at the end of that block, bumps `version:`, leaves `status:` unchanged, re-serializes, writes back. (§5.5 "append a new `source_evidence` block to the existing article, bump `version`, leave `status` unchanged" + ADR-0004 "reinforce_additive".)
28. **AC-P2-5 (`verdict: reinforce_mutating`):** For each finding with `verdict: 'reinforce_mutating'`, the planner returns one `writes` entry:
    ```js
    {
      kind: 'write_new',
      path: '<knowledgeDir>/<new_pattern_id>.md',
      content: '<serialized frontmatter + body with supersedes: [<old_pattern_id>], status: draft>',
      refuseReason: null,
    }
    ```
    The old article path is **untouched** (`appends` does not include it; `writes` does not target it). Old article continues to serve audits until the new one is human-promoted (out of scope here; ADR-0004 "the old article is left untouched until the new one is promoted"). (§5.5 + ADR-0004.)
29. **AC-P2-6 (deprecated-chain refusal):** If `existing.statuses[finding.pattern_id] === 'deprecated'` AND `verdict ∈ {reinforce_additive, reinforce_mutating}`, the planner returns:
    ```js
    {
      kind: verdict === 'reinforce_additive' ? 'append_source_evidence' : 'write_new',
      path: '<knowledgeDir>/<id>.md',
      content: null,
      sourceEvidenceEntry: null,
      refuseReason: 'matching article is status:deprecated; gap-miner refuses to chain further. Operator must un-deprecate or pick a new pattern_id.',
    }
    ```
    The fs caller does NOT perform the write/append. (§5.4 last paragraph "If the matching existing article is itself in `status: deprecated`, the miner refuses to chain further and exits with an operator-actionable error" + ADR-0004 paragraph 2.)
30. **AC-P2-7 (summary emission):** Phase 2 emits `output/qa-plan-gap-miner/<KEY>/summary.md` with sections:
    ```
    # Gap-miner summary for <KEY>

    ## Emitted articles (new)
    | pattern_id | path | defects |
    | --- | --- | --- |
    | ...        | ...  | ...     |

    ## Updated articles (reinforce_additive)
    | pattern_id | new_version | new_evidence_count |
    ...

    ## Superseding drafts (reinforce_mutating)
    | new_pattern_id | supersedes | path |
    ...

    ## Refusals
    | pattern_id | reason |
    ...

    ## Non-gaps (defects accounted for in existing plan coverage)
    | defect_key | reason |
    ...

    ## Chronic-dissent candidates (aggregated from xf_audit_feedback.jsonl across features)
    | pattern_id | dissent_count | example_features |
    ...
    ```
    The dissent section reads `output/qa-plan-orchestrator/*/xf_audit_feedback.jsonl` via a glob — when **none exist** (Stage A reality; item 005 emits them, item 003 is its predecessor), the section renders literal `_(no dissent data found)_`. Tests assert this fallback. (§5.5; §8.1 "Eval fixtures".)
31. **AC-P2-8 (schema validation):** The transformer validates the inbound `gap_findings.json` against a minimum schema before any planning step:
    - Top-level is an object with `feature_key`, `gaps_found` (array), `non_gaps` (array — may be empty but must be present per §5.4 "mandatory").
    - Each `gaps_found[]` element has `verdict ∈ {'new', 'reinforce_additive', 'reinforce_mutating'}`, `pattern_id` (string), `defect_keys` (array), `plan_section_extended` (string), `generalizability_argument` (string), and the verdict-appropriate body block (`if_new` | `if_reinforce_additive` | `if_reinforce_mutating`).
    A schema violation produces a single planner-level error in the returned `errors[]` array; the fs caller exits with code `2` and a stderr message naming the violated field. No partial writes are performed when schema validation fails. (§5.4 schema.)
32. **AC-P2-9 (no LLM in Phase 2):** No code path in `phase2Transformer.mjs` or its fs caller invokes the LLM. Verifiable by grep: `grep -E "callBridge|runManifest|runSubagent|spawn_manifest" skills/qa-plan-gap-miner/scripts/lib/phase2Transformer.mjs skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` returns zero matches. (§5.5 "Pure, no LLM.")

### Subagent file (`qa-gap-analyzer.agent.md`)

33. **AC-AGENT-1:** `.github/agents/qa-gap-analyzer.agent.md` exists with YAML frontmatter:
    ```yaml
    ---
    name: qa-gap-analyzer
    description: Analyze a QA plan and a defect report for one feature; emit gap_findings.json identifying cross-functional pattern gaps with verdict {new, reinforce_additive, reinforce_mutating}, plus a non_gaps table of defects already covered.
    model: opus
    tools:
      - Read
      - Write
    ---
    ```
    `model: opus` per source spec §8.1 "Subagent runtime" / §7.1 Stage A row "qa-gap-analyzer.agent.md subagent (model: opus)". Frontmatter shape mirrors `.github/agents/qa-refactor.agent.md`. (§7.1, §8.1, ADR-0003 by reference.)
34. **AC-AGENT-2:** `.claude/agents/qa-gap-analyzer.agent.md` exists as a byte-identical mirror of the `.github/agents/` file. The plan can copy or symlink — both routes are AC-equivalent provided `git ls-tree -r HEAD --name-only` lists both paths. (CLAUDE.md "Spawn Subagent Pattern": "Mirror the same file to `.claude/agents/<name>.agent.md` so Claude Code can also discover it".)
35. **AC-AGENT-3:** The prompt body (after frontmatter) covers:
    - **Role**: one paragraph naming the agent as "gap miner; not a planner, not a reviewer".
    - **Inputs**: lists `current_plan_path`, `defects_report_path`, optional `coverage_ledger_path`, `existing_patterns_inventory` (an inline JSON list of `{pattern_id, status}`), and `output_file` (path for `gap_findings.json`).
    - **What to do**: a numbered sequence anchored on §5.4: (1) skim plan and ledger to model what the planner believes the feature does; (2) read every defect; (3) for each defect, decide whether the plan covers the underlying mechanism — if not, classify the gap; (4) for each newly identified gap, draft a `pattern_id` using the slug discipline from §4.1 (lowercase snake_case, no `_v2` suffix per ADR-0004); (5) consult the existing-patterns inventory and prefer `reinforce_additive` over `new` when the gap mechanism already has a published article; prefer `reinforce_mutating` only when the change would touch any of the mutating-fields list from ADR-0004; (6) emit `gap_findings.json` with the exact schema from §5.4, including a `non_gaps` row for every defect the plan already covers; (7) NO commentary, NO markdown fences, NO chain-of-thought outside the JSON body.
    - **Verdict classification table**: copied verbatim from source spec §5.4 (three rows: new / reinforce_additive / reinforce_mutating).
    - **Frontmatter contract reference**: a pointer to `knowledge/cross_functional/_template.md` and `_template_cross_cut_ac.md` as the authoritative frontmatter shape (NOT inlining the §4.1 shape; the on-disk template is the contract). Plus a pointer to the four ADRs.
    - **What NOT to do**: bullets — do NOT promote articles (only emit drafts); do NOT chain through `status: deprecated` articles (raise as a comment-style finding instead — handled by the Phase 2 transformer's refusal path); do NOT invent `defect_keys`; every `non_gaps` entry must cite a real defect ID from the report; do NOT cite world knowledge in `applies_when` / `skip_if` clauses (ADR-0003 Rule "Style guarantee enforced at promotion").
    - **Output contract**: write `gap_findings.json` to `output_file`; exit 0. The output is the only artifact the orchestrator reads.
    (§5.4 contract; ADR-0003 + ADR-0004; mirrors the discipline of `qa-refactor.agent.md` body.)
36. **AC-AGENT-4:** No string from `forbidden-tokens.txt` appears in either copy of `qa-gap-analyzer.agent.md` (case-insensitive grep). The agent prompt body is **out of scope for the `noFeatureCoupling.test.mjs` grep** (§9 invariant explicitly excludes "agent prompt files"), but this AC adds a stricter author-time check at PR review: the seed list is small, and a feature-name leak into the prompt body is a real risk during authoring. The check is enforced by the QA phase's adversarial check (MASTER-PLAN row 003) — not by `noFeatureCoupling.test.mjs`. Plan author records the grep as a CI step (the spec's adversarial-check spec is the source of truth; the impl may add a separate `agentFileTokenCheck.test.mjs` to mechanize it).

### Forbidden-tokens guard (`noFeatureCoupling.test.mjs`)

37. **AC-GUARD-1:** `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.test.mjs` exists. Test asserts: for every `.mjs` and `.sh` file under `skills/qa-plan-gap-miner/scripts/lib/`, the file content (lowercased) contains zero substrings from `forbidden-tokens.txt`. First match fails the test with a clear message naming the file, line number, and matching token. (§5.8 + §8.1 "Forbidden-tokens guard" + MASTER-SPEC Acceptance criterion #2.)
38. **AC-GUARD-2:** `skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt` exists, committed, with the seed list from source spec §9, one token per line, **lowercase**, no trailing whitespace:
    ```
    personal view
    dark mode
    ios
    image
    dossier
    shortcut
    library mobile
    selkey
    ```
    Blank lines and `#` comments tolerated by the grep test. (§9 seed list verbatim.)
39. **AC-GUARD-3:** The grep glob is `scripts/lib/**/*.{mjs,sh}` (recursive). Files OUTSIDE that glob are NOT scanned — explicitly: `scripts/test/**/*` (tests), `scripts/fixtures/**/*` (fixtures — if any are added later), `benchmarks/**/*` (Stage B fixtures), `.github/agents/qa-gap-analyzer.agent.md` (agent prompt), `.claude/agents/qa-gap-analyzer.agent.md`, `SKILL.md` (covered separately by AC-SK-3 with the same seed list), and `references/**/*` (not added in this item but reserved for documentation snippets per §5.8 "Out of scope of the grep" list). Verifiable by adding a synthetic violation under `scripts/test/forbiddenFixture.txt` containing a token — test still passes. (§5.8 "Out of scope: tests, fixtures, benchmarks, agent prompt files, references." + §8.1 "Out of scope: tests, fixtures, benchmarks, agent prompt files, references.")
40. **AC-GUARD-4:** **On the initial empty/clean implementation, the test PASSES** because the seed list contains zero matches under `scripts/lib/**/*.{mjs,sh}` (the lib code is pure plumbing using only domain-language identifiers: `pattern_id`, `verdict`, `gap_findings`, `cross_functional`, `applies_when`, `skip_if`, `gap_miner` — none of which match the seed list). A grep-style failing test (assert the GUARD itself fires) is added to validate the *guard* — see AC-T-3. (§9 invariant; MASTER-SPEC Acceptance criterion #2 "after item 005 lands" but spec also requires the guard to be green from day 1.)
41. **AC-GUARD-5:** Tokens match **case-insensitively** as whole substring matches (not whole-word). E.g., `selkey` matches `SelKey`, `SELKEY`, `mySelKeyVar`. This is the deliberate scope of §9's seed list — `selkey` (a real CSS test ID from BCDA-9627) is bound to a feature, not a generic word, so the substring approach reduces false negatives. The test docstring records this design choice so a reviewer doesn't mistakenly relax to whole-word matching. (§9 seed list rationale.)

### Benchmarks directory

42. **AC-BENCH-1:** `skills/qa-plan-gap-miner/benchmarks/fixtures/` exists as a tracked directory in the repo. Tracked via a `.gitkeep` or via the README in AC-BENCH-2 (plan author's call — either suffices for `git ls-tree` to list the directory). (§5.8 "fixtures are byproducts of Stage B human-review outcomes" — item 003 creates the shape; Stage B fills it.)
43. **AC-BENCH-2:** `skills/qa-plan-gap-miner/benchmarks/README.md` exists with content (plain markdown, ≤ 60 lines) covering:
    - **Purpose**: hosts (plan, defect_report, reviewed-and-promoted articles + one-line reviewer reason) tuples per §5.8 "Stage B byproduct" convention.
    - **Layout**: one subdirectory per feature key under `fixtures/<KEY>/`, containing `plan.md`, `defects_report.md`, `expected_articles/`, and `reviewer_reasons.jsonl`. (Inferred from §5.8 "(plan, defect report, reviewed-and-promoted articles + reasons) tuple is snapshotted as a fixture".)
    - **Authoring**: explicit "Do not author fixtures by hand. Fixtures are produced by Stage B reviewer runs; see source design spec §7.2." (§7.2; §5.8 "not from independent cold labeling".)
    - **Target N at Stage A exit**: 0 (this item); 2 at Stage B exit; 3 at Stage D (negative-control optional). (§5.8 "N=2 fixtures at Stage A exit".)
    - A link to the source design spec §5.8 and ADR-0004.
    No live fixture content is added in this item. The README is the entire deliverable for the benchmarks surface.

### Unit tests (TDD-ordered)

44. **AC-T-1:** `skills/qa-plan-gap-miner/scripts/test/resolveInputs.test.mjs` covers AC-P0-1. Pure tests: assert returned object shape for a known input; assert error path for non-string input. No fs.
45. **AC-T-2:** `skills/qa-plan-gap-miner/scripts/test/validateInputs.test.mjs` covers AC-P0-2 with an injected `fs` stub (`{ existsSync: () => true/false }`). Pure tests of the validator's branches: both required files present → ok; plan missing → error; defects missing → error; ledger missing → ok with warning; knowledge dir missing → ok with warning. No real fs.
46. **AC-T-3:** `skills/qa-plan-gap-miner/scripts/test/loadExistingPatterns.test.mjs` covers AC-P0-3 using `mkdtempSync` real temp dirs. Seeds 3 article files (2 with `pattern_id` + `status: published`, 1 with `status: draft`, plus a `_template.md` that must be excluded) and asserts the resulting `patternIds` list (size 3, no template), `statuses` map (correct status per id), and that re-running on the same dir produces identical output (determinism per §5.6).
47. **AC-T-4:** `skills/qa-plan-gap-miner/scripts/test/buildGapMinerPrompt.test.mjs` covers AC-P1-2. Pure tests: build a prompt with synthetic plan/defects/ledger strings + a synthetic existing-patterns inventory; assert that the returned string (a) embeds the §5.4 schema JSON-snippet, (b) embeds the §5.4 verdict-table headers ("Verdict", "When", "Effect"), (c) contains the "no commentary, no markdown fences" instruction, (d) does not contain any string from `forbidden-tokens.txt` regardless of input (the template itself is the surface under test). One adversarial test: pass a synthetic `planMarkdown` that contains `"personal view"` and assert the prompt DOES carry that string through (it's user-provided data, not template-authored — the guard is on the *template* not on the assembled prompt).
48. **AC-T-5:** `skills/qa-plan-gap-miner/scripts/test/buildGapMinerManifest.test.mjs` covers AC-P1-1. Pure unit test of the manifest builder: assert the returned object's exact JSON shape (single `requests` entry, `agentName: 'qa-gap-analyzer'`, expected `output_file`, no `model` field).
49. **AC-T-6:** `skills/qa-plan-gap-miner/scripts/test/dispatchGapAnalyzer.test.mjs` covers AC-P1-3..6. Integration test using `mkdtempSync`: seeds a fake `<runDir>` plus synthetic input files; calls the dispatcher; asserts (a) `spawn_manifest_gap_miner.json` exists and parses, (b) `_meta.json` exists with correct shape, (c) `SPAWN_MANIFEST: <path>` was logged to stdout, (d) `gap_findings.json` is NOT created by the dispatcher itself (the subagent's job, not the dispatcher's), (e) no LLM imports were exercised (grep on the file).
50. **AC-T-7:** `skills/qa-plan-gap-miner/scripts/test/phase2Transformer.test.mjs` covers AC-P2-1..9 in TDD-ordered units. One synthetic `gap_findings.json` fixture (small, hand-authored, lives inline in the test or under `scripts/test/fixtures/`) drives each verdict path:
    - **new** finding with no pre-existing pattern → one `write_new` entry with full content.
    - **new** finding with a pre-existing pattern (refuse-overwrite branch) → one `write_new` entry with `content: null` and `refuseReason`.
    - **reinforce_additive** with an existing `published` pattern → one `append_source_evidence` entry with version-bump fields populated.
    - **reinforce_mutating** with an existing `published` pattern → one `write_new` entry whose frontmatter carries `supersedes: [<old>]` and `status: draft`.
    - **reinforce_additive** with an existing `deprecated` pattern → one `append_source_evidence` entry with `refuseReason` (deprecated-chain refusal).
    - **reinforce_mutating** with an existing `deprecated` pattern → one `write_new` entry with `refuseReason` (deprecated-chain refusal).
    - Mal-formed `gap_findings.json` (missing `non_gaps`) → schema-violation error returned in `errors[]`; planner output declines to plan any writes/appends.
    - `summary.md` shape: when the `xf_audit_feedback.jsonl` glob finds zero files, the section renders literal `_(no dissent data found)_`.
51. **AC-T-8:** `skills/qa-plan-gap-miner/scripts/test/run.help.test.mjs` is a subprocess smoke test covering AC-CLI-1..2. Uses `spawnSync('bash', ['skills/qa-plan-gap-miner/scripts/run.sh', '--help'], { cwd: repoRoot })`. Asserts exit 0, stdout contains "Usage:", contains the three invocation forms. A second case with zero args asserts non-zero exit and a clear stderr.
52. **AC-T-9:** `skills/qa-plan-gap-miner/scripts/test/run.backfill.test.mjs` covers AC-CLI-5..7, AC-CLI-9 via subprocess. Cases: `--backfill` without a file → exit 1 with the expected stderr; non-existent file → exit 1; comments-only file → exit 1; three-key file → records sequential execution order via reading the `started_at` timestamps in each per-key `run.json`. Each test uses a temp dir for `OUTPUT_DIR` override (or the dispatcher accepts a `--repo-root` flag — plan author's call; see OQ-2).
53. **AC-T-10:** `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.test.mjs` (the guard itself; AC-GUARD-1..5). The test is its own test — running it on the as-implemented skill yields green. A **second** test file at `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs` validates the guard fires correctly by:
    - reading `forbidden-tokens.txt` and asserting it contains the §9 seed list,
    - synthesising a temp `lib/<file>.mjs` containing one seed token and invoking the guard's pure helper (extracted into `scripts/lib/forbiddenTokenScanner.mjs` — see §3) and asserting it returns the file + token in its findings,
    - asserting the guard ignores files under `scripts/test/`, `benchmarks/`, and the agent files.
54. **AC-T-11:** All new tests pass under `npm test` from the repo root (the existing root `vitest.config.*` automatically picks up `skills/**/scripts/test/*.test.mjs`). The full `skills/qa-plan-gap-miner/` test suite is green; no test in any other skill's suite is modified. Verifiable by `git diff --stat skills/strategy-knowledge skills/qa-plan-orchestrator` returning zero edits to those directories. (MASTER-SPEC Acceptance criterion #4.)

### Cross-cutting

55. **AC-X-1:** Zero feature-name strings, zero domain keywords, zero hardcoded pattern names appear in `skills/qa-plan-gap-miner/scripts/lib/**/*.{mjs,sh}` (enforced by AC-GUARD-1..5). `cross_functional` is a domain-language *type-enum value* (per item 001's discipline) and is allowed. `gap`, `gap_findings`, `verdict`, `pattern_id`, `applies_when`, `skip_if`, `reinforce_additive`, `reinforce_mutating`, `supersedes`, `deprecated`, `dossier-bookmark` (NO — `dossier` is in seed list — DO NOT use), `state-machine`, `shortcut-reopen` (NO — `shortcut` is in seed list — DO NOT use) are ADR/glossary terms. **The plan author MUST audit the lib code for seed-list collisions even on identifier names — the test catches them mechanically.** (MASTER-SPEC Acceptance criterion #2; §9.)
56. **AC-X-2:** No new top-level npm dependency is added. All helpers are zero-dep beyond `node:fs`, `node:path`, `node:crypto`, `node:child_process`. The frontmatter parser/serializer is reused via `import { parse, serialize, ARTICLE_TYPES, isValidArticleType } from '../../../strategy-knowledge/scripts/lib/articleFrontmatter.mjs'` (relative import across skills; the alternative is to extract a shared lib — out of scope for this item; OQ-3). (CLAUDE.md "no new top-level dependencies".)
57. **AC-X-3:** Every `.mjs` file under `scripts/lib/` stays under the CLAUDE.md soft target of < 200 lines after this item. Suggested approximate sizes: `resolveInputs.mjs` ≤ 40 lines; `validateInputs.mjs` ≤ 50; `loadExistingPatterns.mjs` ≤ 80; `buildGapMinerPrompt.mjs` ≤ 150 (the prompt template is long but is one assignment); `buildGapMinerManifest.mjs` ≤ 30; `dispatchGapAnalyzer.mjs` ≤ 120; `phase2Transformer.mjs` ≤ 180; `applyGapFindingsToFs.mjs` ≤ 100; `forbiddenTokenScanner.mjs` ≤ 60; `runPhase.mjs` (the top-level dispatcher) ≤ 150; `summaryBuilder.mjs` ≤ 120. If `phase2Transformer.mjs` would cross 200, the plan author extracts the per-verdict planners (`planNew`, `planReinforceAdditive`, `planReinforceMutating`) into a sibling module.
58. **AC-X-4:** No call to Jira, Confluence, GitHub, Teams, or Feishu from any code in `skills/qa-plan-gap-miner/`. The skill is pure file-in / file-out per §5.7 "The skill does NOT … call out to Jira, Confluence, or GitHub". Verifiable by grep: `grep -rE "(jira|confluence|github|teams|feishu)" skills/qa-plan-gap-miner/scripts/lib/` returns zero hits (`github` may legitimately appear in a comment naming the canonical location of the `.github/agents/` mirror — if so, the plan flags this with an inline comment and the test allows the exact substring `.github/agents` only).
59. **AC-X-5:** The plan and defect inputs are read **once each** per Phase 1 dispatch (not in Phase 2). Phase 2 only reads `gap_findings.json` plus any pre-existing article files it needs to append/supersede. Verifiable by inspecting `phase2Transformer.mjs` for absence of `planPath`/`defectsPath` references. (§5.3 phases table: Phase 2's input column is only "`gap_findings.json`".)
60. **AC-X-6:** The skill's epilogue records telemetry per CLAUDE.md "Telemetry" section: `"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-plan-gap-miner" "<outcome>" --source "skill-tool" 2>/dev/null || true`. Single-feature run records `success` / `error` based on Phase 2 exit code; backfill records per-key results into the same telemetry stream. (CLAUDE.md "Telemetry".)
61. **AC-X-7:** No mutation of caller-owned state in any pure module. Every "plan" object returned by `phase2Transformer.applyGapFindings` is freshly constructed; the input `findings` and `existing` references are not modified. Tests assert immutability by snapshotting `JSON.stringify(input)` before/after the call and asserting equality (mirrors item 002 AC-TB-5 discipline). (CLAUDE.md FP "Immutability".)

## 3. Files in scope

Exactly these paths may be touched. Anything not on the list is out of scope; if the plan author finds they need to touch something else, that signals a re-scope, not silent inclusion.

**Added (new skill directory tree):**

```
skills/qa-plan-gap-miner/
├── SKILL.md
├── scripts/
│   ├── run.sh                                    # Bash entrypoint (CLAUDE.md NVM-sourced pattern)
│   ├── runPhase.mjs                              # Node dispatcher: argv parse + phase routing
│   └── lib/
│       ├── resolveInputs.mjs                     # Pure: issueKey → paths
│       ├── validateInputs.mjs                    # Pure: paths → ok/error (fs injected)
│       ├── loadExistingPatterns.mjs              # I/O at edge: scan knowledge/cross_functional/
│       ├── buildGapMinerPrompt.mjs               # Pure: ctx → prompt string
│       ├── buildGapMinerManifest.mjs             # Pure: ctx → manifest object
│       ├── dispatchGapAnalyzer.mjs               # I/O at edge: write manifest, log SPAWN_MANIFEST
│       ├── phase2Transformer.mjs                 # Pure: findings + existing → write/append/refuse plan
│       ├── applyGapFindingsToFs.mjs              # I/O at edge: execute the plan against the fs
│       ├── summaryBuilder.mjs                    # Pure: results + dissent data → summary.md content
│       ├── forbiddenTokenScanner.mjs             # Pure: dir + token list → findings
│       └── runManifestState.mjs                  # Pure: read/merge/write run.json transitions
├── scripts/test/
│   ├── resolveInputs.test.mjs                    # AC-T-1
│   ├── validateInputs.test.mjs                   # AC-T-2
│   ├── loadExistingPatterns.test.mjs             # AC-T-3
│   ├── buildGapMinerPrompt.test.mjs              # AC-T-4
│   ├── buildGapMinerManifest.test.mjs            # AC-T-5
│   ├── dispatchGapAnalyzer.test.mjs              # AC-T-6
│   ├── phase2Transformer.test.mjs                # AC-T-7
│   ├── run.help.test.mjs                         # AC-T-8 (subprocess smoke)
│   ├── run.backfill.test.mjs                     # AC-T-9 (subprocess smoke)
│   ├── noFeatureCoupling.test.mjs                # AC-GUARD-1..5
│   ├── noFeatureCoupling.guard.test.mjs          # AC-T-10 (validates the guard itself)
│   └── forbidden-tokens.txt                      # AC-GUARD-2 seed list
└── benchmarks/
    ├── README.md                                 # AC-BENCH-2 (Stage B convention)
    └── fixtures/
        └── .gitkeep                              # AC-BENCH-1 (tracked empty dir)

.github/agents/
└── qa-gap-analyzer.agent.md                      # AC-AGENT-1, AC-AGENT-3

.claude/agents/
└── qa-gap-analyzer.agent.md                      # AC-AGENT-2 (byte-identical mirror)
```

**Modified:** None. This item adds files only; it does not edit any existing file in `skills/strategy-knowledge/`, `skills/qa-plan-orchestrator/`, or any other directory.

**Read-only (referenced, imported, or examined for shape but not modified):**
- `skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs` — imported for `parse`, `serialize`, `ARTICLE_TYPES`, `isValidArticleType`.
- `skills/strategy-knowledge/scripts/lib/compileManifestBuilder.mjs` — read as the canonical spawn-manifest shape (`agentName`, `args.label`, `args.task`, `args.output_file`, `args.output_format`).
- `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs` lines 80–98 — read for the `SPAWN_MANIFEST: <path>` log-line convention.
- `.github/agents/qa-refactor.agent.md` — read for the agent-file frontmatter and body shape; NOT modified.
- `skills/rca/SKILL.md` and `skills/rca/scripts/run.sh` — read for SKILL.md + bash entrypoint conventions; NOT modified.
- `skills/qa-plan-orchestrator/scripts/run.sh` — read for the `usage()` pattern and argv loop; NOT modified.
- `lib/spawn-bridge.mjs` — NOT imported. Dispatcher does not call `callBridge`/`runManifest`; the orchestrator harness owns dispatch (AC-P1-6 grep guard).
- `docs/adr/0001..0004` — referenced as authority, not modified.
- `docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` — referenced verbatim in the agent prompt body for the §5.4 schema and verdict table.

## 4. Constraints

- **FP-style (CLAUDE.md).** Every module under `scripts/lib/` is either a "pure" module (no fs, no env, no time-dependent reads in the function bodies) or a thin "I/O-at-edge" module (named `dispatch*`, `apply*ToFs`, `load*`, or `runManifestState`). Tests for pure modules use no mocks. Tests for I/O modules use `mkdtempSync` real temp dirs per CLAUDE.md.
- **Immutability.** No `let` in `scripts/lib/` except where strictly required (e.g., `for` loop bounds). Plan authors prefer `map`/`filter`/`reduce` over manual loops with mutation. Returned plan objects from `phase2Transformer` are constructed with spread, never `obj.x = y`.
- **TDD red-green-refactor (CLAUDE.md).** Write all 11 new test files in `scripts/test/` first; confirm they fail; then implement red→green per file. Each `.mjs` change lands together with the test that exercises it.
- **Test location (CLAUDE.md).** Tests go under `skills/qa-plan-gap-miner/scripts/test/` — flat, filename-mirrored to the lib they exercise (`resolveInputs.mjs` → `resolveInputs.test.mjs`). Not colocated with source.
- **Subprocess smoke discipline (CLAUDE.md).** CLI entry points (`run.sh`) are smoke-tested via `spawnSync('bash', [...], { cwd: repoRoot })`. The dispatcher entry point (`runPhase.mjs`) MUST have a main guard (`if (import.meta.url === ...) main()`) so the subprocess test exercises the same path a real invocation would. (Per CLAUDE.md "subprocess smoke tests for CLI entry points".)
- **Spawn bridge (CLAUDE.md).** This skill ALWAYS uses `SPAWN_BRIDGE=orchestrator` per CLAUDE.md "Always use SPAWN_BRIDGE=orchestrator". Tests use `SPAWN_BRIDGE=stub`-style behaviour only by virtue of NOT exercising the LLM at all (the dispatcher emits a manifest and returns; the test reads the manifest off disk). No direct invocation of `lib/spawn-bridge.mjs`.
- **`SUBAGENT_RUNTIME`.** The agent file is authored for both `copilot` and `claude` runtimes per CLAUDE.md "Spawn Subagent Pattern". The mirror at `.claude/agents/` enables the Agent-tool dispatch path. The dispatcher's `_meta.json` records which runtime was active at dispatch time but does not branch behavior on it — both runtimes consume the same manifest shape.
- **No LLM in retrieval, validators, or transformers (MASTER-SPEC "Pure plumbing" invariant).** Verified by grep ACs (AC-P1-6, AC-P2-9). Only Phase 1's dispatcher (which itself does not call the LLM — it emits the manifest) sits between the LLM and the rest of the code.
- **No new top-level dependencies.** Every helper is hand-rolled or imported from existing `node:` builtins or from `strategy-knowledge`'s already-zero-dep `articleFrontmatter.mjs`.
- **Skill is standalone — no edits to strategy-knowledge or QPO.** Item 003 is purely additive. Imports across skill boundaries are read-only (item 003 imports from `strategy-knowledge`, but item 003 does not modify any file in `strategy-knowledge/`). Plan author confirms this with `git diff --stat skills/strategy-knowledge skills/qa-plan-orchestrator` → 0 files modified.
- **File-size soft target.** Per AC-X-3, no `.mjs` in scope crosses 200 lines. Plan author extracts helpers proactively when approaching 180.
- **Telemetry epilogue.** Per CLAUDE.md "Telemetry", the SKILL.md epilogue records skill usage to qa-skills Supabase. The block is copy-pasted from `skills/rca/SKILL.md` substituting the skill name.
- **LLM-vs-plumbing boundary.** Tests in this item DO NOT exercise the LLM's reasoning quality. They exercise (a) that the manifest is well-formed, (b) that the dispatcher writes the right files in the right order, (c) that the Phase 2 transformer applies the correct verdict path given a hand-authored `gap_findings.json`, (d) that the guard catches forbidden tokens. The LLM's accuracy on gap detection is Stage B work and out of scope for this autodev run.

## 5. Out of scope

The following are explicitly *not* part of item 003. If during implementation the team feels pulled toward any of these, that signals the orchestrator should re-scope, not silent inclusion.

- **`qa-xf-auditor` agent and QPO Phase 4.5 wiring** — item 004. Item 003 does not touch any file under `skills/qa-plan-orchestrator/`. The `qa-gap-analyzer` agent is the only agent file added in this item.
- **Post-Phase-5b reconciliation, `xf_audit_feedback.jsonl` emission, QPO `noFeatureCoupling.test.mjs`** — item 005. Item 003's Phase 2 transformer **reads** `xf_audit_feedback.jsonl` files via glob if any exist (AC-P2-7 dissent section), but in the Stage A reality NONE exist (item 005 emits them); the test asserts the `_(no dissent data found)_` fallback case.
- **Actual LLM accuracy / Stage B eval fixtures** — §5.8 "Stage B byproducts". Item 003 ships the `benchmarks/` directory shape + README but no live fixtures.
- **`compile --target cross_functional` routing** — item 001 already gates this (AC-CC-2 of item 001). Item 003 does NOT route through `cmd-compile`; it writes article files directly to `knowledge/cross_functional/` via `applyGapFindingsToFs.mjs`. This is the intentional write-boundary asymmetry per ADR-0001: only `qa-plan-gap-miner` may write to that namespace, and it does so without going through `cmd-compile`.
- **Promotion / `status: draft → published` workflow** — Stage B work, per §5.7 "The skill does NOT … promote articles to `published`". Articles emitted by Phase 2 are always `status: draft`.
- **Jira / Confluence / GitHub / Teams / Feishu integration** — §5.7 explicit boundary. No client code, no env vars beyond `SUBAGENT_RUNTIME` and `SPAWN_BRIDGE`.
- **Modifying `defects-analysis`** — source spec §2 non-goal, also MASTER-SPEC OUT row 4.
- **Strict frontmatter validation at write time** — the Phase 2 transformer trusts the subagent's `if_new` / `if_reinforce_mutating` block to be schema-valid up to the fields it overrides (type/status/created_by/created_at/version per AC-P2-2). Full schema enforcement on every field of the §4.1 frontmatter is **item 004's Phase 4.5 ingestion validator** per source spec §6.5 step 1. If the transformer produces an invalid article body, the article still writes (so the operator can inspect); the ingestion validator in item 004 will refuse it at audit time.
- **Backfilling historical features** — Stage B operation; out of scope for the entire autodev run per MASTER-SPEC OUT row 5.
- **Negative-control simple-feature fixture** — Stage D nice-to-have; out of scope per MASTER-SPEC OUT row 6.
- **Runbook under `docs/agents/`** — Stage D deliverable; out of scope per MASTER-SPEC OUT row 7.
- **Cross-skill shared library** — extracting `articleFrontmatter.mjs` from `strategy-knowledge/` into a top-level `lib/` is tempting (since `qa-plan-gap-miner` imports it). DO NOT do this in item 003; it expands the surface and rewrites item 001's home. If a future item needs deep cross-skill sharing, it should be its own PR with its own ADR.

## 6. Open questions

1. **Where does Phase 0 locate existing pattern IDs — via `loadExistingPatterns.mjs` (direct fs scan) or via `strategy-knowledge retrieve --type cross_functional --include-universal --min-overlap 0` (CLI shell-out)?** Source spec §5.6 says only "the subagent sees the full existing-pattern inventory" — it does not constrain the mechanism.
   - **Recommendation:** **direct fs scan** (`loadExistingPatterns.mjs` per AC-P0-3). Rationale: (a) it's a pure-ish I/O at the edge with one place to test; (b) shelling out to another skill's CLI introduces test fragility (the QA phase tests would need to invoke `bash skills/strategy-knowledge/scripts/run.sh retrieve ...` in a subprocess, doubling test setup cost); (c) the fs scan is faster on day-N with N=20 articles than any CLI hop; (d) the gap-miner is one of the writers of that namespace, so reading the same namespace via direct fs keeps the read/write path symmetric; (e) the CLI retrieve approach belongs in QPO Phase 4.5 (item 004) where the keyword-bag overlap math is needed — Phase 0 of the gap-miner just needs the ID set, no overlap math. **The retrieve CLI from item 002 is intentionally NOT used in item 003.** This is documented as an explicit design choice in `loadExistingPatterns.mjs`'s module docstring.
   - **Alternative:** call `cmd-retrieve.mjs` via shell-out. Acceptable but doubles test surface; AC author leaves this as the plan's choice but recommends direct fs.

2. **Should the dispatcher accept a `--repo-root <path>` override or an env var `GAP_MINER_REPO_ROOT` for tests?** Tests need to run `run.sh` against a temp dir so the real `output/qa-plan-gap-miner/` is not polluted.
   - **Recommendation:** support **both** an env var (`GAP_MINER_REPO_ROOT`, read by `resolveInputs.mjs`) and the natural `cwd` of `bash` (subprocess tests `cwd: <tmp>` so paths resolve there). The env var is the documented test hook; the default is the natural repo root resolved by `git -C "$SCRIPT_DIR" rev-parse --show-toplevel` per CLAUDE.md "Per-issue shell skills" pattern. Production callers never pass the env var. Documented in `run.sh` usage as "(testing hook; do not set in production)".
   - **Alternative:** require all tests to use `cwd: <tmp>` exclusively. Workable but loses the clean `output/` path resolution because the skill is no longer at `skills/qa-plan-gap-miner/` relative to the cwd.

3. **Should `articleFrontmatter` and `ARTICLE_TYPES` be extracted from `strategy-knowledge` into a top-level `lib/` for cross-skill sharing?** Item 003 imports them via a relative path crossing skill boundaries (`../../../strategy-knowledge/scripts/lib/articleFrontmatter.mjs`), which is mildly awkward but works (ESM resolves cleanly).
   - **Recommendation:** **NO — out of scope for item 003.** Extracting is item-level surgery that should be its own ADR-mediated change (it changes how item 001's tests resolve the module, requires updating every existing import in `strategy-knowledge`, and is purely cosmetic for the autodev run). The relative-path import is documented in `phase2Transformer.mjs` as a temporary cross-skill dependency with a TODO comment pointing to a future "shared knowledge lib" change. If a fourth consumer ever needs it, that future PR extracts the module — not this one.

4. **Should the Phase 1 dispatcher emit one manifest for the whole backfill batch (manifest with N requests) or one manifest per feature (sequential `SPAWN_MANIFEST:` lines)?** Source spec §5.6 says "features processed sequentially, each sees prior runs' outputs". That requires dedup-by-prior-output, which only works with per-feature dispatch (the next feature's prompt must include what the previous feature emitted).
   - **Recommendation:** **one manifest per feature**, dispatched in sequence by `run.sh`. After each per-key dispatch, the runner waits for the subagent to write `<runDir>/gap_findings.json`, then runs Phase 2, then proceeds to the next key. This is the only design consistent with §5.6 dedup. The backfill runner is thus a loop in `runPhase.mjs` calling the single-feature dispatcher; not a batch-manifest emitter. The trade-off is more orchestrator round-trips (N round-trips for N features) — acceptable since backfill is a Stage B operator activity, not a hot path.
   - **Alternative:** batch manifest. Rejected: violates the dedup contract.

5. **What does the dispatcher do under `SUBAGENT_RUNTIME=claude` (Agent-tool dispatch via the Claude Code CLI)?** Per CLAUDE.md "Claude Code (SUBAGENT_RUNTIME=claude)", the manifest file is not consumed by an orchestrator harness; instead the parent agent's session uses the Agent tool directly with the task prompt.
   - **Recommendation:** the dispatcher emits the manifest **regardless of runtime** (auditable, debuggable). Under `SUBAGENT_RUNTIME=claude`, after emitting the manifest, the dispatcher exits 0 and the parent session (whoever invoked `run.sh`) is responsible for calling the Agent tool with the manifest's `args.task` and writing the output to `args.output_file`. This keeps `run.sh` runtime-agnostic. The `_meta.json` records the runtime for ops debug. The plan author may add a stdout hint like `Note: SUBAGENT_RUNTIME=claude detected — parent must invoke Agent tool with the manifest's task prompt; the output should land at <output_file>.` to ease the on-ramp.
   - **Alternative:** branch behavior on runtime. Rejected: doubles the surface and conflates dispatcher with caller.

6. **Does `--resume` re-validate inputs even when Phase 0 is already "complete"?** Inputs can change between runs (the planner re-runs QPO; the defect report grows).
   - **Recommendation:** YES — re-validate inputs every invocation. `--resume` only skips already-complete *work*, not gates. If validation now fails (e.g., the plan file got deleted), `--resume` aborts loudly. The `existing_patterns` list is also re-loaded on every invocation (cheap). The plan author records this in the `runManifestState.mjs` module docstring.
   - **Alternative:** trust the recorded `phase0: complete` and skip validation. Rejected: too fragile.

No other open questions surfaced during spec authoring. The source design spec, ADRs, and item 001/002 outputs are self-consistent on every other point.
