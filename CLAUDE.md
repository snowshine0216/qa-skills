# qa-skills Development Guidelines

## Core Functional Programming Principles

### Pure Functions

- Functions must be deterministic: same input always produces same output
- No side effects: no mutations, no I/O, no logging inside pure functions
- Separate pure logic from effects (API calls, file operations, network requests)

### Immutability

- Use `const` by default; avoid `let` unless mutation is truly necessary
- Never mutate function arguments or objects passed as parameters
- Use spread operator, map, filter, reduce instead of push, splice, pop
- Fluent builders return new objects via spread: `{ ...state, key: val }` (NOT `this.key = val`)

### Composition

- Build complex behavior from small, composable functions
- Each function should do one thing well
- Prefer function composition over inheritance or large classes

### Explicit Data Flow

- Make dependencies visible in function signatures
- Pass data explicitly through parameters
- Return transformed data rather than mutating in place

### Avoid Shared Mutable State

- No global variables or module-level mutable state
- Isolate state changes to explicit boundaries (I/O layer)

---

## Code Organization

### Module Boundaries

- Each module should have a single, clear purpose
- Keep modules small and focused (< 200 lines ideal)
- Define clear interfaces between modules

### Data Flow Architecture

- Separate pure logic from side effects
- Structure code as: Input → Transform → Output
- Keep I/O operations at the edges

### File Organization

- Group by feature/domain, not by technical layer
- Example: `lib/teams/`, `lib/feishu/`, `skills/rca/`
- Keep related code together

### Function Size

- Keep functions small (< 20 lines ideal)
- Extract complex logic into named helper functions
- Use early returns to reduce nesting

### Avoid Classes with Mutable State

- Prefer modules of pure functions over classes
- Use classes only when you need polymorphism

---

## Skills Development Guidelines

### Skill Structure

- Each skill lives in `skills/<name>/SKILL.md`
- SKILL.md frontmatter must include:
  - `name:` — skill identifier
  - `description:` — one-line description
  - `command:` — shell command to execute (e.g., `command: scripts/run.sh`)
- Flat directory: `skills/rca/`, NOT `skills/daily/rca/`

### Skill Design Principles

- Each skill should do one thing well (single responsibility)
- Skills should be composable: output of one can feed into another
- Clear inputs and outputs with no hidden dependencies
- **Per-issue shell skills:** Output goes to `output/<skill-name>/<issue_key>/` at repo root.
  In bash: `REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"` then
  `RUN_DIR="${REPO_ROOT}/output/<skill-name>/${ISSUE_KEY}"`.
- **Always reuse existing skill:** For jira / conflunce / github related command, always check existing scripts to see if it can be re-used. They are in `skills/jira-cli`, `skills/confluence`, `skills/github`

### Spawn Bridge

**Dispatch is orchestrator-only. There is no selector, and nothing reads an
environment variable to choose one.** A skill that needs a subagent writes a spawn
manifest, prints `SPAWN_MANIFEST: <path>`, and stops. The calling agent dispatches
the manifest and re-enters the skill (`--resume`, `--post`, or `--llm-output`,
depending on the skill). No code path shells out to a `claude`/`codex` CLI or calls
a hosted API to stand in for a subagent.

This is a hard rule, enforced by `lib/tests/noBridgeSelector.test.mjs`, which fails
the build on any production reference to the removed machinery — **including in
comments**, because a comment naming it is indistinguishable from a live call site
to the next person grepping. Write "orchestrator dispatch", not the old name.

Why: while a selector existed, leaving it unset auto-detected a reachable `claude`
binary, so a run that looked normal silently used a different model, a different
tool set, and a token profile nothing reconciled. The 2026-07-27 BCIN-8194 pilot
run hit exactly that.

- Set `SUBAGENT_RUNTIME` in `.env` to control which agent runtime dispatches:
  - `copilot` (default): `runSubagent()` with `.github/agents/*.agent.md`
  - `claude`: Claude Code Agent tool with prompt dispatch
- Tests: `TEST_SPAWN_OUTPUT_MODE=materialize` is the only supported non-AI seam. It
  materializes stub outputs in-process so a pipeline test can run end to end.

### Spawn Subagent Pattern

**Copilot (default, SUBAGENT_RUNTIME=copilot):**
- Define the agent in `.github/agents/<name>.agent.md` with a `model:` field
- Mirror the same file to `.claude/agents/<name>.agent.md` so Claude Code can also discover it
- SKILL.md uses `runSubagent({ agentName: "<name>", prompt: "..." })`
- Add `agentName: "<name>"` to the dispatch entry in spawn manifests; omit `model`
- The `model:` field in `.agent.md` is only respected when invoked by `agentName`
- Built-in platform agents (Explore, etc.) are not configurable — create a custom `.agent.md`

**Claude Code (SUBAGENT_RUNTIME=claude):**
- No `.agent.md` files needed — dispatch via Claude Code Agent tool
- SKILL.md reads manifest and calls Agent({ description: label, prompt: task })
- The task prompt from the manifest contains all context the subagent needs

