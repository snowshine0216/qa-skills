# Handoff: lean QA pipeline (`qa-test-plan` + `qa-test-run`)

## Implementation state — 2026-10-23

The agent build is ready for staged release; the original planning notes below are historical.

- **Scope:** #1080 and linked #1081–#1094, including the accepted `code-engine` amendment. The owner requested landing the additive agent build before the human Grok/pilot stages. Release preparation uses `/Users/xuyin/.codex/worktrees/e05d/qa-skills`, based on `0971bcda393a1af796837dadcca1a8f2c4b995b7`; the earlier build remains on `codex/lean-qa-pipeline`. Consult the Ship receipt below for the actual release branch, PR and merge state.
- **Build:** shared plan/run/context readers and human gates; lean planning and execution skills; optional XMind and benchmark tools; additive author, summary and knowledge inputs; six bot files. Existing formats and old skills remain available.
- **Data repository:** `/Users/xuyin/Documents/Repository/qa-plans`, clean local branch `codex/lean-qa-plans`, initial README/ignore commit `61408a2408a83de2dff70cba7a84003683ecac8b`. Nested `evidence/` is ignored; no remote or production feature data was created.
- **Verification:** exact revisions, final checks, independent Standards/Spec dispositions, acceptance mapping and declared gaps are maintained at `/Users/xuyin/Documents/Repository/qa-skills/output/lean-qa-pipeline/1080/build-verification.md`. Read its current status before human checks. A real controlled Playwright interruption resumed in a fresh executor without rerunning the saved case; plan/evidence were preserved. The later formatting replay produced canonical finding paths and closed handoff gates. These explicitly synthetic fixtures do not approve real plans or replace the human pilot.
- **Accepted exception:** the owner approved continuing with proven full-suite baseline failures recorded, requiring new-code checks to pass. See `t1081-baseline-diagnosis.md` and the captured full-suite log in the same output directory. Never claim the full suite is green or ask for the same exception again. Introduced timeout and export-overwrite findings were repaired separately.
- **Human boundary:** #1089 Grok verification remains open, followed by #1092 blind BCIN-152/BCIN-9416 pilot, #1093 cutover and hold (at least two weeks and three real features), then #1094 explicit deletion approval at that time. Existing Grok setup texts have not changed. The sealed BCIN-152 issue list belongs outside both repositories and all bot-readable context.
- **Next human action:** after verifying the build PR is merged and updating the chosen source checkout, follow [the Grok checklist](lean-qa-grok-checklist.md), using the separate data repository. Report actual replies, gate behavior and engine/run-header evidence. Landing the source build does not complete the human stages.
- **Durable coordinator state:** `HANDOFF.md`, `queue.json`, `PROGRESS.md`, issue snapshots and per-ticket evidence under the output directory above. The original ownership run `lean-1080-20261023` is closed and its 18 worker checkouts were removed. Ship receipts and review findings are under its `ship/` directory; inspect current ownership before future Git mutation. Preserve foreign worktrees. The stale `q4-935-20261012` record was already backed up and retired with explicit owner approval.
- **Routing audit:** the original implementation audit remains unverified because child metadata recorded coordinator cwd for commands executed in owned worker checkouts. Its receipt is preserved. The build-only Ship request requires its own final-candidate audit; read `ship/model-routing-audit.json` and the release receipt when present. A source merge does not establish full #1080 completion.

## Original planning handoff

New session: run `/mattpocock-skills implement-spec https://github.com/xuyin_mstr/qa-skills/issues/1080` and read this file first.

## Active work

- **Goal and accepted scope:** replace the heavy `qa-plan-orchestrator` and `qa-browser-test` with two lean skills.
  - **`qa-test-plan`:** writes one human-editable `test-plan.md`, first a skeleton, then after approval the detailed plan with test objects.
  - **`qa-test-run`:** runs an approved plan one case at a time and writes a live run folder with one self-contained file per finding. It applies a reproduction gate before anything becomes a defect candidate.
  - **Around them:** a shared reader for the `qa-plans` documents, one bot file per Grok bot, the Orchestrator bot dispatching on gates a person sets, Jira and automation handoffs, a false-alarm benchmark, a pilot on BCIN-9416 / BCIN-152, cutover, hold, and retirement of the old skills.
  - All of it is approved through the wayfinder map and the spec. The build may proceed without new scope questions.
