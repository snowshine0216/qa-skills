# Plan: Managed clones write durable output to the primary checkout

## Context (required)

The run-dashboard at `:4317` only indexes `<mainRoot>/output/*/*/runs/`. The BCIN-9122 `qa-browser-test` run did not appear because it was written under a Grok **standalone clone**:

```text
/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-eabc6623/output/qa-browser-test/BCIN-9122/runs/20260817T050707Z-24a6b8f8
```

not under the primary checkout the live server reads:

```text
/Users/xuyin/Documents/Repository/qa-skills
```

The skill contract already says this must not happen.

- `skills/qa-browser-test/SKILL.md` (Output): “The run root is **run-scoped and resolved against the MAIN worktree**, so a re-run never clobbers its predecessor and a linked worktree does not write runs that die with it.”
- `skills/qa-plan-orchestrator/SKILL.md`: “Mutable campaign work resolves below the primary Git checkout's `output/` tree.”
- `AGENTS.md`: durable campaign state lives under the primary checkout’s `output/`; linked/managed-worktree `output/` is disposable scratch.
- `docs/agents/skill-layout.md`: `<primary-checkout>/output/<skill>/<subject>/runs/<run-id>/`.

What exists today:

- `lib/run-trace/paths.mjs` `resolveMainRepoRoot` and its bash twin `lib/run-trace/mainRoot.sh` `qa_skills_main_repo_root` treat `git rev-parse --path-format=absolute --git-common-dir`’s parent as the data root. That is correct for a **linked** git worktree (`.git` is a file; common-dir is the primary). It is wrong for a **standalone clone** whose `.git` is its own directory.
- Grok worktrees are usually standalone clones (`creation_mode = standalone` in `~/.grok/worktrees.db`). One of eight current `repository-qa-skills` Grok trees is linked; the BCIN-9122 tree and this session tree are standalone.
- That DB already records the missing pointer: `path` → `source_repo`. For `2026-08-17-eabc6623`, `source_repo` is `/Users/xuyin/Documents/Repository/qa-skills`. Subagent clones point at their parent Grok tree, which then points at the primary — walk until the path is not managed.
- QBT and QPO already honor the resolver (`scripts/lib/common.sh` → `REPO_ROOT="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root …)}"` then `RUNS_ROOT="${REPO_ROOT}/output/<skill>"`). Fixing the resolver fixes those two skills immediately.
- A third resolver, `lib/env.mjs` `resolveMainWorktreeRoot`, uses the same git-common-dir rule, does **not** honor `QA_SKILLS_MAIN_ROOT`, and falls back to `--show-toplevel` / cwd. Knowledge-dashboard and `.env` loading go through it.
- `lib/output.mjs` `resolveSkillRunDir` still uses `import.meta.url` (module location). Claude.md still documents `REPO_ROOT="$(git … --show-toplevel)"`. Most other skills follow that recipe and will keep stranding after S1 unless S3 moves them.

Measured now (this machine):

- `resolveMainRepoRoot({ cwd: Documents/…/qa-skills })` → Documents checkout.
- `resolveMainRepoRoot({ cwd: …/2026-08-17-eabc6623 })` → the clone itself.
- Live `:4317` `main_root` is the Documents checkout. After a manual copy the QBT run is visible; that copy is a workaround, not the fix.

