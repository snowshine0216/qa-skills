# SKIPPED — out-of-scope items

## Task 009 — End-to-end validation: regenerate BCED-4819

**Status:** ⏭️ skipped (out-of-scope for autonomous loop).

**Blocker:** The validation requires running `skills/qa-plan-orchestrator/scripts/run.sh BCED-4819` against live Jira + Figma + Confluence, with interactive Phase-N spawn dispatch (the orchestrator halts at `SPAWN_MANIFEST: <path>` and expects the operator to read the manifest, dispatch each spawned agent, then `--resume`). That loop is not autonomously executable inside autodev-loop:

- It requires live Jira credentials and the jira-cli MCP.
- It requires a Figma session in a Chrome window with `--remote-debugging-port=9222`.
- It requires multiple operator-driven Phase resumes (Phases 1, 2, 3, 4a, 4b, 5a, 5b, 6, 7).

**Recommended unblock path:**

After Tasks 001-008 land and the PR merges, the operator runs Task 009 manually:

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
mv output/qa-plan-orchestrator/BCED-4819 output/qa-plan-orchestrator/BCED-4819-pre-enhancement

SPAWN_BRIDGE=orchestrator bash skills/qa-plan-orchestrator/scripts/run.sh BCED-4819 \
  --dry-run \
  --confluence-url "<the URL from the pre-enhancement plan's metadata header>" \
  --figma-url "<the URL from the pre-enhancement plan's metadata header>"
```

Follow the Phase-N spawn loop (read manifest → dispatch Agents → `--resume`). Verify per the source plan's Task 9 steps 3-6 (AC tags, kebab gestures, audit table, diff).

**Why this is acceptable:** the unit + integration tests in Tasks 001-007, plus the byte-identical snapshot updates, give high confidence that the orchestrator's prompt + validator changes are correct. Task 009 is end-to-end evidence for the PR description but not load-bearing for correctness.
