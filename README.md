# qa-skills

QA skills and shared libraries for the MicroStrategy QA workflow. Run skills from
this checkout so they use the repository configuration and the primary worktree
for generated output.

## Setup

```bash
git clone <repository-url>
cd qa-skills
nvm use
npm install
cp .env.example .env
chmod 600 .env
```

Install only the tools needed for the skills you use:

- GitHub CLI: `gh auth login`
- Bash 5 on macOS: `brew install bash`
- Jira CLI: `brew install go-jira && jira init`
- Confluence CLI: `npm install -g confluence-cli && confluence init`
- Browser QA: `npm install -g @playwright/cli@latest && playwright-cli install-browser`

For Jira-backed workflows, set `JIRA_BASE_URL`, `JIRA_EMAIL` (or
`JIRA_USER_EMAIL`), and `JIRA_API_TOKEN` in `.env`. Environment variables override
`.env` values. Run `bin/qa-skills doctor` to check the local setup.

Claude Code discovery links are committed under `.claude/skills`; the two core
QA skills are available immediately after checkout:

```text
.claude/skills/qa-test-plan -> ../../skills/qa-test-plan
.claude/skills/qa-test-run  -> ../../skills/qa-test-run
```

## Core skills

| Skill | Purpose |
|---|---|
| `qa-test-plan` | Create and refine an approved feature QA plan |
| `qa-test-run` | Execute an approved plan and record results and findings |
| `strategy-test` | Drive browser QA sessions |
| `strategy-object-inventory` | Reuse and verify test objects |
| `qa-wdio-author` | Turn approved automation candidates into WDIO work |
| `qa-wdio-fix-jobs` | Diagnose and repair failing Library WDIO Jenkins jobs |
| `qa-summary` | Produce a QA summary from an approved plan and run |
| `jira-cli` | Jira command-line wrapper |
| `confluence` | Read and publish Confluence content |
| `github` | GitHub operations through `gh` |

Use each skill's `SKILL.md` for its contract and operation details. Human-invoked
skills are discovered through `.agents/skills` and `.claude/skills`.

## Canonical QA output

All new QA plan and run artifacts belong under the primary checkout:

```text
output/qa-test-plan/<FEATURE>/
output/qa-test-run/<FEATURE>/runs/<RUN_ID>/
```

Plans and runs must resolve to the primary worktree, never a managed clone or
`.claude/output`. The former standalone plan repository has been copied into
these roots. Reader-valid runs are checked; legacy-format runs are preserved
under each feature's `legacy/runs/` folder. The source remains intact while
those legacy records are reviewed.

Other runtime artifacts also use `output/<skill>/...` in the primary checkout.
The output tree is ignored by Git; commit plans, reports, and code, not live
browser captures or credentials.

## Common commands

```bash
bin/qa-skills list
bin/qa-skills doctor
bin/qa-skills run <skill> --help
npm test
npm run test:bash
```

The shared QA document reader and validators are under `lib/qa-plans/`:

```bash
node lib/qa-plans/cli.mjs plan-approved <plan-directory>
node lib/qa-plans/cli.mjs validate-run <run-directory>
```

## Development

Tests use Vitest and Bats. Keep production modules focused, place domain tests
under mirrored `scripts/test/<domain>/` paths, and use temporary directories for
test artifacts. Read `AGENTS.md`, `CLAUDE.md`, and `docs/agents/skill-layout.md`
before changing a skill or its persisted artifacts.