`QA_SKILLS_MAIN_ROOT` already exists and must keep winning (tests and sandboxes).

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| How a standalone Grok clone finds the primary | Classify the git-common-dir parent as **managed** when it sits under `/.grok/worktrees/`, `/.codex/worktrees/`, or `/.claude/worktrees/`. Then walk Grok’s `worktrees.db` `source_repo` (injected in tests) until the path is not managed and has a `.git`. If discovery fails, **throw** `MAIN_ROOT_MANAGED_CHECKOUT` naming `QA_SKILLS_MAIN_ROOT`. Never accept the clone as the data root. | Fail-closed only (require `QA_SKILLS_MAIN_ROOT` in every Grok session). Or hard-code `/Users/xuyin/Documents/Repository/qa-skills` like CDT. | Low if the lookup stays behind `lookupManagedSourceRepo`. High if a host path is copied into the shared resolver. |
| Where the new rule lives | One authority: `lib/run-trace/paths.mjs`. Bash twin stays a fast path for non-managed checkouts and **delegates to node** only when the candidate is managed (so bash and node cannot disagree). `lib/env.mjs` `resolveMainWorktreeRoot` becomes a wrapper around `resolveMainRepoRoot`. | Duplicate the managed check in QBT/QPO only. | High — that is how the trees split last time (`paths.mjs` header). |
| May `QA_SKILLS_MAIN_ROOT` point at a managed clone? | **Yes.** The override remains absolute and unconditional so vitest / bash sandboxes keep working. Production default never *selects* a managed path. | Reject managed overrides too. | Medium — every existing `QA_SKILLS_MAIN_ROOT=$SANDBOX` test under a temp dir is fine; tests that set it to a Grok path would break. |
| Codex/Claude standalone clones | Classify as managed. No Codex/Claude DB adapter in this work. If they are linked worktrees, existing common-dir resolution still works. If they are standalone and have no override, fail closed. | Invent a Codex source-repo adapter now. | Low to add an adapter later if Codex starts shipping standalone clones. |
| Scope of “ALL output” | S1–S2 close the resolver + QBT/QPO/dashboard/`.env` seam. S3 moves the shared `resolveSkillRunDir` and the remaining production writers onto that resolver, with a ratchet test so the old `git --show-toplevel` / `SKILL_ROOT/../..` recipes cannot return unnoticed. | Resolver-only (QBT/QPO). | Leaving S3 out means rca / qa-summary / gap-miner / locale-test keep stranding. Doing S3 without the ratchet means the next skill copies Claude.md’s old recipe. |
| Existing stranded trees | Do **not** auto-move them. The BCIN-9122 copy already in the primary tree stays. A one-shot salvage CLI is a later, explicit operator verb. | Silent rsync of every `~/.grok/worktrees/**/output` into the primary. | High — collisions, mixed traces, completeness-gate paths still name the clone. |

## Assumptions & open questions (required)

Assumptions (implementation proceeds on these):

- The primary checkout on this machine is the Documents tree already used by CDT and the live dashboard. Discovery must not hard-code that path in the shared resolver.
- Grok’s `~/.grok/worktrees.db` is a **read-only hint**, not a required runtime. CI and non-Grok hosts inject the lookup or fail closed.
- `node:sqlite` is acceptable (repo Node floor is 22.13 / 23.4+).
- Test sandboxes created under `/var/folders` or `/tmp` are **not** managed and must keep resolving to themselves.
- `CODE_ROOT` stays the current checkout (run this clone’s scripts). Only `REPO_ROOT` / `mainRoot` moves.
- CDT keeps its host-absolute exception (`canonicalRoot.mjs`). This plan does not fold CDT into the shared resolver.
- The live `:4317` process does not need a restart for *new* runs once they land under the primary `output/`.

Open questions (do not block S1; they only affect S3 ordering):

- Whether employee-review / fix-tracker / strategy-test legacy trees are in the S3 ratchet or left as named leftovers. Default: include every production writer that creates `output/<skill>/`.

## Out of scope (required)

- Auto-import or rewrite already-stranded clone output (including rewriting absolute paths inside `events.jsonl` / `findings_summary.json` of the copied BCIN-9122 run).
- Teaching the dashboard to index multiple checkout `output/` trees.
- Screenshot-to-clone-root hygiene (`resolveRepoRoot` / `auditScreenshots`).
- Replacing CDT’s hard-coded production root.
- Changing Grok’s worktree creator to emit linked worktrees (nice, not ours).
- Generating `run_report.json` / durable `runs/` records for old QBT runs.

---

## Stages

**Integration branch:** `fix/main-root-managed-clones` — long-lived; its worktree survives every stage.
Stage branches: `fix/main-root-managed-clones-s1`, `-s2`, `-s3`. Each PRs into the integration branch and closes with `/stage-done`. Integration PRs to the base branch once, at the end.

### Stage 1 — Resolver rejects managed clones

**Milestone:** From a standalone Grok-style clone, `resolveMainRepoRoot` and `qa_skills_main_repo_root` return the recorded primary checkout. From a normal repo, a linked worktree, or a temp sandbox they keep today’s answers. A managed clone with no discoverable primary throws `MAIN_ROOT_MANAGED_CHECKOUT` instead of writing `output/` locally.

