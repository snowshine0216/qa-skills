# qa-browser-test: Browser Harness Primary Execution Design

**Date:** 2026-04-22
**Status:** Draft (pending user review)
**Scope:** `skills/qa-browser-test/`, `skills/strategy-knowledge/` (transition only), `setup`, `install.sh`, `README.md`
**External reference:** `browser-use/browser-harness`

---

## 1. Problem statement

`qa-browser-test` currently assumes `playwright-cli` as the browser execution layer. That assumption shows up in three places:

1. **Skill contract and prompts.** The skill docs, Stage 6 object-creation flow, and Stage 7 scenario-execution prompts all instruct agents to use `playwright-cli`.
2. **Knowledge flow.** Stage 2 retrieves local `strategy-knowledge` articles into `context/wiki_knowledge.md`, and Stage 9 compiles new local wiki output back into `knowledge/operational/`.
3. **Setup and onboarding.** `setup` and `README.md` install `@playwright/cli` globally and treat that as the primary browser prerequisite.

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
- **Goal 4.** `qa-skills` installs and documents `browser-harness` as a global tool, with clear local-vs-CI guidance.
- **Goal 5.** Backend selection and knowledge-source fallback are explicit in run state and logs — no silent fail-open behavior.
- **Goal 6.** Existing orchestration stages, evidence files, review loops, and resumability stay intact.

## 3. Proposed approach

### 3.1 Architecture summary

Keep `qa-browser-test` as the **orchestrator of record**. Do not replace its stage machine, run directory structure, approval loop, or reporting pipeline.

Instead, introduce a small set of new units with clear boundaries:

| Unit | Responsibility | Inputs | Outputs |
| --- | --- | --- | --- |
| Browser backend resolver | Decide which browser backend this run uses | CLI/env config, local install availability, execution mode | backend record stored in run/task state |
| Backend prompt adapter | Build backend-specific browser instructions for Stage 6 and Stage 7 prompts | backend record, env pool, headless/runtime info | prompt fragments + capability notes |
| Harness knowledge bridge | Pull relevant browser-harness skill knowledge into the run | harness checkout, URLs, scenario titles, knowledge hints | `context/browser_knowledge.md`, manifest JSON |
| Learning exporter | Turn run lessons into browser-harness-ready review artifacts | lessons, outputs, run metadata, matched skills | reviewable patch/note artifact |
| Setup bootstrap | Install, validate, and document the global harness runtime | local machine / CI mode / agent runtime | installed command, validation output, setup guidance |

Each unit is small, independently testable, and replaceable without changing the rest of the pipeline.

### 3.2 Browser backend model

Add an explicit backend selector, for example:

```text
QA_BROWSER_BACKEND=auto|browser-harness|playwright-cli
```

Behavior:

1. **Local interactive runs:** `auto` prefers `browser-harness` if the command is installed and healthy.
2. **CI/unattended runs:** `auto` resolves to the compatibility backend during the migration window.
3. **Explicit override:** `browser-harness` or `playwright-cli` forces the selection and errors clearly if unavailable.

The selected backend is written into run state so every later stage can read the same decision. The resolver must not silently change backend mid-run.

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
- any related tests that currently assert the `playwright-cli` string directly

### 3.4 Knowledge retrieval bridge

During the transition, Stage 2 remains the knowledge-loading stage, but its primary source changes.

**Primary source:** the local browser-harness checkout.

The bridge should search:

1. **`domain-skills/` by site/domain**
   - derive host/domain candidates from environment URLs
   - score candidate skill folders and files by hostname, site alias, and scenario-title overlap
2. **`interaction-skills/` by mechanic**
   - match scenario text and `knowledge_required` hints to common mechanics like uploads, dialogs, tabs, iframes, downloads, screenshots, shadow DOM, and scrolling

Outputs:

- `context/browser_knowledge.md` — the human-readable prompt artifact
- `context/browser_knowledge_manifest.json` — matched files, score/reason, unmatched topics, and the backend used