**Codex (native project roles):**
- `.claude/agents/<name>.agent.md` is migrated into `.codex/agents/<name>.toml`; the Codex role is additive and does not replace either existing runtime
- Map `haiku` to `gpt-5.6-terra` / `low`, `sonnet` to `gpt-5.6-terra` / `medium`, and `opus` to `gpt-5.6-sol` / `high`
- Every named role is eligible for dispatch through the active session's matching native project role; no role is pinned to a different model provider
- `tools:` and `allowed-tools:` are source capability hints. Codex roles inherit the parent session's tools; use `sandbox_mode` and the role instructions to constrain work, treat `tools: []` as a response-only behavioral contract, and never claim that it is a hard denial
- At `SPAWN_MANIFEST:`, use the matching Codex role when it is available, forward `args.task` verbatim, persist the required artifact, then use the manifest's documented resume command
- `SUBAGENT_RUNTIME` remains limited to the existing Copilot/Claude dispatchers. Do not make scripts shell out to Codex; see `docs/reference/codex-subagent-dispatch.md`

**Grok:**
- At `SPAWN_MANIFEST:`, use `spawn_subagent({ subagent_type: agentName, prompt: task, description: label })` when `agentName` is present; otherwise use a general-purpose child
- Pass `model` only when the parent slug is `grok-4.5` or `grok-4.6`
- Omit `model` otherwise; never pass `haiku`, `sonnet`, `opus`, `gpt-5.6-terra`, `gpt-5.6-sol`, or any other slug
- Do not set thinking effort; the child keeps the parent session's thinking effort
- See `docs/reference/grok-subagent-dispatch.md`
- `SUBAGENT_RUNTIME` remains limited to the existing Copilot/Claude dispatchers. Do not set it to `grok` and do not make scripts shell out to Grok

### Shared vs Skill-Specific Code

- Shared code → `lib/` (notification clients, env loader, output resolver)
- Skill-specific code → `skills/<name>/`


---

## Test-Driven Development

All coding must follow TDD. Tests are written before implementation.

### Red-Green-Refactor Cycle

1. **Red**: Write a failing test that specifies the desired behavior
2. **Green**: Write the minimum code to make the test pass
3. **Refactor**: Clean up the code while keeping tests green

### Rules

- Never write implementation code without a failing test first
- Write the simplest code that makes the test pass — no more
- Each test covers one behavior or scenario
- Tests must be fast, isolated, and deterministic
- Keep test code as clean as production code
- When executing a plan, minimize time in planning/design mode. If the plan has been reviewed and approved, proceed directly to implementation. Do not re-enter plan mode unless explicitly asked.

### Test Structure

- Unit tests for pure functions (no mocks needed)
- Integration tests only at I/O boundaries
- Tests live in a dedicated subfolder, NOT colocated with source:
  - Skill scripts: `skills/<name>/scripts/test/*.test.mjs`
  - Lib modules: `lib/tests/*.test.mjs` (or `lib/<module>/tests/*.test.mjs`)
  - Test file paths mirror source paths, keeping the same filename and moving into the appropriate `test(s)` folder, for example:
    - `skills/<name>/scripts/lib/foo.mjs` → `skills/<name>/scripts/test/foo.test.mjs`
    - `lib/foo.mjs` → `lib/tests/foo.test.mjs`
    - `lib/<module>/foo.mjs` → `lib/<module>/tests/foo.test.mjs`
- Bash scripts are tested with bash unit tests in `tests/`: `bash tests/<name>.sh`

### Mocking

- **Minimum mocks** — mock only at true system boundaries (network, filesystem, spawned processes, external CLIs)
- Unit tests for pure functions need no mocks — pass real values, assert real outputs
- Integration tests at I/O boundaries may use real temp dirs (`mkdtempSync`) and real env vars rather than mocking the I/O layer
- **Never mock the module under test** — if a test mocks `runPhaseCli`, write a separate subprocess test to cover the main guard and real execution path
- **Subprocess smoke tests** for CLI entry points: use `spawnSync(process.execPath, ['scripts/lib/entry.mjs', ...args], { cwd: SKILL_ROOT })` to verify the main guard fires and the process exits with the expected code
- `vi.spyOn` is acceptable to observe side effects without replacing behavior; `vi.mock` is acceptable only for external I/O modules that cannot be controlled via env vars or real temp state

---

## Node.js Environment

- **Version manager**: nvm (Node Version Manager)
- **Node version**: 22.13–22.x or 23.4+ (set in `.nvmrc`)
- **Switch versions**: `nvm install 22.13 && nvm use 22.13` (or use the version in `.nvmrc`)
- **Never install Node globally via brew** — use nvm so per-project `.nvmrc` works
- **Module system**: ESM (`"type": "module"` in package.json)
- **Constants**: `const` by default
- **HTTP client**: native `fetch` (no axios)
- **Test runner**: vitest (`npm test`)
- **Sourcing nvm in scripts**: `export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"`