**Branch:** `fix/main-root-managed-clones-s1`

**Files touched:**

- `lib/run-trace/paths.mjs` — classify managed prefixes; after git/fs resolution, if the candidate is managed, walk `lookupManagedSourceRepo` then throw.
- `lib/run-trace/managedCheckout.mjs` (new, small) — `isManagedCheckout(path)`, `walkManagedSource(path, lookup)`, prefix list. Pure.
- `lib/run-trace/grokWorktreeSource.mjs` (new) — I/O: read `GROK_WORKTREES_DB` or `~/.grok/worktrees.db`, `SELECT source_repo FROM worktrees WHERE path = ?`. Default lookup used only when cwd is under `/.grok/worktrees/`.
- `lib/run-trace/mainRoot.sh` — keep the fast git-common-dir path; if that parent is managed, call `node lib/run-trace/cli/resolveMainRoot.mjs` (thin stdout of the node resolver) rather than returning the clone.
- `lib/run-trace/cli/resolveMainRoot.mjs` (new) — prints `resolveMainRepoRoot({ cwd })` or exits non-zero with the named error on stderr.
- `lib/run-trace/tests/paths.test.mjs` — add standalone-clone / managed-prefix / walk / fail-closed / override-still-wins cases (real temp git repos + injected lookup; do not read the live home DB).
- `lib/run-trace/tests/managedCheckout.test.mjs` — prefix classification + source walk, including subagent → parent Grok → primary.
- `tests/run_trace_main_root.sh` — when `ROOT` itself is managed, expect the discovered primary, not `git-common-dir`’s parent; `CODE_ROOT` still equals `ROOT`; `RUNS_ROOT` is `<primary>/output/<skill>`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Resolver unit + integration | `npx vitest run lib/run-trace/tests/paths.test.mjs lib/run-trace/tests/managedCheckout.test.mjs` | Exit 0. New cases: standalone clone under `…/.grok/worktrees/repo/clone` with own `.git` resolves to injected `source_repo`; linked worktree still resolves via common-dir; temp repo without managed prefix resolves to itself; missing lookup throws `/MAIN_ROOT_MANAGED_CHECKOUT/`; `QA_SKILLS_MAIN_ROOT=/abs/override` wins even when cwd is managed. |
| A2 | Bash twin agrees | `bash tests/run_trace_main_root.sh` | Exit 0. From this Grok clone: printed `REPO_ROOT` / node / QBT `RUNS_ROOT` / QPO `RUNS_ROOT` all start with `/Users/xuyin/Documents/Repository/qa-skills`; `CODE_ROOT` equals the clone. From the Documents checkout (or a temp linked worktree) existing assertions still hold. |
| A3 | Live clone probe | `node --input-type=module -e "import { resolveMainRepoRoot } from './lib/run-trace/paths.mjs'; process.stdout.write(resolveMainRepoRoot({ cwd: '/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-eabc6623' }))"` | stdout is exactly `/Users/xuyin/Documents/Repository/qa-skills` |
| A4 | Focused suite still green | `npx vitest run lib/run-trace/tests/paths.test.mjs lib/run-trace/tests/managedCheckout.test.mjs && bash tests/run_trace_main_root.sh && git diff --check` | All exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Error text when discovery is denied | Run the A3 command with `GROK_WORKTREES_DB` pointing at an empty fixture DB | stderr names `MAIN_ROOT_MANAGED_CHECKOUT`, the clone path, and `QA_SKILLS_MAIN_ROOT` — it does not print the clone as a usable root | `output/verification/main-root-managed-clones/s1/fail-closed.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Standalone Grok clone resolves to the recorded primary | A1, A3 |
| Normal repo / linked worktree / temp sandbox unchanged | A1, A2 |
| No discoverable primary → named throw, no local `output/` | A1, E1 |
| `QA_SKILLS_MAIN_ROOT` still wins | A1, A2 |
| Bash and node agree | A2 |

### Stage 2 — Write seam, `.env`, and the skill contract

**Milestone:** Minting or resolving a production run directory cannot land under a managed checkout. `.env` and the knowledge-dashboard roots resolve through the same function. QBT / QPO / AGENTS / Claude.md state that a standalone Grok/Codex/Claude clone is not the data root.

**Branch:** `fix/main-root-managed-clones-s2`

**Files touched:**

- `lib/run-trace/resolveRunDir.mjs` — after computing `root`, if `isManagedCheckout(root)` and there is no explicit test/fixture override, throw (belt-and-braces; S1 should already have refused). An `overrideEnvVar` path (`QA_BROWSER_RUN_DIR`, `FQPO_RUN_DIR`) still wins, matching today’s override contract.
- `lib/run-trace/tests/resolveRunDirCli.test.mjs` (or a sibling) — mint under a managed cwd without override throws; mint with `QA_SKILLS_MAIN_ROOT` pointing at a temp primary writes there.
- `lib/env.mjs` — `resolveMainWorktreeRoot` calls `resolveMainRepoRoot`; keep `allowFallback` as a wrapper around the existing throw vs fallback behavior. Do **not** keep a second git-common-dir implementation.
- `lib/tests` for env (existing or new) — managed cwd + injected lookup loads `.env` from the primary.
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionOutputPolicy.mjs` — replace the `.codex/worktrees`-only string check with `isManagedCheckout` so `.grok/worktrees` is rejected the same way.
- `skills/qa-browser-test/SKILL.md` Output section — name standalone clones, not only linked worktrees.
- `skills/qa-plan-orchestrator/SKILL.md` Output / frozen-evidence paragraph — same sentence.
- `AGENTS.md` Artifact Locations — “primary Git checkout” includes “Grok/Codex/Claude managed clones are never the data root.”
- `Claude.md` per-issue recipe — delete `git rev-parse --show-toplevel` as the output root. Point at `qa_skills_main_repo_root` / `resolveMainRepoRoot`.
- `README.md` run-dashboard paragraph if it still says “linked worktree” only.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Run-dir mint refuses a managed root | `npx vitest run lib/run-trace/tests/resolveRunDirCli.test.mjs` (plus the new managed-mint case) | Exit 0; managed cwd without override throws; override/temp primary still mints |
| A2 | Env wrapper uses the one resolver | `npx vitest run lib/tests/env.test.mjs` if present, else the new env test file added in this stage | `resolveMainWorktreeRoot` on a managed fixture cwd returns the injected primary; `QA_SKILLS_MAIN_ROOT` still wins |
| A3 | Plan-quality policy treats Grok prefixes as managed | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionOutputPolicy.test.mjs` | Exit 0; a `.grok/worktrees/…` primary is rejected before mkdir |
| A4 | Docs name the new rule | `rg -n "show-toplevel" Claude.md AGENTS.md skills/qa-browser-test/SKILL.md skills/qa-plan-orchestrator/SKILL.md` | No remaining recipe that sets a durable `REPO_ROOT` / run dir from `--show-toplevel` |
| A5 | S1 still holds | `npx vitest run lib/run-trace/tests/paths.test.mjs lib/run-trace/tests/managedCheckout.test.mjs && bash tests/run_trace_main_root.sh` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | QBT Output contract | Open `skills/qa-browser-test/SKILL.md` at the Output heading | It says the run root is resolved against the **primary checkout**; a Grok/Codex/Claude managed clone is not a data root; `QA_SKILLS_MAIN_ROOT` is the override | `output/verification/main-root-managed-clones/s2/qbt-output-contract.md` (quoted excerpt) |
| E2 | Dashboard from this clone | From this worktree: `node tools/run-dashboard/server.mjs --port 0`, curl `/api/index`, read `main_root` | `main_root` is `/Users/xuyin/Documents/Repository/qa-skills`; L0 `BCIN-9122` lists `qa-browser-test` | `output/verification/main-root-managed-clones/s2/dashboard-index.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Production mint cannot land under a managed checkout | A1 |
| `.env` / dashboard roots use the same resolver | A2, E2 |
| Plan-quality policy rejects Grok prefixes | A3 |
| Skill/agent docs match the code | A4, E1 |
| S1 contract still holds | A5 |

