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
- Mobile QA: Xcode with an iOS Simulator runtime, and for Android
  `brew install openjdk@21 && brew install --cask android-commandlinetools`
  (see [Mobile app testing](#mobile-app-testing-ios-simulator-and-android-emulator))
- Formal coverage (optional): `qa-test-plan` can model a stateful Library report feature on the
  [report base model](skills/qa-test-plan/references/models/report-editor/README.md) (one surface of the
  [base registry](skills/qa-test-plan/references/models/README.md)) and check its base × feature arrows with `check-model-coverage.mjs` ([ADR 0058](docs/adr/0058-report-working-instance-base-model.md)).
  The property lane stays parked ([ADR 0057](docs/adr/0057-property-exploration-lane-pending.md)).
  - TLA+ via pstack `statechart`: `brew install mise`, then
    `npx skills add backnotprop/pstack -s statechart -a claude-code -g -y`. The first
    `statechart` run installs TLC and a JDK through mise (needs the network); the coverage check
    finds the same TLC through mise. The views need Node 22.18 or later.
  - Bombadil property-based UI testing: download the `bombadil-aarch64-darwin` binary
    from the [releases](https://github.com/antithesishq/bombadil/releases) (Phase 0 used
    v0.8.0) and keep Google Chrome installed. On Library, attach with `browser test-external`
    after logging in, never with credentials on argv; see the
    [Phase 0 results](docs/plans/2026-11-23-formal-coverage-phase0/results.md).

For Jira-backed workflows, set `JIRA_BASE_URL`, `JIRA_EMAIL` (or
`JIRA_USER_EMAIL`), and `JIRA_API_TOKEN` in `.env`. Environment variables override
`.env` values. Run `bin/qa-skills doctor` to check the local setup.

Claude Code discovery links are committed under `.claude/skills`; the two core
QA skills are available immediately after checkout:

```text
.claude/skills/qa-test-plan -> ../../skills/qa-test-plan
.claude/skills/qa-test-run  -> ../../skills/qa-test-run
.claude/skills/qa-test-explore -> ../../skills/qa-test-explore
```

### Staying up to date and sharing knowledge

`./setup` (or `bin/qa-skills link`) installs a hook in Claude Code, and in Codex and
Copilot when you use them. At the start of a session it tells the agent when your
install is behind `origin/main`, and when `knowledge/` has articles you have not
shared. The agent then asks you:

- **Upgrade:** `qa-skills update`. Not today: `qa-skills snooze upgrade`.
- **Share knowledge:** `bash skills/strategy-knowledge/scripts/run.sh contribute`
  opens a PR for the owner to review (`--dry-run` shows what it would send). Not
  today: `qa-skills snooze knowledge`.

If your install is older than the `MIN_VERSION` on `origin/main`, skills refuse to run
(exit 3) until you run `qa-skills update`. Codex asks you once to trust the new hook. Set
`QA_SKILLS_HOOKS=off` to turn the notices off. See
[ADR 0062](docs/adr/0062-skill-freshness-hooks-and-min-version.md).

### Merging and releasing

Merge PRs with `qa-skills merge <pr>` (preview with `--dry-run`). It merges, then
cuts the release that the CHANGELOG `## Unreleased` section calls for:
`### Breaking` → major, `Added`/`Changed`/`Removed` → minor, anything else → patch,
empty → no release. It bumps `VERSION`, tags `vX.Y.Z` and creates the GitHub
release. `MIN_VERSION` stays manual. In Claude Code a hook redirects raw gh PR
merges here. See [ADR 0063](docs/adr/0063-merge-cuts-the-release.md).

## Core skills

Start with `qa-workflow` when you have a QA request and want the repository to
select the workflow. From this checkout, use `$qa-workflow plan BCIN-1234` in
Codex or `/qa-workflow plan BCIN-1234` in Claude Code or GitHub Copilot CLI.
Plain requests such as “create a test plan for BCIN-1234” use the same route.
The router supports planning, approved-plan execution, exploration, summaries,
customer investigation, the scorecard, and WDIO authoring. Each workflow handles
its own approvals. For automation review or a failed-job repair, the router
shows the direct invocation. [Routing guide](skills/qa-workflow/references/routes.md)

| Skill | Purpose |
|---|---|
| `qa-test-plan` | Create and refine an approved feature QA plan |
| `qa-test-run` | Execute an approved plan and record results and findings |
| `qa-test-explore` | Human-invoked: after the main testing, explore the feature with Bombadil and hand replay-confirmed candidates to the owner |
| `strategy-test` | Drive browser QA sessions |
| `strategy-object-inventory` | Reuse and verify test objects |
| `mobile-app` | Fetch, install, and upgrade the Library app on the iOS Simulator and Android emulator |
| `qa-wdio-author` | Turn approved automation candidates into WDIO work |
| `qa-wdio-fix-jobs` | Diagnose and repair failing Library WDIO Jenkins jobs |
| `defect-verify` | Human-invoked verification of Ready For Validation defects with Jira evidence comments, verdict labels, and optional auto-close |
| `automation-review` | Review a Jenkins view's failed WDIO jobs into a report, hand-check, and queue owner-approved Jira / fix actions |
| `qa-summary` | Produce a QA summary from an approved plan and run |
| `jira-cli` | Jira command-line wrapper |
| `confluence` | Read and publish Confluence content |
| `github` | GitHub operations through `gh` |

Use each skill's `SKILL.md` for its contract and operation details. Human-invoked
skills are discovered through `.agents/skills` and `.claude/skills`.

## Exploratory testing after a run (qa-test-explore)

Request exploratory testing through `qa-workflow` or invoke `/qa-test-explore` directly after `qa-test-run` has
finished a feature. It copies the run's report objects into a run folder of a dedicated exploration account, lets Bombadil drive the report editor at
random for a few minutes per copy, and checks every step against general health checks, editor-wide rules (Close
asks about unsaved changes, clicks during an update are not lost, a save round-trips) and, when the plan has a
behavior model, feature rules. Each new kind of violation is replayed automatically from the recorded run; only
those that reproduce (2 of 3 fresh sessions) reach you as candidates, and you mark them real or noise and whether
the scripted run had already found them.

It never edits the original objects (Save only on its own copies), never files or sends anything, deletes its run
folder at the end, and stops itself (a STOP file) if any safety check fails. It also improves itself: your triage
teaches it known defects and noise, it tunes which controls it presses, and it asks an agent for proposals you approve.

```bash
node skills/qa-test-explore/scripts/explore.mjs run --from-run output/qa-test-run/<KEY>/runs/<RUN_ID> --dry-run
node skills/qa-test-explore/scripts/explore.mjs run --from-run output/qa-test-run/<KEY>/runs/<RUN_ID>
node skills/qa-test-explore/scripts/explore.mjs triage output/qa-test-explore/<KEY>/<runId> --class <classId>=real --new <classId>
```

Output: `output/qa-test-explore/<KEY>/<runId>/` (`summary.json`, traces, replays). Report editor only for now; see
[skills/qa-test-explore/SKILL.md](skills/qa-test-explore/SKILL.md) and [ADR 0061](docs/adr/0061-qa-test-explore-skill.md).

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

For Claude Code through Magpie, use `cc-magpie` to start the TUI with automatic
model routing, or `cc-magpie --resume` to pick an existing session. Plain `claude`
continues to use the settings selected by CC Switch. See the
[Magpie routing guide](docs/reference/magpie-routing.md) for setup, the route rules,
which skill uses which model, fallback behaviour, and the gateway and Desktop commands.

The shared QA document reader and validators are under `lib/qa-plans/`:

```bash
node lib/qa-plans/cli.mjs plan-approved <plan-directory>
node lib/qa-plans/cli.mjs validate-run <run-directory>
```

## Verify Ready For Validation defects

`/defect-verify` lists the QA consumption team's Ready For Validation defects. Use `list --mine` for your own queue. It checks that the fix is in the test environment with `build-inclusion` and verifies it in the browser with `strategy-test`.

By default, auto mode posts the comment and labels the ticket `ai-verify-pass`, `ai-verify-failed`, or `ai-verify-blocked`. Passed defects stay open for the QA owner to close. Set `DEFECT_VERIFY_AUTO_CLOSE=true` in the primary checkout's `.env` or in the environment to close passed defects automatically.

The example below uses interactive mode, which asks for approval of the case list and the verdict before applying Jira changes.

```bash
bash skills/defect-verify/scripts/run.sh list
bash skills/defect-verify/scripts/run.sh pilot sample --seed 7                    # read-only pilot: 5 random RTT defects (filter 30581)
bash skills/defect-verify/scripts/run.sh start BCIN-1 --mode interactive          # RUN_DIR under <main checkout>/output/defect-verify/
bash skills/defect-verify/scripts/run.sh step "$RUN_DIR" read-ticket open        # …close --status ok; one pair per step
bash skills/defect-verify/scripts/run.sh apply BCIN-1 --verdict pass --run-dir "$RUN_DIR"             # prints the plan, writes nothing
bash skills/defect-verify/scripts/run.sh apply BCIN-1 --verdict pass --run-dir "$RUN_DIR" --confirmed # after you approve
bash skills/defect-verify/scripts/run.sh end "$RUN_DIR"                           # end stamp + cost_report.md
```

Every run writes to the main checkout's `output/defect-verify/<KEY>/<run>/` (evidence, trace, and
`cost_report.md` with per-step time, tokens and USD). Closures use the transition that leads to Done.
Set `DEFECT_VERIFY_CLOSE_TRANSITION` to specify a transition by name. See
[`skills/defect-verify/SKILL.md`](skills/defect-verify/SKILL.md).

## Mobile app testing (iOS Simulator and Android emulator)

The `mobile-app` skill puts a known Strategy Library build on a simulator or
emulator before a mobile `qa-test-run`. Every command below can also be run as
`bin/qa-skills run mobile-app <command>`. Builds land in the primary checkout
under `output/mobile-builds/<ios|android>/<branch>/<version>/`, with a `latest`
link. `m2021` is the mainline branch (26.12). Full details are in
[`skills/mobile-app/SKILL.md`](skills/mobile-app/SKILL.md).

### One-time setup

Add the build-share credentials to `.env`. `.env.example` has the variable names.

| Variables | Share |
|---|---|
| `QA_IOS_BUILD_SMB_USER`, `QA_IOS_BUILD_SMB_PASS` | iOS UI-testing builds, `smb://10.197.82.157/Automation` |
| `QA_ANDROID_BUILD_SMB_HOST`, `QA_ANDROID_BUILD_SMB_USER`, `QA_ANDROID_BUILD_SMB_PASS` | Android hub, `smb://<host>/Hub` |

The iOS side needs only Xcode and an iOS Simulator runtime
(`xcrun simctl list runtimes`). Android needs a one-time SDK setup, and you
accept the SDK licenses yourself:

```bash
brew install openjdk@21 && brew install --cask android-commandlinetools
JAVA_HOME=/opt/homebrew/opt/openjdk@21 \
  /opt/homebrew/share/android-commandlinetools/cmdline-tools/latest/bin/sdkmanager \
  --sdk_root="$HOME/Library/Android/sdk" --licenses
bash skills/mobile-app/scripts/run.sh android-setup        # platform-tools, emulator, API 36 arm64 image
bash skills/mobile-app/scripts/run.sh android-avd --start  # create and boot BCIN_Phone (Pixel 9, Android 16)
```

### Get the latest build and install it

```bash
# iOS: copy MicroStrategy.zip from the share (skipped when unchanged), install on iPhone and iPad
bash skills/mobile-app/scripts/run.sh ios-fetch --branch m2021
bash skills/mobile-app/scripts/run.sh ios-install --device "iPhone 18 Pro" --launch
bash skills/mobile-app/scripts/run.sh ios-install --device "iPad Pro 11-inch (M5)"

# Android: copy and verify MicroStrategy-release.apk, install on the running emulator
bash skills/mobile-app/scripts/run.sh android-fetch --branch m2021
bash skills/mobile-app/scripts/run.sh android-install --launch

# Installed version on every booted simulator and connected device
bash skills/mobile-app/scripts/run.sh status
```

Installs upgrade in place and keep the app's data and configuration, the same
as a store update. Add `--clean` to uninstall first and get a first-run state.
To test an upgrade, `--clean` install the older build (`--app <path>` or
`--apk <path>`), then install the new one without `--clean`.

### Drive the app and capture evidence

The skill only installs. Test cases drive the app with the platform tools,
or with the iOS Simulator tools when running from Claude Code:

```bash
xcrun simctl openurl booted "<configuration or dashboard URL>"      # iOS: open a link in the app
xcrun simctl io booted screenshot evidence/01-step.png               # iOS: screenshot
adb shell am start -a android.intent.action.VIEW -d "<URL>"          # Android: open a link
adb exec-out screencap -p > evidence/01-step.png                     # Android: screenshot
```

`booted` targets only one simulator. When several are booted, pass the UDID
that `status` prints instead. `adb` lives in
`$HOME/Library/Android/sdk/platform-tools`, so add that folder to `PATH`.

Run a per-platform plan the usual way, for example `/qa-test-run` on
`output/qa-test-plan/BCIN-1140-ios` or `output/qa-test-plan/BCIN-1140-android`.
Install the build first, and record the app version from `status` in the run
header.

## Development

Tests use Vitest and Bats. Keep production modules focused, place domain tests
under mirrored `scripts/test/<domain>/` paths, and use temporary directories for
test artifacts. Read `AGENTS.md`, `CLAUDE.md`, and `docs/agents/skill-layout.md`
before changing a skill or its persisted artifacts.