During migration only, if harness knowledge yields nothing or the run is on the compatibility backend, the stage may include the current local wiki retrieval as a secondary source. That fallback is a compatibility measure, not the long-term source of truth.

### 3.5 Learning export instead of local wiki-first injection

Stage 9 changes more than any other stage because `browser-harness` knowledge is organised as reusable domain/interaction skill content rather than the current local article workflow.

The end state is:

- durable browser/site knowledge lives in `browser-harness`
- `qa-browser-test` keeps **run-local evidence**, **lessons**, and **telemetry**
- new durable knowledge is emitted as a **reviewable browser-harness learning artifact**, not as the primary local wiki article

Concretely, Stage 9 should produce something like:

- a proposed domain-skill update note or patch artifact in the run directory
- a manifest listing which existing harness skills were matched, which gaps remained, and which lessons are candidates for contribution

The stage should not auto-commit into the external harness checkout or upstream repository. Human review remains the gate before cross-repo knowledge updates.

`strategy-knowledge` remains available only as transitional compatibility machinery until the browser-harness knowledge path is proven good enough to retire it.

## 4. Setup, install, and README design

### 4.1 Global install model

If `browser-harness` becomes the primary browser layer, it should be installed **globally** as a durable editable tool. This aligns with the harness's own install guidance and fits the way `qa-skills` is used across repos and sessions.

Recommended global location:

```text
${BROWSER_HARNESS_HOME:-$HOME/.qa-skills/vendor/browser-harness}
```

Recommended install shape:

1. clone or update the checkout in that durable path
2. run `uv tool install -e <checkout>`
3. validate with `browser-harness --doctor`
4. on local interactive machines, optionally guide the user through `browser-harness --setup`

The global tool path matters because `browser-harness` expects its own repo checkout to be editable over time (helpers, learned skills, updates).

### 4.2 `setup` behavior

`setup` should add a browser-harness bootstrap path alongside the current Node/npm setup:

- detect `uv`
- clone/update the harness checkout
- install or upgrade the global `browser-harness` command
- validate with `browser-harness --doctor`
- if interactive and not `--ci`, offer or document `browser-harness --setup`

`setup --ci` must not try to attach to a local browser. It should either:

- skip browser-harness local attach completely and keep the compatibility backend as the CI path during migration, or
- later support a distinct remote harness mode behind separate CI credentials

The important constraint is that CI setup and local interactive setup are **different workflows** and must be documented as such.

### 4.3 README changes

`README.md` should split browser usage into two sections:

1. **Local interactive mode**
   - browser-harness as the default
   - install/update/doctor/setup flow
   - real Chrome attach expectations
2. **CI / unattended mode**
   - compatibility backend during migration
   - explicit note that local Chrome attach is not the CI path
   - future note for remote harness support if implemented later

`playwright-cli` should move from “primary prerequisite” to “migration compatibility backend” in the docs.

## 5. Rollout plan

### 5.1 Phase 1 — backend abstraction

Ship the backend resolver and prompt adapters first.

Deliverables:

- backend selection config
- state/log recording of selected backend
- Stage 6 and Stage 7 prompt builders that no longer hardcode one browser tool
- tests covering both backend prompt shapes

This phase improves architecture without changing the knowledge model yet.

### 5.2 Phase 2 — harness knowledge bridge

Make Stage 2 read browser-harness knowledge as the primary source and write the new `browser_knowledge.*` artifacts.

Deliverables:

- harness skill discovery logic
- run-local browser knowledge artifact(s)
- explicit transitional fallback behavior
- tests for skill matching, no-match behavior, and artifact generation

### 5.3 Phase 3 — learning export

Change Stage 9 from local wiki-first compilation to harness-learning export.

Deliverables:

- run-local learning export artifact
- manifest of matched skills vs uncovered lessons
- transitional coexistence with any still-needed local knowledge logic

### 5.4 Phase 4 — default shift in setup/docs