### Stage 3 — Remaining writers use the one resolver

**Milestone:** Every production path that creates `output/<skill>/…` goes through `resolveMainRepoRoot` (or an explicit fixture/override env). A ratchet test fails the build if a new writer uses `git --show-toplevel` or `SKILL_ROOT/../..` as the data root.

**Branch:** `fix/main-root-managed-clones-s3`

**Files touched:**

- `lib/output.mjs` — `resolveSkillRunDir` uses `resolveMainRepoRoot()` instead of `import.meta.url`. Fixes rca, explain-defect, jenkins, android-jobs-analyze in one change.
- Remaining production writers (one implementer slice per cluster):
  - shell git-toplevel: `skills/defects-analysis/scripts/orchestrate.sh`, `skills/single-defects-analysis/scripts/orchestrate.sh`, `skills/ready-defects/scripts/orchestrate.sh`, `skills/qa-summary/scripts/orchestrate.sh` + phase scripts, `skills/customer-defect-analysis/scripts/run.sh`
  - module-location: `skills/rca-orchestrator/scripts/lib/common.sh`, `skills/locale-test/scripts/run.mjs`, `skills/ocu-sanity-test/scripts/run.mjs`, `skills/library-language-users/scripts/run.mjs`
  - other: `skills/qa-plan-gap-miner/scripts/lib/resolveInputs.mjs`, `skills/qa-artifact-map/scripts/runPhase.mjs`, `skills/fix-tracker/scripts/lib/paths.mjs`, `lib/eval-harness/run-eval.mjs` (eval output is still `output/eval-harness` but under the primary), strategy-knowledge ingest `repoRoot` when it writes under `output/`
