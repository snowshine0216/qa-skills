# Model, effort and cost on every attempt, plus cheaper subagent routing

Status: draft for owner approval (2026-11-30). Branch `xuyin_mstr/model-effort-recording`.

## Findings (evidence)

| # | Symptom | Root cause | Evidence |
|---|---|---|---|
| F1 | automation-review `customapp:2026-11-28` analyze: `model: none`, `effort: high` | The model and the effort are read at different scopes. The model is the top model by **windowed** token usage (`attribute.mjs:41-49`). The review window (08:10:17–08:10:20) holds one Codex `token_count` event and no usage, so the model falls to `NO_MODEL`. The effort is read from **every** `turn_context` line of the session (`codexCostIo.mjs:32,90`), so it still finds `high`. Claude has the same asymmetry (`costIo.mjs:47`). | Record `customapp/2026-11-28/metrics/review_run_…json`. Rollout `01a22133…`: `turn_context` model `gpt-6.2-sol`, effort `high`. |
| F2 | fix-jobs `20261125-web-dossier-followup`: no effort, `llm_cost_usd: null` | The record came from the backfill (`backfill_from: session-usage:codex:01a210ab…`, `backfill_source: unavailable`). The backfill copies ledger rows, and those rows carry no effort. This Codex session had no priced row, so the cost is null. The rollout itself has `reasoning_effort: high` and `gpt-6.2-sol` token counts, so the data exists. | `qa-wdio-fix-jobs/20261125-web-dossier-followup/metrics/wdio_fix_…json` |
| F3 | fix-jobs Opus attempts: no effort, and cost 0 for a 65 ms attempt | Same backfill path: the ledger has no effort, and the window holds no usage. Pricing is not the cause: `claude-opus-5-5` is in `rateAuthority.mjs:30`. | `ColorThemeDark_WDIO/…`, `ReportEditor-20261116/shared_session_…` |
| F4 | Defect Verify details: model or effort missing | Backfill and shared-session rows have no effort (as in F2). Steps such as `read-ticket`, `build-inclusion`, `browser-confirm` and `comment` have a cost but no `model`/`effort`, because `stepModels.mjs:37-40` only fills steps that already carry those keys. A skipped run records `model: unknown`. | `BCIN-10936/20261124T0101Z-claude/metrics/BCIN-10936.json` |
| F5 | New feature test: 0 of 12 records have `thinking_effort` (explore, plan, run, author) | These four writers never pass a session effort into `withThinkingEffort`. The rounds table (`fnFeatureRoundsTable.js`) also shows no model or effort column. | `grep thinking_effort output/qa-test-*/ output/qa-wdio-author/` finds 0 matches |
| F6 | TC fail frequency shows only `TC88963_1` | `tcFailFrequency.mjs` carries `tcId` only. The name is already gathered (`gathered.json → raws[].spectre[].name`, e.g. "TC88963_01 - Border format on consumption mode") but never reaches the task metric or the ledger row. | `grid/2026-11-26/gathered.json` |
| F7 | fix-jobs record has no PR link | `outcome.mjs:33` writes `pr_count` only. The scorecard reads PRs live from GitHub (`githubCache.mjs`), so when a PR merges nothing writes the URL or the merge state back into the record. | `wdio_fix_…json` `pr_count: 0` |
| F8 | Routing matrix is mostly paper | Only the automation-review stages and `qa-wdio-planner`/`implementer` have agent files. fix-jobs stages, the qa-test-plan and qa-test-run stages, the defect-verify stages and qa-test-explore have no agent route, so everything runs in the main session at the main model. | `.claude/agents/`, `.codex/agents/` |
| F9 | Claude dispatch rule is documented wrong | `CLAUDE.md` § Spawn Subagent Pattern says the Claude runtime needs no `.agent.md` and calls `Agent({ description, prompt })` without `subagent_type`. A call made that way gets a general-purpose child on the parent's model. The agent file's `model:`/`effort:` is never applied, and Magpie agent routes (which match the subagent type) never fire. `magpie-routing.md` §1 assumes the opposite. | `CLAUDE.md:130-133` vs `magpie-routing.md:52` |

## Design rules (both runtimes)

- **R1. Same scope for model and effort.** An attempt's model and effort come from the same transcript lines. A Codex attempt's model comes from `turn_context.payload.model` and its effort from `turn_context.payload.effort` (or `collaboration_mode…reasoning_effort`). A Claude attempt's model comes from the assistant `message.model` and its effort from the `api-request` `params.effort`. Both are read in the attempt's window first. When that window holds no usage, both fall back to the last line before the window ends (the setting in force), never to `none` while the effort is known.
- **R2. Model and effort on every step that has a cost.** A step with a cost but no model or effort inherits the values of the session that paid for it. `(not recorded)` buckets keep `group: unrecorded` but still carry the session's model and effort.
- **R3. The backfill re-reads the transcript.** A backfilled attempt gets its model, effort and cost from the rollout or JSONL when one exists. `cost_source: unavailable` is kept only when no transcript is found.
- **R4. Dispatch by agent name.** Claude dispatch passes `subagent_type: <agentName>` (`Agent({ subagent_type, description, prompt })`). Codex uses the matching `.codex/agents/<name>.toml` role. Each agent file declares `model:` and `effort:`. The orchestrator never passes a model.

## Tasks (vertical slices, TDD; each ends with `npm test -- <paths>` green)

1. **T1 Shared model-at-scope reader** (`lib/task-metrics`): a pure `settingsOf(lines, window)` that returns `{ model, effort }` for Codex and Claude, following R1. Codex and Claude cost readers return `model` next to `thinkingEffort`.
   AC: unit tests for a Codex window with no usage (`gpt-6.2-sol`/`high`), a Claude window, and an effort or model change mid-session.
