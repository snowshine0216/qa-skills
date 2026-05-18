# PROGRESS — qa-browser-test shared browser session

Legend: ⏳ pending · 🔄 in-progress · ✅ done · ⚠️ blocked · ⏭️ skipped

> Replaces the prior BCIN-7624 PROGRESS.md (already merged into main).

| # | Task | Status | Commit |
|---|------|--------|--------|
| 0 | Pull main, commit plan + AUTODEV-LOOP | 🔄 | — |
| 1 | `deriveSessionName` pure helper + tests | ⏳ | — |
| 2 | `buildSessionBootstrapBlock` pure helper + tests | ⏳ | — |
| 3 | Inject `QA_BROWSER_PW_SESSION` into scenario manifests | ⏳ | — |
| 4 | Replace attach copy in scenario prompt with bootstrap block | ⏳ | — |
| 5 | Wire env + bootstrap into object-creator manifests | ⏳ | — |
| 6 | Persist `pw_session_name` in `run.json` + post-run cleanup | ⏳ | — |
| 7 | Update qa-browser-test `SKILL.md` | ⏳ | — |
| 8 | Create `strategy-test/interaction-skills/named-session.md` | ⏳ | — |
| 9 | Rewrite strategy-test `SKILL.md` quick start / escalation / topic map | ⏳ | — |
| 10 | Repoint other strategy-test files at `named-session.md` | ⏳ | — |
| 11 | End-to-end validation against a real run | ⚠️ BLOCKED — see `SKIPPED.md` | — |
| 12 | Retire `cdp-attach.md` | ⚠️ BLOCKED — gated on Task 11 | — |
| 13 | Full test suite + lint sweep | ⏳ | — |
| QA | Sonnet QA subagent on cumulative diff | ⏳ | — |
| Rv | Sonnet review subagent on cumulative diff | ⏳ | — |
| PR | Open PR `claude/zen-snyder-495cea` → `main` | ⏳ | — |

## Verification log (filled in as tasks complete)

(empty)
