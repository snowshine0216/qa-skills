# Handoff: ready-defects output location, migration, and rename

Written 2026-11-21 at the end of a `/ready-defects` run that verified 7 BCVE defects. The next session
does the skill enhancement in a clean checkout. Nothing below has been implemented yet.

## Active work

- **Goal (owner's words, 2026-11-21):**
  1. Output must **always** go to the **main checkout's** `output/<skill-name>/`, never a worktree, a
     managed clone, `~/Work/qa-runs` or a scratchpad.
  2. Move the existing output to that destination.
  3. Rename the `ready-defects` skill to a better name and update every reference.
- **Scope:** `skills/ready-defects` and the docs, bots and readers that write or read its output. Other
  skills' output roots (`build-inclusion`, `strategy-test`) are already `output/<their-name>` and stay.
- **Branch / commit at handoff:** worktree `worktree-proud-marinating-pretzel` at `c84a91ab7` (clean except
  this file). Main checkout: `/Users/xuyin/Documents/Repository/qa-skills`.
- **Lifecycle:** this is a significant change across skills, so start with `spec-driven-development` →
  `SPEC.md`, then `planning-and-task-breakdown` → `tasks/plan.md` + `tasks/todo.md`.

## Evidence and decisions

### Where the verify flow writes today (all must end up under `<MAIN>/output/<new-name>/`)

| Writer | Current path | Defined in | Problem |
|---|---|---|---|
| Fix-verify receipt (Jira Bot step) | `output/rtt-verify/<KEY>/<ts>-jira-bot/receipts/evidence.json` | `skills/ready-defects/SKILL.md:80`, `bots/jira-bot.md:9`, `bots/qa-test-bot.md:8` | Folder name ≠ skill name. The scorecard ignores bot `evidence.json` under rtt-verify (`harness-scorecard/.../readers/usage/stamps.mjs:86`, "bots retired"), so this step writes a file nothing reads |
| Session stamp | `output/rtt-verify/<KEY>/<ts>-<runtime>/receipts/session-*.json` | `skills/strategy-test/interaction-skills/rtt-verify-receipt.md` | Already uses the main root (`qa_skills_main_repo_root`) but under the `rtt-verify` name |
| Browser evidence (screenshots, results.json, PDFs) | `~/Work/qa-runs/<KEY>/` | `skills/strategy-test/workflows/issue-confirmation.md:42,56` | Outside the repo entirely |
| Comment drafts | session scratchpad (lost at restart) | ad hoc this session | Not durable |
| Build-inclusion result | `<MAIN>/output/build-inclusion/<KEY>/inclusion.json` | `skills/build-inclusion` | Fine (own skill). The new skill could also copy or link it into its run folder |
| Legacy aggregate pipeline | `<MAIN>/output/ready-defects/ready-defects-2026-03-3{0,1}, -04-01` | removed in `485200f47` | Old shape; archive or move |

Guard that already exists: `lib/tests/noWorktreeLocalOutputRoot.test.mjs` fails on production writers that
build `output/<skill>/` from `git --show-toplevel` / `import.meta.url`. Extend it, or add a sibling test, so
that **docs** in the verify chain can't name `~/Work/qa-runs` or a non-main `output/` either.

### Data to migrate (inventory taken 2026-11-21)

- `<MAIN>/output/rtt-verify/`: BCED-8036, BCIN-10864/10865/10866/10875/10887, BCVE-11686, BCVE-11756 (runs
  `<ts>-claude/` holding receipts, screenshots and results.md).
- Worktree `/Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/proud-marinating-pretzel/output/rtt-verify/BCVE-117xx|11800|11817/`: 7 `*-jira-bot/receipts/evidence.json` written
  this session. These are in the **wrong place** (a worktree). This session could not write to the main checkout.
- `~/Work/qa-runs/` ticket folders from issue confirmation: BCVE-11754, 11755, 11757, 11760, 11761, 11800, 11817
  (this run; each has results.json, tc-*.png, notes.md and raw/ or pdf/), plus BCED-8036, BCFR-6784,
  BCIN-10526, 10645, 10815, 10816, 10817, BCVE-11686. Check each one's contents before moving it. Leave the
  date-named Grok/automation-review folders alone: `harness-scorecard` and `automation-review` read
  `~/Work/qa-runs` on purpose.
- `<MAIN>/output/ready-defects/` legacy runs (3 dirs).
- Target layout to decide in the SPEC, for example `output/<new-name>/<KEY>/<yyyymmddThhmmZ>-<runtime>/{receipts,evidence,inclusion.json,comment.json}`.

### Rename: references to update (`git grep -l "ready-defects|rtt-verify|lib/rtt|JIRA_RTT_CLOSE_TRANSITION"`)

- Skill: `skills/ready-defects/**` (SKILL.md, `scripts/run.sh`, `scripts/rtt.mjs`, `scripts/lib/rtt/*`,
  `scripts/test/rtt/*`, `agents/openai.yaml`), symlink `.claude/skills/ready-defects`, and any
  `.agents/skills` link.
- Top-level docs: `README.md:52,100-114`, `CHANGELOG.md` (add an entry; don't rewrite history).
- Bots: `bots/jira-bot.md:9`, `bots/qa-test-bot.md:8`.
- strategy-test: `SKILL.md`, `interaction-skills/rtt-verify-receipt.md` (rename the topic too),
  `interaction-skills/screenshots.md`, `workflows/issue-confirmation.md` (replace `~/Work/qa-runs`).
- harness-scorecard reads `rtt-verify` as a folder and stamp-skill name: `collector/settle/usage.mjs:51`,
  `metrics/costSkills.mjs:19`, `metrics/catalog.mjs:94`, `metrics/functions.mjs:28`,
  `readers/usage/stamps.mjs:18,87`, `ui/evidenceFile.mjs:17,30`, `ui/evidenceListing.mjs`,
  `ui/functionCounts.mjs`, `ui/server.mjs`, the UI js, and their tests. **Decide:** change only the run
  folder / stamp skill to the new name and keep the function id `rtt-verify` as a display label, or rename
  both. Either way, migrated history has to stay readable.
- `lib/run-receipt/tests/skillDocs.test.mjs` (checks skill docs), `lib/tests/noWorktreeLocalOutputRoot.test.mjs`.
- Historical docs under `docs/2026-11-14-claim-ledger/**`, `docs/handoffs/**`, `plans/**`: leave as history
  unless a test reads them.

### Name recommendation

`defect-verify` (command `/defect-verify`, output `output/defect-verify/`). It describes the job (verify a
defect fix), matches the scorecard's existing skill key `verify`, and follows the `customer-defect-triage`
naming. Alternatives: `fix-verify`, `rfv-verify`. The owner picks in the SPEC.

### Bugs found in this run (fold into the enhancement)

1. **`apply --confirmed` hangs forever.** `scripts/rtt.mjs` `runJira` uses `execFile` with stdin left open,
   and `jira issue edit/move` waits on it. All 7 applies hung more than 10 minutes. With `< /dev/null` the same
   command finished in about 3 s. Fix: `stdio: ['ignore', 'pipe', 'pipe']` plus a timeout. Write the failing
   test first.
2. **The default close transition `Done` doesn't exist** in the BCVE workflow. Transitions from Ready For
   Validation are `Resolve → Done` (id 31), Validation In Progress, To Do, In Progress. Pick the
   transition whose target status is Done (`GET /issue/<KEY>/transitions`) instead of a name, or default to
   `Resolve`. This run closed the 4 passes with `jira issue move <KEY> Resolve`.
3. **Comment posting needs an Atlassian MCP** (`addOrEditJiraIssueComment`, `uploadAttachmentToJiraIssue`)
   that this session didn't have. Workaround used: upload with `attach-jira.sh`, read each media file id
   from `/rest/api/3/attachment/content/<id>?redirect`, then `POST /rest/api/3/issue/<KEY>/comment` with ADF
   (`mediaSingle` / `media` type file, status lozenges, `inlineCard` PR links). It renders correctly (images,
   tables, lozenges, mentions). Add this as a REST path in jira-cli.
4. **`build-comment-payload` requires a mention in `to`.** The owner wants failed/blocked comments with no
   tags. Allow `to: []`.
5. **build-inclusion breaks on a version rollover.** `latest_container_version` went to `11.7.0100.0001`; the
   walk only tries `.0001` and `.0000`, gets HTTP 500 and aborts, so every check returns UNKNOWN. Fix: skip
   versions that error, and fall back to the previous version line or `latest_official_build_number`. This run
   used a scratch driver that set `walkStart=11.6.1200.0146`.
6. **build-inclusion has no route** for `mstr-kiai/architect-service` (the image component exists in docker
   tags, so add an easy `sha` route) or `mstr-kiai/productstrings` (verify against the RRE
   `production/locale/<lang>.json` at the env's pinned RRE tag).
7. **Stale receipt step.** SKILL.md step 3 writes a jira-bot `evidence.json` that the scorecard doesn't read.
   Use the session stamp (`lib/run-receipt/stamp.mjs`) at the new output root instead.
8. **Batch mode.** The owner asked to verify "all of them". What worked: one browser subagent per defect in
   parallel, one approval for all case lists, and per-verdict approval before writing to Jira. Make this a
   documented mode in SKILL.md.
9. **Credentials.** `.env` has no `QA_LIBRARY_AI_ADMIN_1_PASS` (ai-admin-1 only works through the
   `QA_LIBRARY_AI_ADMIN` prefix, which has no `_URL`), and `QA_LIBRARY_AI_ADMIN_2_PASS` is declared twice.
   This is the owner's `.env`; only report it.

### Outcome of this run (done and verified)

| Key | Jira after run | Comment id |
|---|---|---|
| BCVE-11761 | Done / Done, `ai-verify-pass` | 1101086 |
| BCVE-11755 | Done / Done, `ai-verify-pass` | 1101089 |
| BCVE-11800 | Done / Done, `ai-verify-pass` | 1101090 |
| BCVE-11760 | Done / Done, `ai-verify-pass` (TC-05 counted as pass, with the reason in the comment) | 1101091 |
| BCVE-11757 | Ready For Validation, `ai-verify-failed` (Color Picker sliders "Color"/"Hue" still English) | 1101092 |
| BCVE-11754 | Ready For Validation, `ai-verify-blocked` (paper-size round trip and English control blocked by misdirected saves) | 1101093 |
| BCVE-11817 | Ready For Validation, `ai-verify-blocked` (header band disappeared from exports, so TC-05 couldn't run) | 1101096 |

### Open side effects on the env (not resolved)

- `RPT_BCVE11350_Clean` (2D988CFAAD47A10B4EC0C586EC0B369C) was overwritten by misdirected Save calls during
  BCVE-11754. Its current definition is saved at `~/Work/qa-runs/BCVE-11754/RPT_BCVE11350_Clean-model-full-current.json`.
  Possibly a product defect: Save on a Save As copy returned 201 but wrote the report with the same definition name.
- ai-admin-5's Library language was changed from English (Ireland) to German (Germany) and left that way.
- QA copies `*_rtt_BCVE-*` are in the `BCVE-11350` folder.

## Resume

1. Read this file and `git status` in the main checkout. Create a feature branch.
2. `spec-driven-development`: SPEC covering the name, output layout, migration rules (move or copy, conflicts,
   idempotent, dry-run first), scorecard compatibility, and docs and guard tests.
3. Plan in thin slices: (a) output-root resolver and guard test, RED first; (b) rename skill and references;
   (c) scorecard reads the new folder and the migrated history; (d) migration script with `--dry-run`, then a
   real run on the main checkout; (e) bug fixes 1–7; (f) batch-mode docs.
4. Verify: `npm test`, the skill's own tests, `lib/tests/noWorktreeLocalOutputRoot.test.mjs`, the scorecard
   tests, then `/<new-name>` `list` and an `apply` dry run against a real ticket.
5. Env facts: Jira via `JIRA_BASE_URL` / `JIRA_EMAIL` / `JIRA_API_TOKEN`; Library accounts
   `QA_LIBRARY_AI_ADMIN{,_2,_3,_5}_*`; env slot `TEC_L_1183620`.
