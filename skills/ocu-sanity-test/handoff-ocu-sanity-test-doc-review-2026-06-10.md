# Handoff: ocu-sanity-test — review skill items & refresh HANDOFF.md

**Date:** 2026-06-10 · **Repo:** `/Users/lizhu/Personal/Project/qa-skills` · **Branch:** `lizhu_test` (pushed, head `d90cb514`)

## Mission for next session

Audit the ocu-sanity-test skill's documentation against the now-complete reality and bring
`skills/ocu-sanity-test/HANDOFF.md` fully up to date. The doc was updated incrementally during
bring-up, so newer sections are accurate but several older sections are stale or contradict them.
BRINGUP-NOTES.md is the detailed live-findings log (accurate, append-only); HANDOFF.md is the
resume-here doc that needs the cleanup pass.

## Current ground truth (validated, do not re-derive)

- **All 4 parts of the OCU sanity journey pass cold and unattended** on `stg-env-58397`
  (NOT qa-env-505178 — that's a stale reference). Final acceptance: run `ocu_20260610_1253`,
  default `bash skills/ocu-sanity-test/scripts/run.sh` (no `--part`), **41/41 steps ok**,
  xlsx+pdf downloads captured, auto-cleanup ran.
- Per-part acceptance runs: Part 1 `ocu_20260609_1357` (26/26) · Part 2 `ocu_20260610_1142`
  (11/11, repeat `ocu_20260610_1151`) · Parts 1–3 `ocu_20260610_1203` (40/40) · Part 4 standalone
  `ocu_20260610_1252`.
- **63 unit tests green**: `npx vitest run skills/ocu-sanity-test` (nvm Node 22).
- `run.mjs` supports comma-separated `--part part1-dashboard,part2-report,...` and `OCU_HEADED=1`.
- Relevant commits (all pushed): `45effb56` (P1), `e212a813` (P2), `bb6ddcfe` (blank-editor fix),
  `bb7d3a71` (P3), `e87919e8` (P4 + full journey), `d90cb514` (strategy-test knowledge
  consolidation). Note: SHAs changed in a rebase onto origin/lizhu_test (remote had an unrelated
  locale-test workstream; one conflict in `skills/jenkins/SKILL.md` was resolved by KEEPING the
  remote's credential-redacted version — never reintroduce plaintext Jenkins passwords).

## Known-stale items in HANDOFF.md to fix (line numbers approximate)

1. **Header/status section (~line 51):** says "Live bring-up: in progress against
   `https://qa-env-505178.cloud.microstrategy.com`" — wrong env and wrong status. Reality:
   bring-up COMPLETE on `stg-env-58397`.
2. **"Login locator suspect" warning (~line 75):** claims `find label "User Name"` fails and the
   manifest uses `{ label: ... }` — resolved long ago; part1 uses CSS `#username`/`#password`/
   `#loginButton`, validated cold many times. Delete or mark resolved.
3. **"Handlers are live-verified, not unit-tested" (~line 50):** partially stale —
   `saveObject` has 6 unit tests (mock-based); most handlers remain live-verified only.
4. **The 4-part journey description (~lines 15–19):** check each part's described flow against the
   current scenario JSONs (e.g. Part 2 no longer uses MicroStrategy Tutorial or drag-drop; Part 4
   is a single read-only `mobileAdminCheck` handler step, no form login).
5. **Cleanup-owed section(s):** consolidate. Current orphans on the env: 3 old bring-up throwaway
   dashboards ("New Dashboard…" from `ocu_20260608_1518`/`_1607`), `D01_Lizhu_0608_1637`,
   `D01_Lizhu_0609_1334` (visible in BI Web Shared Reports), and `R01_walk_0610` (manual Part 2
   walk). Passing runs clean their own objects; failed runs may leave orphans.
6. **"Working pattern" / architecture sections (~line 93 area):** verify the
   `dragToVisualization` description and handler inventory list match
   `scripts/lib/handlers/` (16 handlers incl. registry/index; see below).
7. **Next-steps list (~line 158):** items 1–6 are all DONE; item 7 ("finish the branch — PR/merge
   once green") is the only live one. Rewrite the list around what actually remains.

## What actually remains (candidate next steps for the rewritten HANDOFF)

- PR/merge `lizhu_test` → `main` (branch is green and pushed; note it also carries an unrelated
  locale-test workstream from another session).
- Env orphan cleanup (list above) via Web/Workstation.
- Optional hardening: parametrize `verifyExport` download filename (hardcoded `p1-` prefix even in
  Part 2); consider unit tests for the newer handlers.

## Handler inventory (scripts/lib/handlers/, ground truth)

importAirlineSampleData, dragToVisualization, addAutoNarratives, saveObject (dashboard
`.mstrmojo-VIToolbar .save-button` + report `.save-btn` openers, real-mouse okButton retry),
dashboardFilter (add + unselectFirstElement), reopenObject (quick-search), verifyExport (Share
toggle-guard + download capture), createBookmark, cleanupRunObjects, ensureLoggedIn (idempotent),
createBlankReport (flyout left+30% + blank-editor reload recovery), addObjectToRows (React
onDoubleClick), resumeDataRetrieval (single-click toggle), biWebLogin, biWebOpenObject,
mobileAdminCheck (HTTP Basic via URL-embedded creds, read-only), plus domHelpers/registry/index.

## Key cross-cutting automation patterns (already documented in BRINGUP-NOTES + strategy-test)

mstrmojo DIV buttons need real mouse down/up; React widgets may need direct `__reactProps$`
handler invocation; menus/flyouts are toggles with trigger sweet-spots; poll innerText for slow
renders (BI Web ~25s — networkidle insufficient); Resume is a toggle (ONE click); blank-editor
renders recover with one reload; BI Web browser-back is unsafe (POST nav).

## Sensitive-info notes (redact in any doc edits)

- Credentials live only in gitignored `skills/ocu-sanity-test/.env` (LIBRARY/WEB/MOBILE URLs,
  OCU_USER/OCU_PASSWORD, OCU_MOBILE_USER/OCU_MOBILE_PASSWORD). Never echo values or commit them.
- `mobileAdminCheck` builds a `user:pass@host` URL at runtime — keep credentials out of docs,
  failure JSONs already store unresolved `$VAR` names (good; preserve that property).
- `skills/jenkins/SKILL.md` passwords are intentionally `***REMOVED***` on the remote.

## Referenced artifacts (don't duplicate, read these)

- `skills/ocu-sanity-test/HANDOFF.md` — the file to refresh
- `skills/ocu-sanity-test/BRINGUP-NOTES.md` — accurate detailed findings log (§2026-06-09, §2026-06-10 ×3)
- `skills/ocu-sanity-test/SKILL.md` — orchestrator contract (self-heal loop, telemetry epilogue)
- `skills/ocu-sanity-test/scenarios/part{1-4}*.json` — current step manifests
- `output/ocu-sanity-test/ocu_20260610_1253/report.md` — final 41/41 acceptance evidence
- `skills/strategy-test/domain-skills/library/{report-authoring,consumption-view}.md`,
  `domain-skills/bi-web/README.md` — consolidated knowledge (commit `d90cb514`)
- Project memory: `~/.claude/projects/-Users-lizhu-Personal-Project-qa-skills/memory/ocu-sanity-test-skill.md`

## Suggested skills

- None required for the doc review itself (Read/Edit/Bash suffice).
- `strategy-test` (Skill tool) — only if verifying a MicroStrategy UI claim against live env.
- `agent-browser` — only if a doc claim needs live re-verification on stg-env-58397.
- Repo convention: after the skill-driven work completes, fire the telemetry epilogue
  (`qa-skills-telemetry "ocu-sanity-test" "success" --source "skill-tool"`).

## Working conventions observed this session

- Caveman mode active in chat (user invoked /caveman) — terse replies, full technical content.
- Commit style: `feat|fix|docs(ocu-sanity-test): ...` with detailed bodies; scope commits to one
  skill dir; verify `git diff --cached --name-only` scope before committing; push after commit.
- TDD repo, but handlers are validated live (cold runs) rather than unit-mocked, except saveObject.
- User prefers selectors/DOM-derived points over raw coordinates (memory:
  prefer-selectors-over-coordinates); relative offsets (left+30%) acceptable when DOM-derived.
