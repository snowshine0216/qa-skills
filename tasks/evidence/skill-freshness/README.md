# Skill-freshness hook: live-session evidence (2026-12-01)

Hooks installed temporarily into the real user config with
`node lib/freshness/installHooks.mjs --root <this checkout> --only claude,codex`,
then both configs restored from backup.

| Runtime | Command | Result |
|---|---|---|
| Claude Code | `claude -p "...quote any qa-skills notice..."` | Model quoted the notice verbatim ("7 commits behind origin/main ..."). `claude-live-session.txt` |
| Codex 0.172.0 | `codex exec --dangerously-bypass-hook-trust ...` | `hook: SessionStart` + `hook: UserPromptSubmit` completed; model replied "Would you like to upgrade qa-skills now?". `codex-live-session.txt` |
| Copilot | — | Not verified live: Copilot CLI not installed on this host. Covered by unit tests (format per docs.github.com hooks-configuration). |

Codex note: a newly installed hook needs a one-time user trust approval in Codex
(the flag above bypasses it for this test only).
