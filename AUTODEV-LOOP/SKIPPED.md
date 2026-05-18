# SKIPPED (with rationale and unblock path)

> Replaces the prior BCIN-7624 `SKIPPED.md` (already merged into main).

## Task 11 — End-to-end validation against a real run

**Status:** BLOCKED — requires real environment access.

**What the plan asks:**

1. Pick a small `qa_plan_final.md` with ≥3 testable scenarios across ≥2 surfaces.
2. Run `bash skills/qa-browser-test/scripts/run.sh` end-to-end with `--skip-confirm` against a live MicroStrategy Library URL.
3. Observe `playwright-cli list` shows exactly ONE shared session that persists across all scenarios.
4. Verify post-Stage-9 cleanup closes the session.
5. Verify `run.json.pw_session_name` and each per-scenario manifest's `env.QA_BROWSER_PW_SESSION` match.
6. Verify final_report.md pass rate ≥ prior CDP-attach baseline.

**Why blocked here:**

- The orchestrator cannot run `playwright-cli open` against a real MicroStrategy URL inside this worktree session.
- `$QA_LIBRARY_DEFAULT_URL`, `$QA_LIBRARY_DEFAULT_PASS`, and a target Jira issue's `qa_plan_final.md` are not available in this environment.
- The validation is the central acceptance gate. Faking it would defeat the plan's purpose.

**Handoff for the human who runs Task 11:**

```bash
# 1. Pre-flight
playwright-cli close-all 2>/dev/null || true
playwright-cli list   # expect: empty

# 2. Pick a small reference plan
ls output/qa-plan-orchestrator/*/qa_plan_final.md | head -10
# Choose one with ≥3 scenarios across ≥2 surfaces (Library + Webstation if possible).

# 3. Run end-to-end
ISSUE=<your-issue-key>
SPAWN_BRIDGE=orchestrator bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan output/qa-plan-orchestrator/$ISSUE/qa_plan_final.md \
  --library-url "$QA_LIBRARY_DEFAULT_URL" \
  --library-user mstr1:"$QA_LIBRARY_DEFAULT_PASS" \
  --skip-confirm \
  --no-file-issues

# 4. In a second terminal, watch session reuse
watch -n 5 playwright-cli list
# Expect: exactly one "qa-$ISSUE" appears after scenario 1 and stays until Stage 9 completes.

# 5. After run completes
playwright-cli list                                      # expect: no qa-$ISSUE session
jq '.pw_session_name' output/qa-browser-test/$ISSUE/run.json   # expect: "qa-$ISSUE"
jq '.requests[0].openclaw.env.QA_BROWSER_PW_SESSION' \
   output/qa-browser-test/$ISSUE/spawn_manifest_scenario_*.json | sort -u
# Expect: every manifest reports the same session name.

# 6. Compare token totals
# Open output/qa-browser-test/$ISSUE/final_report.md → Cost Summary
# Expect: totals ≤ prior CDP-attach baseline (no per-scenario re-login from scenario 2 onward).
```

**Acceptance:** If steps 4–6 all pass, proceed to Task 12. If any step fails, file a follow-up ticket and revert before merge.

---

## Task 12 — Retire `cdp-attach.md`

**Status:** BLOCKED — gated on Task 11.

The plan explicitly says: "Only execute this task after Task 11 succeeds." Deferred together with Task 11.

**Handoff for the human:**

```bash
# After Task 11 passes:
grep -rn "cdp-attach\|attach --cdp" skills/ docs/ 2>/dev/null
# Expect: zero matches except inside the plan file itself.

git rm skills/strategy-test/interaction-skills/cdp-attach.md
git commit -m "chore(strategy-test): retire cdp-attach interaction skill"
```

After that, push the same branch — the open PR will pick up the deletion automatically.