- **Spec and ticket links:**
  - Spec: [Spec: lean QA pipeline](https://github.com/xuyin_mstr/qa-skills/issues/1080), labelled `ready-for-agent`. It has 14 sub-issues with native blocking edges.
  - Decision record: [Lean QA pipeline map](https://github.com/xuyin_mstr/qa-skills/issues/1070). It is complete with 8 closed tickets, and the newer decisions are in its comments, not its top post.
- **Integration branch and current commit:** none yet. Base is `main` @ `470ed60b0` (Merge PR #1060). Create an integration branch for this spec, for example `codex/lean-qa-pipeline`.
- **Tickets in dependency order:**

  | # | Ticket | Label | Blocked by | State |
  | --- | --- | --- | --- | --- |
  | 1 | [Shared reader: plan documents and the plan-approved gate](https://github.com/xuyin_mstr/qa-skills/issues/1081) | agent | none | **ready** |
  | 2 | [qa-test-plan: skeleton stage](https://github.com/xuyin_mstr/qa-skills/issues/1082) | agent | 1 | blocked |
  | 3 | [qa-test-plan: detailed stage with test objects and split](https://github.com/xuyin_mstr/qa-skills/issues/1083) | agent | 2 | blocked |
  | 4 | [qa-test-plan: optional one-way XMind export](https://github.com/xuyin_mstr/qa-skills/issues/1084) | agent | 1 | blocked |
  | 5 | [Shared reader: run results and the defect/automation gates](https://github.com/xuyin_mstr/qa-skills/issues/1085) | agent | 1 | blocked |
  | 6 | [qa-test-run: run cases with live files and resume](https://github.com/xuyin_mstr/qa-skills/issues/1086) | agent | 3, 5 | blocked |
  | 7 | [qa-test-run: reproduction gate and handoff tables](https://github.com/xuyin_mstr/qa-skills/issues/1087) | agent | 6 | blocked |
  | 8 | [qa-test-run: benchmark script and BENCHMARK.md](https://github.com/xuyin_mstr/qa-skills/issues/1088) | agent | 5 | blocked |
  | 9 | [qa-plans repo and bot files (runtime via code-engine)](https://github.com/xuyin_mstr/qa-skills/issues/1089) | agent + Grok check by xuyin | 5 | blocked |
  | 10 | [qa-wdio-author reads approved automation rows](https://github.com/xuyin_mstr/qa-skills/issues/1090) | agent | 5 | blocked |
  | 11 | [qa-summary and strategy-knowledge read qa-plans](https://github.com/xuyin_mstr/qa-skills/issues/1091) | agent | 5 | blocked |
  | 12 | [Pilot BCIN-9416 and BCIN-152 against the validation bars](https://github.com/xuyin_mstr/qa-skills/issues/1092) | human | 7, 9 | blocked |
  | 13 | [Cut over the Grok bots and hold](https://github.com/xuyin_mstr/qa-skills/issues/1093) | human | 12 | blocked |
  | 14 | [Retire qa-plan-orchestrator and qa-browser-test](https://github.com/xuyin_mstr/qa-skills/issues/1094) | human | 13 | blocked |

  No ticket is assigned or in progress.
- **Active owned worktrees:** none for this work. All `/tmp/wf-*` worktrees from planning were removed. The other worktrees listed by `git worktree list` (under `~/.codex/worktrees/` and `qa-skills-worktrees/`) belong to other work; don't touch them.

## Evidence and decisions

- **Completed so far: planning only.** No product code has been written. Branches pushed, never merged, with no PRs:
  - `prototype/test-plan-template`: BCIN-8171 skeleton and detailed `test-plan.md`. Golden fixture for ticket 1.
  - `prototype/test-results-template`: a BCIN-8171 run folder with `test-results.md` plus issue, blocker and excluded finding files. Golden fixture for ticket 5. **The repo `.gitignore` has `**/runs`**, so `runs/` fixtures need `git add -f`, or a fixture directory name other than `runs`.
  - `research/old-qa-skills-keep-drop`: what product knowledge to fold into the new references, item by item.
  - `research/grok-runner-conventions`: CLI facts only. **Its runtime-pilot proposal is superseded by `code-engine`** (see below).
- **Review findings:** none; there is no implementation yet.
- **Accepted decisions** live in the spec; zoom into the map tickets for detail. The ones a builder most often needs:
  - Skill budget: SKILL.md ≤ 150 lines, ≤ 3 reference files, no mandatory scripts, no evidence IDs, sidecars or hashes in human-facing output, and an `.agents/skills` symlink for each new skill.
  - The new test skill is named **`qa-test-run`**, not `qa-browser-test`, so both can coexist during the hold.
  - **Nothing may break the old skills before ticket 14.** Dependents (`qa-wdio-author`, `qa-summary`, `strategy-knowledge`, `strategy-object-inventory`) gain the new format alongside the old one.
  - One code seam: the shared reader. Everything else (gates, benchmark, XMind, `qa-wdio-author`, `qa-summary`, `strategy-knowledge`) reads through it.
  - **Runtime switching uses the Grok bots' existing `code-engine` rule.** This replaces the spec's runtime paragraph and pilot; see the [amendment comment on the spec](https://github.com/xuyin_mstr/qa-skills/issues/1080#issuecomment-6352529843).
    - `code-engine on` runs on Codex;
    - `code-engine off` sends everything back to the native Grok bots (the default);
    - `code-engine use cursor` switches to Cursor, after `cursor-agent login` once;
    - `code-engine status` shows what's active.

    Skills and bot files stay runtime-agnostic, and run headers record the engine from `code-engine status`.
  - **Grok verification is human.** Any acceptance check that needs the Grok bots (ticket 9's Grok section, ticket 12, ticket 13) is done by xuyin inside Grok. The implementing agent stops there with a checklist and resumes when xuyin reports.
  - Precision targets: ≥ 90% for the one-time pilot and ≥ 50% for the ongoing benchmark.
  - TDD is mandatory, per `AGENTS.md`. Read `docs/agents/skill-layout.md` before adding skill code.
- **Known gaps and open questions:**
  - BCIN-152's known-issue list will be provided by xuyin before ticket 12. Keep it outside anything the bots can read, outside both repos.
  - GitHub Actions is disabled by enterprise policy, so the **pre-push hook is the only test gate**. Never use `--no-verify`.
  - The pre-push hook needs `node_modules` in each worktree. Run `npm ci` inside the worktree. During planning, a symlink to the main checkout's `node_modules` combined with a concurrent `npm ci` wiped the main install. Don't symlink while other agents share a terminal.
  - The main checkout has user changes that are not part of this work: `drafts/inbox.md` (modified) and `skills/qa-plan-orchestrator/references/design-map/BCIN-9416.json` (untracked). Leave them alone.
  - The repo-local git identity is now `xuyin` / `xuyin@strategy.com` (it was `Test` / `test@example.com`).

## Resume

- **Remaining work in dependency order:**
  1. Ticket 1.
  2. Then, in parallel: 2, 4, 5.
  3. Then: 3 after 2; 8, 9, 10, 11 after 5; 6 after 3 and 5. Ticket 9's Grok checks pause for xuyin.
  4. Then 7.
  5. Then the human tickets: 12 (pilot, needs xuyin, the browser environment and credentials), 13 (Grok UI cutover by xuyin), 14 (deletion approved by xuyin at the time).
- **Environment and account facts** (names only, never values):
  - GitHub CLI `gh` is authenticated as `xuyin_mstr`; the repo is `xuyin_mstr/qa-skills`.
  - Test accounts are referenced by env vars such as `QA_USER_AUTHOR` / `QA_USER_LIMITED` (prototype names; the real names get confirmed during ticket 6).
  - `~/.qa-skills/.env` holds local settings.
  - Run `cursor-agent login` once before `code-engine use cursor`. It was not logged in at research time. Codex CLI is logged in.
  - The `qa-plans` repo is to be created at `~/Documents/Repository/qa-plans` in ticket 9.
- **Exact next action:** in a new session, from `/Users/xuyin/Documents/Repository/qa-skills`, run:

  ```
  /mattpocock-skills implement-spec https://github.com/xuyin_mstr/qa-skills/issues/1080
  ```

  It should take ticket 1, [Shared reader: plan documents and the plan-approved gate](https://github.com/xuyin_mstr/qa-skills/issues/1081), first, on its own worktree branched from the integration branch.
