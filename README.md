# qa-skills

Consolidated QA skills monorepo. Sends notifications via Microsoft Teams and Feishu, runs daily RCA analysis via Jenkins cron, and provides a CLI for discovering and running QA skills.

Replaces OpenClaw as the orchestration layer for QA automation.

## What's in here

```
bin/teams-send               Send a Teams message or adaptive card
bin/feishu-send              Send a Feishu message
bin/qa-skills                List, run, and manage QA skills
lib/teams/                   Teams notification library (adaptive cards, mentions)
lib/feishu/                  Feishu notification library
skills/jenkins/              Jenkins job monitor — list jobs, view status, summarize
skills/rca-orchestrator/     Multi-phase root cause analysis orchestrator
skills/qa-plan-orchestrator/ 7-phase QA test plan generator for Jira feature tickets
skills/single-defects-analysis/ Single-defect analysis skill
skills/jira-cli/             Jira CLI integration
skills/confluence/           Confluence page publish/update
skills/github/               GitHub PR and issue integration
Jenkinsfile                  Daily RCA cron (8:00 AM Asia/Shanghai, weekdays)
```

## Manual Prerequisites

These steps must be done by hand before running `setup`:

**1. Install nvm**
```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
# Then restart your terminal (or source ~/.zshrc / ~/.bashrc)
nvm --version   # should print a version number
```

**2. Install Node.js via nvm**
```bash
nvm install 25
nvm use 25
node --version  # should print v25.x.x
```

**3. Create your notification endpoints**
- Feishu: Create a custom app at https://open.feishu.cn/app, enable `im:message:send_as_bot`, get App ID + App Secret
- Teams: Add an Incoming Webhook connector to your Teams channel, copy the webhook URL

**4. Set up Jenkins credentials** (if using Jenkins cron)
- `teams-webhook-url` — Teams Incoming Webhook URL
- `feishu-app-id` — Feishu App ID
- `feishu-app-secret` — Feishu App Secret
- `feishu-chat-id` — Feishu chat/group ID
- `jira-email` — Atlassian account email for Basic auth
- `jira-api-token` — Jira Personal API token
- `jira-base-url` — e.g. `https://your-org.atlassian.net`

> Corporate network note: If `uv` install fails, your proxy may block PyPI. Set `UV_INDEX_URL` or use a mirror.

---

## Install


```bash
git clone git@github.com:xuyin_mstr/qa-skills.git ~/.qa-skills
cd ~/.qa-skills
bash setup
```

---

## Quick Start

### Send a Teams message

```bash
# Set your webhook URL (do NOT pass as CLI arg — it's a bearer token)
export TEAMS_WEBHOOK_URL="https://your-org.webhook.office.com/webhookb2/..."

bin/teams-send "Daily QA report ready"
```

### Send an adaptive card

```bash
bin/teams-send --card path/to/card.json
```

### Send with @mention

```bash
bin/teams-send --mention user@company.com "User Name" "Hey, RCA is ready"
```

### Send a Feishu message

```bash
export FEISHU_APP_ID="cli_xxx"
export FEISHU_APP_SECRET="xxx"
export FEISHU_CHAT_ID="oc_your_chat_id"   # optional default chat ID

# With explicit chat ID
bin/feishu-send oc_your_chat_id "Daily QA report ready"

# Using FEISHU_CHAT_ID from env (or .env file)
bin/feishu-send "Daily QA report ready"
```

### List available skills

```bash
bin/qa-skills list
```

### Run a skill

```bash
bin/qa-skills run rca
```

### Check dependencies

```bash
bin/qa-skills doctor
```

---

## Configuration

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
# Edit .env with your credentials
```

Config precedence: **environment variables > `.env`**

`config/settings.json` is human-readable reference only — it is not loaded at runtime.

---

## Development

```bash
# Run tests
npm test

# Watch mode
npm run test:watch
```

Tests use [vitest](https://vitest.dev/). Test files mirror source: `lib/foo.mjs` → `lib/foo.test.mjs`.

All coding follows TDD (red-green-refactor) and functional programming principles. See `CLAUDE.md`.

---

## Jenkins Cron

The `Jenkinsfile` runs daily RCA at 8:00 AM Asia/Shanghai on weekdays. See `docs/jenkins-setup.md` for setup instructions.

---

## IDE Integration

Skills are stored in `skills/` but IDEs and AI assistants look for them in specific directories. Use symlinks to expose them without moving files.

### GitHub Copilot / Claude Code (repo-level)

`.github/skills` is already symlinked to `skills/` in this repo. Skills appear as `/` slash commands in Copilot Chat and the Claude Code VS Code extension automatically.

To recreate if missing:
```bash
ln -s ../skills .github/skills
```

### Claude Code (global — all projects)

Link each skill into `~/.claude/skills/` so they're available across all repos:
```bash
for skill_dir in ~/.qa-skills/skills/*/; do
  ln -s "$skill_dir" ~/.claude/skills/$(basename "$skill_dir")
done
```

`install.sh` does this automatically when installing from remote.

---

## Adding a Skill

1. Create `skills/your-skill/SKILL.md` with frontmatter including `command: scripts/run.sh`
2. Implement the skill logic in `skills/your-skill/`
3. `bin/qa-skills list` will discover it automatically