Once the backend and knowledge bridge are stable, switch onboarding defaults.

Deliverables:

- `setup` boots browser-harness by default on local interactive machines
- `README.md` presents browser-harness as the main path
- compatibility backend remains documented until CI coverage is strong enough to remove it

## 6. Error handling and operational rules

- **No silent backend fallback.** If a run asked for `browser-harness` and the command is broken, fail clearly.
- **Explicit compatibility fallback.** Only `auto` may pick the compatibility backend, and the chosen backend must be written to state/logs.
- **No hidden knowledge mixing.** If Stage 2 combines harness knowledge and local wiki fallback, the artifact must label which content came from which source.
- **Run evidence stays local.** Screenshots, scenario JSON, lessons, final reports, and review artifacts remain in the qa-browser-test run directory regardless of the durable knowledge destination.
- **Cross-repo knowledge publication is review-gated.** Stage 9 prepares contribution-ready artifacts; it does not silently mutate an external repo and push it.

## 7. Testing plan

### 7.1 Unit tests

- backend resolver selects the correct backend from explicit config and execution mode
- backend prompt adapters render the correct browser instructions per backend
- harness knowledge bridge scores and selects expected domain/interaction skills
- learning exporter builds the expected artifact/manifest shape from run lessons

### 7.2 Integration tests

- Stage 2 writes `context/browser_knowledge.md` and `context/browser_knowledge_manifest.json`
- Stage 2 compatibility fallback remains explicit and non-fatal
- Stage 7 execution prompt includes backend-specific browser instructions and environment pool details
- Stage 9 emits reviewable harness-learning artifacts without losing run-local evidence

### 7.3 Regression coverage

Update existing tests that are coupled to the current `playwright-cli` wording, especially around scenario prompt generation and wiki-injection assumptions.

Keep the existing end-to-end and repo test suite green.

## 8. Out of scope

- Removing the compatibility backend immediately
- Making Browser Use remote browsers the default CI path in the first migration step
- Automatic PR creation or auto-merge into the external browser-harness repository
- Migrating all historical `strategy-knowledge` content into browser-harness in one shot
- Replacing the `qa-browser-test` stage machine, approval loop, or final report flow

## 9. Open risks

- **Knowledge-model mismatch.** Browser-harness domain skills are not a 1:1 equivalent of the current article-based wiki. Mitigation: transitional bridge plus explicit manifests.
- **Cross-repo review burden.** Moving durable knowledge into browser-harness adds a second review surface. Mitigation: Stage 9 emits focused, reviewable artifacts rather than direct pushes.
- **CI drift.** If the compatibility backend lingers too long, two browser paths may diverge in behavior. Mitigation: keep the backend contract narrow and observable.
- **Install friction.** `uv` + browser attach is a steeper local setup than `npm install -g`. Mitigation: make `setup` and README explicit, validated, and split by local vs CI mode.

## 10. Acceptance criteria

- A local interactive run can select `browser-harness` as its backend and propagate that choice through Stage 6 and Stage 7 prompts.
- CI/unattended runs still have a documented and functioning compatibility backend path during migration.
- Stage 2 can load browser-harness knowledge into run-local artifacts with explicit source labeling.
- Stage 9 can emit a reviewable browser-harness learning artifact without dropping run-local evidence.
- `setup`, `install.sh`, and `README.md` clearly describe browser-harness as the primary local browser path and the compatibility backend as the migration path.
- The related unit and integration tests pass, and the existing repo test suite remains green.

---

## Appendix A — current-state references

- `skills/qa-browser-test/SKILL.md`
- `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs`
- `skills/qa-browser-test/scripts/lib/runStage.mjs`
- `skills/qa-browser-test/scripts/lib/wikiQueryBuilder.mjs`
- `skills/qa-browser-test/scripts/lib/wikiPromptHelpers.mjs`
- `skills/strategy-knowledge/SKILL.md`
- `lib/wiki-retrieval.mjs`
- `setup`
- `install.sh`
- `README.md`
