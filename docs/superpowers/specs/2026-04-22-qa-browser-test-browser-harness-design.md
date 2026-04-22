# qa-browser-test: Browser Harness Primary Execution Design

**Date:** 2026-04-22
**Status:** Draft (pending user review)
**Scope:** `skills/qa-browser-test/`, `skills/qa-browser-test/SKILL.md`, `skills/browser-harness/`, `skills/strategy-knowledge/` (transition only), `bin/qa-skills`, agent definitions (`.github/agents/` or the repo's active agent directory), `setup`, `install.sh`, `README.md`
**External reference:** `browser-use/browser-harness`

---

## 1. Problem statement

`qa-browser-test` currently assumes `playwright-cli` as the browser execution layer. That assumption shows up in three places:

1. **Skill contract and prompts.** The skill docs, Stage 6 object-creation flow, and Stage 7 scenario-execution prompts all instruct agents to use `playwright-cli`.
2. **Knowledge flow.** Stage 2 retrieves local `strategy-knowledge` articles into `context/wiki_knowledge.md`, and Stage 9 compiles new local wiki output back into `knowledge/operational/`.
3. **Setup and onboarding.** `README.md` still treats `@playwright/cli` as the primary browser prerequisite, `setup` / `install.sh` do not yet install the shipped `browser-harness` runtime, and the vendored `skills/browser-harness/` docs still describe a separate install flow.

That model works, but it is not optimised for the main goal approved during brainstorming: **higher execution success on tricky real-world UIs**. `browser-harness` offers a stronger fit for that goal because it is built around direct CDP control of a real browser, screenshots-first interaction, editable helpers, and reusable site/domain skills.

At the same time, a one-shot full replacement is too risky because:

- `browser-harness` is not a drop-in substitute for the current local wiki retrieval/injection model.
- Local Chrome attach is not the right default for unattended or CI runs.
- `qa-browser-test` still needs explicit run artifacts, state transitions, and auditable evidence even if durable browser knowledge moves elsewhere.

The design therefore needs to **make browser-harness the primary interactive executor** without breaking the current orchestration model or forcing CI onto the same path on day one.

## 2. Design goals

- **Goal 1.** Local interactive `qa-browser-test` runs use `browser-harness` as the default browser backend.
- **Goal 2.** CI and unattended runs keep a safe fallback backend during migration.
- **Goal 3.** Durable browser/site mechanics move toward `browser-harness` domain and interaction skills rather than remaining primarily in `strategy-knowledge`.
- **Goal 4.** `setup` and `install.sh` install the shipped `browser-harness` runtime for local users instead of sending them through a separate manual install path.
- **Goal 5.** `README.md` documents `browser-harness` as the primary local tool without any external clone/install prompt; the only post-install browser step is explicit `browser-harness --setup` attach/bootstrap when needed.
- **Goal 6.** Backend selection and knowledge-source fallback are explicit in run state and logs — no silent fail-open behavior.
- **Goal 7.** Existing orchestration stages, evidence files, review loops, and resumability stay intact.

## 3. Proposed approach

### 3.1 Architecture summary

Keep `qa-browser-test` as the **orchestrator of record**. Do not replace its stage machine, run directory structure, approval loop, or reporting pipeline.

Instead, introduce a small set of new units with clear boundaries:

| Unit | Responsibility | Inputs | Outputs |
| --- | --- | --- | --- |
| Harness runtime packaging/bootstrap | Make the shipped harness installable from repo bootstrap | vendored `skills/browser-harness/`, local/ci mode, Python/`uv` availability | installed `browser-harness` command + bootstrap status |
| Browser backend resolver | Decide which browser backend this run uses | CLI/env config, local install availability, execution mode | backend record stored in run/task state |
| Backend prompt adapter | Build backend-specific browser instructions for Stage 6 and Stage 7 prompts | backend record, env pool, headless/runtime info | prompt fragments + capability notes |
| Harness knowledge bridge | Pull relevant browser-harness skill knowledge into the run | vendored harness tree, URLs, scenario titles, knowledge hints | `context/knowledge_for_agents.md`, manifest JSON |
| Learning exporter | Turn run lessons into browser-harness-ready review artifacts | lessons, outputs, run metadata, matched skills | reviewable patch/note artifact |

Each unit is small, independently testable, and replaceable without changing the rest of the pipeline.

Browser-harness now ships inside this repo at `skills/browser-harness/`, so the design shifts install ownership into repo bootstrap. `setup` and `install.sh` install or update the vendored runtime for local users, while `setup --ci` keeps the compatibility backend only.

Current repo state matters here: the shipped `skills/browser-harness/` tree contains `SKILL.md`, `install.md`, `helpers.py`, and domain/interaction skills, but it does not yet expose an installable package boundary or repo-owned executable. The first implementation slice must therefore make the vendored harness installable before the backend switch can rely on it.

#### Repo-owned install shape

1. **Recommended:** add a repo-owned executable at `bin/browser-harness` backed by vendored runtime code under `skills/browser-harness/` plus a repo-local Python environment created by `setup`. This fits the current bootstrap shape because `install.sh` already adds the repo `bin/` directory to `PATH`.
2. **Acceptable fallback:** make `skills/browser-harness/` an installable Python project and have `setup` install it from the vendored path with `uv`.
3. **Rejected for this plan:** keep the external clone/manual install flow as the primary path.

### 3.2 Browser backend model

Add an explicit backend selector, for example:

```text
run.sh --browser-backend auto|browser-harness|playwright-cli
run.sh --execution-mode interactive|ci
QA_BROWSER_BACKEND=auto|browser-harness|playwright-cli
QA_BROWSER_EXECUTION_MODE=interactive|ci
```

Behavior:

1. **Execution mode resolution precedence:** CLI flag → `QA_BROWSER_EXECUTION_MODE` → inferred default.
2. **Inferred default mode:** `ci` when `CI=true`; otherwise `interactive`.
3. **Unattended non-CI runners:** any unattended run that should avoid local browser attach must set `--execution-mode ci` or `QA_BROWSER_EXECUTION_MODE=ci` explicitly.
4. **Backend resolution precedence:** CLI flag → `QA_BROWSER_BACKEND` → `auto`.
5. **Local interactive runs:** `auto` prefers `browser-harness` if the command is installed and healthy.
6. **CI/unattended runs:** `auto` resolves to the compatibility backend during the migration window.
7. **Explicit override:** `browser-harness` or `playwright-cli` forces the selection and errors clearly if unavailable.
8. **Explicit CI guardrail:** `--execution-mode ci --browser-backend browser-harness` fails fast in the initial design, because remote harness support is out of scope and this repo does not provision an unattended harness session.

Auto-selection health contract for `browser-harness`:

1. `command -v browser-harness` succeeds after repo bootstrap
2. the vendored harness home at `<repo>/skills/browser-harness` exists
3. `browser-harness --doctor` exits successfully

If any of those checks fail, `auto` resolves to the compatibility backend and records that choice in persisted state.

The selected mode/backend is written into `task.json` so every later stage can read the same decision:

```json
{
  "execution": {
    "mode": "interactive|ci",
    "backend": "browser-harness|playwright-cli",
    "selection_reason": "explicit-browser-harness|explicit-playwright-cli|auto-interactive|auto-ci|legacy-resume-backfill",
    "compat_backend_used": true,
    "backend_fallback_reason": "not-bootstrapped|doctor-failed|auto-ci-mode|legacy-resume-backfill|null"
  }
}
```

Persisted-contract rule:

1. The root-level `execution` field in `task.json` is the source of truth for the run.
2. `run.json` may mirror the choice in spawn/history entries for observability, but consumers read the `execution` field from `task.json`.
3. On `--resume`, if `task.json` already has an `execution` field, the resolver reuses it unchanged.
4. On older runs that predate this field, `run.sh` backfills the `execution` field into `task.json` once before dispatch. If the caller did not provide explicit flags/env, the backfill defaults to `playwright-cli` compatibility mode so legacy resumes preserve old behavior.
5. `compat_backend_used` is `true` whenever the selected backend is `playwright-cli`, whether that choice came from explicit override, auto-selection, or legacy backfill.
6. `backend_fallback_reason` is `null` for explicit backend choices that did not fallback; otherwise it records why `auto` or legacy backfill landed on the compatibility backend.

The resolver must not silently change backend mid-run.

### 3.3 Backend prompt adapters

Replace hardcoded `playwright-cli` prompt text with backend-specific adapters.

For `browser-harness`, the adapter should:

- instruct agents to use the `browser-harness` command rather than `playwright-cli`
- include the expected working pattern (`helpers.py`, screenshots first, `new_tab()`, `wait_for_load()`)
- format environment data so the executor knows which URLs, slots, and credentials belong to which role
- explain when the run is interactive local vs compatibility mode

For `playwright-cli`, the current prompt behavior stays intact behind the compatibility adapter.

Initial integration points:

- Stage 6 object creation guidance
- Stage 7 scenario execution prompt generation
- the active executor agent definition (`qa-scenario-executor`) so its base instructions no longer hardcode `playwright-cli`
- the new `qa-browser-harness-learning-writer` agent definition
- any related tests that currently assert the `playwright-cli` string directly

Stage 6 contract:

- Before orchestrator-driven object creation begins, Stage 6 writes `context/object_creation_browser_contract.json`.
- `runStage.mjs` owns writing the contract file before emitting/continuing Stage 6 orchestration.
- `spawn_manifest_objects.json` carries `browser_contract_path` so the orchestrator can load the same file deterministically on resume.
- Contract schema:

```json
{
  "backend": "browser-harness|playwright-cli",
  "browser_instructions": "string",
  "env_pool": { "library": ["default"], "webstation": [], "bi_web": [] },
  "environment_path": "<runDir>/context/environment.json",
  "env_slots": {
    "library": {
      "default": { "url": "https://example/MicroStrategyLibrary", "user": "mstr1", "pass_env": "QA_LIBRARY_DEFAULT_PASS" }
    }
  },
  "headless_mode": true,
  "execution": { "mode": "interactive|ci", "selection_reason": "..." }
}
```

`bi` remains CLI shorthand for flags, but the internal state/JSON key stays `bi_web` to match existing qa-browser-test contracts.

- For `browser-harness`, the orchestrator uses that contract to drive object creation through `browser-harness`.
- For `playwright-cli`, the orchestrator keeps the current path, but reads the same contract shape so Stage 6 and Stage 7 stay aligned.
- Stage 6 state updates (`created: true`, task/run bookkeeping) remain owned by the existing orchestrator loop, not by the contract writer.

### 3.4 Knowledge retrieval bridge

During the transition, Stage 2 remains the knowledge-loading stage, but its primary source changes.

Ownership rules are explicit and backend-specific:

- **`browser-harness` backend:** Stage 2 owns browser-harness retrieval and writes harness-derived artifacts.
- **`playwright-cli` backend:** Stage 2 keeps the current wiki retrieval path and writes compatibility artifacts.

The bridge should search:

1. **`domain-skills/` by site/domain**
   - derive host/domain candidates from environment URLs
   - score candidate skill folders and files by hostname, site alias, and scenario-title overlap
2. **`interaction-skills/` by mechanic**
    - match scenario text and `knowledge_required` hints to common mechanics like uploads, dialogs, tabs, iframes, downloads, screenshots, shadow DOM, and scrolling

Scoring / tie-break rule:

1. Score = hostname bonus + title-token overlap + `knowledge_required` token overlap + mechanic keyword overlap.
2. Hostname bonus = `4` for exact hostname match, `2` for derived site-key match, `0` otherwise.
3. Keep only matches with score `>= 2`.
4. Higher score wins.
5. On equal score, prefer an exact hostname match over a derived site alias match.
6. On equal score after hostname tie-break, prefer the shorter relative path.
7. On equal score and equal path length, prefer lexicographically smaller relative paths.

Retention rule:

- retain up to 5 `domain-skills` matches and up to 5 `interaction-skills` matches after sorting with the deterministic rule above

Outputs:

- `context/knowledge_for_agents.md` — canonical downstream prompt artifact for Stages 3, 4, 5, and 7
- `context/knowledge_for_agents_manifest.json` — canonical machine-readable retrieval state
- `context/knowledge_gaps.json` — backend-neutral gap summary for Stage 9
- backend-specific debug artifacts (`context/browser_knowledge.md` or `context/wiki_knowledge.md`) may exist during migration, but downstream stages should not depend on them

`context/knowledge_for_agents_manifest.json` contract:

```json
{
  "backend": "browser-harness",
  "knowledge_source": "browser-harness|strategy-knowledge|none",
  "harness_home": "/abs/path",
  "matched_domain_skills": [
    { "path": "domain-skills/github/upload.md", "reason": "hostname+title", "score": 7 }
  ],
  "matched_interaction_skills": [
    { "path": "interaction-skills/uploads.md", "reason": "knowledge_required", "score": 5 }
  ],
  "source_articles": [],
  "unmatched_topics": ["bulk download"],
  "knowledge_fallback_used": false,
  "fallback_reason": null
}
```

`source_articles` is populated only when `knowledge_source` is `strategy-knowledge`.
`harness_home` is `null` for non-harness runs.

Allowed non-null `fallback_reason` values:

- `no-harness-match`
- `harness-retrieval-error`
- `no-strategy-knowledge-match`
- `strategy-knowledge-retrieval-error`
- `no-knowledge-available`
- `both-retrieval-paths-errored`

Cross-backend required values:

| State | `knowledge_source` | `matched_domain_skills` / `matched_interaction_skills` | `source_articles` | `knowledge_fallback_used` | `fallback_reason` |
| --- | --- | --- | --- | --- | --- |
| Harness match found | `browser-harness` | populated from harness matches | `[]` | `false` | `null` |
| Harness zero-match fallback | `strategy-knowledge` | `[]` | populated from fallback retrieval | `true` | `no-harness-match` |
| Harness retrieval error fallback | `strategy-knowledge` | `[]` | populated from fallback retrieval | `true` | `harness-retrieval-error` |
| Compatibility backend run | `strategy-knowledge` | `[]` | populated from current retrieval | `false` | `null` |
| Compatibility backend zero-match | `strategy-knowledge` | `[]` | `[]` | `false` | `no-strategy-knowledge-match` |
| Compatibility retrieval error | `none` | `[]` | `[]` | `false` | `strategy-knowledge-retrieval-error` |
| Harness fallback also zero-match | `none` | `[]` | `[]` | `true` | `no-knowledge-available` |
| Both retrieval paths errored | `none` | `[]` | `[]` | `true` | `both-retrieval-paths-errored` |

`source_articles` entry shape:

```json
{ "slug": "report-editor-selectors", "title": "Report editor selectors", "path": "knowledge/operational/report-editor-selectors.md" }
```

`context/knowledge_gaps.json` contract:

```json
{
  "backend": "browser-harness|playwright-cli",
  "matched_sources": [
    "domain-skills/github/upload.md",
    "interaction-skills/uploads.md"
  ],
  "covered_topics": ["upload flow"],
  "unmatched_topics": ["bulk download"],
  "covered_seeds": ["upload flow"],
  "uncovered_seeds": ["bulk download"],
  "gap_reason": "none|no-harness-match|harness-retrieval-error|no-strategy-knowledge-match|strategy-knowledge-retrieval-error|no-knowledge-available|both-retrieval-paths-errored"
}
```

Compatibility rule: `context/knowledge_gaps.json` becomes the only Stage 9 gap-input contract for **both** backends. The `playwright-cli` path keeps the current write destination (`strategy-knowledge`) during migration, but it reads the new backend-neutral gap schema rather than the old one.

Legacy telemetry compatibility: when available, `context/knowledge_gaps.json` may also carry the old informational fields (`query_terms`, `gap_seeds`, `articles_found`, `rejected_articles`) for reporting/telemetry only. New consumers must rely on the backend-neutral fields above.

Cross-backend required values for `context/knowledge_gaps.json`:

| State | `matched_sources` | `covered_topics` / `covered_seeds` | `unmatched_topics` / `uncovered_seeds` | `gap_reason` |
| --- | --- | --- | --- | --- |
| Harness match found | matched harness file paths | populated | remaining unmatched topics | `none` |
| Harness zero-match fallback | fallback article paths | topics covered by fallback articles | remaining unmatched topics | `no-harness-match` |
| Harness retrieval error fallback | fallback article paths | topics covered by fallback articles | remaining unmatched topics | `harness-retrieval-error` |
| Compatibility backend with wiki matches | fallback article paths | topics covered by wiki retrieval | remaining unmatched topics | `none` |
| Compatibility backend zero-match | `[]` | `[]` | all requested topics | `no-strategy-knowledge-match` |
| Compatibility retrieval error | `[]` | `[]` | all requested topics | `strategy-knowledge-retrieval-error` |
| No knowledge available at all | `[]` | `[]` | all requested topics | `no-knowledge-available` |
| Both retrieval paths errored | `[]` | `[]` | all requested topics | `both-retrieval-paths-errored` |

Deterministic fallback rule:

1. If backend is `browser-harness`, Stage 2 first retrieves harness knowledge.
2. If harness retrieval returns at least one match, `context/knowledge_for_agents.md` contains **only** harness knowledge plus source labels, `knowledge_source` is `browser-harness`, and `knowledge_fallback_used` stays `false`.
3. If harness retrieval returns zero matches, Stage 2 automatically attempts the compatibility fallback path. If fallback articles exist, it sets `knowledge_source` to `strategy-knowledge`, sets `knowledge_fallback_used: true`, and records `fallback_reason: no-harness-match`.
4. If harness retrieval errors or the harness checkout is unreadable after `browser-harness` was selected, Stage 2 still attempts the compatibility fallback path. If fallback articles exist, it sets `knowledge_source` to `strategy-knowledge`, sets `knowledge_fallback_used: true`, and records `fallback_reason: harness-retrieval-error`.
5. If backend is `playwright-cli`, Stage 2 stays on the existing wiki retrieval logic, publishes the canonical alias `context/knowledge_for_agents.md`, and writes `context/knowledge_gaps.json` from the same retrieval output.
6. If the compatibility retrieval finds zero articles, Stage 2 still writes both canonical artifacts with `N = 0`, empty source arrays, and `gap_reason: no-strategy-knowledge-match`.
7. If compatibility retrieval itself errors, Stage 2 still writes both canonical artifacts with `N = 0`, `knowledge_source: none`, empty source arrays, and `gap_reason: strategy-knowledge-retrieval-error`.
8. If a browser-harness run reaches the compatibility fallback path and that fallback also finds zero articles, Stage 2 writes both canonical artifacts with `N = 0`, `knowledge_source: none`, empty source arrays, `knowledge_fallback_used: true`, `fallback_reason: no-knowledge-available`, and `gap_reason: no-knowledge-available`.
9. If Stage 2 cannot load either harness knowledge or compatibility knowledge because both retrieval paths errored, it still writes both canonical artifacts with `N = 0`, `knowledge_source: none`, empty source arrays, `knowledge_fallback_used: true`, `fallback_reason: both-retrieval-paths-errored`, and `gap_reason: both-retrieval-paths-errored`.

Legacy resume rule:

- When resuming an older run that lacks `context/knowledge_for_agents.md`, `runStage.mjs` resets Stage 2 to pending and re-runs it.
- Missing per-scenario canonical artifacts are regenerated lazily by Stage 7 when each scenario is prepared for execution; the pipeline does **not** try to reinterpret old `wiki_knowledge*` files as canonical outputs.
- This keeps resumability intact without a one-off migration script.

Stage 7 keeps ownership of **per-scenario knowledge snapshots**:

- every backend publishes `context/knowledge_for_agents_<scenarioId>.md` as the canonical per-scenario path
- backend-specific copies may exist for debugging during migration

Stage 7 refresh rule:

1. `browser-harness` backend: re-run the same matching logic against the single scenario title and `knowledge_required` hints.
2. A scenario-specific match counts as **new or better-scored** when either its path does not appear in the root `context/knowledge_for_agents_manifest.json`, or it matches the same path with a strictly higher score than the root manifest entry.
3. If the scenario-specific retrieval produces at least one new or better-scored match than Stage 2, write a refreshed `context/knowledge_for_agents_<scenarioId>.md`.
4. In both refresh and copy cases, Stage 7 also writes `context/knowledge_for_agents_<scenarioId>.json` carrying the same scored match arrays as the root manifest plus scenario-specific fields.
5. Otherwise copy `context/knowledge_for_agents.md` to the per-scenario path and write a per-scenario manifest that mirrors the root manifest plus `scenario_id`.
6. `playwright-cli` backend: keep the current per-scenario refresh behavior, but publish the result at the canonical `knowledge_for_agents_<scenarioId>.md` path and matching per-scenario JSON path.

Every `context/knowledge_for_agents_<scenarioId>.md` file must carry the same dual-marker contract and `N` counting rule as the root `context/knowledge_for_agents.md` file.

Per-scenario manifest contract:

```json
{
  "scenario_id": "scenario-01",
  "knowledge_path": "context/knowledge_for_agents_scenario-01.md",
  "source_mode": "scenario-refresh|copied-root|refresh-error",
  "knowledge_entry_count": 3,
  "matched_domain_skills": [
    { "path": "domain-skills/github/upload.md", "reason": "hostname+title", "score": 8 }
  ],
  "matched_interaction_skills": [
    { "path": "interaction-skills/uploads.md", "reason": "knowledge_required", "score": 5 }
  ],
  "source_articles": [],
  "knowledge_source": "browser-harness|strategy-knowledge|none",
  "knowledge_fallback_used": false,
  "fallback_reason": null
}
```

`source_mode` meanings:

- `scenario-refresh` — scenario-specific retrieval succeeded and produced a refined snapshot
- `copied-root` — Stage 7 copied the root artifact because there was no better scenario-specific result
- `refresh-error` — Stage 7 refresh failed, so it copied the root artifact and recorded the refresh failure in debug/status output

Executor-facing alias rule:

- `wiki_knowledge_path` continues as the Stage 7 manifest argument name during migration, but it points to `knowledge_path` from the per-scenario manifest above.
- `wiki_articles` in `scenario_meta_<scenarioId>.json` mirrors `knowledge_entry_count` for one migration cycle.

Prompt markers also become backend-neutral. Prompt builders should migrate from `WIKI_INJECTED` to `KNOWLEDGE_INJECTED`; during migration, the shared prompt helper may emit both markers from the same article count so older consumers remain compatible while planners/executors are updated.

Dual-marker rule:

1. `context/knowledge_for_agents.md` always starts with `<!-- KNOWLEDGE_INJECTED: N items -->`.
2. During migration, the same artifact also includes `<!-- WIKI_INJECTED: N articles -->` immediately after it, using the same `N`.
3. Updated consumers (Stages 3/4/5/7 prompt builders) must parse `KNOWLEDGE_INJECTED`.
4. Legacy consumers may continue to accept `WIKI_INJECTED` until the compatibility cleanup removes it in a later change.

`N` equals the total number of knowledge entries included in `context/knowledge_for_agents.md`: matched domain-skill files + matched interaction-skill files + compatibility fallback articles.

Compatibility aliases that remain in the first migration:

- `wiki_knowledge_path` continues as the Stage 7 manifest argument name, but it points to `context/knowledge_for_agents_<scenarioId>.md`
- `wiki_articles` / `--wiki-articles` continue as field/flag names for article-count telemetry, but they count backend-neutral knowledge entries
- `scenario_meta_<scenarioId>.json` keeps its existing `wiki_articles` field name for one migration cycle, populated from the same backend-neutral count

Non-prompt migration matrix:

| Legacy consumer | Migration rule |
| --- | --- |
| `scenario_meta_<scenarioId>.json`.`wiki_articles` | keep alias one migration cycle; value mirrors `knowledge_entry_count` |
| status output / run summaries | show `backend`, `knowledge_source`, and fallback reasons from canonical JSON |
| cost tracker stage-file mapping | accept canonical `knowledge_for_agents*` paths and keep legacy alias support during the migration window |
| telemetry based on `knowledge_gaps.json` | read the new backend-neutral schema; legacy informational fields remain optional |

Artifact matrix:

| Stage | `browser-harness` backend | `playwright-cli` backend |
| --- | --- | --- |
| Stage 2 | `knowledge_for_agents.md` + manifest + `knowledge_gaps.json`, sourced from harness skills or deterministic fallback | `knowledge_for_agents.md` + manifest + `knowledge_gaps.json`, sourced from current wiki retrieval |
| Stages 3/4/5 | read `knowledge_for_agents.md` | read `knowledge_for_agents.md` |
| Stage 6 | `object_creation_browser_contract.json` drives orchestrator object creation | same contract shape, compatibility backend |
| Stage 7 | `knowledge_for_agents_<scenarioId>.md` + `.json` | `knowledge_for_agents_<scenarioId>.md` + `.json` |
| Stage 9 | `knowledge_injection_result.json` + harness-learning manifest (+ patch when proposals exist) | `knowledge_injection_result.json` + current `strategy-knowledge` injection path, fed by the same `knowledge_gaps.json` schema |

### 3.5 Learning export instead of local wiki-first injection

Stage 9 changes more than any other stage because `browser-harness` knowledge is organised as reusable domain/interaction skill content rather than the current local article workflow.

The end state is:

- durable browser/site knowledge lives in `browser-harness`
- `qa-browser-test` keeps **run-local evidence**, **lessons**, and **telemetry**
- new durable knowledge is emitted as a **reviewable browser-harness learning artifact**, not as the primary local wiki article

Ownership is backend-specific:

- **`browser-harness` backend:** Stage 9 writes harness-learning artifacts and does **not** write new `strategy-knowledge` articles.
- **`playwright-cli` backend:** Stage 9 keeps the current `strategy-knowledge` injection path during migration and continues reading `context/knowledge_gaps.json` as its gap input.

For `browser-harness` runs, Stage 9 always writes:

1. `context/browser_harness_learning_manifest.json`
2. `context/knowledge_injection_result.json`

It writes the patch artifact only when there is durable learning worth proposing:

3. `context/browser_harness_learning_patch.md`

Manifest contract:

```json
{
  "status": "drafting|pending_review|invalid|skipped",
  "reason": "no durable browser learning|has proposals|patch validation failed|writer-retry-cap-exceeded",
  "backend": "browser-harness",
  "run_dir": "/abs/path/to/run",
  "harness_home": "/abs/path",
  "matched_domain_skills": ["domain-skills/github/upload.md"],
  "matched_interaction_skills": ["interaction-skills/uploads.md"],
  "uncovered_topics": ["drag to reorder"],
  "proposals": [
    {
      "target_path": "domain-skills/github/upload.md",
      "kind": "update",
      "topic_seed": "upload flow",
      "uncovered_topics": ["upload flow"],
      "summary": "Document the stable upload entrypoint and the wait needed after file selection.",
      "matched_skills": ["context/browser_harness_source_snapshot/domain-skills/github/upload.md"],
      "source_files": [
        "lessons_learned.md",
        "scenario_result_scenario-01.json"
      ],
      "source_hosts": ["github.com"]
    }
  ],
  "review_handoff": "Review patch markdown, apply it to the vendored `skills/browser-harness/` tree in this repo if accepted, then land it with the qa-skills change."
}
```

`source_files` are run-relative paths rooted at `<runDir>/`, not absolute paths.
`run_dir` is the base path for resolving all run-relative paths in the manifest.
`matched_skills` are run-relative snapshot paths under `<runDir>/context/browser_harness_source_snapshot/`. Before emitting the learning manifest, Stage 9 snapshots every referenced harness file into that directory so retries/resume read stable inputs rather than the live vendored tree.
`topic_seed`, `uncovered_topics`, and `summary` are per-proposal fields so slugging and patch text do not need to infer topic ownership from the top-level manifest.

`context/knowledge_injection_result.json` contract:

```json
{
  "backend": "browser-harness|playwright-cli",
  "status": "drafting|completed|skipped|invalid",
  "reason": "string|null",
  "artifacts": [
    "context/browser_harness_learning_manifest.json",
    "context/browser_harness_learning_patch.md"
  ]
}
```

Both backends must update `context/knowledge_injection_result.json` before Stage 9 exits so status, resume, and observability consumers have a single canonical file. Use `status: drafting` whenever Stage 9 has emitted work for a later resume step and is waiting on external output.

Proposal rules:

1. **`kind: update`** — use when the lesson maps to an existing matched skill file.
2. **`kind: create`** — use when there is durable browser learning but no matched file should be updated.

Target-path rules for `kind: create`:

1. If the learning is site-specific, create under `domain-skills/<target-site>/<slug>.md`.
2. If the learning is cross-site and mechanic-specific, prefer `kind: update` against an existing `interaction-skills/<mechanic>.md` file when one is already matched.
3. The initial design does **not** create brand-new `interaction-skills/*.md` files automatically. If no existing interaction skill is a good fit, fall back to `kind: create` under `domain-skills/<target-site>/<slug>.md`.

`target-site` precedence:

1. most frequent host in `proposal.source_hosts`
2. tie-break via the run-level primary-site precedence below

Normalization rule:

- Both retrieval and create-path generation use the same `normalizeSiteKey(host)` rule: lowercase host, strip leading `www.`, take the first DNS label, and replace any non-alphanumeric run with `-`.
- If retrieval already matched an existing domain-skill folder, that folder name wins over a fresh normalization result so new learning round-trips into the same folder.

Run-level `primary-site` precedence for multi-env runs:

1. first configured `library` URL host
2. else first configured `webstation` URL host
3. else first configured `bi_web` URL host
4. else first environment host in sorted order

`<slug>` is the kebab-case form of `proposal.topic_seed`; if `topic_seed` is empty, use the kebab-case form of the first entry in `proposal.uncovered_topics`; if that is also empty, use the kebab-case form of the first sentence in `proposal.summary`.

Collision rule for `kind:create`:

1. If the computed `target_path` already exists in the harness snapshot or live repo checkout, convert the proposal to `kind:update` on that path and add the snapshotted existing file to `proposal.matched_skills`.
2. If multiple create proposals in the same run compute the same new `target_path`, merge them into one proposal by unioning `source_files`, `source_hosts`, `uncovered_topics`, and `matched_skills`, preserving the first proposal's order.

`context/browser_harness_learning_patch.md` must contain:

1. `# Browser Harness Learning Patch`
2. `## Proposal 1 - <target_path>`
3. `### Existing matched skills`
4. `### Proposed additions or edits`
5. `### Supporting evidence`
6. `### Reviewer checklist`

Repeat the `## Proposal N - <target_path>` block in manifest order for every proposal. The patch is invalid if any proposal is missing, out of order, or missing one of the four required `###` subsections.

Resume flow for `browser-harness` runs:

1. Stage 9 composes the manifest first.
2. If `proposals.length === 0`, the stage writes `status: skipped`, sets `reason: no durable browser learning`, does **not** create a patch file, and completes without emitting a spawn manifest.
3. If proposals exist, the stage writes `status: drafting` before emitting `spawn_manifest_browser_harness_learning.json`.
4. `spawn_manifest_browser_harness_learning.json` is consumed by a dedicated subagent, `qa-browser-harness-learning-writer`, whose only job is to read the manifest inputs and write `context/browser_harness_learning_patch.md`.
5. On `--resume`, if proposals exist and the patch file is still missing, Stage 9 re-emits the spawn manifest instead of failing.
6. If the patch file exists, Stage 9 validates the required sections, updates the manifest to `pending_review`, and marks the stage completed.
7. If the patch file exists but fails validation, Stage 9 updates the manifest to `status: invalid`, sets `reason: patch validation failed`, errors explicitly, and stays resumable until the patch file is corrected.
8. Repeated missing or invalid patch outputs follow the repo's existing spawn-manifest retry cap (3 attempts). After the cap is exceeded, Stage 9 updates the manifest to `status: skipped`, sets `reason: writer-retry-cap-exceeded`, leaves the manifest on disk for inspection, and continues as a best-effort/non-fatal stage.

`spawn_manifest_browser_harness_learning.json` contract:

```json
{
  "requests": [
    {
      "openclaw": {
        "agentName": "qa-browser-harness-learning-writer",
        "args": {
          "label": "browser-harness-learning",
          "manifest_path": "<runDir>/context/browser_harness_learning_manifest.json",
          "output_file": "<runDir>/context/browser_harness_learning_patch.md",
          "output_format": "markdown",
          "task": "Write context/browser_harness_learning_patch.md with the exact required headings, one ordered proposal block per target_path, and evidence drawn only from the manifest source files."
        }
      }
    }
  ]
}
```

Learning-writer validation contract:

- The subagent must write markdown with the exact required heading structure listed above.
- The output file must mention every proposal `target_path` from the manifest.
- The writer resolves `source_files` and `matched_skills` relative to `run_dir`.
- On resume, Stage 9 validates headings, manifest order, required subsections, and target-path coverage before accepting the patch.

Stage 9 aggregation rule:

- For `browser-harness` runs, Stage 9 builds proposal targeting from the union of:
  - `context/knowledge_for_agents_manifest.json`
  - every `context/knowledge_for_agents_<scenarioId>.json`
  - `context/knowledge_gaps.json`
- If the same match path appears in both root and per-scenario manifests, the per-scenario manifest wins for that scenario's evidence selection.
- Final run-level proposal targeting is deduplicated by highest score, then per-scenario over root, then lexicographic `target_path`.

Scenario-specific matches override root matches only for that scenario's evidence selection; the final target-path decision is still deduplicated across the whole run.

The stage should not auto-apply patches into the vendored harness tree. Human review remains the gate before mutating shipped browser-harness content in this repo.

`strategy-knowledge` remains available only as transitional compatibility machinery until the browser-harness knowledge path is proven good enough to retire it.

## 4. Bootstrap, setup, and README design

### 4.1 Repo-owned install path

`qa-skills` should now take ownership of installing the shipped browser-harness runtime for local users because the harness lives inside this repo. The external clone/install prompt should be removed from the design entirely.

Preferred lifecycle:

1. `setup` or `install.sh` installs or updates the vendored browser-harness runtime from this repo.
2. `setup` verifies the command with `browser-harness --doctor`.
3. If doctor says browser attach/bootstrap is still needed, the user runs `browser-harness --setup` once.
4. Upstream browser-use docs remain a reference link only, not the primary installation path.

Implementation note: the current shipped `skills/browser-harness/` tree is not yet directly installable. This plan therefore explicitly adds a bootstrap slice to expose a repo-owned executable first, rather than pretending `setup` can install the current tree unchanged.

### 4.2 `setup` / `install.sh` behavior

`setup` becomes the owner of local browser-harness installation. Based on the current script shape, the design change should be:

1. Keep the existing Node / npm dependency work intact.
2. Add a local-workstation branch (default) that bootstraps browser-harness from the vendored repo content.
3. Recommended implementation: create or refresh a repo-local Python environment for the vendored harness and expose `bin/browser-harness` as the stable command. This avoids depending on a second global tool-bin path because `install.sh` already exports the repo `bin/` directory.
4. If the chosen implementation still depends on `uv`, `setup` should check for it explicitly and fail with one clear install hint rather than falling back silently.
5. Run `browser-harness --doctor` as post-install validation in local mode.
6. If doctor passes but browser attach is incomplete, print `browser-harness --setup` as the next step instead of embedding a long manual bootstrap recipe in the README.
7. Keep `setup --ci` compatibility-backend-only during migration: install `@playwright/cli`, skip local browser-harness attach/bootstrap, and record that the compatibility backend is the CI path.
8. Print an explicit summary line showing whether browser-harness was installed, verified, skipped for CI, or failed.

`install.sh` also needs a corresponding change. The current script always calls `setup --ci`, which would prevent local installs from ever receiving browser-harness. The revised plan should therefore:

1. stop hard-coding `setup --ci` for every install
2. call plain `setup` for normal workstation installs
3. reserve `setup --ci` for explicit CI bootstrap only
4. preserve the existing repo `bin/` PATH export, which is why the wrapper/entrypoint approach is preferred

Operational split:

1. **`install.sh`** bootstraps the repo checkout and then calls local `setup` unless the caller explicitly wants CI mode.
2. **Plain `setup`** installs or updates browser-harness from the vendored repo content and verifies it.
3. **`browser-harness --setup`** remains the one-time interactive browser attach step when doctor reports it is needed.
4. **CI** continues to use the compatibility backend during the migration window.

### 4.3 README changes

`README.md` should split browser usage into two sections and remove the external install prompt entirely:

1. **Local interactive mode**
  - browser-harness as the default runtime for `qa-browser-test`
  - document `bash setup` (or `bash install.sh`) as the way to install the shipped browser-harness runtime
  - show a short verification flow: `browser-harness --doctor`, then `browser-harness --setup` only if attach/bootstrap is still needed
  - add `uv` as a local prerequisite only if the chosen packaging approach still requires it
  - keep the upstream `browser-use/browser-harness` URL as a reference for provenance or deeper docs, not as a required install step
2. **CI / unattended mode**
  - compatibility backend during migration
  - unattended non-CI runners must set `--execution-mode ci` / `QA_BROWSER_EXECUTION_MODE=ci` explicitly
  - explicit note that local Chrome attach is not the CI path
  - future note for remote harness support if implemented later

`playwright-cli` should move from “primary prerequisite” to “migration compatibility backend” in the docs, and the `skills/qa-browser-test/` description should say that scenarios run via browser-harness by default with Playwright as the fallback path.

## 5. Rollout plan

### 5.1 Phase 0 — package the vendored harness and wire bootstrap

Ship the repo-owned install path first. Until this exists, the rest of the backend plan cannot rely on browser-harness actually being present after setup.

Deliverables:

- repo-owned browser-harness executable boundary (preferred: `bin/browser-harness` backed by vendored runtime)
- local `setup` path installs or updates the shipped harness from this repo
- `install.sh` stops forcing `setup --ci` for workstation installs
- local post-install `browser-harness --doctor` verification plus explicit `browser-harness --setup` handoff when attach is still needed

### 5.2 Phase 1 — backend abstraction

Ship the backend resolver and prompt adapters first.

Deliverables:

- backend selection config
- state/log recording of selected backend
- Stage 6 and Stage 7 prompt builders that no longer hardcode one browser tool
- tests covering both backend prompt shapes

This phase improves architecture without changing the knowledge model yet.

### 5.3 Phase 2 — harness knowledge bridge

Make Stage 2 read browser-harness knowledge as the primary source and write the new `knowledge_for_agents.*` artifacts.

Deliverables:

- harness skill discovery logic
- run-local knowledge-for-agents artifact(s)
- explicit transitional fallback behavior
- migrate Stage 3/4/5/7 consumers from `wiki_knowledge` / `WIKI_INJECTED` to `knowledge_for_agents` / `KNOWLEDGE_INJECTED`
- per-scenario knowledge-for-agents snapshot path for Stage 7
- Stage 6 object-creation browser contract path + manifest linkage
- tests for skill matching, no-match behavior, and artifact generation

### 5.4 Phase 3 — learning export

Change Stage 9 from local wiki-first compilation to harness-learning export.

Deliverables:

- `context/browser_harness_learning_manifest.json`
- `context/knowledge_injection_result.json`
- `context/browser_harness_learning_patch.md`
- manifest of matched skills vs uncovered lessons
- backend-specific write ownership (`browser-harness` writes harness artifacts, `playwright-cli` keeps legacy wiki injection)

### 5.5 Phase 4 — docs/default shift

Once the backend and knowledge bridge are stable, switch onboarding defaults.

Deliverables:

- `README.md` presents browser-harness as the main path through repo-managed setup plus one-time `browser-harness --setup` when needed
- `setup` and `install.sh` install the shipped browser-harness runtime for local users
- compatibility backend remains documented until CI coverage is strong enough to remove it

## 6. Error handling and operational rules

- **No silent backend fallback.** If a run asked for `browser-harness` and the command is broken, fail clearly.
- **Explicit compatibility fallback.** Only `auto` may pick the compatibility backend, and the chosen backend must be written to state/logs.
- **No hidden knowledge fallback.** If Stage 2 uses compatibility fallback, the artifact must label the fallback source and set `knowledge_fallback_used: true` in the manifest.
- **Run evidence stays local.** Screenshots, scenario JSON, lessons, final reports, and review artifacts remain in the qa-browser-test run directory regardless of the durable knowledge destination.
- **Repo-owned knowledge publication is review-gated.** Stage 9 prepares reviewable artifacts; it does not silently patch vendored browser-harness files.

## 7. Testing plan

### 7.1 Unit tests

- backend resolver selects the correct backend from explicit config and execution mode
- local bootstrap mode selects repo-managed browser-harness install while `--ci` keeps the compatibility backend path
- legacy resume backfill writes the persisted backend/runtime state correctly
- backend prompt adapters render the correct browser instructions per backend
- harness knowledge bridge scores and selects expected domain/interaction skills
- shared `normalizeSiteKey()` produces the same folder key for retrieval and create-path generation
- learning exporter builds the expected artifact/manifest shape from run lessons

### 7.2 Integration tests

- Stage 2 writes `context/knowledge_for_agents.md` and `context/knowledge_for_agents_manifest.json`
- Stage 2 writes dual markers with the same `N` to the canonical artifact
- Stage 2 compatibility fallback remains explicit and non-fatal
- Stages 3/4/5 consume `knowledge_for_agents` and parse `KNOWLEDGE_INJECTED` while legacy aliases still exist
- Stage 6 reads `context/object_creation_browser_contract.json` and preserves backend-specific behavior
- Stage 7 refresh-vs-copy writes both the markdown snapshot and the per-scenario JSON manifest
- Stage 7 consumes `knowledge_for_agents_<scenarioId>.md` and parses `KNOWLEDGE_INJECTED` while legacy aliases still exist
- Stage 7 execution prompt includes backend-specific browser instructions and environment pool details
- Stage 9 writes `context/knowledge_injection_result.json` with correct drafting/completed/skipped/invalid states
- Stage 9 emits reviewable harness-learning artifacts without losing run-local evidence
- Stage 9 invalid-patch resume path stays resumable and does not mark the stage completed
- `setup` local mode installs and verifies browser-harness from the repo-managed path, while `setup --ci` skips it and keeps the Playwright compatibility backend
- `install.sh` invokes the local setup path for workstation installs instead of always forcing CI mode

### 7.3 Regression coverage

Update existing tests that are coupled to the current `playwright-cli` wording, especially around scenario prompt generation and wiki-injection assumptions.

Keep the existing end-to-end and repo test suite green.

## 8. Out of scope

- Removing the compatibility backend immediately
- Making Browser Use remote browsers the default CI path in the first migration step
- Automatic application or auto-merge of Stage 9 proposals into vendored browser-harness files
- Migrating all historical `strategy-knowledge` content into browser-harness in one shot
- Replacing the `qa-browser-test` stage machine, approval loop, or final report flow

## 9. Open risks

- **Knowledge-model mismatch.** Browser-harness domain skills are not a 1:1 equivalent of the current article-based wiki. Mitigation: transitional bridge plus explicit manifests.
- **Bootstrap gap.** The current vendored browser-harness tree is not yet directly installable from `setup`. Mitigation: ship the packaging/bootstrap phase before switching the default backend or changing docs.
- **Vendored knowledge review burden.** Moving durable knowledge into browser-harness adds a second review surface inside this repo. Mitigation: Stage 9 emits focused, reviewable artifacts rather than direct edits.
- **CI drift.** If the compatibility backend lingers too long, two browser paths may diverge in behavior. Mitigation: keep the backend contract narrow and observable.
- **Install friction.** Local users may still need `uv` plus a one-time browser attach. Mitigation: let `setup` own runtime installation, keep README focused on verification plus `browser-harness --setup`, and keep CI on the compatibility backend during migration.

## 10. Acceptance criteria

- A local interactive run can select `browser-harness` as its backend and propagate that choice through Stage 6 and Stage 7 prompts.
- `setup` and `install.sh` can provision the shipped browser-harness runtime for local users without any separate clone/install flow.
- CI/unattended runs still have a documented and functioning compatibility backend path during migration.
- Stage 2 can load browser-harness knowledge into run-local artifacts with explicit source labeling.
- Stage 9 can emit a reviewable browser-harness learning artifact without dropping run-local evidence, and it always updates `context/knowledge_injection_result.json` for status/resume consumers.
- `README.md` clearly presents browser-harness as the primary local browser path through repo-managed setup, explains the one-time `browser-harness --setup` attach step, and documents the compatibility backend as the migration path.
- The related unit and integration tests pass, and the existing repo test suite remains green.

---

## Appendix A — current-state references

- `skills/qa-browser-test/SKILL.md`
- `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs`
- `skills/qa-browser-test/scripts/lib/runStage.mjs`
- `skills/qa-browser-test/scripts/lib/wikiQueryBuilder.mjs`
- `skills/qa-browser-test/scripts/lib/wikiPromptHelpers.mjs`
- `skills/browser-harness/SKILL.md`
- `skills/browser-harness/install.md`
- `skills/browser-harness/helpers.py`
- `skills/strategy-knowledge/SKILL.md`
- `lib/wiki-retrieval.mjs`
- `setup`
- `install.sh`
- `README.md`