- `lib/tests/noWorktreeLocalOutputRoot.test.mjs` (new ratchet) — scan production `skills/**` and `lib/**` (not `test/`, not `benchmarks/**/test/`) for the forbidden recipes that assign a durable output root. Allow `QA_SKILLS_MAIN_ROOT`, `resolveMainRepoRoot`, `qa_skills_main_repo_root`, `resolveAuthoritativeOutputPath`, and documented fixture env vars.
- Matching unit tests per cluster: given a managed cwd + injected primary, the skill’s resolved output path starts with `<primary>/output/<skill>`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Shared helper | `npx vitest run lib/tests/output.test.mjs` (or the existing output tests plus the new case) | `resolveSkillRunDir('rca', 'X')` under a managed cwd + injected primary writes `<primary>/output/rca/X` |
| A2 | Ratchet | `npx vitest run lib/tests/noWorktreeLocalOutputRoot.test.mjs` | Exit 0; zero production hits for the forbidden recipes |
| A3 | Per-cluster resolvers | focused vitest / bash for each touched skill’s path helper (commands added in the stage PR, one row per cluster in the PR description) | Each exits 0; resolved path is `<primary>/output/<skill>/…` |
| A4 | Repo gate | `npm test` then `git diff --check` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Ratchet allowlist | Open the new test file | Every remaining exception is named (CDT host path, fixture env vars) with a one-line why; no silent `*` skip | `output/verification/main-root-managed-clones/s3/ratchet-allowlist.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `resolveSkillRunDir` consumers write to the primary | A1 |
| New writers cannot revive git-toplevel output roots | A2, E1 |
| Previously stranded skills resolve under `<primary>/output/<skill>` | A3 |
| Full suite still green | A4 |

---

## Implementation notes (for the S1 implementer)

TDD: write the failing `paths.test.mjs` standalone-clone case first. Today it will get the clone path back. Then change `resolveMainRepoRoot`.

Suggested resolution order inside `resolveMainRepoRoot`:

1. Absolute `QA_SKILLS_MAIN_ROOT` → canonicalize and return (unchanged).
2. `viaGit` / `viaFilesystem` as today → `candidate`.
3. If `!isManagedCheckout(candidate)` → return `candidate`.
4. `walkManagedSource(candidate, lookup)` → if a non-managed existing checkout with `.git` → return it.
5. Throw `MAIN_ROOT_MANAGED_CHECKOUT: <candidate> is a managed clone, not the primary checkout. Set QA_SKILLS_MAIN_ROOT to the primary Git checkout.`

Do not mention or call any removed “bridge selector” machinery. Do not put `/Users/xuyin/Documents/Repository/qa-skills` in `paths.mjs`.

Parent stays orchestrator. Each stage is one implementer slice after this plan is approved.