Node 18 EOL April 2025. Node 22 EOL October 2025. Supported by this repo: Node 22.13–22.x or Node 23.4+ (for unflagged `node:sqlite` compatibility). Prefer Node 25+ when available.

---

## Python Environment

- **Package manager**: `uv` (not pip or poetry) — use `uv add <package>` to install
- **Virtual environment**: `.venv` per skill (`skills/<name>/.venv`)
- **Activation**: `source .venv/bin/activate` (or prefix with `.venv/bin/python -m`)
- **Shell invocation**: `source '.venv/bin/activate' && python -m <module>`

---
## CLI Environment
- **gh**: The `gh` CLI is installed at `/opt/homebrew/bin/gh`. If `gh` is not found, check `/opt/homebrew/bin/` before reporting it as unavailable.
- **bun**: location: `/Users/xuyin/.bun/bin/bun`

---

## Notification Channels

- **Teams**: Primary for RCA results and cross-team alerts
- **Feishu**: Primary for internal China team communications
- Both channels have matching template sets (`lib/teams/templates/`, `lib/feishu/templates/`)
- Webhook URL is read from `TEAMS_WEBHOOK_URL` env var — never passed as CLI arg

---

## Anti-Patterns to Avoid

- ❌ Mutating function arguments or global state
- ❌ Hidden I/O inside pure functions (logging, API calls)
- ❌ Large functions that do multiple things (> 50 lines)
- ❌ Deeply nested conditionals (> 3 levels)
- ❌ Shared mutable state between modules
- ❌ `this.key = val` in fluent builders (breaks immutability)
- ❌ Passing webhook URLs as CLI positional args (bearer token exposure)
- ❌ Script-generated reports or documents — use agents for all structured report/document generation
- ✅ Agent-generated reports: build a spawn manifest with full context; let the agent synthesize, deduplicate, and produce the final document
- ✅ Return new values instead of mutating
- ✅ Separate computation from effects
- ✅ Small, focused functions with early returns
- ✅ Immutable fluent builders via spread: `{ ...state, key: val }`

---

## Quick Decision Guides

**Show plan path**
- After completing a plan review or autoplan workflow, clearly state where the output file was saved (full path).

**Should this be in lib/ or skills/?**

- `lib/` if: Used by 2+ skills or it's infrastructure (clients, templates, config)
- `skills/<name>/` if: Specific to one skill's logic

**Should this function be pure?**

- Yes if: It computes or transforms data
- No if: It performs I/O, network calls, or file operations

**Should I create a class?**

- Prefer: Modules of pure functions
- Use classes only if: You need polymorphism or true encapsulation

## Telemetry

After completing ANY skill invocation in this repo (including gstack skills like /ship,
/investigate, /qa, /office-hours, etc.), run this telemetry epilogue:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "<skill-name>" "<outcome>" --source "<source>" 2>/dev/null || true
```

Replace:
- `<skill-name>` with the skill that just ran (e.g., "ship", "investigate", "qa")
- `<outcome>` with "success", "error", or "unknown"
- `<source>` with "skill-tool" (for Claude Code skill invocations) or "copilot" (if running in GitHub Copilot)

This is fire-and-forget, opt-in (controlled by QA_SKILLS_TELEMETRY env var), and never
blocks the workflow. It ensures all skill usage in this repo is tracked in the qa-skills
Supabase, regardless of which skill framework (qa-skills or gstack) ran the skill.

## Skill routing

When the user's request matches an available skill, ALWAYS invoke it using the Skill
tool as your FIRST action. Do NOT answer directly, do NOT use other tools first.
The skill has specialized workflows that produce better results than ad-hoc answers.

Key routing rules:

- Generate a QA test plan for a Jira feature/ticket → invoke qa-plan-orchestrator
- Execute a QA plan in the browser, browser-test a MicroStrategy feature, "qa BCIN-XXXX" → invoke qa-browser-test
- Defect/risk analysis for a feature, epic, or release → invoke defects-analysis; single-defect FC score/testing plan → invoke single-defects-analysis
- Per-feature QA summary report (Confluence + Feishu) → invoke qa-summary
- Root cause analysis for a Jira defect → invoke rca
- Failing WDIO spec, "fix the failing test" → invoke fix-script-failure; batch pending failures from progress.json → invoke fix-batch
- EKS environment create/monitor/debug → invoke eks-env
- Jira operations → invoke jira-cli; Confluence publishing → invoke confluence; GitHub operations → invoke github
- Track a fix through the build chain → invoke fix-tracker
- Map a qa-plan-orchestrator or qa-browser-test run's output folder to an Excel artifact map (file → stage/status/agent/prompt) for error analysis → invoke qa-artifact-map
- Ship, deploy, push, create PR → invoke ship

## Agent skills

### Issue tracker

Issues and specs are local Markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the default canonical label vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

This is a single-context repository. See `docs/agents/domain.md`.
