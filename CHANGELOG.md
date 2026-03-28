# Changelog

## [0.1.1] - 2026-03-28

### Fixed
- `bin/feishu-send`: invalid `receive_id` error when calling Feishu API — chatId arg
  is now optional; when omitted, `FEISHU_CHAT_ID` env var is used as the default chat ID

### Added
- `bin/feishu-send`: supports single-arg form `feishu-send "message"` using `FEISHU_CHAT_ID`
- `bin/feishu-send.test.mjs`: 3 new tests covering the 1-arg (env default) and 2-arg
  (explicit chatId) dispatch paths

## [0.1.0] - 2026-03-28

### Added
- Initial repo scaffold (Phase 1)
- Dual-channel notifications: Microsoft Teams (Adaptive Cards) + Feishu
- `lib/teams/` — client, adaptive-card builders, @mention support, RCA/defect/summary templates
- `lib/feishu/` — client (via @larksuiteoapi/node-sdk), matching template set
- `lib/env.mjs` — config loader (env vars > .env, rejects empty strings)
- `lib/output.mjs` — output directory resolver
- `bin/teams-send` — send Teams message or adaptive card from CLI
- `bin/feishu-send` — send Feishu message from CLI
- `bin/qa-skills` — skill runner (list, run, doctor, version, update)
- `bin/qa-skills-update-check` — VERSION comparison utility
- `setup` — nvm + npm + uv bootstrap script
- `install.sh` — one-shot install to ~/.qa-skills/
- `Jenkinsfile` — daily RCA cron (8:00 AM Asia/Shanghai, weekdays)
- Stub skills: rca, defects-analysis, qa-summary
- `CLAUDE.md` — FP + TDD + nvm development guidelines
- `AGENTS.md` — AI tool scope and skill loading rules
- `.github/copilot-instructions.md` — GitHub Copilot skill descriptions