2. **T2 automation-review** (`metrics/attribute.mjs`, `common.mjs`): `primaryModel` falls back to the session model from T1, so `none` is written only when the session itself is unknown. Every attempt kind (review, judge, synth, hand, file, fix, rule) carries a model and effort, and rule and not-judged attempts get `model: "rules"`.
   AC: a fixture rebuilt from the customapp 11-28 shape gives `gpt-6.2-sol`/`high`. The live record is re-built and shows the same.
3. **T3 Backfill re-reads transcripts** (`harness-scorecard/scripts/lib/backfill/*`, defect-verify and fix-jobs shared-session rows): per R3.
   AC: in a dry run, `20261125-web-dossier-followup` reports effort `high` and a priced cost. The Opus records gain an effort. `--write` runs only after the dry-run report has been shown to the owner.
4. **T4 Step inheritance** (`defect-verify/scripts/lib/verify/stepModels.mjs`, the shared step builder): per R2.
   AC: every BCIN-10936 step with a cost shows a model and effort.
5. **T5 NFT writers**: qa-test-explore, qa-test-plan, qa-test-run and qa-wdio-author each pass the T1 effort and model for every attempt and every round. The scorecard rounds table gains a *Model · effort* column (`modelEffortCell`).
   AC: rebuilding one record per skill gives `thinking_effort`. Playwright desktop and mobile shots of the rounds table go to `output/playwright/`.
6. **T6 TC name**: the automation-review failure_triage metric records `context.tc_name` from the gathered Spectre name, the ledger fact carries `tcName`, and the TC fail table shows `TC88963_1 · Border format on consumption mode` (name in a muted second line, searchable). Rows without a name show the id only.
7. **T7 fix-jobs PR link back-fill**: `collect` records `pr_urls[]` in the fix-jobs record when a PR opens. When the GitHub cache shows a PR merged, the scorecard `fixjobs` reader adds `pr_state: merged` and `merged_at` to the episode (read-side, no repo write). The *Automation fixes* row always shows the PR link, with a *merged* badge.
   AC: a fixture where a PR opens, then merges, shows the link and the badge, and a run with no PR shows `—`.
8. **T8 Dispatch doc fix (F9)**: rewrite `CLAUDE.md` § Spawn Subagent Pattern (Claude) per R4. Add a test in `lib/tests` that fails when a SKILL.md tells Claude to call `Agent(` without `subagent_type` while the manifest names an `agentName`.
9. **T9 Cost routing (needs your approval, see the next section)**: new agent files in `.claude/agents` and `.github/agents`, with Codex `.toml` files generated by the existing converter. Each skill's manifest then sets `agentName`. Magpie routes and the matrix are regenerated with `doc-tables.mjs --write`.

## T9: proposed subagent split

| Skill | Stage | Today | Proposed agent | model · effort | Magpie group |
|---|---|---|---|---|---|
| qa-wdio-fix-jobs | collect, classify the failure, read the console and screenshots | main session | `wdio-fix-triage` (new) | sonnet · medium | qa-sonnet-medium |
| qa-wdio-fix-jobs | hard-diagnosis, standard-fix, possible-assertion-change, assertion-change | main session | `implementer` (exists) | opus · high | qa-opus-high |
| qa-wdio-fix-jobs | approved-locator, approved-interaction | main session | `wdio-fix-locator` (new; same contract as `automation-review-fix`) | sonnet · high | qa-sonnet-high |
| qa-wdio-fix-jobs | PR prose and record-pr | main session | `wdio-fix-triage` | sonnet · medium | qa-sonnet-medium |
| defect-verify | read-ticket, build-inclusion | subagent | `defect-verify-inclusion` (exists) | sonnet · medium | qa-sonnet-medium |
| defect-verify | browser-confirm | subagent (general) | `defect-verify-browser` (new) | sonnet · high | qa-sonnet-high |
| defect-verify | case-list, comment, apply | main session | `defect-verify-clerk` (new) | haiku · low | qa-haiku |
| defect-verify | verdict, approve-verdict | main session | stays in the main session (judgement) | session | — |
| qa-test-plan | draft, regular-scope | main session | `qa-test-plan-drafter` (new) | sonnet · high | qa-sonnet-high |
| qa-test-plan | merge-hard-scope | main session | `qa-test-plan-merger` (new) | opus · medium | qa-opus-medium |
| qa-test-run | execute-approved-plan, strategy-browser | main session | `qa-test-run-executor` (new) | sonnet · high | qa-sonnet-high |
| qa-test-run | defect-write-up | main session | `explain-defect-writer` (exists; to be checked) | opus · medium | qa-opus-medium |
| qa-test-explore | improver | subagent | `qa-test-explore-improver` (exists) | sonnet · medium | qa-sonnet-medium |
| qa-test-explore | explore loop (browser) | main session | `qa-test-explore-runner` (new) | sonnet · high | qa-sonnet-high |
| qa-wdio-author | analyze, author | subagent | `qa-wdio-planner` and `implementer` (exist) | opus · high | qa-opus-high |

Expected effect: the mechanical and browser stages, which hold most of the tokens, move off Opus. Judgement stages stay on Opus or the session model.

## Open questions for the owner

- Q1. Item 1.2 ended at "show the tc names as". T6 assumes "id · name". Do you want another format, such as the name only?
- Q2. Approve the T9 split as listed, or change rows?
- Q3. T3 backfill `--write` rewrites historic records under `output/`. Do you approve it once the dry-run report has been shown to you?
