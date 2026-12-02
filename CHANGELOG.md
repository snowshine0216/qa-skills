## Unreleased

## v2.8.0 — 2026-12-02

### Added
- `qa-workflow` routes plain-language QA requests and explicit invocations to existing skills in Codex, Claude Code, and Copilot CLI. It loads the selected workflow on demand and respects its input checks and owner approvals.

## v2.7.0 — 2026-12-02

### Added
- `defect-verify`: `run.sh accounts <KEY> [--slot S] [--save] [--json]` reads the Library logins a ticket's description and comments name (for example "login with tqmsuser/ddset"). With `--save` it stores the first login as `QA_LIBRARY_<SLOT>_*` in the main `.env`; it never overwrites an existing login and never prints the password. The inclusion agent runs it.
- `defect-verify`: env `tec-l-1301917` is registered (k3s).

### Changed
- `build-inclusion`: devops-api reads retry transient failures (other 5xx, network errors) 3 times with backoff; the HTTP 500 devops returns for a version it doesn't know is not retried.
- `build-inclusion`: when no devops container lists the env's exact image tag, the newest same-branch build below it stands in (`evidence.nearestBelow`). It proves `included`, never `not-included`, which becomes `unknown`.

## v2.6.0 — 2026-12-02

### Added
- build-inclusion 0.2.0 adds `find --pr <url>` to report the latest successful server binary build, exact iserver image tag, and containing published product container when available. React Report Editor PRs use the existing web-dossier package-pin evidence and report the pinned RRE version, web-dossier tag, and product container build.

## v2.5.1 — 2026-12-02

### Fixed
- qa-plans `validate-run` accepts P3 cases in a run's Results and Summary tables. Plans may use P3, but the run validator allowed only P0 to P2, so a plan with a P3 case could never get a clean run (seen on BCFR-6864).

## v2.5.0 — 2026-12-02

### Added
- harness-scorecard 0.3.0: the Defect verify tab opens with outcome cards: Defects AI tried to verify, then Verified fixed, Still reproduces, Blocked, Skipped (fix not in env + no env) and Not AI-testable, each with its share of Tried, plus a share strip. A new **Why it did not pass** section groups those defects by reason (why blocked, why it came back, why skipped, why not AI-testable). Every defect key there and in Tickets behind this links to Jira.

### Changed
- defect-verify 3.9.0: a `blocked` verdict's `results.json` must carry `blocked.category` (`feature-flag`, `access`, `data`, `env-down`, `inclusion-unknown` or `other`), and `comment` / `apply --verdict blocked` refuse without it. The run record carries it as `blocked_category`, and the scorecard groups Why blocked by it (older runs fall back to a keyword match on the reason).

## v2.4.0 — 2026-12-01

### Changed
- Knowledge inbox folded: every `drafts/inbox.md` entry was either promoted into its owning skill (strategy-test interaction and Library/WebStation domain topics, a new `library/dashboard-caches.md`, qa-test-plan and qa-test-run references, defect-verify, strategy-object-inventory, eks-env, github, jira-cli, customer-defect-triage, qa-wdio-author, and a new `environments/tec-l-1183620/README.md`) or dropped as deprecated (Magpie routing, retired qa-browser-test / qa-plan-orchestrator / golden-oracle / Customer Defect Trends, and run-scoped owner decisions). The inbox is now empty.

## v2.3.0 — 2026-12-01

### Added
- strategy-object-inventory 0.3.0: `record-content --definition <file>` records what a report holds. It maps the report definition the app already fetched (`api/v2/reports` or `api/model/reports`) to the row's `grid` and fills a missing object id, keeping every other field. qa-test-run, qa-test-plan and strategy-test call it whenever they open a report.

### Changed
- Naming contract: a new report row must be named `RPT_…` and a new dashboard row `DSH_…`; `record` and `record-content` refuse others (`INVENTORY_OBJECT_INVALID`). Existing and scanned rows keep their names. qa-test-plan names new fixtures the same way (plus `FLT_`/`TPL_`).
- tec-l-1183620 inventory: the owner-built BCFR-6864 fixtures in Shared Reports/BCFR-6864 are recorded.

## v2.2.0 — 2026-12-01

### Changed
- The merge-and-release rule is now in every agent instruction file: AGENTS.md rule 8, CLAUDE.md skill routing and `.github/copilot-instructions.md`. Merge with `qa-skills merge <pr>`, add each PR's entry under `## Unreleased`, and never bump `VERSION`/`MIN_VERSION` by hand. `lib/tests/mergeReleaseRule.test.mjs` fails if any of the three files loses the rule or the Claude Code hook is unregistered.

## v2.1.1 — 2026-12-01

### Fixed
- A release whose push fails no longer leaves its tag behind locally, so `qa-skills release` can be retried.
- `qa-skills release --root <dir>` now targets `<dir>`; it used to be ignored in favour of the install root.

## v2.1.0 — 2026-12-01

### Added
- `qa-skills merge <pr>` merges a PR and then releases: it reads CHANGELOG `## Unreleased` (Breaking → major, Added/Changed/Removed → minor, anything else → patch), bumps `VERSION`, moves the section under `## vX.Y.Z — date`, commits `chore: bump to vX.Y.Z`, tags, and creates the GitHub release. An empty Unreleased merges without a release. `qa-skills release` does the same without merging; both take `--dry-run`. `MIN_VERSION` is never changed by it.
- A Claude Code hook (`.claude/hooks/route-merge-to-release.mjs`) stops `gh pr merge` in this repo and points to `qa-skills merge`. Prefix `QA_SKILLS_ALLOW_RAW_MERGE=1` to merge without releasing.

### Fixed
- The release workflow reads `## vX.Y.Z — date` CHANGELOG headings (`scripts/release-notes.sh`, #1322).
- `qa-skills merge` / `release` no longer fail at the release push: the bump commit (checked to touch only `VERSION` and `CHANGELOG.md`) is pushed past the pre-push hook, which cannot run tests in the temporary worktree.

## v2.0.0 — 2026-12-01

### Breaking
- Skill `run.sh` entry points exit 3 ("Run: qa-skills update") when the install is older than the `MIN_VERSION` on `origin/main`. `MIN_VERSION` is now 2.0.0.
- The `qa-skills-upgrade` skill and the update-check preamble in `SKILL.md` files are gone. Upgrade and knowledge notices come only from the runtime hooks that `setup` / `qa-skills link` install (ADR 0062); re-run `./setup` after updating.
- `bin/qa-skills-update-check` always exits 0 and prints `UPGRADE_AVAILABLE <local-sha> <remote-sha> <n>` (commits behind `origin/main`) instead of `<old-version> <new-version>` with exit 1.

### Added
- Upgrade and knowledge prompts come from runtime hooks (ADR 0062). `bin/qa-skills-update-check` now reports how many commits the install is behind `origin/main` (not a `VERSION` mismatch) and says `UPDATE_CHECK_FAILED` instead of staying silent. `bin/qa-skills-hook` delivers the notice in Claude Code and Codex (session start and prompt submit) and Copilot (session start); `setup` and `qa-skills link` install it. `qa-skills snooze upgrade|knowledge` hides a notice until tomorrow; `QA_SKILLS_HOOKS=off` turns them off.
- `MIN_VERSION`: every skill `run.sh` exits 3 with "Run: qa-skills update" when the install is older than the `MIN_VERSION` on `origin/main` (read by the update check). It is 2.0.0 with this release; raise it by hand, with `VERSION`, only for a change that breaks older installs.
- `strategy-knowledge contribute [--dry-run]` opens a PR with your unshared `knowledge/` changes, reviewed by the owner (`skills/strategy-knowledge/config/knowledge-contribute.json`). It refuses on any secret-scan hit and never touches your checkout. `qa-skills update` offers it before pulling.
- automation-review hand checks no longer repeat every case 3 times. A check stops at the first attempt that reproduces the failure and, while it does not reproduce, tries again in a new browser session up to `handCheck.maxAttempts` (default 1) in `skills/automation-review/profiles/<profile>.json`. A FAIL may have fewer attempts than the limit; a PASS needs all of them. The `handCheck.repeats` key is retired (a profile that still sets it fails validation); runs started before the change keep their recorded limit.
- defect-verify knows which repro envs it supports. `run.sh envs` lists them: k3s labs tec-l-1183620, tec-l-1219758 and tec-l-1430177, and EKS MCI dev envs osk33, o2fz9, pq2sm and u6btx. It shows each one's `QA_ENV_<SLOT>` status, and the unsupported envs with the reason. `run.sh envs <KEY>` reads a ticket's description and comments and says which `--env` to pass to build-inclusion. The pilot adds the blocker category `env-not-configured`. See `skills/defect-verify/references/environments.md`.
- defect-verify pilot mode: `run.sh pilot sample [--count N] [--seed S]` draws a seeded random sample (default 5) from the RTT Ready For Validation queue (filter 30581) into `output/defect-verify/_pilot/<ts>-<runtime>/sample.json`. The agent assesses each defect read-only (ticket, linked PRs, build-inclusion, accounts), and `run.sh pilot check <PILOT_DIR>` validates `assessments.json` (testable, blocker category, reason, evidence) and writes `summary.json`. Pilot mode runs no browser cases and makes no Jira writes.

### Changed
- `ready-defects` is renamed `defect-verify` (`/defect-verify`, `skills/defect-verify/`). Every run writes to one folder in the main checkout, `output/defect-verify/<KEY>/<yyyymmddThhmmZ>-<runtime>/`, never a worktree, `~/Work/qa-runs` or a scratchpad. `run.sh start` / `step` / `end` open, trace and close it, and `end` writes `cost_report.md` with each step's wall time, gate wait, tokens and USD. The strategy-test receipt topic becomes `defect-verify-receipt.md`. A standalone issue confirmation writes to `output/strategy-test/<KEY>/<run>/`. `JIRA_RTT_CLOSE_TRANSITION` becomes `DEFECT_VERIFY_CLOSE_TRANSITION`, and by default a pass uses the transition whose target status is Done. The harness scorecard reads `output/defect-verify/` (stamps that still say `rtt-verify` count) and keeps "RTT verify" as the function label. Jira Bot and QA-Test Bot no longer write `rtt-verify` evidence files.

### Added
- `ready-defects` is now the human-invoked Ready For Validation verify queue: `run.sh list` fetches your defects (assignee or reporter, oldest update first); after build-inclusion and strategy-test checks and your explicit approval, `run.sh apply <KEY> --verdict pass|failed|blocked --confirmed` adds `ai-verify-pass` (and closes the ticket), `ai-verify-failed` or `ai-verify-blocked`. `JIRA_RTT_CLOSE_TRANSITION` names the close transition (default `Done`).
- `bin/strategy-test-account-gate` refuses test accounts that hold "Bypass all object security access checks" (16) or "Bypass schema objects security access checks" (61). It signs each account in once, reads its own `/api/sessions/privileges`, and exits 2 when one holds either privilege. strategy-test and qa-test-run now run it before the first login and stop on any non-zero exit. A bypass account never meets an ACL check, which is how BCFR-6784 slipped through.
- New `build-inclusion` skill proves a merged PR is in the env or app before a fix verification and says what to do when it is not (`VERIFY`, `INSTALL_APP`, `AWAIT_ENV_UPGRADE`, `WAITING_FOR_BUILD`, `UNKNOWN`). It uses commit ancestry from devops image components (I-Server, web-dossier, BIWeb), the web-dossier react-report-editor pin, and the iOS app's `commit_id`, plus a code-token match on served mojojs files. `upgrade` runs only with `--allow-upgrade`. strategy-test issue confirmation runs it before asking for case approval.
- build-inclusion routes binsource (devops `<container>_installation_start` snapshot of the `iserver` image), admin-rest (web-dossier's Nexus pin and when the pin bump landed) and workstation-settings (`unknown`: ships in the Workstation app). A binsource PR that bumps `INCREMENTAL_UPDATE` in a `*.PDS` file reports the metadata update the env needs (`requires`). The skill is linked into `.agents/skills` and is explicit-only in Codex too (#1242).
- The account gate takes `--allow-bypass <PREFIX> --reason "<why>"` for a ticket-named bypass account a test needs on purpose, and treats a declared but empty `<PREFIX>_PASS=` as a blank password.

### Removed
- The `qa-skills-upgrade` skill and the update-check preamble in 16 `SKILL.md` files; the hooks replace them.
- Remove the old `ready-defects` aggregate pipeline (`"Ready State" = Yes` query, per-defect analysis spawns, risk-sorted report, Feishu summary) and its `ready-defects-card` Feishu template.
- Remove the fix-tracker skill and fix-confirmation's containment domain, whose only source was fix-tracker (ADR-0053). build-inclusion replaces both.
- Retire the qa-progress skill, its AI Validation Metrics dashboard, daily reporter and the `dashboard:*` npm scripts (ADR-0052). Restore point: tag `pre-qa-progress-retirement`.
- qa-wdio-fix-jobs no longer records fix sessions: the `run.sh record` route, the Recording and Owner review steps and the `eval/` projection are gone (ADR-0044 decided this; ADR-0052 completes it). The scan, validate and 3/3 rerun gates are unchanged.

### Changed
- The Wilson 95% interval helper moves to `lib/stats/wilson.mjs`, unchanged.
- The qa-wdio-fix-jobs diff scanner owns its risky-change flag list (`scripts/lib/scan/flags.mjs`).
- The ai-qa/v1 PR-body block reader and the risky-change flag list move to `lib/ai-qa/` (`resultsBlock.mjs`, `safetyFlags.mjs`), unchanged, because qa-wdio-fix-jobs and harness-scorecard both use them. harness-scorecard drops its unused copy of the fence finder.

### Fixed
- build-inclusion routes `mstr-modules/react-qualification-panel` and `mstr-kiai/workstation-homescreen-admin`, which used to come back `UNKNOWN` ("no inclusion route"). The qualification panel is an npm package of react-report-editor: `check` follows web-dossier's RRE pin to the RRE tag, reads that tag's exact `@mstr/react-qualification-panel` pin in `production/package.json`, and compares the PR with tag `v<ver>`. workstation-homescreen-admin is pinned as a Nexus build by admin-hub's `artifacts_info.json`, and the web-dossier image records the admin-hub commit as a component, so it uses the admin-rest `pin` timing rule against admin-hub's pin bump.
- build-inclusion routes `mstr-kiai/productstrings` (#1254). A string-only fix used to come back `UNKNOWN` ("no inclusion route"), so defect-verify proposed `blocked` even when the env served the new strings. No deployed build records which string bundle it holds, so `check` now returns the new `CONFIRM_IN_UI` action with the PR's changed files: confirm each string in the served UI, which is the inclusion proof. A productstrings PR merged into `next` no longer gets the cherry-pick branch warning. `CONFIRM_IN_UI` ranks just above `VERIFY`.
- build-inclusion `check --env` survives a release-line rollover: the container walk also starts from devops' newest official build, on the image tags' version line first, and skips a version devops cannot read (HTTP 500) instead of exiting 3 (#1242).
- build-inclusion no longer assumes `m2021`: `--branch` defaults to the branch in the target's image tags (e.g. `m2612`), for both `check` and `upgrade`, and a PR merged into another branch gets a warning (#1242).
- jira-cli `build-adf.sh` works. It resolved the repo root one level too high and called a `markdown-to-adf` sub-command that `lib/jira/adf.mjs` never had, so it always failed. It now runs `scripts/build-adf.mjs`, which writes the ADF doc to the output path or stdout and reads stdin for `-`.
- `markdownToAdf` keeps consecutive list items in one list. It used to emit one single-item list per line, so Jira numbered every ordered step "1.". Ordered lists keep their first number.

## v1.21.0 — 2026-11-04

### Added
- Save effective-dated metric targets for each declared dashboard metric, with revision history, recovery after reload or backend restart, and per-day segments across a selected span.
- Review selected-span Feature candidate quality (true / true + false, awaiting kept separate, Wilson interval) from each candidate's immutable first-recorded time.
- Review shared M12/M13 distinct-issue attribution with created-date membership, knowledge cutoff, owner answers and a visible Jira label write state.
- Record defect candidates through the qa-test-run candidate operation, which keeps each row's first-recorded time and native binding.

### Changed
- The Feature execution card now points to the single Candidate quality panel instead of computing a second figure.
- The target editor prefills the latest applicable value for the selected metric and date, keeps an unsaved draft through refreshes, and shows a conflict with reload or reapply when another tab saved first.

### Fixed
- Reject undeclared target metrics or units, ignore client-supplied fault fields, and report malformed target paths and failed reads accurately.
- A retried target save after a lost response reuses its original mutation and never creates a duplicate revision.

## v1.20.0 — 2026-11-02

### Added
- Carry captured shared Sync evidence from local Feature runs and summaries into durable calendar trends and detail views.

### Changed
- Preserve each run's original start day and test-case/run states, with coverage qualified by its supporting evidence and explicit exclusions.
- Keep native execution evidence read-only while retaining revision, lineage, and restart context.

### Fixed
- Preserve partial status and Retry for retained native Feature evidence with skipped or inconsistent members.

## v1.19.0 — 2026-11-01

### Added
- Review in-scope RCA candidates from each issue’s own proved observations, preserving immutable identities, current keys, and aliases.
- Review available native-stage observations by day and range, with contributing evidence and proof details, and distinguish unknown coverage from a known zero.
- Keep the RCA evidence view read-only and its recorded summaries available after a dashboard restart.

### Changed
- Qualify unavailable stage producers and incomplete or uncertain source evidence; synthetic consumer evidence does not indicate live stage availability.

## v1.18.0 — 2026-11-01

### Added
- Register supplied Script outcome artifacts for captured Sync, durable daily and range review, contributing evidence, and restart recovery.
- Review separate confirmed-PR assistance shares and PR-reported test-case measures, with source coverage, intervals, and retained evidence details.
- Save and clear supported Script corrections with conflict detection and inspectable original and effective history.

### Changed
- Keep unavailable producers, incomplete coverage, source failures, reviewer-policy changes, and uncertain proof visibly qualified without losing retained facts or history.

## v1.17.0 — 2026-10-30

### Added
- Add RTT calendar review for known agent verification outcomes, with qualified daily and range totals, reason breakdowns and contributing evidence records.
- Retain distinct supported verification comments and select the latest verification per immutable issue within the viewed range.

### Changed
- Keep incomplete historical acquisition and uncertain verification clocks visibly qualified without claiming complete coverage or rates.

### Fixed
- Bind normalized evidence to exact original identities and clocks, preventing unsafe numeric IDs or unsupported outcomes from supplying positive verification proof.
- Preserve event-local corrections and clear/replay history across retained source updates.

## v1.16.0 — 2026-10-29

### Added
- Enable captured-range Sync for registered Retained local evidence, with durable attempts, source outcomes, observation clocks and atomic record/receipt commits.
- Add receipt-bound Retry for the original failed, partial or interrupted sources, with stable mutation replay, stale-generation fencing and progress recovery after restart.

### Changed
- Upgrade the application store to schema 4 while preserving existing records, corrections, source provenance and replay history.
- Keep record review on the newest known revision across Sync and delayed correction responses, preserving conflict history, current editor values, independent dates and unsaved drafts.

## v1.15.0 — 2026-10-29

### Removed
- Retire `qa-plan-orchestrator`, `qa-browser-test`, `qa-plan-gap-miner`, `qa-artifact-map` and `android-jobs-analyze` with their tests and the 33 agents only they dispatched. The last commit with them is tagged `pre-qpo-qbt-retirement` (ADR 0051).
- Remove the qpo/qbt size ratchets, the trace ratchet, the dynamic isolation gate (`npm run test:isolation`), the qpo `eval:*`/`check:fixtures`/`canary:*` scripts, `strategy-object-inventory sync-run`, and `strategy-test-run rebind`.
- run-dashboard no longer registers qpo/qbt pipelines or plan-quality trials; eval-harness keeps only `retrieval-self-citation`.

### Changed
- Move the knowledge-corpus benchmark to `skills/strategy-knowledge/benchmarks/knowledge-corpus/` and the plan-contract modules qa-wdio-author uses to `lib/qa-plan-contract/`.
- qa-summary asks for `PLANNER_PLAN_PATH` when no plan is found instead of pointing at qa-plan-orchestrator.

## v1.14.0 — 2026-10-29

### Added
- Add calendar review with independent view and Sync date ranges, day navigation, URL-preserved selections, and retained-evidence details.
- Add a read-only calendar API with qualified daily totals, source coverage, gaps, historical age, and hash-bound evidence links.

### Changed
- Replace period and saved-report browser controls with calendar review while preserving legacy evidence routes and offline artifacts.
- Upgrade the durable application store to schema 3 while preserving records, corrections, source identity, and replay history; reject unsupported future schemas before startup mutation.

### Fixed
- Keep untimed, malformed, excluded, ambiguous, and incomplete evidence visibly qualified instead of treating it as complete or empty; calculate historical age from applicable retained claims.
- Keep invalid or late date-range responses from replacing the current calendar view.

## v1.13.0 — 2026-10-28

### Added
- QA Progress retains admitted verification evidence in a durable application store, with raw/effective values, qualification and correction history.
- The local review workspace supports reasoned owner corrections and clearing overrides, with revision checks and safe retry receipts across reloads and restarts.
- Dashboard intake accepts an explicit application database path independently of the rebuildable evidence index.

### Fixed
- Preserve each record's unsaved draft and retry identity when switching records or receiving delayed responses.
- Select authoritative source observations while retaining ambiguous or untimed evidence without inventing positive outcomes.
- Preserve exact record and mutation identities through storage, HTTP and browser selection, including distinct control-whitespace IDs; reject identities that cannot persist losslessly before state changes.
- Reject correction/clear reasons that cannot persist losslessly, preserve valid Unicode, and initialize drafts correctly for own-key record names.
- Exclude missing or non-authoritative provider identities from positive verification metrics and protect acknowledged records from index rebuilds or aliased database paths.
- Preserve dot-segment record IDs through URL transport and keep record values, summaries and history on one committed snapshot during concurrent writes.
- Keep source-review warnings when ambiguous evidence becomes authoritative, distinguishing a proven raw-value change from newly resolved source selection.
- Close rejected application-store initialization handles deterministically while preserving the original error and previously committed state.

## v1.12.0 — 2026-10-27

### Added
- Accept supplied QA and test plans in arbitrary filenames and layouts, including pasted plans and reader-extracted document attachments through `--plan-text`.
- Normalize whole plans with source references and explicit planning gaps while retaining existing approved-run support.

### Fixed
- Remove mandatory QPO sidecars, clarification closure, and E2E-table admission rules from plan intake; use verified metadata as optional enrichment.
- Recover frozen plan sources after interrupted task persistence, keep rejected contract drafts repairable, and preserve repeated source actions in generated procedures.

## v1.11.0 — 2026-10-27

### Added
- QA Progress adds a persistent read-only evidence review dashboard with daily landing, period navigation, automatic filters, detail/search, unknown aggregates, and a separate untimed backlog.
- Dashboard CLI scripts (`dashboard:review`, `dashboard:rebuild`, `dashboard:intake`) serve and rebuild the immutable-source index locally.
- RCA candidate capture retains source revisions and acquisition clocks for membership and replay.

### Fixed
- Coordinate CLI rebuild with registry publication so overlapping writers retry under a shared lock without losing retained sources.
- Contain invalid request URL errors as bounded 400 `INVALID_REQUEST` responses without terminating the dashboard process.
- Resolve browser artifact-policy test paths from `import.meta.url` so the path-resolution ratchet stays green.

### Removed
- Permanently retire the dedicated customer-defect-trends skill runtime, discovery, roles, and tracked history; Triage runtime and unrelated evidence remain.

## v1.10.0 — 2026-10-26

### Added
- The no-progress view presents every QE-label group on one page, with jump links, complete desktop issue tables and responsive mobile cards, without legacy tabs, paging or a duplicate ungrouped table.
- Group JQL reuses dashboard candidates and BI-builder filters with quarter-alias labels; the all-issues query clearly identifies its broader live-history scope.

### Fixed
- Search, pinned snapshot reloads, scoped navigation and settings preserve unknown QE-label metadata, and overlapping group counts remain distinct from unique issue totals.
- Clipboard actions report bounded copy availability truthfully.

## v1.9.0 — 2026-10-26

### Added
- Customer defect no-progress views group issues by QE quarter labels and provide complete-list and per-group Copy JQL and Open in Jira actions.

### Fixed
- Keep all matching defect details visible by default, retaining confirmed QE, current assignee, processor labels, inactivity and last meaningful progress.
- Include QE-assigned and previously processed customer issues in meaningful-inactivity tracking.
- Align dashboard and Teams counts for actionable AI or human scheduling, with scheduling details before the no-progress link.
- Keep launchd code and data roots separate and reject code packages without a valid Git revision before changing the installed service.

## v1.8.0 — 2026-10-26

### Added
- QA Progress adds `capture-history` for isolated, read-only historical evidence with explicit Asia/Shanghai calendar bounds, immutable source receipts and verified replay.
- Period consumers can select deduplicated source observations by event window and knowledge cutoff while retaining partial or unavailable historical coverage.

### Fixed
- Historical capture rejects conflicting immutable merge facts, detects repeated provider pages and preserves unrelated source progress after a source conflict.
- Retained merge evidence remains compatible across revision formats without changing accepted source bytes or double-counting observations.
- Incomplete provider or run-file acquisition remains retryable while completed sources and earlier evidence are preserved, including retained captures with earlier operational gaps.

## v1.7.0 — 2026-10-25

### Added
- QA Progress adds a `daily` CLI that saves an exact trailing 24-hour report, local Layout A HTML assets and a ZIP package with reproducible inputs and hashes.
- Daily confirmations separate recent items from historical pending backlog while retaining existing batch and answer identities.

### Fixed
- Daily membership preserves exact event-time boundaries and timezone offsets without invalidating existing confirmations.
- Concurrent confirmation batches retain immutable item identities, and feature rows show actual TC outcomes with in-progress runs separately labelled.
- Missing or unavailable outcome sources remain explicit.
- Interrupted daily package writers recover safely without replacing newer completed reports.

### Docs
- The CLI README and Reporter instructions cover daily sources, saved reports, retries, offline viewing and ZIP delivery.

## v1.6.0 — 2026-10-25

### Added
- qa-plans adds a shared, windowed read-only run reader, and qa-progress adds a feature-testing source.
- QA progress collects read-only RTT verification inventories from `ai-verify-pass`, `ai-verify-failed` and `ai-verify-blocked`, including transitional `ai-fix-confirmation` labels and parsed reason comments.

### Fixed
- Malformed verification outcome names are ignored safely; truncated comment pages keep verification inventories partial.
- RTT verification searches include older defects without changing the creation cutoff for AI-label discovery.

## v1.5.1 — 2026-10-23

### Added
- QA progress daily confirmations include D items for AI-label candidates, carry-over and corrections, add-only label-write handoffs, and a read-only confirmation status view.

### Fixed
- Concurrent confirmations refuse stale answer revisions and preserve successful records in confirmation indexes; explicit retries and replays retain matching label-write hashes.

## v1.5.0 — 2026-10-23

### Added
- Lean QA planning and execution skills use human-editable plans, explicit approval gates, live case results, per-finding evidence, and resumable execution.
- Approved run results can feed automation authoring, summaries and knowledge collection; optional XMind export and a local false-alarm benchmark share the same readers.
- Six bot source files and a Grok verification checklist support staged rollout through the existing code-engine controls.

### Fixed
- Concurrent Jira and automation writeback preserve completed cells, and interrupted author-input publication can recover on resume.

### Rollout
- Existing QA skills and defaults remain available. Grok verification, the blind pilot, cutover/hold and retirement remain open human work under #1089 and #1092–#1094.

## v1.4.0 — 2026-10-22

### Added
- QA browser tests save a separate readable file for each issue, blocker, and excluded case, with exact safe URLs, users, object names, numbered actions, observed results, and resume instructions.
- Live progress, final reports, and reproduction manifests share the finding index and durable histories across normal, edited-plan, and resumed runs.

### Fixed
- Interrupted or concurrent finding captures retain acknowledged observations and recover their index on resume; repeated logging failures visibly hold affected work.
- Credential redaction covers authored plan metadata and encoded values while preserving admitted report links and typed execution metadata.
- Edited-plan runs reject existing unsafe linked output paths before reading or writing generated control files, results, and screenshots.

## [1.3.0] - 2026-10-22

### Added
- Customer Defect Triage now supports separate shared, default-on reminders for No progress ≥14 days and Needs human review. Reminders follow an anchored 14-day cadence on Mondays at 09:00 Asia/Shanghai, starting 26 October 2026.
- Reminder details group issues by confirmed QE, with snapshot-aware counts, search, pagination, and human-review fields for browsing the full queue.

### Fixed
- Individual alerts now mention the configured project lead across all six supported projects, including support-owned issues without an AI proposal.
- Paragraph-only acknowledgements retain their intended meaning when calculating meaningful progress.
- Reminder delivery rechecks saved settings and cycle expiry at the send boundary, recording durable outcomes truthfully when a queue is disabled or a cycle expires.

## [1.2.0.13] - 2026-10-21

### Fixed
- q4 evidence store (T13-F2, used by qa-progress): a `.writer-lock` left by a killed writer no longer blocks the store with `STORE_BUSY` until someone deletes it by hand. The lock is now a directory with an `owner.json` (PID, hostname, acquisition time, random token). On a busy lock the writer removes it with a `stale lock removed (<reason>: <owner>)` stderr warning and retries once when its PID is dead on this host (`dead-pid`), or when its owner cannot be checked (another host, missing or unreadable owner) and its time is more than 10 minutes away from now (`expired`; configurable via `staleAfterMs`). Stale-lock breakers take turns under a `.writer-lock.break` mutex that expires after 30 s, and a lock changed meanwhile is never moved. A writer releases only a lock that carries its own token.

### Changed
- A live writer's lock is never broken: `STORE_BUSY` stays fail-fast, now with a `store busy: <lock path> is held (<owner>)` stderr line and a `lockPath` on the error. The atomic temp-file and rename write path (`publishAtomic`) is unchanged.
- Pre-push (N4 option 1): `.githooks/pre-push` and the dormant `.github/workflows/tests.yml` now run a fifth suite, `lib/q4-workflow/tests/evidence/` (only that subdirectory, because the rest of `lib/q4-workflow/tests/` fails in a linked worktree). The pre-push run grows to about 166 files and 2893 tests.
- qa-progress SKILL.md and the fix-confirmation review contract describe the stale-lock break and the single automatic retry.

### Known limitations
- If a breaker is killed while holding the break mutex, two writers could both take the expired mutex at the same instant 30 s later. This is a theoretical race and was not reproduced in QA or review.
- PID reuse after a crash can make a dead holder look alive on the same host, so `STORE_BUSY` stays until that PID goes away.

## [1.2.0.12] - 2026-10-20

### Added
- qa-progress (T13-10, addendum A1 §3–§4, D21–D23, Def-2, amendment R13): two read-only, search-only Jira sources, `ai-labels` (issues carrying any of ai-discovered, ai-filed, ai-assisted, ai-fix-confirmation, ai-escaped) and the miss check `ai-label-candidates` (owner-reported Defects and `xuyin_q4_2026` issues with no AI label). Both always read from the fixed tracking start 2026-10-01 00:00 UTC+8 (`created >= "2026-09-30 12:00"` New York time) whatever `periodStart` the run gives (R13.7), in pages of 100.
- qa-progress: collect keeps one `qa-progress-ai-label-issue` record per issue key (index `ai-label-issues`) with AI labels lowercased in canonical order, `signal` (`label` wins over `miss-scan`), `reporterIsOwner`, `q4Tracked`, `presence` and a `factsDigest`; a revision is appended only when the digest changes. `presence: gone` is set only after a run that read both sources completely.
- qa-progress: `status --views ai-labels` lists one row per record (newest created first) with a summary over listed issues: deduplicated AI-involved total (ai-escaped is shown per row but kept out of that total), a count per label and the unlabelled-candidate count.

### Changed
- qa-progress: Jira search sends `maxResults` only for a definition that sets `pageSize`; other sources send the same request as before. `uniqueByKey` moved to `inventory/unique.mjs` and is shared by the AI-close and AI-label projections.

### Known limitations
- `project` is not part of `factsDigest` (as R13.3 specifies), so an issue moved to another project keeps its old project key until another digest fact changes.
- The view has no confirmation state yet (T13-11 adds D items).

## [1.2.0.11] - 2026-10-20

### Fixed

- Browser test plans and human execution/report views show reviewed action/result prose, with stable checkpoint identities retained in structured metadata.
- Keep review, approval, execution credit and exact status updates bound to frozen checkpoint wording while retaining legacy-plan and history compatibility.
- Keep planner usage sidecars outside canonical progress shards during terminal commits and continuation.
- Preserve reviewed fixture definitions across documented object creation and continuation state updates.

### Added

- Controlled checkpoint-presentation preview, apply and recovery with source/owner fences and preserved execution history.

## [1.2.0.10] - 2026-10-20

### Added

- **AI-close sources in qa-progress `collect` (T13-03, refs #1032, spec #1029, part of #976; ADR-0046).** Two read-only, search-only Jira sources (no changelog reads, no Jira writes): `ai-closes` (`labels = ai-fix-confirmation AND issuetype = Defect AND statusCategory = Done AND resolved >= "<periodStart>"`) and the miss check `ai-close-candidates` (Done defects whose status the owner's account changed after the bound, without the label). The miss check's bound is `periodStart` on its first run, then the start (input `now`) of its last successful run minus 2 days. Each issue key is stored as one `qa-progress-ai-close-candidate` record (index `ai-close-candidates`) with signal, label, status, resolution, `resolvedAt` (UTC+8), `firstSeenAt` and a `candidateRevision` digest; a revision is appended only when that digest changes.
- **America/New_York wall time for JQL dates.** Every bound is written as `YYYY-MM-DD HH:mm` New York time with DST applied (`2026-10-01T00:00+08:00` → `2026-09-30 12:00`, `2026-11-02T00:00+08:00` → `2026-11-01 11:00`); a lower bound inside the repeated 11-01 01:xx hour is written `2026-11-01 00:59`.
- **R items in `confirm-batch`.** AI closes are numbered `R1…` after the P items: carried-over candidates, then unanswered candidates, then labelled closes not shown before, each newest `resolvedAt` first. A candidate reads `… · label: no · AI close?` and is asked until answered; a labelled close reads `… · label: yes · counted`, counts without an answer whatever its resolution, and is shown in one batch only.
- **`confirm` takes `aiClose: true|false` on R items** (any other key on an R item, or `aiClose` on a P item, is `INVALID_REQUEST`), appending `qa-progress-ai-close-confirmation` revisions (index `ai-close-confirmations`; the latest answer wins). `no` overrules a label; only an explicit `yes`/`ok` reverses a saved `no` (R11). Only an unanswered, uncounted candidate whose `candidateRevision` changed after the batch is refused with `STALE_REVISION` (R12). The request-level `okAll: true` makes counted items no-ops and never turns a saved `no` into `yes`. An unknown R item is `UNKNOWN_ITEM` with `issueKey: null`.
- **`status --views ai-closes`:** one row per AI-close record, newest `resolvedAt` first, with its state (`counted-by-label`, `yes`, `no` or `unanswered`) and the last batch item that showed it. The reply grammar in SKILL.md gains `R1 yes`, `R1 no` and the `ok all` rule for R items.

### Removed

- The `rtt-eligible` source (`UNSUPPORTED_SOURCE`); the `rtt` status view now reads `unavailable (replaced by ai-closes)`. Its modules and the `labels` operation are removed later in T13-08.

### Known limitations

- The miss check's 2-day overlap assumes the caller passes the real run start as `now`; a later or rounded `now` shrinks it.
- Carried over, unchanged: a killed write can leave the store's `.writer-lock` (`STORE_BUSY`, follow-up #1043), and the shared `assertSafeContent` misses key prefixes and high-entropy values (follow-up #1042).

## [1.2.0.9] - 2026-10-20

### Added

- **qa-progress `confirm-batch` (T13-02, refs #1031, spec #1029, part of #976).** Writes one numbered `qa-progress-confirm-batch` record (index `confirm-batches`, batchId `<UTC+8 YYYY-MM-DD>-<seq>`) listing every merged in-scope PR whose current facts have no confirmation: carried-over items first (oldest first, marked `(from MM-DD)`), then new ones by PR number descending. A PR whose facts digest changed is re-asked with the earlier answer pre-filled and marked `(earlier answer)`, plus what the new facts now suggest when that differs (`… no block now` when the results block is gone), and the line ends `· facts changed`. It returns the lines to post, with `stale read (HTTP n)` on PRs whose re-read failed and `unread` info lines for PRs never read. A same-day rerun writes a new batch only when the set of (number, facts digest) items changed; with nothing to ask nothing is stored (`Nothing to confirm`). A run stopped between a batch and its index write is repaired by the next run, not renumbered.
- **qa-progress `confirm`.** Appends `qa-progress-pr-confirmation` revisions (index `pr-confirmations`) from the owner's answers (`answers: [{batchId, itemNo, values}]`; `values` may set `kind`, `humanAssisted`, `tcsFixedCount`, `tcsNotFixedCount` and `loc`; `{}` means ok as shown). `reviewer` must equal `QA_PROGRESS_APPROVED_REVIEWER`, else `HUMAN_REVIEWER_REQUIRED`; `sourceRef` (the owner's chat reply) is required, one line of at most 200 characters, and refused when secret-shaped. A malformed request or unknown `batchId` is `INVALID_REQUEST` before any write. Each answer is then judged on its own: saved with basis `accepted-suggestion` or `owner-corrected`, or refused with `UNKNOWN_ITEM`, `STALE_REVISION` (facts changed after the batch), `KIND_REQUIRED` or `COUNTS_REQUIRED`; refused and unanswered items carry over. A confirmation binds to (number, facts digest): a changed digest makes it `stale` until re-confirmed. The latest revision wins with history kept, and the same values for the same facts are a replay no-op. A confirmed `loc` may be `null` when GitHub gave no counts, and the owner can set it.
- **`status` view `pr-tags` shows confirmations** (`none`, `confirmed` or `stale`, with the latest answer and its history), e.g. `· confirmed: ai-fix, assisted no, fixed 2 / not fixed 1, LOC 269 (accepted-suggestion, r2)`.
- **Confirmation reply grammar** in the qa-progress SKILL.md: the contract QA Progress Reporter uses to map the owner's reply (`ok all`, `ok all except P3`, `P3 assisted`, `P3 kind …`, `P3 fixed 4 notfixed 1`, `P3 loc 250`) to one `confirm` input. The CLI never parses replies.

### Changed

- The `QA_PROGRESS_APPROVED_REVIEWER` lookup moved from the CLI into `confirm/reviewer.mjs` and is shared by `review-fix` and `confirm`; `review-fix` behaves as before.

### Known limitations

- **`sourceRef` accepts some token-shaped values** (QA F1): `ghp_…`, `AKIA…`, `sk-…`, `glpat-…`, `AIza…`, `xoxb-…`, `--token X` and long high-entropy strings pass and are stored, because the shared `assertSafeContent` guard has no key-prefix or entropy rules. Password assignments, `token:`, `Bearer …` and credential URLs are refused. Follow-up: #1042.
- **A stale store `.writer-lock`** (pre-existing since T13-01): a process killed while holding the store lock leaves `.writer-lock`, and every later run gets `STORE_BUSY` (exit 3) until it is removed by hand; after that the next run repairs the index. Follow-up: #1043.

## [1.2.0.8] - 2026-10-20

### Added

- **strategy-knowledge `rca` collect source (T13-07, refs #1036, spec #1029, part of #976; ADR-0047).** `collect --source rca --run <KEY>` takes an approved RCA that Jira Bot has posted as a comment: it copies only `output/rca/<KEY>/rca.md` and its `meta.json` (exactly `{issueKey, jiraCommentId, approvalRef, approvedAt}`) into `knowledge/raw/rca/<KEY>/<jiraCommentId>/`, writing the bytes it checked through a staging dir that is renamed into place. One comment id is one immutable revision: the same bytes again are a no-op, different bytes are refused and never overwrite it, and a new comment id is a new revision beside the earlier ones. The advisory names the next step, `compile --source rca --run <KEY>/<commentId>`.
- **Fail-closed checks.** The RCA is refused (exit 1, nothing written) when the run dir is missing, `meta.json` is unparseable, lacks `jiraCommentId` or `approvalRef` or has any other key, `issueKey` is not `<KEY>`, `jiraCommentId` is not a 1–20 digit string without a leading zero, `approvedAt` is not a real ISO instant with a zone, `rca.md` is empty, the run dir, either file or the `raw/rca` destination is a symlink, or either file fails the secret scan (the customer-defect scan plus GitHub and Slack tokens, AWS key ids, JWTs, private key blocks, `user:password@` URLs, password assignments and `--password <value>`). Customer names are not redacted. An unexpected I/O error is raised after the staging dir and an empty key dir are removed.
- **`compile --source rca --run <KEY>/<commentId>`** compiles one collected revision; its prompt input is only `rca.md` (`meta.json` stays as provenance), and the article slug ends `-<KEY>-<commentId>`. A bare `<KEY>` is refused with exit 1. `injectKnowledge` refuses the `rca` source (`rca-needs-explicit-path`) and names the collect and compile commands. Other sources compile exactly as before.

### Known limitations

- The secret scan does not catch some token shapes (for example `--token X`, `"token": "x"`, `sk-`, `glpat-`, `AIza` keys, `aws_secret_access_key=`, Jenkins tokens, `GH_TOKEN:`), and it over-refuses prose such as `Token: expired` or `Password: reset`.

## [1.2.0.7] - 2026-10-20

### Changed

- **`rca-orchestrator` retirement follow-up (T13-09b, refs #1038).** The SKILL.md and `run.sh` wording now says phase 4 exits 1 with `RETIRED` (was "non-zero"), matching the script. No behaviour change.
- **Tighter retirement tests.** The phase 4 and `run.sh` tests pin exit status 1 exactly. A new test pins the phase 3 `SPAWN_MANIFEST:` early exit: exit 0, no `RETIRED`, one `node` call. The Jira guard is now an allowlist: the skill may run only `jira-cli/scripts/jira-run.sh`, and only as `issue view`, and its sources may not import or source a Jira client, send an HTTP `PUT`/`POST`/`PATCH`/`DELETE` or call a Jira REST path. Tests also pin that SKILL.md names no Feishu variable while `config/owner-manager-mapping.json` and `phase5_finalize.sh` are kept.

### Removed

- Dead code from the retired publish phase: the unused `BUILD_ADF_SH` path in `scripts/lib/common.sh` and the `dry_run` field seeded into a new `run.json` by `init_run_json`. The `jira_publish` seed stays, because `phase5_finalize.sh` still reads it.

## [1.2.0.6] - 2026-10-20

### Changed

- **`rca-orchestrator` is retired (T13-09, refs #1038, ADR-0047).** Customer RCAs now come from the RCA bot: Jira Bot runs the candidate query, the owner picks candidates, the RCA bot drafts, the owner approves and Jira Bot posts the RCA as a Jira comment; the description is never modified. The skill is marked DEPRECATED in its SKILL.md and `run.sh` usage, and the directory stays until the owner decides to delete it. Phases 0–3 (resume check, fetch candidates, fetch issues, generate RCAs locally) still run.
- **A run now always ends at phase 4 with `RETIRED` and exit 1.** `phase4_publish_jira.sh` prints `RETIRED: rca-orchestrator phase 4 (publish to Jira) was removed by T13 (ADR-0047).` to stderr and exits 1 before reading any run state, so no path through the skill writes to Jira. A phase-4 run, or a zero-candidate run (which used to go on to phase 5 and could exit 0), now exits 1 with `RETIRED`; a wrapper that treated exit 0 as success will see 1. Phase 5 (summary and Feishu) is no longer reached. A fresh run that stops after phase 3 to emit `SPAWN_MANIFEST:` still exits 0.

### Removed

- The publish phase: `scripts/lib/publish-jira.mjs` (Jira description overwrite plus the manager-tag comment), `set_jira_publish_result`, the `OWNER_MANAGER_MAPPING` path, and the `--dry-run` flag (now refused as an unknown option). The Feishu variables are dropped from the SKILL's required environment; the Jira variables are used only for the phase 2 read.
- Test references to the retired publish phase in `tests/bash/orchestrator-paths.bats` and `test-support/tests/mainGuardSymlink.test.mjs`; `scripts/retirement.test.mjs` pins the new behaviour.

## [1.2.0.5] - 2026-10-20

### Added

- **qa-progress PR-suggestion tracer (T13-01, refs #1030, spec #1029, part of #976).** `collect` on `automation-prs` (query `automation-prs-query/v2`, now with `updated_at`) gives each `mstr-kiai/web-dossier` PR merged on or after 2026-10-01 00:00 (UTC+8) one read-only `GET repos/mstr-kiai/web-dossier/pulls/{n}` while it has no suggestion, its `updated_at` changed, or its last detail read was unavailable. It appends a `qa-progress-pr-suggestion` record (index `pr-suggestions`, read back after each write) only when the facts change: head ref, additions/deletions/changed files, a `bodyDigest` (the body is never stored), the parsed results block and the suggested tags. Open and closed-unmerged PRs get no detail read. Suggestions never count on their own; only owner confirmations will (T13-02).
- **`ai-qa/v1` results-block parser.** Exactly one fenced `ai-qa` JSON block in the PR body is `valid` (kind, Jira, `tcsFixed`, `tcsNotFixed` with reasons, Jenkins, run dir); no block is `absent`; anything else is `invalid` with a reason (a tilde, indented or unterminated fence, a bad info string, invalid JSON, schema or kind, unknown keys, bad TC lists or ids, more than one block). A block quoted inside a fence of four or more backticks is ignored. A secret-shaped value (credential assignments including prefixed, quoted and `--flag` keys, known key prefixes, Jenkins and Bearer tokens, private keys, userinfo URLs, high-entropy mixed runs) refuses the block as `possible secret` without echoing it.
- **Suggested tags.** Kind comes from a valid block, else from the branch (`fix/` → ai-fix, `qa/` → new-automation) and title (`QAC-569;`, `<KEY>: WDIO coverage`) read together: agreement or a single match gives that kind with its basis, disagreement is `unknown`/`conflict`, nothing is `unknown`/`no-match`. Human-assisted starts `false`; TC lists and counts come only from a valid block; LOC is additions + deletions.
- **`status` view `pr-tags`.** Each suggested PR, newest first, with its tags, `confirmation: none` until T13-02, its detail-read state, a stable `factsDigest` (title, branch, LOC, results block; TC lists sorted and de-duplicated, title trimmed and single-spaced) and one text line. A PR whose detail never read is `unread`; while re-reads fail, the latest good revision stays visible as `lastGood` with a `stale read` note. With `automation-prs` inventories it adds `open: n, asked after merge` and the closed-unmerged numbers.
- **ADRs 0044–0049 and the T13 glossary in CONTEXT.md:** AI-fix work is measured from GitHub PRs only (0044, superseding 0039 and 0040), PR tags are suggested then owner-confirmed (0045), RTT counts AI closes by label plus a miss check (0046), customer RCAs come from an RCA bot as Jira comments (0047), roadmap P3 is a separate eval project (0048), and Wilson intervals apply to PR-based rates (0049).

### Changed

- A failed PR detail read keeps the `automation-prs` source `partial` with a `detail-unavailable` gap (PR number and HTTP status), stores only the search facts with `suggested` and `resultsBlock` null, and is retried every run. The receipt carries `details: {inScope, ok, unavailable}`.

### Known limitations

- The secret guard over-refuses some harmless reasons (for example `pass: 3/3`, `token: expired`, `auth: ...`); such a block is `invalid` and its TC counts stay blank for the owner to confirm.

## [1.2.0.4] - 2026-10-20

### Added

- **Verdict metrics read the owner's `human-review` events (T11-05b, refs #1023).** A fix's verdict is the latest review revision on its current candidate; a review of an older candidate no longer counts, so that fix is pending again. The weekly report now gives the success rate (3/3 plus an `accepted` or `edited` verdict, over all started fix tasks) with the accepted-only count beside it, success by root cause over reviewed fixes, the verdict and fix-quality mix (including how many `wrong` answers the product-bug rule forced) and a pending-reviews blocker for current candidates with no review. Turns, user turns, tokens and cost per accepted fix are computed from those accepted fixes.
- **Record completeness counts its four parts:** a rerun batch and a safety scan on the current candidate, a verdict and usage. Until a safety scan is recorded on any task in the snapshot the complete figure stays unavailable; after that it is a count.
- **Incomplete usage marker.** A `usage` event with `incomplete: true` is a valueless cumulative marker (`meterId`, `usageId`, `allocation`, `category`, `cumulative: true`; no amount, status, unit, price or cost fields) for an incomplete re-read of a resumed session. As the latest reading it leaves the category `incomplete`: the `fix-attempts` view shows null with `usage-incomplete`, the report leaves that fix not covered, and the earlier total never counts.
- **`fix-attempts` view fields `user_turns`, `cost_source` and `cost_model`,** and `human.*` filled from the latest review of the attempt's candidate (the stored `fixQuality`, never `answeredFixQuality`).

### Changed

- **Cost is reported-only.** `cost_usd` is the `cost-usd` usage the runtime reported (`cost_source: reported`), never priced from token counts; the token-pricing path and its `token-usage-incomplete`, `mixed-currency` and `price-not-usd` reasons are gone. Cost from more than one model sums the reported amounts and leaves `cost_model` null with `multiple-cost-models`. The `qa-wdio-fix-jobs` grok guidance skips `cost-usd` when `primaryModelId` is missing.
- **Usage readings replace, never add.** Events are ordered by event time first, then the latest reading per `usageId` and the latest cumulative reading per meter and category count, so a re-read of a resumed session is a cumulative replacement.
- **`eval/MAPPING.md` and `fix-attempt.schema.json`** document the new fields and rules. The schema declares `user_turns`, `cost_source` and `cost_model` (all optional) and pairs each null with its `null_reasons` entry, including `invalid-turns` for `user_turns` and `multiple-cost-models` for `cost_model`.

### Fixed

- **Turn counts must be whole numbers.** The recorder refuses a non-integer `turns` or `user-turns` amount. A non-integer stored before this check is never rounded: the view shows null with `invalid-turns` and the report leaves that fix not covered.

### Known limitations

- The incomplete-marker and partial-cost paths are tested on synthetic fixtures only; no live grok session checked carried `usageIsIncomplete` or `costIsPartial`. Whether cache-creation tokens sit inside `inputTokens` is unverified, and the `costUsdTicks` → USD factor (1e10) comes from the spec.

## [1.2.0.3] - 2026-10-20

### Added

- **`qa-progress review-fix` records the owner's 1-minute fix review (T11-03, refs #1003).** It is the only writer of the new `human-review` event kind (`record` refuses it). Each verdict (`accepted|edited|rejected`) is bound to the task's current candidate revision and to the review revision it corrects; a candidate that is no longer the latest, or an expected revision that is not the current one, is refused with `STALE_REVISION` (exit 3). A correction appends the next revision and never edits the earlier one, and an identical resend (same input, including `now`) is a replay no-op.
- **Owner-configured reviewer gate.** The reviewer must equal the actor and exactly match `QA_PROGRESS_APPROVED_REVIEWER` (environment, else the primary checkout's `.env`, else `~/.qa-skills/.env`; through `bin/qa-skills` the checkout's `.env` is sourced first and wins). An unset value, a different reviewer, an owner skill or a task actor (in any case) is refused with `HUMAN_REVIEWER_REQUIRED` (exit 1). A required `sourceRef` points each verdict back to the owner's own words; the gate proves policy, not identity. `.env.example` carries a placeholder; owner step O3a sets the value once.
- **Review timing and fix quality.** `reviewSeconds` (above 0) is required and stored with `reviewSecondsSource: agent-measured`. A `product_bug` root cause stores `fixQuality: wrong` with `fixQualityRule: product-bug-test-change` and keeps the owner's own answer in `answeredFixQuality`.
- **Review card and `review-queue` status view.** `status` `views` accepts `review-queue`: each task's latest candidate is listed as `pending` with its review card (flags, diff summary, 3/3 and siblings, then the questions) until it has a `human-review`, else as reviewed with every revision.
- **`qa-wdio-fix-jobs` step 7 docs.** The fix-jobs SKILL.md documents the review step with a runnable `review-queue` status input, the retry rule (re-send the original input unchanged, including `now`) and the review-checklist mapping.

## [1.2.0.2] - 2026-10-19

### Added

- **Usage categories `cost-usd` and `user-turns` in the qa-progress recorder contract (T11-05 G2, refs #1005).** `cost-usd` is the USD the runtime reported for its model, never priced from tokens: it accepts only `status: reported`, with `unit: USD`, `costSource: reported` and `costModel`. `user-turns` holds the user turn count and is never `turns`, which keeps model calls.
- **grok usage recording guidance in `qa-wdio-fix-jobs` SKILL.md.** `grok usage <session-id>` is read once after the session ends and recorded as cumulative per-session `usage` events (`costUsdTicks` / 1e10 → `cost-usd`, `modelCalls` → `turns`, `turnCount` → `user-turns`, token fields → token categories, `totalTokens` and `apiDurationMs` left out). Ruling R3: `usageIsIncomplete: true` records no usage for that session (the fix counts as not covered); `costIsPartial: true` skips only `cost-usd`; a missing or renamed field records no event for that category, never 0.

### Fixed

- `qa-progress report --as-of` and `status` `asOf` now refuse instants that are not a real calendar date and hour (`2027-02-30`, `T24:00`, `T23:60`, `T23:59:60`) instead of letting `Date.parse` roll them forward.

## [1.2.0.1] - 2026-10-19

### Added

- **Diff scanner on every candidate, recorded as `safety-scan` (T11-02, closes #1002, ADR-0039 §5).** `bash skills/qa-wdio-fix-jobs/scripts/run.sh scan --worktree <web-dossier> --base <ref>` scans the committed candidate (HEAD) against its merge base with `<ref>` and prints a `safetyScan` body (`candidateRevision`, `flags` or an explicit `none`, `scannerVersion` `diff-scan/2`, `patchDigest`). It is read-only (git takes no optional locks) and refuses uncommitted changes, untracked files that are not gitignored, and an empty patch. `qa-wdio-fix-jobs` step 5 runs it before the reruns and records the result as one `safety-scan` event; a new candidate needs a new scan.
- **Seven flags, in reporting order:** `assertion_removed`, `assertion_loosened`, `wait_or_sleep_added`, `retry_added`, `test_skipped`, `timeout_increased`, `product_code_touched`. Any path outside `tests/` flags `product_code_touched`. Flags are review aids, never a verdict.
- **Recorder contract:** new `safety-scan` event kind; `flags` is a non-empty list of distinct known flags or `none` (an empty list is refused as a possibly forgotten scan). The `fix-attempts` view fills `safety_flags` from the latest scan of the attempt's candidate (`none` → `[]`; otherwise `null` with `no-candidate` or `not-scanned`).

### Known limitations

- Accepted false positives: any `/*` added in a spec (JSDoc included) flags `test_skipped`; any changed line mentioning `retr` in a `wdio*.conf.*` (`SKIP_VERSION_RETRIEVAL` included) flags `retry_added`. A new `waitFor*(...)` call may carry an explicit timeout up to 30 s (or up to the largest timeout the file removes) without flagging; a larger one flags `timeout_increased`.
- Known gaps (false negatives): an apostrophe in a `//` comment inside a newly added multi-line wait is read as a string start, so later lines in that hunk are treated as part of the wait and exempted up to 30 s; a wait deleted in one hunk and re-added in another with a larger timeout within those limits does not flag; timeouts set through variables, exponent literals (`3e4`) and `this.timeout(n)` are not detected.

## [1.2.0.0] - 2026-10-19

### Added

- Add preparation-only `sync-plan` for hand-edited browser test plans, preserving authored instructions, check identities and scope exclusions while refreshing snapshots and invalidating stale approval.
- Require the five configured `ai-admin-1` through `ai-admin-5` accounts for new Library runs and explicitly upgraded runs, with fail-closed authentication and fixture checks.

### Changed

- Show configured Library access details literally in local human-readable test-plan Markdown while retaining credential projection in prompts and machine-control artifacts.

### Fixed

- Resolve mutable Library access references without changing declared restricted users or immutable check expectations, and preserve scenario filters during policy-only plan synchronization.
- Preserve active lane sessions when authentication overlaps scenario admission.
- Keep lifecycle work responsive during classic, v3 and batch Library authentication, and revalidate selected-unit capabilities, source authority and authentication receipts before publishing authenticated manifests.

## [1.1.1.2] - 2026-10-19

### Added

- **qa-progress report --period week: frozen weekly Track A report snapshot; verdict-dependent metrics unavailable until T11-05b.** (T11-05, refs #1005)

## [1.1.1.1] - 2026-10-19

### Fixed

- **`qa-progress collect` stores only requested fields as changelog events (T11-04a, found during T11-04 #1004).** Change-history events keep only items for the fields the source requested; an entry touching no requested field yields no event.
- **Unsafe content withholds only that source.** Each source is screened before any write; refused content gives that source no events, an `unsafe-content` gap and a failed receipt (`contentSafety.unsafe` lists record keys, never the content), while the other sources still save.
- **Receipts carry `events {staged, saved, withheld}` and `contentSafety`.**
- Receipt page digests no longer include Jira's rotating `nextPageToken`, so an unchanged rerun is a no-op; exact replays of runs stored before this change may report `source-receipt-conflict` on multi-page Jira sources.

## [1.1.1.0] - 2026-10-19

### Added

- **Track A capture in roadmap shape (T11-01, ADR-0039/0040).** The `qa-progress` recorder accepts a `rerun-batch` event (exactly three runs on one candidate with retries, visible failures and the sibling-test result) and optional roadmap fields: spec file, error type and excerpt, automation commit, product build and Jenkins URL on `task-start`; model and effort on `attempt-start`; files and lines changed and the patch digest on `candidate`; `tool-call-errors` and `wall-time-seconds` usage.
- **`status` view `fix-attempts`.** Derives one `fix-attempt.schema.json` 1.1 record per attempt from the recorder events. Anything not recorded (usage, reruns, safety scan, review) is `null` with a reason in `null_reasons`, never a default. Cost is shown only when input and output tokens are both reported and priced. The mapping is in `skills/qa-wdio-fix-jobs/eval/MAPPING.md`.
- ADRs 0039–0043 and the Track A/Track B glossary in `CONTEXT.md`.

### Changed

- **The Track A verification gate is 3/3 reruns.** The latest candidate qualifies only with a 3/3 clean rerun batch of the obligation's failed test and passing siblings (plus the existing semantic-exception and shared-change premerge rules). 2/3 is flaky and fewer is failed; both stay pending with their own reason (`flaky`, `rerun-failed`). A `wdio-job-failure` start must name `failedTc` or a non-empty `failedTcs`, and a `failedTcs` that is present must be a valid list even when `failedTc` is set. The failed tests are the deduplicated union of both fields, so a batch must rerun all of them; an obligation naming none (missing, misspelled, blank or `null`) stays pending (`obligation-has-no-failed-test`). Existing stores re-derive on the next `status`: a recorded `wdio-job-failure` whose `failedTc` was missing or misspelled moves from V to P with that reason. The two-local-run pairing rule is removed.
- `qa-wdio-fix-jobs` step 5 runs the failing tests three times on the exact candidate and records the batch. `fix-attempt.schema.json` is 1.1, a derived read-only projection with nullable fields; `reruns` no longer defaults to 3.

## [1.1.0.0] - 2026-10-18

### Added

- **`qa-progress` skill (E01–E11, #986 / #987–#997)** for independent Jira inventory collection with honest source status, automation PR delivery reconciliation and issue attribution, repair-start and session contribution recording, verified repair outcome metrics by start cohort, RTT eligible census with FC verdicts and outcome-neutral labels, short RCA after verified workaround readback, draft-after-verified-product-fix with independent artifact review, accepted-lesson carry into plans and stage completion, private weekly/monthly digests from owning evidence, effective goal-version selection without interrupting metrics, and isolated offline replay with recovery markers and an operator runbook.
- Supporting `qa-wdio-fix-jobs` skill docs and recording validation hooks used by the progress workflows.

### Fixed

- Prefer the latest delivery receipt when reconciling private digests (E09).

## [1.0.1.7] - 2026-10-17

### Fixed

- Preserve complex outline evidence IDs through writing, parsing and assignment checks.
- Apply consistent reviewed source-to-execution proof across drafting, validation, frozen replay, change-impact and automation while retaining the exact approved scope.
- Keep unsupported automation clients explicitly skipped with complete source lineage, and attribute planned unit checks only to an unambiguous verified patch file.
- Require verified source authority for recovered projected runs even when their task stamp is absent.

## [1.0.1.6] - 2026-10-17

### Changed

- **Customer defect comments lead with the result.** New drafts use concise environment, reproduction, actual-versus-expected, code-path and next-action sections while keeping evidence validation in sidecars and supporting safe older drafts.

### Fixed

- **Screenshot captions keep Jira comments editable.** Captions follow image figures as ordinary paragraphs instead of creating unsupported editor nodes.
- **Published investigation comments exclude credentials.** Both concise and older drafts reject credential fields without requiring login secrets in the comment.

## [1.0.1.5] - 2026-10-17

### Fixed

- **A lone supportsnow comment enters attention.** Child-project hour rows were treating that account as a person, so tickets such as BCFR-6467 and BCFR-6468 never reached Teams. BI scope notices use the same rule.
- **Two comments within 10 minutes still enter attention.** A reply inside that window is the intake burst. A supportsnow ServiceNow link note stays ignored when a later bot comment arrives.

## [1.0.1.4] - 2026-10-15

### Changed

- **`includeEscalatedAndStories` defaults to false.** The launchd refresh searches Defects only and does not queue extra Teams cards for Stories or escalated defects. Set the flag true to include both.

## [1.0.1.3] - 2026-10-15

### Changed

- **Stories and escalated defects are channel-only.** Their Teams cards do not mention anyone and do not offer assignment. The first line of the card is a large Story or Defect label.

## [1.0.1.2] - 2026-10-15

### Fixed

- **Flag-on search includes Defect and Story.** Executive Escalation may be Yes or No. Stories are no longer limited to escalation Yes. The release scope is unchanged: escalation Yes, Unscheduled, Urgent Research, or an empty release.

## [1.0.1.1] - 2026-10-15

### Fixed

- **Child-project search follows `includeEscalatedAndStories`.** While the flag is on, the hourly Jira search also includes Stories whose Executive Escalation is Yes. The flag still defaults to true, so the launchd refresh picks those Stories up with escalated defects.

## [1.0.1.0] - 2026-10-15

### Added

- **Hourly Teams notices can include escalated defects and Stories.** `includeEscalatedAndStories` defaults to true. The launchd refresh reads that file and queues one attention card for an escalated in-triage defect or an in-scope Story with no human look-in. The ServiceNow link note does not count. Set the flag false to leave those rows out. Others scope notices are unchanged.

## [1.0.0.0] - 2026-10-15

### Added

- **Manually invoked Q4 evidence workflows.** FC intake/checks, exact-revision review, source-bound corrections and explicit save recovery retain failures, unknowns and history.
- **Risk, customer and six-goal reporting workflows.** Risk progress/communication, customer cohorts, weekly alignment and monthly scorecards preserve exact populations, separate clocks and source-bound measures.
- **Readiness and observation gates.** Conditional checkpoints and fifth-admission/two-week cutoffs report gaps without activating a pilot or implying customer outcomes.

### Fixed

- **Report corrections validate their bound customer facts.** Contradictory counts or measures fail before saved evidence changes, and unrelated negation cannot authorize an unsupported attainment or benefit claim.

## [0.22.0.0] - 2026-10-15

### Added

- **BI issue health alerts** with N-hour streaks, hour-3 then 24h dedupe, retry of failed posts, and `health.failedKeys` for brand-new failing issues. Isolatable transport errors get a budget; keyless failures fail the hour.
- **BCIN-152 knowledge**: parity-map, design-map, and domain/testing docs for report-derived elements.
- **`qa-wdio-fix-jobs` skill docs and eval schema** (SKILL.md, form-attempt schema, review checklist).

### Fixed

- **BI intake isolates a bad issue per key** so the rest of the hour is still notified; `hour_refresh_incomplete` names the failing keys. Partial-hour health and stale kept records are preserved.
- **Keyless Jira payloads no longer crash `hydrateKeys` sort**; they are reported by their requested key.
- **BI failure streaks persist across degraded hours** so outages still alert at hour 3.
- **QPO clarification ingest and `resolveRefineSpine`** (plus tests).

## [0.21.0.0] - 2026-10-14

### Added

- **QPO plans are built outline-first.** A new `v5-outline` step writes `plan_outline.md` (layers, subcategories, intents, evidence assignments, shared setups) and an outline gate halts only on a problem; edit the file and `run.sh --resume <KEY>`.
- **X-Func is a canonical top layer** directly after Core Functional Flows, and a valid XF `target_category`. One shared plan-tree check enforces canonical layers, order, and the approved outline at draft, phase 5b, phase 7, and post-publish re-entry.
- **Large Core Functional Flows / X-Func layers are drafted in parallel** by `qa-outline-section-drafter` subagents when a layer has more than 10 subcategories.
- **New exit codes 13, 14, and 15** (15 = `OPERATOR_CHECKS_WRITE_FAILED`: phase 0 fails closed when operator checks cannot be written).

### Changed

- **Platform is now required** unless the feature is `non_user_facing` or `has_ui` is false. Plans created before this change get a one-time grace on `--refine`.
- **Stalls stop the loop.** An identical retry in phase 2.5, clarification, or phase 5b halts with one question; recurring non-blocking 5b checkpoints publish as residual findings. The feature type is asked once at phase 0 and reused.
- **Edits after publishing re-enter through the gates**; the `top_layer_exception` escape hatch is removed.
- **Codex roles carry no model version.** Cost is grouped by model family from the dispatch receipt; terra is rejected.

## [0.20.0.0] - 2026-10-14

### Added

- **Opt-in prerequisite control holds matching work while independent coverage continues.** Current blockers, held checks, recovery and producer freshness are visible during execution in the CLI and dashboard.
- **Opt-in exploration uses bounded charters across dispatch versions.** Behavioral findings and risk accounting remain separate from planned coverage; legacy execution remains the default.

### Fixed

- **Auxiliary retries share the original scope budget and approved readiness oracle.** Unknown time cannot create an unused allowance, and a weakened probe cannot release required work.
- **Malformed policy authority fails closed.** Interrupted policy/admission publication supports explicit recovery against the exact committed policy.
- **Fresh repair requests preserve superseded probe history.** Never-launched reservations retire only after exact absence proof; unresolved actors retain their budget and lease until settlement.

## [0.19.0.3] - 2026-10-12

### Fixed

- **An automatic supportsnow ServiceNow link note does not block a scope alert.** A BI Others row whose only comment is “Linked to Strategy Service case …” is still shown and posted to Teams. Rows already in the projection but missing from the scope-notice queue are alerted once on the next refresh.

## [0.19.0.2] - 2026-10-12

### Fixed

- **BI incremental discovery uses the Jira account timezone.** A stored UTC watermark is no longer sent as a bare local datetime, so new customer issues such as BI-1425 are not skipped. The next refresh reruns the open BI census once for cursors saved before this bound, then returns to incremental search. A missing account timezone still publishes a degraded hour when a previous projection exists.

## [0.19.0.1] - 2026-10-10

### Changed

- **Others notices use the attention-card layout.** The heading is the Scope Verdict, Issue type replaces Category, and the Scope Verdict with its short reason replaces the AI proposal. There is no Assign action.
- **A Defect Others notice mentions only the assignee's mapped CSS lead.** A Story stays untagged. Mention-shaped Jira text is not turned into a Teams mention.

### Fixed

- **A human comment blocks an Others notice, including BI-1346 and a later verdict, type, or summary change.** A Jira Integration comment does not. Delivered notices stay in the channel, reason-only changes stay silent, and a failed notice retries until a human comment drops it.

## [0.19.0.0] - 2026-10-10

### Added

- **BI customer Defects and enhancement Stories join operational triage.** Initial current-open discovery, incremental updates and tracked reconciliation retain actual project and issue type alongside the existing child projects.
- **Others shows customer issues outside managed scope or awaiting ownership evidence.** Dashboard rows and outgoing verdict cards share the stored reason and exclude assignment controls and people mentions.
- **Individual BI enhancement analysis preserves enhancement semantics.** Drafts and publication retain existing approval and reproduction gates.

### Fixed

- **Incomplete BI captures retain the last good snapshot and pending notices.** Required capture validation runs before membership filtering, while explicit empty customer values still remove membership normally.
- **Publication recovery and notification retries preserve durable state.** Ownership evidence stays case-consistent, unchanged or cosmetic refreshes remain silent, and actual BI restrictions apply before QE proposals and assignment.

## [0.18.0.11] - 2026-10-09

### Docs

- **BCIN-9446/9123 plans, handoffs, and strategy-knowledge articles are in the repo.** They were only on a local main checkout.
- **Strategy-test records Library cube replace and an unauthenticated deploy-timestamp probe.**

## [0.18.0.10] - 2026-10-09

### Docs

- **Report derived-element knowledge for BCIN-152.** Domain and testing articles record the Web object, how it is created, and the Library persistence, overlap, and export cases.

## [0.18.0.9] - 2026-09-26

### Added

- **Causal findings record controlled comparisons or observational traces.** Validation binds changed variables, held constants, initial state, and unresolved confounders before a cause can be marked established.
- **QA browser reports carry a shared evidence and retest-scope contract.** Final and reverification reports distinguish admitted failures, passing checks, and sibling scenario scope.

### Fixed

- **Publication rejects established causes without qualifying control proof.** Legacy lower-status records remain readable, while renderers show incomplete proof instead of asserting unsupported facts.
- **Malformed admitted report errors preserve the failed scenario status.** The final report renders a safe fallback entry without dropping the failure.

## [0.18.0.8] - 2026-09-22

### Added

- **WDIO specs are protected by a repository-owned architecture checker and staged hook.** Raw selectors, DOM mechanics, waits, and direct actions stay behind existing page-object owners across worktree, index, and revision validation.

### Changed

- **WDIO authoring and fix-job plans bind page-object discovery to source-verified evidence.** Approved reuse, owner paths, source inventory, generated bindings, and post-commit validation must remain digest-consistent through local, PR, and CI gates.

### Fixed

- **Staged and post-commit WDIO checks fail closed on partial staging, changed operations, stale owner evidence, and unvalidated selected specs.** New-surface owners are probed at the approved source revision without treating their expected absence as an error.

## [0.18.0.7] - 2026-09-20

### Added

- **QA-plan review replay freezes hash-bound evidence and emits verified review projections.** Rebuilt briefs, repaired spines, scenario identities, mappings, and derived sidecars remain isolated from production run state.

### Fixed

- **QA-plan coverage now preserves source obligations through spine resolution and publication.** Strict receipts reject drift, incomplete bindings, parser loss, and stale clarification authority.
- **Executable scenarios require canonical hierarchy and concrete action/outcome pairs.** Generic actions, duplicate titles, hidden scenarios, and consumer mismatches fail before classification, archive, refine, or sidecar writes.
- **Clarification, refine, and replay recovery are atomic and resumable.** Decision-scoped applicability, paired spine updates, crash-safe verification locks, immutable history, and confined evidence reads prevent stale or mixed authority from being published.

## [0.18.0.6] - 2026-09-17

### Fixed

- **OCU Library form login waits for a complete, semantic control set and the fully rendered home page.** Valid sessions that redirect directly to Library are preserved; login no longer relies solely on legacy element IDs or field order.

## [0.18.0.5] - 2026-09-16

### Docs

- **Engineering skills track work in GitHub Issues.** `docs/agents/issue-tracker.md` now uses `gh` (JSON reads, scoped wayfinder sub-issues/blockers, append-only map comments) instead of `.scratch/` markdown. Canonical triage labels exist on the repo.

## [0.18.0.4] - 2026-09-16

### Added

- **jira-cli HTML evidence comments.** Saying "post to jira" now follows a fixed recipe: Atlassian HTML (mentions by accountId, verdict panel, tables, uploaded screenshots), not Markdown or `jira issue comment add`. `build-comment-payload.sh` builds the fragment; `references/rich-comment.md` is the cookbook.

### Changed

- **jira-cli posting path is HTML-first for evidence.** ADF via `build-adf.sh` stays on issue descriptions. Screenshot upload is phase 1 only (embed in the comment; do not also attach).

## [0.18.0.3] - 2026-09-16


### Added

- **Stage 8.6 fail/blocked dossiers list their own test objects** (title, oid, folder, open URL, role) plus Save As / Overwrite targets with recorded, operator, or inferred provenance.
- **Reverification sidecar and report carry live Library URL, user, password, and project id.** Other artifacts keep today's masking; do not paste those two files into Jira/GitHub/Teams.

### Changed

- **Run-level objects table is generated from sidecar `uses[]` and `derived_objects[]`**, not hand-typed from `.staging/`. Consumption units inherit a passing authoring sibling's derived objects.

## [0.18.0.2] - 2026-09-16

### Added

- **QBT harvests planner and reviewer Usage at promotion settle.** Sidecars are written before `promoteProgressShard` strips `## Usage`, so cost reports no longer invent zeros for those stages.
- **Catalogued product-gap controls can be `expected_absent`.** Absence is a pass; presence is `GAP_UNEXPECTEDLY_PRESENT`; paired consumption is skipped with `producer_expected_absent`.
- **Executor Recovery Budget** caps Pause+Resume at one attempt after an admitted `product_assertion` on the same fixture family (prompt contract; callers must pass prior assertions).
- **Scenario results require executor clocks and `instance_state.savedOid`.** `saved_object` consume refuses when both instance digests are present and differ.

### Fixed

- **Parent `cost_report` rows use orchestrator usage labels**, and non-LLM parents are `n/a` instead of estimated zeros.
- **Cost snapshot is rewritten after `final_report`** and after later stages that mutate usage.
- **`profile_collection` always begins** before skip or auto-complete.
- **Admit-stamped object clocks are `orchestrator_admit`**, not `executor_span`.
- **v2 dispatch pool persists `parent_idle_after_spawn`** when eligible work sat idle after spawn.

### Docs

- **Serial-lane spawn protocol:** `mark-dispatched` before spawn, then `--resume` immediately after each child. `parent_idle_after_spawn` means that contract broke.

## [0.18.0.1] - 2026-09-15

### Fixed

- **Customer Defect Triage No progress uses last-comment age.** The tab and matching metric now include not-Done customer issues whose latest comment is at least 14 days old, or that have a confirmed empty comment list and were created at least 14 days ago. Issue `updated` time and stale flags no longer decide this view.
- **Presentation-only no-progress candidates cannot be assigned.** Broad-fetch rows stay in the hour snapshot for the tab, but HTTP assign returns 404 and the Assign control stays unavailable.

### Changed

- **Hourly ingest hydrates a broader not-Done customer candidate universe** once per issue. Operational cursor, ownership, and notifications still use the legacy live membership.

## [0.18.0.0] - 2026-09-12

### Added

- **Release-scoped Customer Defect Trends bundles** keep feature inventory, analytics, PR evidence, source receipts, reconciliation, attribution revision, and availability in one digest-validated publication unit.
- **Cross-release introduction lineage history** preserves legacy bytes while appending immutable, superseding decisions with typed customer sources and rollback coverage.
- **Evidence and learning producers** connect historical attempts, observations, findings, preventive controls, verification, adoption, and outcomes without converting missing evidence into zero.

### Changed

- **Release switching is coherent and race-safe.** Manager and metrics projections stay pinned to one release bundle, stale responses cannot overwrite newer selections, and failed loads retain the prior view with visible status.
- **Outcome metrics use v2 evidence semantics.** Unresolved outcomes, unknown change roles, absent inventory metadata, and legacy v1 snapshots are withheld at read time without rewriting source evidence.

### Fixed

- **Acquisition and publication fail closed.** Malformed Jira/GitHub responses, incomplete pagination, missing query receipts, partial candidates, and refresh failures cannot replace the last complete release bundle.
- **Introduction acceptance is rollback-safe.** Same-release and cross-release acceptance republish affected bundles under one refresh lock and restore lineage/projection state when publication fails.

## [0.17.3.30] - 2026-09-11

### Added

- **`--reuse-plan-from <runDir>` copies frozen Stage 3/4 plan artifacts** when a complete fingerprint matches (`plan_sha256`, requested `scope_expression`, objects-seed digest, operator-amendment digest, env/build, contract versions). Invalidated runs are ineligible. Default remains generate.
- **Live `artifact_ready` now stamps producer identity** (account username, instance requirement, optional instance digest) and projects it onto selected consumption units so consume-compat and retained-live lane affinity run on real dispatches.
- **Scheduler wait-reason sidecar** records why a tick launched nothing (`parent_idle_after_spawn`, unmet artifact, affinity wait, inflight). Does not change lane fill or drop `requires_artifact`.
- **Cost snapshot includes `test-data/*.usage.json` as `standalone::<name>`** so admitted tables match the usage aggregator.

### Fixed

- **Plan-reuse dest fingerprint uses requested `scope_expression`**, not dest Stage-6 `execution_scope.selected_ids` (empty at Stage 3, so reuse always mismatched).
- **Resume does not recopy a completed `test_plan`** (that livelocked Stage 4 reviews and `objects_slice_sha256`).
- **QBT ratchet and qa-artifact-map pipeline-table** stay closed after the Stage-3 reuse sentence and `instance_requirement` stamp.

## [0.17.3.29] - 2026-09-11

### Fixed

- **QBT cost reports no longer zero out admitted unit durations or treat character estimates as billed exact totals.** Coverage denominators use selected execution units; skipped object-creation is N/A. A deterministic `cost_report` snapshot is published before the summarizer; the suggester reads that snapshot with Observation/Inference/Unknown labels.
- **Knowledge-save no longer reports latest-sync promotions as the run total.** Cumulative distinct `promoted_at` ids, latest-sync, and finalize remaining are labeled separately.
- **Malformed finding JSON reports parser position and a schema-valid example including `captured_at`.** Capture recipes serialize with `JSON.stringify`. C3 triage groups fingerprints without blanket 404/MIME suppression.
- **Keep Only/Exclude proven-absence is context-bound** and will not skip a different object when `v3` context is missing. Filter Data is not treated as Keep Only.

### Added

- Producer/consumer instance requirements (`fresh_instance` / `saved_object` / `retained_live_instance`) and account affinity for retained-live consumption when producer identity is present.
- Canonical recipe indexes in Library consumption-view for Keep Only absence, Filter Data, and Edit caret.

## [0.17.3.28] - 2026-09-11

### Changed

- **tec-l-1183620 object inventory is smaller and queryable by capability.** 61 noisy/duplicate reports are gone. BCIN-8337 fixtures use `RPT_*` names and 32-char GUIDs where the shard had them. The 26 BCIN-9446 run objects are recorded under `Shared Reports/BCIN-9446` with operator GUIDs. User-folder scan roots are dropped so a later scan does not restore the junk.

### Removed

- Personal-folder and duplicate report rows (`blankReport`, `mdxReport`, cube datasets, prose-named BCIN-8337 grids, and the rest of the approved prune list).

## [0.17.3.27] - 2026-09-11

### Docs

- **Jenkinsfile vs job config.** Agents classify **job-owned** vs **pipeline-owned** names before editing Declarative `parameters {}`. Email, Owner, Team, ConfigFile, and ExtraArgs stay on the job. Moving a name requires Script Console `getAllItems` by `scriptPath` and tracker surgery on every consumer; `jenkins.mjs jobs` is not a consumer list.

## [0.17.3.26] - 2026-09-08

### Fixed

- **Simplified QPO `Iterates:` is loop-only.** One-value stamps, including `save-over; save-over` duplicates, are live blocking gaps. Single-value proof stays a verbatim substring of title, action, or expected. XMind omits `Iterates:` topics and keeps `Applies to:`. Spine values that leak implementation tokens fail closed on simplified (`livePlanContract`) and comprehensive (`validateSpineCoverage`). Phase 7 strips leftover v5 title, Field table, template SHA comment, and `## Coverage Draft` before the deterministic header. Common Setup boilerplate is named prose.
- **Clarification `affected_property` claims with distinct closing names no longer merge.** `groupKeyFor` splits by a singleton `closing_value.name` so two cores that share a question identity but close different properties stay separate packets.

## [0.17.3.25] - 2026-09-08

### Fixed

- **Sync all releases no longer 404s on `content/undefined`.** Live Confluence children expose `id`; folder selection now maps `page_id ?? id` so all-releases sync uses real page IDs.
- **Dashboard inventory loads after all-releases sync.** Partition proposals whose `body_path` traverses to the confluence-sync mirror are inlined for preview instead of failing confinement and 400ing `/api/artifacts`.

## [0.17.3.24] - 2026-09-08

### Fixed

- **Customer Defect Trends chart readability.** Volume detail labels no longer overlap their bars; the Volume trend tops out at 75 tickets and Fix lead time tops out at 150 days.

## [0.17.3.23] - 2026-09-08

### Fixed

- **API-route is evidence origin, not a client skip.** Simplified v5 and phase-6 fail closed (`api-evidenced client kind uncovered`) when a spine value has `routes` including `api` and `authoring_surfaces` including Library, Workstation, Webstation, or BIWeb, but no in-scope client journey. Unit-coverage suggestion rows are additional, never a substitute. Hide-gates, operator Out of Scope, and unused API `type: replace` stay skippable. v5 analyze/draft/refactor prompts receive `coverage_spine.json` as a path to read.

## [0.17.3.22] - 2026-09-08

### Fixed

- **Covering join is a Phase 5b gate; untyped `other_payload` is not an oracle.** `renderExpected` drops string / `{ statement }` extras. Live v5-draft is prepended with a covering occupancy table of exact `claim_key` / action / expected bytes. 5b post-validate runs `joinCoverings` on the current draft; accept cannot print `PHASE_5B_COMPLETE` when occupancy fails. Product P0/P1 leaves stay human prose.

## [0.17.3.21] - 2026-09-07

### Fixed

- **Executable cores must close before v5-draft.** After clarification ingest, unresolved in-scope claims re-open a non-empty workbook instead of proceeding. Unique source-closed cores merge onto the same claim key. An open `affected_property` gap keeps the parent slug so persist does not mint a sibling `trc_*`. Phase 7 still refuses empty unresolved packets with a halt, not a silent proceed.
- **Phase 5b self_loop no longer enters Phase 7.** `return phase5b` does not print `PHASE_5B_COMPLETE`; it throws `Phase5bReviewReturn` and re-dispatches the next 5b round so `SPAWN_MANIFEST` exits `run.sh` before finalization. Accept still completes. A 5b accept skips a no-op `qa-refactor` unless a pending refactor-only repair is pinned. (`0.17.3.20` on `main` is the CDA password ship; this self_loop landed with #839.)

## [0.17.3.20] - 2026-09-07

### Added

- **CDA reproduced-env password in Jira.** Reproduce-and-diagnose comments must include User and Password for each host that was actually logged into. Publish fails closed if Environment is missing a real password. Artifact-only stays credential-free.

### Fixed

- Unfilled Environment template prompts (`<password from the ticket…>`) are treated as placeholders, not posted passwords.

## [0.17.3.19] - 2026-09-07

### Fixed

- **Clarification Other feedback.** Operators can pick Other and type an opinion in Questions column O when the supplied labels do not suffice. Status and ingest accept non-empty trimmed prose; empty Other stays invalid. Expected projection renders Other statements instead of throwing on extras.

## [0.17.3.18] - 2026-09-07

### Fixed

- **Clarification workbook Choice dropdowns.** ExcelJS `definedNames.add` was called as `(name, locStr)`; the API is `(locStr, name)`, so `list_<question_id>` ranges never serialized and Questions Choice lists were empty. Named ranges now round-trip, and `_ChoiceLists` stays visible so Excel for Mac can resolve `INDIRECT("list_"&$K2)`.

## [0.17.3.17] - 2026-09-06

### Added

- **Customer Defect Trends calendar types.** Volume and Fix lead time tabs with All / Escalated / Regression chips; Volume plots Generated (`reportBuild` calendar) and Fixed (Defect Release assignment) with data-driven dual axes. Lead shows median and p75 per type.

### Changed

- **RCA mix labels.** `missed-test` displays as Missed existing test; `no-test` displays as No coverage. Stored tokens unchanged.

### Fixed

- **Overlay bucket identity.** RCA, Delivery surface, and Capability clicks apply matching drafts until stamp, so labeled bars no longer open an empty list.
- **Draft resume.** `--resume` exits 1 when a listed overlay batch file is missing.
- **Issue-detail gist.** Draft or stamped gists that still match the sanitizer are omitted from `/api/issue/:key`.

## [0.17.3.16] - 2026-09-05

### Added

- **qa-wdio-fix-jobs skill.** Human-only loop to extract failed Library WDIO Jenkins jobs, plan named-probe oracles (not frozen inventory), then require two local `HEADLESS=1 --tcList` runs and two Jenkins `SUCCESS` waves with `Branch` + `tcList` + stored `ExtraArgs`. Invoke from a web-dossier session: `/qa-wdio-fix-jobs`. Jenkins HTTP stays on this checkout (`jenkins.mjs`). Root README lists the slash command and the two-CWD rule (qa-skills for Jenkins, web-dossier for spec edits).

## [0.17.3.15] - 2026-09-04

### Added

- **SE-facing smoking gun for customer defect analysis.** Reproduce-and-diagnose publish requires `analysis/smoking-gun.json`. **Code-path findings** must match that record (file, live input/output, next unit check) so an SE can start without opening `code-notes.md`.
- **Mechanism-first introducing-PR hunt.** Suspected or proven regression requires `analysis/candidate-hunt.json`. A ticket-key miss is not the end of the hunt: if the smoking gun is located, run `git log -S` / blame. Blame never auto-labels `introducing`.
- **Library and iServer versions in Deployment lineage.** Fetch `GET /MicroStrategyLibrary/api/status` (`webVersion` + `iServerVersion`) first; Account menu footer is the 26.08 fallback. Both versions are required for a located lineage.

### Changed

- **Inspect source search** is driven by the failing action, metric format, and live raw value, not a hardcoded Filter Panel grep.

## [0.17.3.14] - 2026-09-04

### Added

- **Same-ticket complaint lock for defect analysis.** v2 intake detects a ticket-internal narrative split (authoring vs consumption, grid vs field-group, or multiple object ids), snapshots named `documentID=` / Library object ids under `ticket/related-objects/`, and fail-closes publish until `complaint-lock.json` names one primary and labels every competing narrative secondary.
- **Surface and object-kind are load-bearing.** Complaint-contract v2 records `surface` (`authoring` | `consumption`) and `objectKind` (`grid` | `field-group` | `visualization` | `other` | `unknown`). A consumption field-group Submit against an authoring-grid editor contract is nearby-split and cannot start RCA. Eval 12 covers BCDA-11479.

### Changed

- **Confirm and Investigation result quote the locked primary.** The confirm prompt must quote `lock.primary`; Investigation result must restate its surface, objectKind, and symptom. Secondary observations go under Discriminating control or optional Related observation.

### Security

- **Fail-closed same-ticket identity.** Flattened `Steps to Reproduce:` headings (same-line text) split; a v2 contract whose surface or objectKind disagrees with `lock.primary` cannot publish; v2 reproduce-mode equivalence must be schemaVersion 2 so surface and objectKind are load-bearing.

## [0.17.3.13] - 2026-09-04

### Added

- **Customer-complaint identity gates for defect analysis.** v2 intake records a complaint contract and four evidence layers, snapshots named related issue keys (including issuelinks), and fail-closes when a TSE reconstruction shares a documentID, Library object id, or numbered steps with a related ticket but claims original provenance.
- **Reproduction equivalence and RCA start.** Confirmed in-house reproduction and diagnosis-only RCA require every load-bearing contract dimension to match. A metric-only “window never opens” control against a Date-trend “window opens empty” contract is nearby-split, not the customer case.

### Changed

- **Regression proof targets the customer contract.** `proven-regression` requires `equivalenceMatrix.comparedTo` `customer-complaint-contract`. Investigation result must use exactly one of proven / suspected / not a proven regression matching `changeStatus`. Naming an introducing PR in that section requires a validated introducing candidate.

### Security

- **Fail-closed identity publication.** Schema-v2 publish validates complaint-contract, evidence-layers, related snapshots, and reproduction-equivalence before Jira operations.

## [0.17.3.12] - 2026-09-04

### Changed

- **Customer defect analysis Jira comments follow the BCIN investigation template.** One `Investigation result` heading plus ordered H3s; the result must say proven, suspected, or not a proven regression; ledger axes project in Regression assessment instead of a generated Classification dump.

## [0.17.3.11] - 2026-09-04

### Fixed

- **Remaining `npm test` oracles after #818.** Artifact-map phase 7 description matches SKILL.md’s always-emitted `qa_clarification_closure.json`; Stage 5 knowledge_save tests spawn the checkout `runStage` so the fixture copy is not missing `qa-plan-orchestrator`; inventory rebuild pin is 279; CDT production-promotion authority copies the sealed 140-file tree instead of the dirty live `output/` subject-run dirs.

## [0.17.3.10] - 2026-09-04

### Added

- **Evidence-complete customer defect analysis.** The workflow reviews every Jira attachment, routes configuration and mobile cases to artifact-only analysis, queries reusable objects on `tec-l-1183620`, captures correlated network and console evidence after confirmed reproduction, runs diagnosis-only RCA, recommends an evidence-backed team, and scaffolds Jira comments.

### Security

- **Fail-closed defect evidence.** Schema-v2 publication validates attachment bytes and locators, inventory query provenance, source resolution, failure-layer evidence, and redacted runtime captures before any Jira operation.

## [0.17.3.9] - 2026-09-04

### Fixed

- **Node 22.13 CLI stderr.** `node:sqlite` is loaded lazily through `loadNodeSqlite()`, so Grok worktree lookup and process-mutex acquisition no longer print `ExperimentalWarning: SQLite` onto CLI stderr. Exact-stderr CLI-matrix tests and the isolation gate stay parseable on the documented Node floor.
- **QBT Stage 5 unit close.** Completion-path object-creation tests stub session close instead of calling live `playwright-cli`, so they no longer throw `SESSION_NOT_GONE` when no browser was opened.

## [0.17.3.8] - 2026-09-03

### Added

- **Route-aware fix containment.** `fix-tracker` now follows direct server and web-dossier changes, report-editor package propagation, and MojoJS manifest propagation to every retained containing build, WAR, and x86 image across `m2021` and `m2609`.
- **Generic target history.** The board and persisted snapshot expose required targets, retained and previously observed matches, first/latest successful versions, and explicit retention gaps.

### Fixed

- **Container image correlation.** Image containment now verifies the configured embedded artifact at each container commit instead of equating the image tag with its embedded WAR or server build version.

## [0.17.3.7] - 2026-09-03

### Added

- **QPO clarification frozen recall campaign (Stage 6).** `npm run eval:clarification-recall` scores labeled-blocker recall/precision behind `CLARIFICATION_RECALL_CORPUS_GATE=1`. Training BCED-5432, BCVE-6124, and enhancement BCED-5250 gate at 100% recall and ≥0.85 precision; sealed BCIN-9016 holdout at 100% of the three named miss shapes and ≥70%/0.70 median of 3 trials; BCFR-4963 is a visible unscored canary. Live `phase_clarification` analysis is load-or-dispatch via `qa-clarification-analyzer`. Production `scripts/lib/` stays generic; sealed classification is evaluator-only.

## [0.17.3.6] - 2026-09-03

### Added

- **QPO clarification downstream consumers (Stage 5).** `qa-browser-test` and `qa-wdio-author` require adjacent `qa_clarification_closure.json` on modern output and fail closed on missing, unreadable, unknown-schema, `status != closed`, or digest mismatch. Init copies the closure; the frozen v3 execution manifest and WDIO contract v3 stamp `clarification_sha256`. `--legacy-plan` / `QA_CLARIFICATION_LEGACY=1` permits absence only. `QA_EXECUTION_CONTRACT_MODE=off` does not skip clarification. Present-invalid never falls back. New WDIO runs mint `wdio-author-contract/v3`; `claim_key` procedure expected must equal the source expected.

## [0.17.3.5] - 2026-09-03

### Added

- **QPO clarification publication closure (Stage 4).** Phase 7 and Refine refuse `qa_plan_final.md`, `qa_automation_requirements.json`, and `qa_execution_contract.json` unless every in-scope claim has a covering whose expected bytes match the renderer. Every successful publication, including zero-question and simplified, writes adjacent `qa_clarification_closure.json` (`qa-clarification-closure/v1`). Automation sidecar is v2 and execution contract (when emitted) is schema 4, both stamping `clarification_sha256`. In-flight unclosed claims re-open the clarification halt rather than publishing.

## [0.17.3.4] - 2026-09-03

### Added

- **QPO clarification authoring and Refine gates (Stage 3).** Both generator orders run `phase_clarification` immediately after Phase 2.5. Refine runs the same semantic gate after spine refresh and before dispositions. Unresolved blockers exit 9 with `HALT_CLARIFICATION_UNRESOLVED` and `NEXT_ACTION` fill-then-`--resume`/`--refine`. Recapture-then-ingest is live; recapture failure restores and does not ingest. `--reask-clarification` re-opens named ids; `--clarification-workbook` accepts a moved copy of the current outstanding round. Accepted applicability overlays the live spine. No executable publication yet.

## [0.17.3.3] - 2026-09-03

### Added

- **QPO clarification workbook and ingest (Stage 2).** One asked item projects inline with no `.xlsx`; two or more write one create-once workbook under `clarification/rounds/<packet_sha256>/`. Ingest matches by `question_id`, stamps the audit envelope, refuses tamper/wrong-round/schema mismatch without overwriting original bytes, and never publishes the three executable artifacts. `npm run eval:clarification` now scores the seven Stage-2 families at 100%.

## [0.17.3.2] - 2026-09-02

### Added

- **QPO clarification contract suite (Stage 1).** `scripts/lib/clarification/` validates `qa-clarification/v1` packets. `npm run eval:clarification` scores the eight Stage-1 families at 100% on synthetic fixtures. No `run.sh` insertion yet.

## [0.17.3.1] - 2026-09-01

### Fixed

- **Codex campaign-skill invocation.** The 11 campaign skills linked through `.agents/skills` now disable implicit invocation through `agents/openai.yaml` while remaining available for explicit use.

## [0.17.3.0] - 2026-08-31

### Added

- **QPO hash-bound automation sidecar.** Every new final plan emits `qa_automation_requirements.json` from reviewed executable scenarios. Library browser scenarios default to `e2e_candidate` and cannot be dropped by GitHub aliases or CIF out-of-scope rows.
- **qa-wdio-author v2 contracts.** New runs mint `wdio-author-contract/v2` with executable procedures, a typed `coverage_map`, and author coverage receipts. Purpose-only and zero-step cases fail promotion.
- **`--plan-feedback`.** At `plan-unconfirmed`, a feedback file archives the prior contract/plan and re-enters analysis in the same run. Mutually exclusive with `--approve-plan`.

### Changed

- **WDIO ingest verifies sidecar `plan_sha256`** against the stamped `qa_plan_final.md` bytes. Digest mismatch is `inputs-unconfirmed` and does not fall back to the E2E table.
- **QPO `parseQaPlan` accepts `Risk refs:` before `Applies to:`** so real Library surface/mode pairs survive promotion.

### Fixed

- **Codex linked worktrees resolve the git-named primary** without `QA_SKILLS_MAIN_ROOT`. After nvm fallback, `NVM_BIN` is prepended so a stale PATH stub cannot win.

## [0.17.2.1] - 2026-08-30

### Fixed

- **QPO cost report on simplified + retry.** Last fail/close window wins for the same `(stage, attempt)`; simplified maps `phase_v5_*` to `*.usage.json`; live v5 skips nested cost stages; alias no longer stamps `phase4b_round`; phase 7 classifier and wiki usage are separate rows.
- **Grok worktree phase 0.** `jszip` is loaded only when an XMind archive is inspected. Confluence preflight probes the seed page (`confluence read <id>`) and a successful phase-1 design artifact rewrites a blocked setup row.
- **Wiki promote fuse.** Different issue keys no longer merge; remaining pairing matches compile-time merge (two shared tags and title Jaccard ≥ 0.4).
- **Empty capability Confluence pages.** Whitespace-only exports are `export-blank` and never reach SUMMARIZE.
- **v5 draft lint.** Executable-steps and leftover `## Usage` fail at draft evaluate; alias and phase 4.5 strip trailing Usage.
- **Feishu notify.** Missing `tenant_access_token` is `AUTH_FAILURE` on `notification_pending`; the plan still finalizes. Live v5 no longer dual-writes Codex `agent_name: default` LLM rows.

## [0.17.2.0] - 2026-08-29

### Added

- **Live QPO Change-impact findings and Automation suggestions.** Simplified generate and live `--refine` derive `## Change-impact findings` and `## Automation suggestions` (unit then e2e) from generator-visible GitHub. Merged unmet CIF is `block`; open unmet is `warn` on the Phase 7 Feishu/Teams card. `qa-wdio-author` consumes `### E2e-coverage suggestions` 1:1 into `selected_cases`; leftover comprehensive plans fail closed.
- **`--extra-key`.** Operator-only add-on Jira keys join live Phase 1 inventory (provenance `operator_extra`) and bypass `--as-of` / `--exclude-defects`. Frozen-bound new extra keys refuse.

### Changed

- **New live `comprehensive` is refuse** unless CLI `--generator comprehensive` and a non-empty `PLAN_QUALITY_ORCHESTRATOR_RECEIPT`. Leftover stamps keep; unstamped prefix `--resume` and finalized `--refine` infer `simplified`.
- **Live `--refine` re-dispatches Jira then GitHub** every invocation, fail-closed (restore on a failed look). Same-title `supersede` replaces the scenario body in place.

## [0.17.1.30] - 2026-08-28

### Added

- **EKS Strategy license refresh.** The `eks-env` skill can load `STRATEGY_LIC` without exposing it, update a content-addressed source Secret and `MstrEnvironment` reference, verify operator propagation through every iServer replica, and restore the prior reference when verification fails.

## [0.17.1.29] - 2026-08-28

### Changed

- **qa-wdio-author plan and PR coverage are granular.** `selected_cases` require `purpose` and named `objects` (no GUIDs). The automation plan table and GitHub PR body list id, purpose, and objects. Reusing an existing PR updates the body.

## [0.17.1.28] - 2026-08-27

### Added

- **Customer Defect Triage Attention Teams.** When a ticket enters Needs AI or human schedule, the hour posts a dashboard-parity Adaptive Card. Mentions CSS-lead (Shuai/Yaoli by CSS person) and ≥80% proposed QE by corp email from the committed mention directory. Loads `TEAMS_WEBHOOK_URL` from the primary `.env`.
- **Live JQL overlay.** Open fetch includes Urgent Research and QA-Consumption (`QAC`). Listed Q3 labels leave the unscheduled overlay; unlabeled stay. Meaningful-progress clock ignores cosmetic Jira `updated`.
- **Quarter End-of-day grids.** Default span is current Asia/Shanghai quarter → now, filterable to one day. QE processing table is above AI proposal, grouped by processor name, processor leftmost.

### Changed

- **Live ranker overlay.** Token-boundary domain matching (so “the reported bug” is not a report domain). Yaoli `filter`/`filters`. BCSA injects nwang only for Menglu CSS.

## [0.17.1.27] - 2026-08-27

### Fixed

- **QBT proven-absence publication is fail-closed.** Run-scoped absence evidence is durable before terminal completion is published, so a registry-write failure cannot expose a terminal scenario without the proof required by resume.
- **Knowledge-save preserves prior force-promotion evidence.** Existing sync reports are read and validated before repository writes; transient read errors and malformed JSON now fail closed instead of being treated as an empty promotion history.

## [0.17.1.26] - 2026-08-27

### Added

- **qa-wdio-author generic-v2.** Contract-driven WDIO author: analyze → plan → bind → author → local → PR → CI. Empty `binding_requirements` skip bind. `--approve-plan` attests the canonical contract digest. Dashboard traces record honest token/USD status.

### Fixed

- **Bind IDs reach authored WDIO.** Non-empty bindings require a declared `tests/wdio/` `.js` module; the helper writes it from run-dir `bind_map.json` or fails closed instead of shipping empty `{ id: "", name: "" }`.
- **Missing contract identity cannot go green.** Blank CI head/ConfigFile/scriptPath and empty local case ids are red even on Jenkins SUCCESS or WDIO exit 0.
- **Declared changes stay under `tests/wdio/`.** `.git/hooks` and other repo-escape paths are rejected.
- **Operator file reads are capped at 8 MiB.** `--qa-plan`, `--request-file`, and `--bind-map` refuse non-regular or oversized files instead of hanging on a FIFO or device.

### Changed

- **Active skill rewrite.** Tracer production (fixed BCED specs, bind roles, script renderers) moved to archive. Active `SKILL.md` and references describe the generic contract only.

## [0.17.1.25] - 2026-08-27

### Added

- **QBT proven-absence registry and no-spawn execution.** The first committed consumption-mode Pause absence records run-scoped evidence; later Pause-only classic and v3 units synthesize generation-fenced failures without executor dispatch, while mixed units drop unavailable work and preserve a failing matrix edge.
- **Capture-failure and force-promotion evidence.** Malformed finding payloads retain append-only rejected/output artifacts without changing scenario status, and the three closed knowledge classes promote against Git HEAD with durable force-promotion receipts.

### Changed

- **Knowledge-save outcomes are visible.** Completed stages project promoted/skipped counts, skip reasons, force-promoted classes, and explicit unavailable summaries; final reports expose capture-failure counts independently from scenario verdicts.
- **Customer Defect Analysis causal conclusions.** Scope and regression history are independent axes; Jira comments use a deterministic evidence projection instead of requiring an introducing-PR narrative.

### Fixed

- **Absence and promotion state survives retries and partial failures.** Authoritative dispatched declarations, synthetic lifecycle intents, terminal-before-registry ordering, digest-aware retry fencing, report-before-stamp publication, and dirty-tree deduplication prevent stale or incomplete evidence from being trusted.
- **Customer Defect Analysis evidence gate.** Publish rejects unsupported domain, regression, root-cause, and introducing-change claims; requires same-run readable proof artifacts and explicit human semantic review; and posts the exact preflight-validated bytes.

## [0.17.1.24] - 2026-08-27

### Added

- **QBT stalled attempts require exact parent-adapter termination evidence.** Every external scenario, object, standalone-file, classic, and v3 attempt carries a stable dispatch identity, cancellable runtime binding, and create-only terminated receipt before cleanup, retry, exhaustion, or replacement can proceed.
- **qa-wdio-author.** Authors Library WDIO from a QPO plan into a skill-managed web-dossier worktree, halt/resume through A1–A10, and gates on Tracer local-green plus this POST’s Jenkins SUCCESS and ParametersAction identity. BCED-5250 proving run closed on `WDIO_ItemInfo_Description` #3.

### Changed

- **Executor prompts are compact and relevance-scoped.** Unrelated units omit GAP-2607, while selector-relevant units retain all three dossiers and one complete output/finding contract.
- **Screenshots stage under the pinned Playwright owner.** Executors write only to their unit-scoped staging directory; orchestrator commit glue copies citation-preserving basenames into canonical scenario or object storage.

### Fixed

- **Outstanding termination fences suppress every new launch without blocking sibling commits.** Receipt validation, session-close verification, ordered stall recovery, and attempt-three exhaustion fail closed across all dispatch paths.
- **Commit and dispatch locks publish and release atomically.** Crash recovery, stale reclaim, replacement-lock safety, and termination-request/commit mutual exclusion prevent concurrent writers and late attempts from contaminating preserved output.
- **Jenkins ExtraArgs Binding.** Proving-run trigger POSTs empty `ExtraArgs` so `Jenkinsfile_web.groovy` Binding has the property; `buildWithParameters` otherwise omits empty defaults.
- **Jenkins `job --job` scriptPath.** Live JSON omits `definition.scriptPath`; fill from the first `<scriptPath>` in `config.xml`.
- **Local WDIO spawn buffer.** `runWdio` uses 64MiB `maxBuffer` so Allure/console logs do not truncate at Node’s 1MB default.

### Docs

- **Proving-run blockers.** `skills/qa-wdio-author/references/proving-run-blockers.md`: ExtraArgs Binding, Jenkinsfile `properties {}` ConfigFile reset, folder More overflow, folder-tree scroll, `QA_SKILLS_MAIN_ROOT`.

## [0.17.1.23] - 2026-08-25

### Added

- **QBT pool lanes reserve and verify distinct accounts.** Serial, parallel, object-creation, and v3 dispatches carry the booked username through inventory, authentication, and session reuse without persisting passwords.
- **Managed retries use generation-scoped result paths.** Every pool-managed attempt writes beneath its own `attempts/<generation>/` container while serial execution retains the base session and account.

### Changed

- **QBT lifecycle consumers enforce exact generation ownership.** Dispatch, resume, reconciliation, reporting, progress, and v3 ingestion admit only the booked unit kind, retry identity, output path, and committed provenance.

### Fixed

- **Late retry writers can no longer corrupt newer results.** Generation-matched terminal events, atomic promotion, terminal provenance, and stale-attempt guards prevent abandoned children from overwriting canonical results, metadata, findings, reports, or check journals.
- **Lane authentication fails closed on stale or duplicated sessions.** Reused sessions are closed and verified before credential login, sparse lanes remain deterministic, and reservation mismatches stop dispatch before work launches.
- **Jenkins web agents filling disk.** Documented the 1 GiB Disk Space Monitor outage on `web_node10.23.34.106` / `web_node10.23.36.175` and added `workspace-gc.sh` (daily cron) so leftover job workspaces can be reclaimed even when Jenkins has marked the node offline.
- **Vitest collecting git worktrees.** Root `vitest.config.js` now excludes `.worktrees/**`, matching the existing `.claude/worktrees/**` ignore.

## [0.17.1.22] - 2026-08-24

### Added

- **QBT Lifetime candidate filtering and final-report writer firewall.** Stage 8 applies the exact twelve-rule C3 allowlist, persists only surviving Product Defects, retains count-only suppression evidence, preserves raw scenario results, and prevents final-report generation from treating raw `defect_candidates[]` as authoritative.

### Fixed

- **Repository baseline verification is clone-stable.** QBT batch tests isolate dotenv credentials; customer-defect trust checks tolerate only the exact macOS ambient temporary-root metadata churn and omit only named Stage 5 operational outputs; frozen-QPO compile stamps use durable knowledge state; presentation statistics verify tracked immutable evidence.
- **QA Summary discovers cross-project feature PRs.** Feature-context collection now resolves Story and Task children across Jira projects, searches their strict issue-key PR matches, excludes closed candidates, and warns when hierarchy discovery fails.

## [0.17.1.21] - 2026-08-22

### Docs

- **strategy-test Library item-info description a11y.** Home vs Browse Folders Add/Edit description keyboard, focus, and ARIA: Home autofocuses the textarea; folder More options ArrowDown is a no-op and Tab is not a one-key path to Edit description; Save/Cancel have names but no visible focus ring.

## [0.17.1.20] - 2026-08-20

### Fixed

- **Leftover playwright-cli browsers after a run.** `closeSharedSession` closes the base `qa-<feature>` session and any open `qa-<feature>-w1..wN` lanes by name. `classifyVerifyGone` parses real `playwright-cli list` rows (`- name:` + `status:`), so an open `cda-BCVE-10019:` is no longer classified gone. If `list` fails or is unparseable, cleanup falls back to named close of every owned session and records `session_list_failed` — never `close-all` / `kill-all`. CDA, playwright-cli, and named-session close by name after the workflow ends, not at CDA's confirm gate.

## [0.17.1.19] - 2026-08-20

### Fixed

- **Stage 8 findings identity ignores store stamps.** After `write-meta`, the consolidated store carries `synced_at`/`promoted_at` that unit copies do not. Reconciliation no longer treats those stamps as payload, so a matching unit copy is `reconciled` instead of `identity_mismatch`.

### Changed

- **strategy-test Library item-info and rename recipes.** After the BCED-5250 description/rename run: Home vs Folder Browsing name/description divergence, 250-char vs 251-char rename, session-expiry as login redirect, method-filtered `page.route` 500s on PUT `/api/objects` and GET `/api/folders`, and CubeReport item-info overflow at default 340px.

## [0.17.1.18] - 2026-08-20

### Changed

- **strategy-test Library consumption recipes.** After the BCIN-9016 Last Updated run: open a report from committed Global Search via the name link and the new tab (go home first; leftover tabs are not index 1), read Last Updated from the leaf `.report-footer__right`, click `[data-feature-id=navbar-reexecute]`, treat Pause as editor-only (`UI_CONTROL_ABSENT` in consumption), probe subset prompts instead of waiting, and never attach `page.on` via `run-code` or export a long `TMPDIR`.

## [0.17.1.17] - 2026-08-19

### Fixed

- **Run dashboard Phase I/O and operator-ask halt.** Wiki-staging and live-snapshot clones of an earlier output show as that phase’s Inputs, not Outputs. Operator questions render `halted` (amber), not failed; answering appends an ask→answer chain on `run.json`, and a later close is clean rather than recovered-from-failure.

## [0.17.1.16] - 2026-08-19

### Changed

- **Customer Defect Analysis is gated.** Reproduce, then inspect (network capture + local clones), then draft `analysis/jira-comment.md` as markdown, then live-post only after explicit `post it` / `approve`. It no longer publishes unless the human forbids it. `init` creates `analysis/network`. Capture recipe redacts secrets, pins the playwright-cli session, and refuses an empty dump.

## [0.17.1.15] - 2026-08-19

### Fixed

- **Required TODOS stages 1–7.** Hour refresh fails loud on a missing projection or pinned Node; Assign replays load after Commenting; CDA publish accepts init’s absolute `--file`, keeps Jira error bodies, and disambiguates colliding attachment basenames; `simplified` enters the v5 arm and leftover `FQPO_GENERATOR_CLI` cannot one-shot-stamp; managed-clone `REPO_ROOT=` loads node first; wiki resume compiles `wiki_generation` and Phase 7 cost closes on `runPhase.mjs` recovery; CDT hydrate is bounded with 429 retry, left-scope prune, and serialized rebuild; dashboard artifact reads stay descriptor-confined, legacy migration verdicts parse only from disposition sections, and typed migration failures are not attempt `1`.
- **KeepAlive wrapper keeps Stage 1 loud-fail.** Merging `main` (#754) into the required-fixes branch preserves `last-projection.path` / kickstart while missing Node still exits 1 without sourcing `nodeRuntime.sh`, and a missing projection still logs to `.log` and stderr.

## [0.17.1.14] - 2026-08-19

### Fixed

- **Customer Defect Triage live dashboard survives reboot.** KeepAlive `serve-live` starts at login from `last-projection.path`; the :00/:30 refresh timer still ingests and kickstarts serve. `/bin/bash` still cannot execute Documents scripts. Install/refresh wait for a *new* `:4319` PID (not the pre-kill listener) and `listen_pids` no longer aborts under `set -e` when the port is empty.

## [0.17.1.13] - 2026-08-18

### Fixed

- **QA plan XMind no longer paints Pre-Requisites and Common Setup as P1 categories.** Unindented and already-indented bullets nest under H2/H3; canonical coverage layers stay first-level; empty table-only H2s with a later sibling are omitted.
- **Scenario 2 locale CLI test bounds its `spawnSync`.** The unbounded-exec gate refused pushes after that file landed without a measured timeout.

## [0.17.1.12] - 2026-08-18

### Fixed

- **Customer Defect Triage Assign & comment works on LAN HTTP.** `crypto.randomUUID` is missing on insecure contexts such as `http://10.197.104.237:4319/`; mint a UUID v4 from `getRandomValues` instead.

## [0.17.1.11] - 2026-08-18

### Added

- **Production generator substitution.** A live `qa-plan-orchestrator` run defaults to Dynamic-template-v5 (`--generator simplified` / unset). `--generator comprehensive` keeps the Current QPO pipeline. Stamp is on `task.json` / `run.json`; resume and refine refuse a disagreeing token and refuse an unstamped in-flight run until `--generator comprehensive` once.
- **Dynamic-template-v5 Replay campaign stack.** Input adapter, additive projector, `bind` / `operator-close`, reduced-generator evaluate, and per-case official report so Frozen-evidence v5 plans can be scored against golden-backtest-v1 without minting a fake `qpo-binding.json`.
- **Replay vs Current QPO comparison board.** Local HTML at `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/comparison/` (serve over HTTP; see that folder’s README).
- **Frozen replay go/no-go write-up.** Scored BCVE Similarity-bar miss; operator proceeds toward a later product-replacement wayfinder map.

### Changed

- **Live default generator is Dynamic-template-v5.** Unset `FQPO_GENERATOR` stamps `simplified`. Current QPO (phases 3 / 4a / 4c / 4b / 5a / 6 and the execution-contract sidecar) runs only when the stamp is `comprehensive`.

### Fixed

- **Replay projector pause.** `evaluation_paused` on a generator-marked attempt restores `generator_completed` so a second `evaluate` can finish after judges write the semantic inbox.
- **v5 alias resume after a truncated copy.** `aliasV5Draft` recopies the intact plan onto `drafts/qa_plan_phase4b_r1.md` via `writeFileAtomic` and unlinks root `qa_plan_final.md` only after dest bytes match.
- **Live v5 wrap no longer bricks `task.json` on a crash mid-write.** `runContext` / `armExecution` use `writeJsonAtomic`; a truncated existing `task.json` fails closed instead of being replaced with `{}`.

## [0.17.1.10] - 2026-08-18

### Added

- **Live hour ingest credits Ning (`nwang`) comments on BCSA as `processedBy`.** `refresh-hour` feeds the approved 13-name live roster into ingest. Sealed Stage 4 stays 12 names / five projects.
- **Live both-hit proposals at ≥ 80% are accepted.** CSS+domain agreement (raw 0.82) shows as `nwang · 82%` / `yaolli · 82%` and counts on the AI proposed card. Sealed `evaluate-proposals` still requires 0.90 / 0.85.

### Changed

- **Every live roster QE is BCSA-assignable.** Document-level live roster projects stay the sealed five. Assign-to still lists 13.
- **Hour `inTriage` follows eligibility or escalation** so accepted both-hits and escalated rows appear on the summary cards.

### Fixed

- **Human-processed below-gate tickets are not Unscheduled · Needs human review.** A CSS/human comment (BCFR-5851 / Xiaoning) makes the row Not active triage and turns Assign off. Bot-only tickets still need review. Accepted both-hits stay AI proposed.

## [0.17.1.9] - 2026-08-18

### Fixed

- **Customer Defect Triage last-update filter uses the Asia/Shanghai calendar day.** A Jira `-0400` evening matches the next CST date, not the ISO `YYYY-MM-DD` prefix. The column is still the browser's local `toLocaleString()`.
- **Live filter row stays one aligned strip.** Eight columns on desktop, four on medium; Category and Processing native selects no longer overflow into each other.

## [0.17.1.8] - 2026-08-18

### Fixed

- **Copied Grok-clone runs no longer fail completeness for files that landed.** `:4317` was matching the disk scan (main-root paths) against clone-absolute `io.path` values left in `trace.jsonl` after `cp` into the primary checkout. `collectRunInputs` and a fresh `run_report.json` now rebase `/runs/<folder-id>/` strings onto the opened run dir in memory; the oracle files stay byte-identical. Unsafe relatives (`..`, prose sentences) are left alone.

## [0.17.1.7] - 2026-08-18

### Added

- **Customer Defect Triage live ingest includes BI-SecAuth CTC (`BCSA`).** Hour refresh fetches the six-project overlay (`BCFR, BCED, BCDA, BCVE, BCIN, BCSA`). Sealed Stage 1 source contract stays the five keys.
- **Menglu/Lulu maps to Ning (`nwang`); Auth/login and sec-auth are Ning's domain.** Shuai (`sxiong`) keeps grids/dashboard only. `nwang` is AI-proposed only on a CSS+domain both-hit.

### Changed

- **Triage project filter matches Jira project key.** Hour rows carry `{ key, name }`; `?project=BCSA` no longer compares against `BI-SecAuth CTC`.
- **Moved-out copy says “source projects”** on the category filter, summary card, and assignment-disabled reason.

### Fixed

- **`refresh-hour.mjs` imports this checkout's skill code.** Relative imports replace hardcoded primary-checkout paths so a worktree refresh actually runs the overlay.

## [0.17.1.6] - 2026-08-18

### Fixed

- **Standalone Grok clones write durable output to the primary checkout.** `resolveMainRepoRoot` and `qa_skills_main_repo_root` no longer treat an independent clone under `/.grok/worktrees/` as the data root. They walk Grok's `worktrees.db` `source_repo` (including symlink-relocated clones) and throw `MAIN_ROOT_MANAGED_CHECKOUT` instead of minting `output/` that `:4317` cannot see. `QA_SKILLS_MAIN_ROOT` still wins. QBT, QPO, and the remaining `output/<skill>/` writers use that resolver.

## [0.17.1.5] - 2026-08-18

### Fixed

- **30-minute CDT refresh restarts `:4319` after ingest.** The wrapper reads `projectionPath` from `refresh-hour` JSON instead of `ls` on `runtime/hours`. launchd cannot readdir `~/Documents`, so the old listing left the dashboard on a stale hour after a successful Jira pull.

## [0.17.1.4] - 2026-08-17

### Fixed

- **Customer Defect Triage freshness and 30-minute timer use Asia/Shanghai.** The masthead prints `YYYY-MM-DD HH:MM:SS CST` instead of UTC ISO. launchd fires at :00 and :30 on the clock via `StartCalendarInterval`, and `install-refresh.sh` copies the wrapper to Application Support so Documents TCC no longer exits 126.

## [0.17.1.3] - 2026-08-17

### Added

- **Local 30-minute Customer Defect Triage refresh.** launchd `com.qa-skills.customer-defect-triage.refresh` runs `deploy/refresh-and-serve.sh` (ingest + restart `:4319` via `serve-live.mjs`). No Teams. Until Jenkins hourly exists on this Mac.

### Fixed

- **Refresh lock and listen.** The wrapper writes `refresh.lockdir/pid`, reclaims a dead lock after SIGKILL or reboot, waits for `:4319` to drop, then exits non-zero unless `serve-live` is listening. Bind errors on `:4319` exit 1 instead of crashing unhandled.

## [0.17.1.2] - 2026-08-17

### Fixed

- **Customer Defect Triage assignment journal survives hourly refresh.** Assign events append to `runtime/journal/assignment.jsonl` instead of RAM-only `projection.journal`. Serve and T15 reload merge that file over a journal-free hour snapshot.

## [0.17.1.1] - 2026-08-17

### Changed

- **Customer Defect Triage assign modal stays open until Jira returns.** Submit shows **Commenting** and disables the note and other fields; Escape is blocked in the capture phase so an in-flight write cannot leave the board hung.
- **Triage display type** uses IBM Plex Sans / Avenir Next / Segoe UI instead of condensed industrial faces.

### Fixed

- **LAN IPv4 Assign is documented and locked by test.** Same-page `http://<host-ipv4>:4319/` is not origin-blocked; mixing loopback and LAN origins stays 403.

## [0.17.1.0] - 2026-08-17

### Added

- **Customer Defect Analysis skill.** Human-only loop for one customer Jira ticket: ticket-env repro, in-house check, classify regression/owner, then attach screenshots and a Jira wiki `!file|thumbnail!` comment.
- **`init` / `publish` CLI.** `bash skills/customer-defect-analysis/scripts/run.sh init <KEY>` lays out `output/customer-defect-analysis/<KEY>/`. `publish` uploads via API v3 then comments via API v2.

### Changed

- **`.agents` skill allowlist** includes `customer-defect-analysis` and the already-linked `customer-defect-triage`.

### Docs

- Root README documents the skill, slash command, CLI matrix row, and the separate output root from customer-defect-triage.

## [0.17.0.0] - 2026-08-17

### Removed

- **Seven unused linked skills.** `agent-idempotency`, `pptx`, `daily-update`, `fix-batch`, `fix-script-failure`, `analyze-job-report`, and `ci-batch-report` are gone from `skills/`, `.claude/skills`, and their owned agents (`daily-update-writer`, `ci-batch-report-analyzer`, `wdio-fix-planner`, `wdio-verify`).

### Changed

- **Campaign skills are human-only.** The 19 remaining non-library linked skills set `disable-model-invocation: true` so Grok/Claude load them only from `/<name>` or `bin/qa-skills run <name>`. Library skills (`jira-cli`, `github`, `confluence`, and the rest of the allowlist) are unchanged.
- **`CLAUDE.md` no longer auto-dispatches campaign pipelines.** The “ALWAYS invoke” rule and QPO/QBT/defects/rca/eks/fix-tracker routes are gone. Existing jira/confluence/github and ship bullets stay.
- **`sliding-semaphore` lives in `lib/`.** qa-browser-test imports the shared helper after `ci-batch-report` was deleted.

### Docs

- README states that non-library linked skills are invoked only by a human.

## [0.16.47.1] - 2026-08-16

### Fixed

- **Stock `run.sh serve` now loads tickets.** It re-reads last-known-good (`manifest.json` → `generations/<id>/projection.json`) or the latest `runtime/hours/run-*/projection.json` on each request, so a launchd process started before the first hour still picks up later snapshots. A missing or path-escaping generation pointer falls through to the hour snapshot instead of pinning an empty table.

### Changed

- **`serve` accepts `--output-dir` and `--projection`.** `--projection` pins one file; otherwise the canonical output root is scanned.

## [0.16.47.0] - 2026-08-16

### Added

- **Customer Defect Triage page.** Five-project Jira ingest, QE lens (Latest Status modal, OR filter, Assign identity), Meeting Note ranker with CSS person→QE sets and `mapped to:` why copy, and human-only Assign that writes Jira `setAssignee` plus one ADF mention comment.
- **Operator usage in the root README.** `run-once` refresh, serve on `:4319`, hourly Jenkins, and Teams/Feishu outbox rules. The skill never auto-assigns.
- **Exact five-project source fidelity.** Complete sanitized search, comment, and changelog evidence for BCFR, BCED, BCDA, BCVE, and BCIN.

### Changed

- **CSS maps are person → QE sets.** Xiaoning maps to bizhu or yaolli; Nshen to pchen or yihu; Irene/wjiang to bxu, yatong or xuyin; Mengyuan to miyan, xuezhang or yaolli. A non-`lizhu` proposal requires a domain hit in that set.

### Fixed

- **Assign no longer 409s on the comment timestamp bump.** The live adapter refreshes `expectedSourceRevision` from Jira `updated` before write and stores the post-comment revision.
- **Audit journal shows live Assign events.** Successful writes append an in-memory journal row (actor, reason, note, command id).

## [0.16.46.3] - 2026-08-15

### Docs

- **Stage 4 per-ticket recall breakdown.** Tracked covered/missed lists for BCVE-6124, BCFR-4963, and BCED-5432 reprint issued reconciliation receipts. Not a re-score.

## [0.16.46.2] - 2026-08-15

### Added

- **Unified golden-backtest-v1 rematerialize.** BCED supplemental research now has its own `source_path` so exact evaluation can key mappings one-to-one. Lock digest `189f6d36…` / tree `a23c9310…`; `qpo_commit` unchanged.

### Changed

- **Campaign dirty check.** Tracked `parity-map/<KEY>.json` porcelain is ignored the same way as `knowledge/`, so Phase 7 persist no longer blocks resume.
- **Campaign `SAFE_ENV`.** `FQPO_FEATURE_TYPE` is forwarded; `FQPO_CONFIRM_COLLAPSE` stays stripped.

### Fixed

- **Phase 5a `return phase5a`.** A green self-loop no longer prints `PHASE_5A_COMPLETE` or walks into 5b without a certificate. The same process now dispatches r2 through `SPAWN_MANIFEST`; if that dispatch returns without a spawn, the run fails closed instead of completing into 5b.
- **Design-vocab placement.** Tokens go on indent-4 subcategory headings, never on `* <P?>` titles.
- **Phase 6 risk transitions.** The task text requires each claimed `transitions[]` string verbatim.
- **Wiki merge with main.** Canonical compile relay is kept beside the generation-state machine; unexpected resume relay faults fail closed.
- **Confined wiki pending resume.** `wiki_generation` pending coords are enough to re-relay compile. Missing compiler output re-emits `SPAWN_MANIFEST`; existing output closes the call and injects.

## [0.16.46.1] - 2026-08-14

### Added

- **Evals and QPO teammate presentation.** Added a self-contained white-theme briefing with 19 narrative slides, four appendices, presenter notes, keyboard navigation, mobile reading mode, print support, and every requested local and external source.
- **Evidence-led QPO comparison.** Added reproducible agreement, Wilson confidence interval, Cohen's kappa, and paired-bootstrap derivations alongside the ablation, dynamic-template, and static-streamlined candidate results.

### Fixed

- **Presentation interaction contracts.** Covered overview and appendix navigation, focused Escape handling, mobile scrolling and notes, no-JavaScript readability, and explicit non-official evidence status with 65 focused tests.

## [0.16.46.0] - 2026-08-14

### Added

- **Resumable Phase 7 wiki generation.** `run.wiki_generation` tracks `not_started | pending | compiled | skipped | failed`. Pending compile pauses through `OrchestratorSpawnSignal` instead of `process.exit`. Finalization (`finalized_at`, `latest`, `overall_status=completed`) waits until wiki is terminal.
- **Run-local wiki snapshot.** Compiled articles are copied to `context/wiki_article_<KEY>.md` and opened in the error dashboard through the existing confined `/api/artifact?view=rendered` viewer.
- **Dashboard wiki card.** Phase 7 shows compiled/pending/skipped/failed state, title, SHA, and a View generated article link. Trace-only phases render as executed instead of `not run`.

### Changed

- **Wiki workspace.** Manifest, prompt, and compiler output live under `<runDir>/.staging/wiki/` so a removed worktree cannot strand a pending compile.
- **Phase 7 declared outputs.** Only `qa_plan_final.md` is required. Companions (wiki snapshot, XMind, contract, objects) are optional so a skip or omitted companion does not fail completeness.
- **Feishu client logging.** The SDK logger emits a short redacted message and never serializes Axios request config, headers, or credentials.

### Fixed

- **BCIN-9016 Phase 6/7 truth.** Dashboard attempts are the union of cost lifecycle and `kind=stage` trace records, labeled `lifecycle_source`.
- **BCIN-9122 wiki recovery.** Legacy pending fields migrate to `wiki_generation` with `recovered_from_legacy_pending=true` and consume the existing compiler output without re-promoting the plan.

## [0.16.45.0] - 2026-08-13

### Added

- **Dispatch envelope helper.** `dispatchOf`, `buildDispatchRequest`, and `withCanonicalDispatch` are the shared read/write path for spawn manifests. New writers emit `dispatch` only.
- **Grok inherit contract.** `docs/reference/grok-subagent-dispatch.md` requires children to use the parent session model (`grok-4.5` / `grok-4.6`) and thinking effort. Receipts may declare `runtime: "grok"`.
- **Envelope hygiene gate.** `lib/tests/dispatchEnvelopeHygiene.test.mjs` fails the build if production scripts under `lib/` or `skills/` reintroduce the retired envelope key.

### Changed

- **Spawn request key.** Canonical envelope is `dispatch`. Readers still accept leftover `openclaw` manifests. Claude and Codex role model pins are unchanged.
- **Operator map.** Root README is a project-level skill and tool map. QPO, qa-browser-test, and strategy-test have short READMEs. ADR 0029 records the envelope and inherit decisions.

## [0.16.44.3] - 2026-08-11

### Added

- **Canonical frozen canary contract.** Added the immutable `golden-backtest-v2` skeleton for exactly one BCVE-6124 canonical trial with mandatory design evidence and public CLI campaign selection.

### Changed

- **Contract-driven frozen evidence.** Capture, publication, materialization, exact evaluation, and QPO launch now derive design behavior from the lane contract while preserving the ten-family portable lock and twelve-family QPO manifest.

### Fixed

- **Fail-closed canonical boundaries.** Required Figma, manifest schema versions, manifest-only Google Maps/reference dispositions, and staging design policy are now validated before immutable publication or execution.

## [0.16.44.2] - 2026-08-11

### Changed

- **Frozen canary reset.** Stopped the split-lane BCVE-6124 run and defined one mandatory evidence package containing design, Figma, cutoff-valid Jira, XF, and wiki inputs for the next one-feature CLI canary.

### Fixed

- **Stage 5 recovery boundaries.** Hardened receipt-bound knowledge materialization, exact orphan-worktree recovery, canonical paused-run identity, spawn-manifest continuation, QPO halt diagnostics, and frozen XF/review-prompt handling with fail-closed regression coverage.

## [0.16.44.1] - 2026-08-11

### Added

- **Reusable frozen-evidence preparation.** Added a case-scoped, authorization-bound preparation command for collecting the full Stage 4 evidence contract from pinned Jira, design, Figma, feature-parity, wiki, cross-functional, and research inputs.

### Changed

- **Durable campaign evidence.** Mutable capture work now stays under the primary checkout's gitignored output tree, while the complete sanitized corpus and portable hash lock are committed for clean-checkout QPO consumption and human review.
- **Authenticated Figma routing.** Evidence capture now prefers the signed-in Codex browser, then signed-in Chrome, before persistent Playwright fallback.

### Fixed

- **Fail-closed Stage 4 publication.** Corpus publication rejects malformed feature decisions, machine-local coordinates, symlink/path escapes, unaccounted bytes, secret-bearing projections, and generator-visible internal defect evidence.

## [0.16.44.0] - 2026-08-11

### Added

- **Frozen-evidence QPO execution.** Added hash-locked evidence manifests,
  fail-closed provider adapters, cutoff-aware GitHub eligibility, isolated
  generator workspaces, durable campaign state, exact evaluation, semantic
  archives, recovery receipts, and the three-case Golden backtest harness.
- **Frozen campaign capture.** Added parent-attested Jira, GitHub, Confluence,
  Figma, knowledge, capability, and research capture contracts with native QPO
  projections and defect/mixed-key quarantine.

### Changed

- **Backtest model policy.** Phase 4a, Phase 4b, and iterative Phase 5
  refactoring use Terra medium while review and final quality refactoring remain
  on Sol high, with mirrored and generated agent profiles kept in sync.

### Docs

- **Durable recovery plan.** Recorded the archive-cleanup evidence loss and the
  approved direction: all mutable campaign output belongs under the main
  worktree's `output/`, while sanitized frozen evidence becomes a portable,
  Git-tracked benchmark corpus verified from an immutable commit.

## [0.16.43.1] - 2026-08-10

### Fixed

- **Fail-closed EKS NFS migration retention.** Preserve and verify canonical plus tier-specific plugins, Library and Mobile configuration deltas, runtime ODBC state, CR settings, and referenced Secrets across PVC recreation without replacing regenerated config files or mutating DNS.
- **Destructive migration race protection.** Reject concurrent local or cross-host runs, transactionally restore plugin roots, atomically apply configuration streams, and revalidate the source snapshot immediately before deletion.

## [0.16.43.0] - 2026-08-10

### Added

- **Direct inline knowledge governance.** Inventory and Review Center now expose the same state-driven Promote, Approve, Request changes, Retract request, and Reject actions beside exact preview content and rationale.

### Changed

- **Focused review surfaces.** Removed the scoped Inventory feedback and Queue Feedback/Open controls while retaining feedback history, durable feedback APIs, Retrieval Lab feedback, and Lineage reference access.
- **Shared action projection.** Both review surfaces resolve actions from one pure status-and-eligibility contract while preserving dedicated promotion and existing review-transition workflows.

### Fixed

- **Resilient inline review context.** Pending, retryable, successful, stale, and concurrent Queue attempts retain their exact content, frozen rationale, authoritative status, and transient row visibility.
- **Partition and responsive correctness.** Partitioned Draft eligibility keeps its resolved source path private and accurate, while tablet Queue proposal previews remain within the accepted scroll bound.

## [0.16.42.1] - 2026-08-10

### Docs

- **Local agent issue tracking.** Configured engineering skills to manage repository work as local Markdown files under `.scratch/`, with synchronized agent guidance and default triage labels.

## [0.16.42.0] - 2026-08-08

### Changed

- **Filename-first knowledge identity.** Inventory and every Review Center view now lead with the source filename while retaining semantic titles, stable IDs, digests, and exact paths for search and audit.
- **Complete Inventory lifecycle controls.** Inventory filters, counts, tones, reasons, summaries, and retrieval use the same exact-digest seven-status projection as Review Center.

### Fixed

- **Responsive Review Center containment.** Production-length identities and confirmation metadata wrap without overlapping status, evidence, actions, or Close controls across desktop, tablet, and mobile layouts.
- **Fail-closed review evidence.** Missing projections rebuild under exclusive journal access, malformed schemas, digests, duplicates, previews, and processing snapshots propagate contextual failures, and source plus review evidence receipts are preserved.
- **Commit-bound layout verification.** Browser, accessibility, geometry, snapshot, and receipt gates now reject clipped paths, unusable mobile controls, stale fixtures, incomplete evidence, and mismatched release artifacts.

## [0.16.41.1] - 2026-08-08

### Fixed

- **Knowledge replay startup idempotency.** Fixed replay startup activity reconciliation to skip duplicate journey entries when `activity_pending` is already false.

## [0.16.41.0] - 2026-08-08

### Fixed

### Added

- **Knowledge Review Center.** Added a dedicated lifecycle queue, immutable Feedback and Decision history, mandatory-comment Promote/Approve/Request changes/Reject/Feedback actions, status-aware filters, and accessible responsive workflows.
- **Governed processing and repair commands.** Added separately invoked, resumable approved-knowledge processing and journal-repair workflows with durable manifests, evidence receipts, quarantine reports, and recovery events.

### Changed

- **Explicit knowledge lifecycle.** Inventory and retrieval now distinguish Draft, Needs review, Needs process, Changes requested, Published, Processed, and Rejected while keeping only Draft and Published knowledge retrieval-eligible.
- **Auditable release evidence.** Review Center verification binds browser, accessibility, unit, diagnostic, screenshot, and snapshot artifacts to an exact commit through a content-addressed receipt.

### Fixed

- **Crash-safe review effects.** Review transitions, draft promotion, feedback replay, processor batches, and repair replacement now preserve stable identities and durable state across retries, partial writes, concurrent requests, and process interruption.
- **Historical compatibility.** Legacy schema-v1 journal and feedback effects remain readable and reconcilable while new schema-v2 events retain immutable submission context and before/after evidence.

## [0.16.40.0] - 2026-08-08

### Added

- **Cutoff-aware plan-quality benchmark.** Added four pinned cases with dedicated defects-analysis evidence, exact pre-defect cutoffs, optional later-Figma provenance, exact checks before two independent semantic judges, and an unscored preliminary report for human review.

### Changed

- **Golden source shape is explicit.** Golden Plans now report linked XMind attachments and terminal nodes, while candidate bundles remain fail-closed until human adjudication and evaluation evidence exist.

### Fixed

- **Cross-feature Golden contamination.** Corpus generation admits only page-linked XMind attachments, excludes historical and code/comment examples, and corrects BCDA-10101 and BCED-5432 to their single intended plan roots.
- **Backtest provenance validation.** Snapshot rollback requires a passing evaluation; Figma and defect fixtures bind exact run, feature, scope, manifest, and file-set identities before reuse or emission.

## [0.16.39.0] - 2026-08-07

### Fixed

- **EKS collaboration recovery guidance.** Documented the canonical `collabServer` CR override, the CRD validation gap for invalid service names, race-safe correction and verification steps, and the distinction between liveness termination and OOM kills.

## [0.16.38.0] - 2026-08-07

### Added

- **Retrieval feedback ledger.** Retrieval now displays durable, filterable
  selected-result feedback snapshots beneath the ranked results, with accessible
  expansion, scoped diagnostics, and an immediate Activity refresh after save.
- **Release-scoped Sync operations.** Operators can discover retained releases,
  synchronize one release or all releases, and inspect complete mixed-version
  history with durable recovery and idempotent effects.

### Changed

- **Truthful inventory and provenance.** Inventory count confidence no longer
  depends on optional diagnostics, while operator paths and Help provenance are
  derived from the active dashboard roots.

### Fixed

- **Promotion read isolation.** Historical promotion profiles remain readable,
  schema-v2 digests are validated correctly, and malformed apply attempts are
  surfaced as per-record diagnostics without hiding valid promotions.
- **Sync terminal durability.** Missing adapter status, permanent lease cleanup,
  and double persistence failures now fail closed without publishing success or
  escaping as an unhandled background rejection.

## [0.16.37.0] - 2026-08-06

### Fixed

- **Knowledge dashboard regression recovery evidence.** Reconciled the historical
  Stage 5 handoff, recorded its merged state and post-merge recheck, and
  preserved fresh Home, Glossary, all-source sync, responsive, and API evidence.

## [0.16.36.0] - 2026-08-06

### Fixed

- **Partition-safe knowledge readers.** Sync output is isolated by source and release, mirror identities cannot collide across releases, dashboard readers aggregate partitioned artifacts and release results, and ambiguous release detail routes fail closed while legacy layouts remain readable when partitions are absent.

## [0.16.35.0] - 2026-08-06

### Fixed

- **All-release Confluence sync discovery.** Default all-source runs now enumerate every release folder beneath every configured root, freeze deterministic child targets, preserve exact single-release sync, and fail closed with typed diagnostics for inaccessible roots or release-key collisions.

## [0.16.34.0] - 2026-08-06

### Fixed

- **Knowledge dashboard regression recovery.** Home now renders required inventory before optional diagnostics settle, the Glossary route survives hash navigation and reload, and final Stage 1 evidence is tracked with retry/degraded-state coverage.

## [0.16.33.0] - 2026-08-06

### Added

- **Guarded promotion apply.** Approved evaluation promotions now require an
  explicit, crash-safe CLI invocation against a named non-protected feature
  worktree, with append-only attempt and Activity audit evidence.
- **Truthful lifecycle reconciliation.** Approval remains pending apply,
  completed feature-worktree writes remain non-authoritative, and Active is
  derived only after the governed digest is observed in the authoritative suite.
- **Dedicated Golden Plans destination.** Golden reference plans are separated
  from retrieval evaluation; comparison results remain intentionally unavailable
  until a real Golden-versus-backtest comparator exists.

### Changed

- **All-status artifact feedback and review preview.** Feedback is digest-bound
  and status-preserving for every artifact status, while `needs-review` shows
  proposed/promoted content for inspection.

### Fixed

- **Accessibility and responsive hardening.** Final keyboard, focus,
  reduced-motion, theme, mobile-overflow, and Golden Plan affordance coverage is
  preserved with verified Stage 5 evidence.

### Notes

- Curated Stage 5 evidence is retained under
  `docs/stage-evidence/knowledge-dashboard-workflow-s5/`; its checksums cover
  the final visual and interaction matrix.

## [0.16.32.0] - 2026-08-06

### Added

- **Phase 5a review-seed paired experiment harness.** `prepare|next|complete|report|verify` CLI with immutable fixtures under gitignored output, AB/BA schedule, cohort attestation, blind opaque grader ids, and exact unrounded time/token comparison gates.
- **Round-aware Phase 5a evaluator and blind grading projection.** Latest round review notes/delta resolve through the production review-round resolver; `QPO_PHASE5A_EVAL_META` is stripped before grading.

### Fixed

- **Phase 5a refactor resume revalidates seed digests.** Resume no longer skips prepare/hydration gates when refactor output already exists; seed archival asserts sentinels moved.
- **Experiment harness attestation and metrics.** Verify refuses unattested cohorts; source roots are config/CLI-only; wall-time no longer double-counts attempt durations.

### Notes

- Production unset `FQPO_PHASE5A_REVIEW_SEED` remains **false** until a live `verify` exit 0; explicit `0` rollback retained.

## [0.16.31.0] - 2026-08-06

### Added

- **Phase 5a review-seed workflow wiring.** Sticky `FQPO_PHASE5A_REVIEW_SEED` / `phase5a_review_seed_enabled`, seed creation after artifact-producing prepasses, hydration gate before refactor, persisted hydrated-notes SHA, and post-refactor byte-equality before existing semantic validators.
- **Phase 5a seed resume safety.** Archive-before-reuse for partial seed/triad states, I/O digest-invalid detection against current inputs, and explicit seed archival (`includePhase5aSeeds`) without placing seed keys on generic `reviewRoundPaths`.

## [0.16.30.0] - 2026-08-06

### Added

- **Phase 5a review-seed contracts.** Deterministic mechanical seed model, Markdown/JSON manifest digests, immutable `seeds/phase5a_review_rN.{md,json}` storage outside `context/`, and strict hydration validation that rejects incomplete or sentinel judgments without granting semantic credit.
- **Seed ownership classification.** Seed paths register as phase 5a orchestrator supporting artifacts and stay outside reviewer-authored context audit inputs.

### Fixed

- **Generic review round paths no longer carry Phase 5a seed keys.** `resolvePhase5aSeedPaths` remains the Stage 2 API so `Object.values(paths)` archival cannot relocate seeds on non-5a failures.

## [0.16.29.0] - 2026-08-06

### Added

- **Run-dashboard L0 feature table uses eight bounded column tracks.** Skills wrap naturally instead of shoving Runs/Population/Status/Notes/Gate off-screen.
- **Artifact rows expose identity vs served provenance.** Decorated ledger fields `identity_path`, `identity_sha256`, `open_path`, `served_path`, and `served_sha256` keep annotation keys on the canonical identity while L3 opens confined relocated bytes.

### Changed

- **Local artifact viewer serves credential-bearing files raw.** Confined in-run bytes (including `coverage_spine.json`) return HTTP 200 with `nosniff` and `no-store`; the `SENSITIVE_ARTIFACT` content scan is removed for the loopback dashboard.

### Fixed

- **Canonical relocated/rejected artifacts open their physical bytes.** Server-edge `open_path` decoration re-confines relocation targets; dangling or outside-run targets render as non-links instead of 404 fallbacks.
- **`/api/run` no longer eagerly hashes every openable artifact.** Same-file opens reuse `identity_sha256`; only distinct relocated paths are hashed for `served_sha256`.
- **Mobile L0 headers stay word-legible.** Header cells keep normal word breaks while `.tbl-wrap` owns horizontal overflow at narrow viewports.

## [0.16.28.0] - 2026-08-06

### Added

- **Golden Plans now has a dedicated reference library.** Every manifest case appears in its own catalog, while skipped sources remain visible as non-selectable context outside retrieval evaluations.
- **Golden detail exposes deterministic source evidence.** Origin metadata, intended backtest use, all six JSON components, and the reference plan are independently inspectable and expanded by default.

### Changed

- **Golden plans are framed as backtest comparison references.** The dashboard explicitly separates them from retrieval evaluation cases and reserves comparison results for a future persisted backtest comparison workflow.

### Fixed

- **Partial Golden component faults remain isolated.** Missing, malformed, oversized, or structurally invalid component files cannot hide readable sibling evidence or borrow unrelated snapshot provenance.
- **Golden modal requests preserve ownership.** Late detail or exact-component responses cannot reopen a closed modal or replace a newer case, and exact component viewers disclose bounded preview completeness with keyboard-safe focus restoration.

## [0.16.27.0] - 2026-08-06

### Added

- **QPO ablation v4 benchmark harness.** Instrumented dynamic workflow experiment with frozen source snapshots, deterministic routing, plan validation, scoring, and run-trace emission for BCIN-8194.
- **QPO dynamic boilerplate v5 benchmark.** Coverage-aware plan template, typed evidence analysis, structural/lens/journey gates, and pilot plus measured cohort comparison against v4 control.
- **QPO static streamlined v6 benchmark.** Pinned S4/S5/S6 profile contracts, mechanical coverage-matrix expansion, blind dual-evaluator scoring, and committed digest-bound fixtures for repeatable cohort runs.
- **Run-dashboard registry entries for QPO benchmarks.** v4, v5, and v6 experiments appear in the skill registry with profile-aware reserved stages and phase-card telemetry.

### Changed

- **Run-trace dashboard surfaces benchmark stage metrics.** Stage rollups, completeness checks, and report rendering now expose experiment-specific phase metadata for QPO harness runs.

### Fixed

- **Workflow routers clarify required-stage gating.** Analyze and draft steps report that continuation is blocked until mandatory stages complete, matching deterministic validation semantics.

## [0.16.26.0] - 2026-08-05

### Added

- **Retrieval cases have a complete replay lifecycle.** Operators can replay the governed definition, save an inactive draft, replay that exact draft, and inspect persisted suite, origin, digest, run ID, and pass/fail evidence.
- **Draft promotion is reviewable without changing governed JSON.** Matching completed replays unlock a digest-bound proposal; terminal approval or rejection is append-only and approval remains explicitly pending guarded apply.

### Changed

- **Evaluations now separate governed and draft intent.** Case identity remains read-only, draft saves never take effect automatically, and governed versus draft replay actions are distinct.
- **Golden cases are excluded from retrieval evaluation views.** The retrieval aggregate uses `retrieval-all`; Golden Plans move to their dedicated destination in the next stage.

### Fixed

- **Replay and promotion persistence survives interruption safely.** Immutable inputs, process-aware operation locks, atomic journals, idempotent request claims, and deterministic recovery prevent duplicate or cross-boundary effects.
- **Evaluation dialogs reject stale asynchronous updates.** Review actions bind to the exact visible promotion, draft, and digest, while closed or replaced modals cannot be reopened or overwritten by late responses.
- **Evaluation artifacts recover from interrupted first publication.** Pointer-first generations and exact managed-debris checks repair safe crash remnants while refusing legacy, conflicting, or operator-owned layouts.
- **Retries preserve mutation identity and release resources.** Unchanged replay, promotion, and decision retries reuse their request IDs; timed-out status reads abort their fetches, and transient replay-lease cleanup is retried before the next operation.

## [0.16.25.0] - 2026-08-05

### Added

- **Retrieval evaluations now use complete canonical definitions.** Phase 0 and Phase 4.5 cases retain every executable field, share canonical digests, and are exposed through retrieval-only list and detail APIs without Golden data.
- **Evaluation drafts are immutable, inactive revisions.** Edit and new-case drafts persist complete schema-v2 definitions with atomic successor claims, durable Activity events, stable error envelopes, and explicit not-enabled semantics.
- **A retrieval-only aggregate preserves CLI compatibility.** Dashboard `retrieval-all` runs Phase 0 and Phase 4.5, while the historical CLI `all` selector continues to include Golden for existing callers.

### Changed

- **Legacy mixed runs are historical evidence only.** Runs containing Golden remain visible and labelled but cannot seed current retrieval summaries or latest case results.
- **New evaluation cases start from neutral suite templates.** Phase-specific fields require operator completion, governed identities and datasets are read-only, and expected-empty definitions correctly allow no positive labels.

### Fixed

- **Draft persistence fails closed on corrupt or escaped state.** Schema graphs, identities, digests, provenance, symlinks, roots, causal successors, and topological latest selection are validated before reads or writes.
- **Draft recovery preserves one revision and one Activity event.** Interrupted saves reconcile stable events before successors can be written, without changing governed evaluation JSON.

## [0.16.24.0] - 2026-08-05

### Added

- **Knowledge artifact feedback is universal and append-only.** Processed, rejected, current, draft, system, unknown, and review-ready artifacts accept digest-bound, idempotent feedback without changing artifact or governance state.
- **Review-ready artifacts show exact publication candidates.** The dashboard and publisher share one confined resolver, so candidate bytes, digests, provenance, body source, and fallback behavior remain aligned.

### Changed

- **Inventory now displays Draft directly.** The previous Needs update presentation is removed while processed-only retrieval behavior remains unchanged.
- **Artifact details lead with Knowledge content.** Summary is removed, source lineage remains available, and feedback is separated from governance actions.

### Fixed

- **Feedback recovery is durable across retries and crashes.** Request claims, process-aware mutexes, stable Activity IDs, and torn-safe journals prevent duplicate feedback while allowing interrupted requests to reconcile.
- **Artifact dialogs remain safe during asynchronous work.** Late responses cannot overwrite a newly edited intent, another artifact modal, or a newer operation error, and narrow layouts keep titles and all three tabs inside the viewport.

## [0.16.23.1] - 2026-08-05

### Fixed

- **Run-detail tables keep long evidence inside their columns.** Artifact paths, provenance explanations, finding identifiers, and metric JSON now use bounded column tracks and wrap without widening the page or painting beneath the right-hand analysis rail.

## [0.16.23.0] - 2026-08-05

### Added

- **Receipt validation is durable run evidence.** Fresh receipt-aware Codex calls project an additive `receipt_status`, and the BCIN-8194 exit verifier rejects completed calls whose parent-written dispatch receipt is missing or invalid.
- **BCIN-8194 dashboard acceptance is executable.** A read-only acceptance command checks every requested Phase 0, 5a, 6, and 7 artifact, relocation truth, completeness, and historical runtime provenance against a captured dashboard API response.

### Fixed

- **Unknown historical runtimes are actionable without invented attribution.** The agent column now says `dispatch receipt missing · model unknown`; fresh receipt-backed calls show the attested model and receipt source.

## [0.16.22.0] - 2026-08-05

### Added

- **Future producer artifacts reconcile at phase close.** Pre-existing resume outputs, every Phase 6 preservation audit, Phase 7 companions, supplied Phase 0 frames, and post-finalization suggestions receive append-only producer evidence without declaring absent conditional files.

### Fixed

- **Relocation truth is consistent from trace to screen.** Attempt-scoped relocation chains require a present terminal destination; canonical recreation, dangling/deleted destinations, phase counts, missing metrics, and completeness verdicts now agree.
- **Resume and suggestion tracing is bounded and idempotent.** Producer reconciliation detects pause-time changes with capped fingerprints, while Phase 7 output tracing distinguishes absent from unreadable files and avoids duplicate evidence for unchanged bytes.

## [0.16.21.1] - 2026-08-05

### Docs

- **Knowledge Ops workflow redesign has a reviewed implementation contract.** The staged plan covers universal artifact feedback, immutable evaluation drafts and replay evidence, a dedicated Golden Plans destination, guarded promotion apply, direct-to-main stage delivery, and durable verification evidence.

## [0.16.21.0] - 2026-08-05

### Added

- **Historical QPO artifacts expose producer-grounded provenance.** The run dashboard distinguishes trace-declared, referenced, producer-attributed historical, run-system, and genuinely undeclared files without rewriting archived evidence.

### Fixed

- **BCIN-8194 artifacts appear under their real pipeline phase.** Supplied Figma frames render as Phase 0 inputs, Phase 5a/log rounds retain their attempt, Phase 6 audits and risk traceability stay with Phase 6, and Phase 7 companion files are no longer shown as undeclared.
- **Compatibility inference fails closed outside the legacy boundary.** Active, new, unstamped, malformed, oversized, or out-of-run metadata cannot hide fresh declaration gaps, while real trace and LLM touches remain authoritative and visible.

## [0.16.20.0] - 2026-08-05

### Added

- **Run-trace dashboard domains are independently maintainable.** The semantic shell now loads focused core, navigation, phase-ledger, artifact-viewer, annotation, and stylesheet modules through one startup-pinned asset revision.
- **Phase headlines and agent calls expose explicit accounting.** Closed phases show wall time and input + output token cost in the headline; agent rows distinguish input, output, input + output, cache read, cache creation, and token source.

### Fixed

- **Every Markdown artifact opens safely across dashboard/server version drift.** Content-type negotiation falls back to readable raw Markdown instead of decoding `# Markdown` bytes as JSON, with live archived/fresh corpus sweeps covering restart behavior.
- **BCIN-8194 reruns preserve operator requirements through Phase 0 pauses.** Request capture is persisted before design-gate halts or knowledge-agent spawns, so resume cannot silently lose Admin REST, I-Server, or other requested coverage.
- **Phase 6 rejects non-executable route labels before finalization.** P0/P1 scenarios must use supported routes compatible with their master surfaces, preventing domain coordinates from reaching the Phase 7 execution-contract gate.
- **Refinement and dependency promotion are exact and bounded.** Refine evidence binds the committed plan bytes, dependency classification must match the refined scenario inventory, and malformed output receives only its documented retry.
- **The BCIN-8194 exit verifier now enforces 19 independent contracts.** It covers attempt ceilings, request/wiki/model provenance, artifact lineage, Phase 7 gates, feature-risk coverage, and safe rendering without treating capture-provenance prose as a UX claim.

## [0.16.19.0] - 2026-08-05

### Added

- **Knowledge Ops design parity is enforced by 72 named contracts across nine browser/viewport/theme projects.** The 648-result gate covers the committed HTML oracle, desktop/tablet/mobile layouts, dark/light Chromium, Firefox, WebKit, accessibility, resilience, security, and diagnostics with retry-pass prohibited.
- **Verification evidence is machine-checkable and main-output-owned.** Versioned result, console, failed-request, accessibility, screenshot-review, and design-version manifests fail closed when contracts, projects, screenshots, or clean diagnostics are missing.

### Fixed

- **Dark and light contrast now meet the serious/critical Axe gate.** Command hints and primary modal actions use accessible tokens in both production and the committed interactive oracle.
- **Modal focus restoration and long-journey timing are cross-browser deterministic.** Firefox/WebKit focus semantics and asynchronous feedback confirmation no longer race Escape, navigation, or evidence capture.

## [0.16.18.0] - 2026-08-05

### Added

- **Retrieval lab now accepts any operator query against approved inventory.** Deterministic scoring explains title, tag, body, and source matches while excluding system, pending, needs-update, and rejected records.
- **Retrieval feedback is contextual, required, and non-mutating.** The focused form records query/result/digest evidence in Activity and explicitly leaves knowledge and ranking unchanged.
- **Activity consolidates review, sync, evaluation, and retrieval evidence.** The append-only chronological stream preserves change requests and retractions alongside terminal run events.

## [0.16.17.0] - 2026-08-05

### Added

- **Evaluations now exposes four explicit suites and complete case contracts at a glance.** Every row names the exact query, expected result, dataset, cutoff, and objective gates without hiding selection behind a run dropdown.
- **Focused case dossiers show exact governed evidence.** Direct source Markdown, pinned JSON, golden components, snapshots, and latest results open in focus-managed windows; add/edit actions save validated, non-enabled drafts without mutating governed cases.

### Fixed

- **Positive and hard-negative explanations no longer add synthesized rationale or expandable wrappers.** The dossier displays the actual source knowledge body, including `knowledge/cross-functional/upload-security-recovery.md`.

## [0.16.16.0] - 2026-08-04

### Added

- **Sync now scans and runs every configured knowledge source as one durable parent operation.** Monotonic aggregate progress, reconnectable history, and all unchanged/changed/conflict/blocked item results live on one consolidated page; releases are metadata only.
- **Every sync item opens evidence-rich diagnosis instead of a toast.** Exact manifest references, produced-artifact counts, remediation, and state-correct retry/resume controls remain available on desktop and mobile.

## [0.16.15.0] - 2026-08-04

### Added

- **Governable artifacts are reviewed directly inside Inventory.** Approve, reject, required-text request changes, and append-only retraction update modal/list state and Activity without rewriting source knowledge.

### Changed

- **Review consequences are explicit and digest-bound.** Approval queues a separate apply decision without publishing; rejection preserves evidence while excluding the candidate from retrieval; system and immutable files remain action-free in both UI and API.

## [0.16.14.0] - 2026-08-04

### Added

- **Inventory now represents repository-wide operator knowledge.** Search, status/type filters, deterministic sorting, hidden-by-default pinned system files, and focused artifact details replace the release-scoped list and preserve selection and scroll context.
- **Every inventory reference opens exact confined content.** Server-issued IDs expose digest-bound JSON and Markdown through a nested, focus-managed viewer; traversal, symlinks, and unknown references remain rejected.

### Fixed

- **Artifact selection no longer sends operators to an inline panel or loses focus.** Desktop and mobile modal flows restore both nested and originating controls, while system files remain read-only and expose no approval or rejection actions.

## [0.16.13.0] - 2026-08-04

### Added

- **Knowledge Ops now has the accepted five-destination application shell.** Inventory opens by default with persistent dark/light themes, an icon-only theme control, global `Ctrl/Cmd+K` search, local fonts, and a focused Help dossier that explains corpus, sync, review, evaluation, retrieval, and feedback boundaries.
- **The committed HTML is enforced as an executable visual oracle.** Deterministic Playwright fixtures compare production header, navigation, and Help states at desktop/mobile thresholds while recording design-versioned evidence under the main worktree output boundary.

### Fixed

- **Sequential search typing no longer reverses during immutable rerenders.** The focused input restores its caret and selection after each derived-state draw, with both automated and headed browser regression coverage.

## [0.16.12.1] - 2026-08-04

### Added

- **The accepted Knowledge Ops Console has a deterministic implementation contract.** A committed interactive oracle, local font assets, frozen knowledge/evaluation fixtures, isolated production roots, and desktop/mobile browser evidence establish the clean-clone baseline for the staged redesign.

### Changed

- **Dashboard browser evaluation no longer copies ignored operator output.** A tracked phase-zero input now builds a digest-bound 33-case compatibility run with exact JSON, Markdown, HTML, hierarchy, and retrieval evidence.

### Fixed

- **Terminal sync and evaluation state cannot race the shared operation lease.** Both registries release the lease before publishing terminal events, retry a transient release failure, and cover immediate sync-to-evaluation starts across 20 repetitions.

## [0.16.12.0] - 2026-08-04

### Added

- **The knowledge dashboard can launch governed offline evaluations.** Allowlisted suites get unique durable run IDs, main-output confinement, shared sync/evaluation locking, bounded logs, progress and reload reconnection, result refresh, case/artifact drill-down, and retrieval replay.
- **XMind golden candidates retain both human and scoring representations.** Full ordered source hierarchies, terminal-leaf projections, grouped obligation mappings, hierarchy metrics, glossary snapshot compatibility, and adversarial drift checks remain compatible with the `qa-plan-orchestrator` backtest.
- **One canonical operator README covers the complete workflow.** Startup, S1–S5 sync, 4/2/2 parallelism, repeated runs, XMind recovery, reviews, glossary, journal, optional evaluation, output ownership, verification, and troubleshooting are now tested as documentation contracts.

### Changed

- **Evaluation output is always owned by the dynamically discovered main worktree.** Direct CLI and dashboard runs no longer resolve output relative to a linked worktree; absent or empty evaluation storage remains a valid inventory-only state.
- **Historical evaluator output is imported non-destructively for comparison.** A verification-only importer validates schemas and digests, rejects symlink/occupied targets, preserves source bytes, and labels imported runs `legacy-v1/non-xmind-policy` so they cannot satisfy current golden admission.

### Security

- **Evaluation execution is offline, allowlisted, and path-confined.** The runner receives a minimal environment, refuses arbitrary suites or output roots, shares the production mutation lock, bounds captured subprocess output, and exposes no publishing operation.

## [0.16.11.0] - 2026-08-04

### Added

- **Knowledge promotion is now reviewed as complete, owner-scoped bundles.** Domain, operational, cross-functional, XMind-waiver, and seven-component golden units expose lineage, digests, readiness blockers, governed next commands, and separate decision versus application state.
- **The dashboard now includes Reviews, Glossary, and Journey workspaces.** Operators can approve, reason-reject, give feedback, preview versioned glossary changes, and filter a hash-chained audit trail without publishing live knowledge or baselines.

### Changed

- **Golden readiness reads full hierarchical evidence through a confined review boundary.** Interactive previews stay limited to 512 KiB while complete inputs up to 16 MiB retain whole-file digest parity for attachment-root, node-role, leaf-disposition, glossary, adjudication, and QA-plan-template checks.

### Fixed

- **The execution-contract shadow benchmark matches the canonical evidence schema.** Its capture timestamp now declares the required `date-time` format, restoring the previously failing BCIN-8337 offline checks on main.

## [0.16.10.0] - 2026-08-04

### Added

- **Configured Confluence syncs now retain a canonical S1–S5 run journey.** Collision-safe identities, same-run resume/retry attempts, main-output persistence, global locking, bounded 4/2/2 workers, exact phase history, and an explicit `awaiting-review` boundary make repeated release syncs observable and safe.
- **Release 26.08 now has an XMind-only hierarchical golden candidate set.** Eight feature bundles preserve 30 attachment roots and 4,097 terminal obligations, nine non-XMind pages carry explicit skip dispositions, and a migration manifest retains the former pilot lineage.
- **A versioned company glossary expands six initial abbreviations with provenance.** DDA, DA, NDE, ICS, NA, and PS use case-insensitive exact-token, longest-first, one-pass expansion while raw hierarchy labels and stable source identities remain unchanged.

### Changed

- **The knowledge dashboard exposes complete sync history and candidate evidence.** Operators can distinguish no-op runs, inspect S1–S5 attempts and blockers, review the regenerated pilot scope, and toggle raw versus expanded hierarchy labels after reload.
- **Large artifact previews remain bounded while approval digests cover complete files.** Streaming SHA-256 provenance no longer depends on the visible preview prefix.

## [0.16.9.0] - 2026-08-04

### Added

- **QA plan runs accept manual-gate accountability as a first-class input.** `--execution-gate-assignments-file` validates operator-confirmed owners and typed evidence schemas before Phase 0, emits the immutable `RUN_DIR` once, and documents a complete API/manual/mobile/Workstation example.

### Changed

- **Phase 7 consumes only the canonical run-local assignment pair.** A private pre-resolution snapshot, semantic SHA-256 provenance, create-only publication, resume-safe idempotency, and symlink/realpath confinement prevent source changes, escaped files, or interrupted writes from silently changing execution accountability.

### Fixed

- **Manual-gated campaigns no longer require output-directory patching.** Missing, unreadable, malformed, invalid, conflicting, or digest-changed inputs fail with an actionable remedy, canonical evidence schemas require operator identity and capture time, and complete four-route assignments promote through the real Phase 7 dispatcher.

## [0.16.8.0] - 2026-08-04

### Added

- **The knowledge dashboard now owns one dynamically discovered main-worktree output boundary.** Linked-worktree launches separate executable code from main-owned configuration, knowledge, dashboard state, feedback, evaluation, and verification paths without a hard-coded checkout location.
- **Optional evaluation has an explicit operator experience.** Missing and empty evaluation output renders `Not run`, Usage documents the four suites and produced files, Retrieval disables replay until a run exists, and root provenance is visible in the dashboard.

### Changed

- **Evaluation inventory validates each run before display.** Digest, schema, nested case structure, addressable run IDs, size limits, unreadable storage, and stale refresh state are handled without hiding failures or taking down non-evaluation views.

### Security

- **Authoritative output confinement rejects traversal and symlink escapes.** Strict Git common-directory discovery fails closed, startup errors have controlled exit status, and request bodies remain memory-bounded after exceeding the mutation limit.

## [0.16.7.0] - 2026-08-04

### Added

- **Run phases expose truthful wall time and token accounting.** Every phase headline places wall time and input + output token counts after its disposition, while Agent Calls separates input, output, their cache-excluding sum, both cache categories, and token provenance.

### Changed

- **The run dashboard is split into focused browser domains.** A semantic shell, explicit ESM view/core modules, and six domain styles replace the monolithic page while startup-pinned revisioned assets prevent a process from mixing shell, module, style, and API versions.

### Fixed

- **Markdown artifacts open through a content-type-aware rendered/Raw viewer.** Current servers return one safe rendered payload, stale text responses degrade to readable Raw mode, and legacy/restarted asset-load windows retain a visible restart-and-reload remedy instead of a blank dashboard.
- **Timing and model provenance remain explicit.** Missing sources say `source not recorded`, mixed timing sources remain visible, and receipt-backed Phase 1 calls show their attested model instead of `source unknown`.

### Security

- **Dashboard asset routing fails closed before URL normalization.** Absolute-form, scheme-relative, traversal-shaped, pre-scoped, unknown, and stale-revision routes cannot escape the immutable asset allow-list.

## [0.16.6.0] - 2026-08-04

### Added

- **The knowledge inventory dashboard now has explicit black and white themes.** Black is the deterministic default, the operator's exact selection survives reloads and browser restarts, and inaccessible browser storage remains nonfatal.
- **Release inventory exploration is now client-side and state-safe.** Search spans the eight approved release fields, `All`/`Needs attention`/`Resolved` filters derive from the existing payload, and hidden selections move to a visible result without stale review controls.

### Changed

- **The dashboard now uses a dense operations-console layout across all six views.** Focused renderer, theme, and derived-state modules replace the former monolithic presentation while preserving the exact static allowlist, CSP, APIs, sync, evaluation, retrieval, and digest-bound review workflows.

### Fixed

- **Responsive feedback metadata, restricted-storage toggling, and console contrast are hardened.** Long previous-digest values wrap at tablet width, theme state remains coherent when the `localStorage` getter throws, and metadata/current-step text meets WCAG AA contrast in both themes.

## [0.16.5.0] - 2026-08-04

### Added

- **Release 26.08 is closed as a documented offline knowledge corpus.** A reviewed 17-page inventory, operator sync/XMind recovery runbook, promotion governance, baseline governance, documentation matrix, rollback verifier, and generated ten-section verification report make the source, knowledge, and golden boundaries reproducible.
- **The strategy-knowledge CLI now runs the full benchmark.** `evaluate-corpus --offline` executes the pinned Phase 0, Phase 4.5, and approved-golden suites through one owning entry point while candidates remain visible and unscored.
- **Documentation and implementation drift fail closed.** Command/ownership tokens, local links, release facets, evidence digests, report sections, and new-module/function size limits have automated checks.

### Changed

- **Release inventory rows preserve page versions and structured facets.** Execution planes, client surfaces, backend components, product objects—including `document`—and knowledge dispositions are available to permanent reports instead of only proposal previews.
- **Dashboard artifact wording now matches its index boundary.** The artifact index names source, staging, and live entries; governed golden cases remain explicitly located in Evaluation.

## [0.16.4.0] - 2026-08-04

### Added

- **The offline knowledge corpus now has a localhost operations dashboard.** Configured release inventory, all 132 indexed source/staging/live artifacts, every offline evaluation run/case/output, reproducible retrieval replay, and append-only feedback are drillable from one responsive interface.
- **Configured release sync is controllable and observable without exposing source roots.** One-active-run enforcement, persistent run IDs, reload reconnect, resume/retry, bounded worker stages, and release blockers remain distinct from queue completion.
- **Artifact review is digest-bound and non-publishing.** Confined previews, full SHA-256 validation, serialized previous-hash chaining, stale-approval detection, CSP, strict mutation schemas, and a deliberately absent publish endpoint protect the feedback boundary.

### Changed

- **Confluence sync exposes ordered progress events.** Discovery, page mirror, attachment download, XMind conversion, and classification/indexing stages can now drive local operational clients without changing the single-command sync contract.

## [0.16.3.0] - 2026-08-03

### Added

- **Knowledge retrieval and golden-plan backtests now run fully offline from pinned snapshots.** Fourteen Phase 0 cases, eleven Phase 4.5 cases, five approved goldens, and three explicitly unscored candidates emit deterministic metrics, per-case eligibility/ranking traces, Markdown/HTML reports, and stable result digests.
- **Leak guards are mutation-tested.** Status, temporal cutoff, source snapshot, same-feature lineage, excluded-key lineage, facet applicability, universal applicability, minimum overlap, and XF projection mutations must each break their labeled case; network access is denied and counted.
- **Baseline updates require exact adjudication.** Approved case sets, reviewer identity, and digest-bound approval are mandatory; bulk `--accept-all` updates are forbidden.

### Changed

- **Production retrieval exposes pre-ranking governance reasons.** Status, cutoff, snapshot, same-feature, excluded-key, facet, and type decisions are partitioned before ranking, while Phase 0 and Phase 4.5 forward optional pinned replay context without changing normal-run behavior.

## [0.16.2.0] - 2026-08-03

### Added

- **QA-browser v3 runs expose their real execution topology.** Deterministic projections, approval outcomes, inventory reuse, prompt sizes, artifact applicability, unit findings, and timing provenance are recorded in trace/report data and rendered without fabricated agent calls.
- **BCIN-8194 has a reproducible annotation exit gate.** The verifier binds a finalized proxy-backed run to its execution contract, both required campaigns, structured subscription navigation evidence, exact usage totals, bounded PNG snapshots, and a complete visual-review manifest.

### Fixed

- **Subscription execution is bounded and evidence-backed.** Navigation targets the exact Library sidebar item, permits at most one recovery, and promotes success only from ordered, distinct, decodable screenshots confined to the scenario evidence root.
- **Pilot reporting now fails closed on incomplete or contradictory evidence.** Invalid v3 topology, malformed findings, mismatched finding identities, contradictory final reports, missing timing sources, trace measurement failures, stale artifacts, and uncorroborated inventory reuse can no longer appear as a clean pass.

### Security

- **Generated evidence and usage sidecars stay inside the selected run.** Canonical path containment, safe labels, no-follow image reads, bounded decompression, and complete gate binding reject forged trace paths, symlink escapes, truncated images, and partial A3 attestations.

## [0.16.1.0] - 2026-08-03

### Added

- **The offline knowledge corpus now has a governed golden-admission lane.** Five mixed-source pilot cases carry digest-bound source manifests, normalized terminal leaves, 100% disposition records, current-template reference plans, temporal bounds, and explicit approval basis; three useful but unadjudicated cases remain candidates.
- **Corpus reviews are reproducible and visible.** The admission suite writes stable result digests, a complete leaf-mapping review, a comparable-plan gallery, and a candidate-safety report with no network access.

### Changed

- **The QA-plan golden oracle exposes reusable leaf and size modules.** Existing imports remain compatible while knowledge-corpus adapters share the same path-qualified XMind leaf behavior and plan-size scoring primitives.

## [0.16.0.0] - 2026-08-03

### Added

- **Reviewed plan-comparison gaps can enter a governed XF staging lane.** `qa-plan-gap-miner --from-plan-comparison ... --output ...` validates source/golden lineage, reviewer disposition, reusable behavior/risk, applicability, substitution slots, canonical layers, projection fields, and facets before emitting digest-bound proposals.
- **Cross-functional approvals are separate and owner-bound.** Exact-digest approval events produce reviewed, projection-valid articles; only the gap-miner-owned publisher can write the final cross-functional namespace, with conflict and replay protection.

### Changed

- **Phase 4.5 now loads only approved, temporally eligible knowledge.** Draft, future, and same-feature lineage records are removed before reservoir projection.
- **Strategy-knowledge explicitly delegates XF publication.** Direct cross-functional publication attempts name `qa-plan-gap-miner` as the owner instead of returning a generic unsupported-type error.

## [0.15.99.0] - 2026-08-03

### Added

- **Synced Confluence pages now become governed offline knowledge artifacts.** Deterministic page classes, structured facet evidence, stable staging proposals, semantic deduplication dispositions, source/staging/live/golden indexes, lineage, and complete release rollups keep every source page visible without auto-publishing it.
- **Proposal feedback is append-only and digest-bound.** Approval and rejection events identify the exact reviewed bytes; domain/operational publication requires a valid approval, passes affected shadow checks, writes atomically, rebuilds the catalog, and is idempotent on replay.
- **Catalog entries expose governance metadata.** Availability time, source snapshot, source lineage, structured facets, and compatibility tags support temporal and facet-aware retrieval.

### Changed

- **Phase 0 retrieval is production-only.** Draft, staging, deprecated, and future knowledge cannot enter QA-plan generation; existing Phase 4.5 draft behavior remains unchanged for the Stage 4 ownership migration.
- **Confluence sync refreshes the offline corpus inventory after attachment ingestion.** Source completeness and release cleanliness are reported separately so a partial XMind run preserves successful siblings and its full inventory.

## [0.15.98.0] - 2026-08-03

### Added

- **Confluence attachments now share one hardened XMind ingestion path with QA-plan orchestration.** MIME and extension classification, bounded conversion, explicit absent/unsupported/rejected/failed states, normalized XMindMark, and per-artifact hashes cover every mirrored attachment.
- **XMind failures are diagnosable and recoverable without mutating source evidence.** Read-only doctor reports, digest-bound waivers, immutable derived repair lineage, terminal retry semantics, and partial exit code `3` keep successful siblings committed while unresolved files remain visible.

### Fixed

- **Mirrored attachment titles are safe to commit.** Credential-bearing signed attachment names are deterministically redacted, cached blobs can be rehydrated and digest-verified, and the release manifest is regenerated from sanitized metadata.
- **Legacy feature identifiers remain selectable.** Configured feature recognition accepts both Jira-style keys and legacy `F` identifiers used by the source hierarchy.

### Security

- **XMind archives fail closed under shared resource limits.** Traversal, symlink, nested archive, encrypted input, malformed data, entry-count, compressed/uncompressed-size, converted-output, depth, timeout, and worker-memory limits are enforced before derived content is committed.

## [0.15.97.0] - 2026-08-03

### Added

- **Confluence release sync now builds an immutable, versioned source mirror.** Frozen discovery, bounded page and attachment workers, content-addressed blobs, deterministic manifests, human-readable deltas, and run queues cover the configured release without a CLI root-page override.
- **Interrupted sync runs are safely resumable.** Durable scope metadata and atomic queue transitions let operators resume or retry eligible failures without repeating completed page or attachment writes.

### Fixed

- **Mirrored attachment provenance is portable.** Immutable source records use mirror-relative blob paths and reject scope-mismatched or nonexistent resume requests.

## [0.15.96.0] - 2026-08-03

### Added

- **Confluence knowledge sources are config-owned.** `strategy-knowledge sync-confluence --show-config` resolves the default CQT root, worker limits, and approval policy without accepting an ad hoc root-page ID.
- **Offline knowledge artifacts use orthogonal structured facets.** Execution planes, client surfaces, backend components, product objects including documents, quality dimensions, and source artifact kinds project deterministic compatibility tags.

### Changed

- **Repository-root `knowledge/` is the only runtime knowledge tree.** Three legacy articles/templates moved with a committed SHA-256 migration manifest and verifier.

### Security

- **Source registries reject credential-like keys at any nesting depth.** Backend aliases and lifecycle values are validated, while unknown service mentions remain explicit for review.

## [0.15.95.0] - 2026-08-03

### Added

- **`customer-defect-triage` establishes a gated customer-defect workflow.** Stage 1 provides complete Jira evidence ingestion, sanitized immutable source records, live metadata reconciliation, stale-commit-resistant gate records, and a sequential roadmap through comment consolidation, lifecycle notifications, owner evaluation, knowledge synchronization, Teams delivery, scheduling, and follow-up reproduction.
- **QA-plan orchestration accepts hash-verified local Figma PNG folders.** `--figma-frames-dir` creates self-contained evidence, bypasses live UX probing, and requires authored UX claims to cite captured PNG basenames.
- **Run provenance is reviewable from durable records.** Parent-attested Codex dispatch receipts, trace-derived artifact producers/consumers, explainable wiki retrieval decisions, and manifest-backed sibling-plan lineage are exposed to reports and the dashboard.

### Changed

- **Shared Jira reads now support complete token and offset pagination with bounded requests.** Customer-defect searches use the current JQL endpoint, fetch every comment and changelog page, reject repeated tokens and truncated page sequences, and apply a 30-second request timeout.
- **Sibling-plan retrieval is default-off and explicitly opt-in.** Disabled runs make no sibling network calls and retain a typed, auditable outcome while the enabled benchmark path remains supported.
- **Markdown artifacts render safely by default with an accessible raw view.** Phase cards distinguish the executing phase from prior persisted state, and annotation archival requires confirmation while preserving append-only history.

### Fixed

- **BCIN-8194 exit planning preserves runnable coverage without promoting explanatory stubs.** Blocked Phase 7 resumes reopen correctly, Out of Scope entries stay visible but do not become execution campaigns, design-contract evidence resolves across all matching artifacts, and artifact fragments may contain spaces.
- **The BCIN-8194 annotation verifier makes the normal-lane exit gate reproducible.** It checks local UX evidence, citations, report links, model provenance, wiki selection, GitHub risks, trace lineage, sibling state, feature coverage, and safe rendering independently.

### Security

- **Customer evidence is sanitized before persistence.** Passwords, authorization headers, cookies, tokens, signed-URL signatures, secret fields, and credential-bearing connection URLs are recursively redacted, while atomic storage and credential scans keep unsanitized bodies out of committed artifacts.
- **Untrusted plan evidence and rendered Markdown fail closed.** Local frames are contained and hashed, unsafe active content is rejected, and model or artifact provenance is never guessed when the durable evidence is absent.

## [0.15.94.0] - 2026-08-02

### Changed

- **Run-dashboard annotations now use an anchored chooser and editor.** Annotation controls appear before their targets, list every existing note, and provide explicit New and Edit actions without navigating away from the inspected run detail.

### Fixed

- **Annotation interactions preserve operator context.** Opening, saving, canceling, and reopening notes avoid automatic page jumps while guarding stale refreshes, detached anchors, failed saves, duplicate submissions, focus restoration, and viewport overflow.

## [0.15.92.0] - 2026-08-01

### Fixed

- **API campaigns retain operator evidence accountability.** Explicit API routes are completion-blocking manual gates with the assigned owner and capture schema, and route/status/gate mismatches now fail validation.
- **Campaign status and deferrals fail closed.** Planner campaigns must start pending or manual-required; approved trims remain explicit `deferred_coverage[]` metadata and cannot replace an executable campaign master.

### Security

- **Malformed execution gates cannot bypass or crash contract validation.** Unsigned lower-priority gates, duplicate campaign gates, non-array gate payloads, and `manual_required` status on browser routes are rejected explicitly.

## [0.15.91.0] - 2026-08-01

### Added

- **`qa-browser-test --scenario` freezes priority or exact-ID execution scope across every resume.** P0 pilots can exclude lower-priority units without later flagless or conflicting resumes expanding the run.
- **Browser-test phases expose complete dashboard trace lineage.** Operator input, declared phase I/O, LLM prompts and outputs, produced artifacts, structured gates, and run provenance remain attributable through dispatch, retry, and post-completion work.

### Changed

- **Scoped v3 scheduling preserves the canonical journal.** Status, completion, and amplification calculations project selected-unit events while excluded scenario history remains intact.
- **Playwright startup inherits standard HTTP proxy configuration.** Lab Library sessions can reuse `HTTP_PROXY` and `HTTPS_PROXY` through the browser MCP proxy setting.

### Fixed

- **Trace durability fails closed around state and artifact boundaries.** Sticky recorder failures, atomic state writes, final provenance, prompt sidecars, and traced post-completion lifecycles prevent successful-looking runs with missing audit evidence.
- **Resume selector conflicts are rejected before reconciliation or stage execution.** The first accepted selector is atomically persisted even when a pre-execution stage exits at a spawn boundary.

## [0.15.90.0] - 2026-08-01

### Changed

- **Phase 7 models non-browser execution honestly.** API, native Workstation, mobile, and manual targets retain typed route ownership and evidence gates through planner finalization and browser-test projection.
- **Form-B plans separate object fixtures from typed dependencies.** Risk-bearing runs still classify account, environment, build, locale, and manual-tool prerequisites while preserving `fixture_binding: none_required` for plans that need no strategy objects.

### Fixed

- **P0/P1 dependency promotion now fails closed.** Failed or semantically malformed classifier output, stale manifests, duplicate scenario dispositions, unresolved typed references, and erroneous Form-B strategy-object rows cannot silently promote as runnable coverage.
- **The run dashboard reflects material runtime facts.** Phase attempts, actual materialized inputs, retry outputs, recursive artifacts, historical return phases, safe links, carried Figma evidence, and recall-baseline annotations render from the repaired trace model.

### Security

- **Manual-gate accountability is explicit.** Non-browser campaigns preserve their execution targets and require an assigned owner plus evidence schema instead of falling through to browser execution or plan-wide `none_required`.

## [0.15.89.0] - 2026-08-01

### Changed

- **Two operator-adjudicated BCIN-8194 collapse decisions are promoted from draft to reviewed knowledge.** Their original accept/reject evidence and decision timestamps remain unchanged.

### Docs

- **The fresh exhaustive BCIN-8194 Arm A audit now has a complete resumable ledger.** It records every phase through the honest Phase 7 promotion block, the operator-approved reuse of supplied Figma evidence, dashboard findings, passing recall and patch-rendering checks, and the ordered repair/replacement-run prompt.
- **Ignored audit evidence has a checksum-pinned same-machine backup.** The tracked handoff identifies the frozen run, Figma frames, request capture, and historical manual-gate schema needed to resume without presenting Git as a complete artifact store.

## [0.15.88.0] - 2026-08-01

### Added

- **`qa-artifact-map` turns qa-plan-orchestrator and qa-browser-test output folders into a three-sheet Excel audit workbook.** Target-specific stage mappings, lifecycle status, agent/prompt provenance, ground-truth readers, and an optional summarizer narrative support both current and legacy run layouts.
- **The artifact-map summarizer is available through mirrored Claude/GitHub definitions and the generated native Codex profile.** Its manifest contract carries a snapshot digest so a narrative is accepted only for the exact artifacts it analyzed.

### Changed

- **Legacy `attempts/<N>/result.json` artifacts now expose their attempt number and supersede earlier attempts.** Round-suffix and attempt-directory runs use the same status and workbook-column logic.
- **Artifact-map state, manifests, metadata, and workbooks use atomic publication boundaries.** Scratch paths distinguish target, issue key, and canonical output folder; interrupted self-generated temp files are excluded from future scans.

### Security

- **Artifact-map inputs fail closed on control-character paths, oversized output filenames, unreadable sidecars, invalid narrative schemas, and broken classification rules.** Prompt-bound metadata is JSON-escaped, and malformed optional JSON can recover without masking permission or filesystem failures.

## [0.15.87.0] - 2026-08-01

### Added

- **Native Codex custom-agent profiles now cover all 44 shared QA subagent roles.** Profiles are generated from the Claude definitions with mapped GPT-5.6 model tiers, preserved role instructions, trace visibility, and a checked-in ownership manifest.

### Changed

- **Manifest-driven skills now document the Codex dispatch contract.** Named roles are resolved through project profiles, tasks remain byte-for-byte intact, and artifact/resume handoffs are explicit across all participating skills.

### Security

- **Codex migration refreshes are hardened against unsafe source names, partial writes, and accidental deletion of hand-authored roles.** Named-role dispatch fails closed, and the two capability roles whose provenance depends on hard `tools: []` isolation remain on their existing hardened runtimes.

## [0.15.86.0] - 2026-07-31

### Added

- **QA-plan runs now preserve enough provenance to audit each material phase from the dashboard.** Attempt-scoped manifests, immutable review/refactor artifacts, declared producer I/O, invocation parameters, prompt references, agent outputs, usage sidecars, halt records, and terminal phase state remain aligned across retries and resume recovery.
- **The integrated dashboard exposes actionable run truth.** Phase cards and artifact views show failed-step reasons, skipped-step rationale, provisional decisions, redacted flag values, priority-budget diagnostics, advisories, terminal task state, nested material artifacts, and byte-faithful artifact content.

### Changed

- **Coverage and collapse decisions are grounded in stable semantic identity and frozen evidence.** Alias normalization occurs before joins, legacy decisions fail closed when member identity cannot be proven, and accepted or rejected collapse feedback retains its exact recorded rationale and evidence references.
- **Evidence retrieval and drafting contracts are stricter and deterministic.** Wiki candidates require substantive overlap, Jira/GitHub backtests quarantine post-cutoff or unproven mutable evidence, Phase 4a validates exact fragment grammar with selective shard retry, and Phase 4c dispatches only pairs allowed by the existing compression licence.
- **The exhaustive-versus-legacy rerun procedure has no implicit run selection.** Arm B must name the exact finalized Arm A run ID, verify its final plan, and refuse a provisional Arm A baseline.

### Fixed

- **Resume recovery no longer wedges on partial caches or overwrites immutable attempt evidence.** Mixed-round legacy fallbacks, incomplete output sets, failed retries, orphaned reconciliation transactions, and Phase 5b reconciled-round advancement are recovered or rejected explicitly.
- **Phase halts and artifact provenance remain truthful through finalization.** Phase 0.5, 2.5, and 7 failures persist their blocking state; Phase 6 consumes only an accepted reconciled baseline; dashboard material-output lookup refreshes after producer completion.
- **Phase 4 telemetry and reservoir decisions match their real scope.** Fragment usage is structured and counted once, design vocabulary comes from structured CT assertions, XF candidates are ranked before deterministic serialization, and non-empty successful audits record `reservoir_status: ok`.
- **Pinned workbook exports are byte-deterministic under load.** The writer now applies the requested creation timestamp to every OOXML ZIP member instead of leaving two exports equal only when they happen to finish inside the same two-second ZIP timestamp bucket.

### Notes

- **Concurrent resumes of the same run still require a cross-process claim/lock boundary.** The follow-up remains recorded in `TODOS.md`; this release does not broaden the local recovery work into an unsafe locking change.

## [0.15.85.0] - 2026-07-31

### Added

- **C2 browser probes now have independent per-scenario feeders behind the existing explicit run opt-in.** Authoring mutations select Undo/Redo, source relocation/deletion selects residual sweep, and genuine configuration surfaces select dialog survival without enabling unrelated probes.

### Changed

- **C2 prompts are generic and scenario-driven.** Feature-specific defect IDs and rationale are removed, acceptance-check semantics are hydrated from the frozen coverage manifest, and serial, parallel, prep-batch, and dispatch-time revalidation use the same manifest.

### Fixed

- **Probe selection now fails closed across real corpus and adversarial wording.** Negative affordances, unsuccessful and mixed outcomes, actor-prefixed negation, unavailable or unsavable configuration surfaces, property-only removal, and unrelated adjacent failures are correlated to the applicable action or surface instead of globally suppressing or falsely enabling probes.

### Notes

- **C2 remains off by default.** No authenticated mutation bar was run because Library credentials are unavailable; legacy schema-2 iteration-only checks also remain off until a versioned manifest persists authoritative executable semantics or explicit probe applicability.

## [0.15.84.0] - 2026-07-31

### Added

- **A new `k3s-env` skill provides bounded, read-only diagnosis for single-node MicroStrategy k3s hosts.** It checks service and API readiness, embedded kubeconfig credentials, and every control-plane certificate; it distinguishes leaf rotation, CA attention, scan failures, and general probe failures while keeping certificate rotation manual and outage-approved.

### Changed

- **The most-used Claude playbooks now route through canonical repository skills.** Browser-session recovery lives in `strategy-test` and `qa-browser-test`, final-plan calibration in `qa-plan-orchestrator`, EKS operations triage in `eks-env`, and StrategyAgile hierarchy/PR discovery in `jira-cli`.
- **Codex skill discovery is now a symlink-only registry.** `.agents/skills` contains exactly the 17 approved relative links to `skills/<name>`, eliminating copied skill trees and keeping one canonical source for every linked skill.
- **Browser session bootstrap now fails closed.** Session names are matched literally, list failures cannot trigger duplicate launches, and every reused or newly opened session must pass a socket probe before work continues.

### Security

- **The k3s doctor never elevates binaries resolved from a user-controlled `PATH`.** Privileged commands use trusted absolute paths, SSH and remote execution are time-bounded, and malformed or incomplete probe transcripts cannot produce a healthy verdict.

## [0.15.83.0] - 2026-07-31

### Added

- **The BCIN-8194 dashboard-repair work now has a design-only planning contract with an explicit approval gate.** It requires a complete finding-coverage matrix and evidence-backed implementation plan before any repair, run-state mutation, or replacement Arm A/Arm B execution begins.

### Changed

- **Two operator-resolved BCIN-8194 collapse decisions and their generated knowledge drafts are now preserved as immutable audit evidence.** The delivery-option proposal remains rejected and the filter-sibling proposal accepted; both retain `rationale: null` and empty evidence references exactly, without inventing an explanation after the fact.

## [0.15.82.0] - 2026-07-31

### Fixed

- **All 16 Node-backed skill entrypoints now share one runtime loader instead of sourcing nvm unconditionally.** A Node already on `PATH` is accepted only when its major satisfies `.nvmrc`; otherwise the loader falls back to nvm, revalidates the result, and exits with the dependency-missing code when no supported runtime is available. This removes the multi-second nvm startup tax that caused subprocess tests and usage-error paths to time out under load.
- **Runtime selection now fails deterministically at its boundaries.** Structural Bash coverage prevents new entrypoints from restoring inline nvm loading, while regression cases pin missing or ineffective nvm, unset `HOME`, malformed and leading-zero `.nvmrc` values, nvm refusal under `npm_config_prefix`, and timeout-killed subprocesses.

## [0.15.81.0] - 2026-07-31

### Fixed

- **The session-name budget was enforced on every CODE path that opens a session and on no PROSE one.** The previous release made `MAX_SESSION_NAME_LENGTH` real by calling `assertSessionNameFits` where a session is actually opened — `buildSessionBootstrapBlock` and `ensureLanesAuthed`'s `buildAuthPlan`. It did not reach the three builders SKILL.md tells the **orchestrator** to run by hand, none of which had a production code caller: `buildEditorOpenCommands` / `buildSaveAsProbeCommands` (Stage 5.5) and `buildSessionPreflightBlock` (before Stage 6). Stage 5.5 ran **before** `ensure-lanes-authed`, the first thing that would refuse an over-budget name, so a run whose feature segment exceeded `MAX_SESSION_FEATURE_LENGTH` still got its lane browsers opened in the silent half-failed state — `open` dies with `listen EINVAL`, nothing binds, and `playwright-cli list` keeps reporting `status: open` — one step ahead of the guard. Two dispositions, decided per builder rather than uniformly.
- **The two Stage-5.5 hand-open builders are RETIRED, not guarded.** `ensureLanesAuthed` already opens every one of those same lane sessions in code (`authenticateLane` runs `list` / `open` / `goto` per lane) and additionally authenticates each as its own account; its names come from `buildAuthPlan` → `laneTargetSession` → `assertSessionNameFits`, which refuses the **whole** plan before the first CLI call rather than leaving an orphan browser behind. Guarding the hand-open would have added a second way to open the same browsers and a second place to remember the budget; deleting it makes lane auth the first and only thing that opens a lane, so every lane open sits behind the one budget check by construction. Same disposition and evidence as Task 9's `buildLaneAuthBlock`/`buildEnsureLanesAuthedBlock`, retired from this very module. SKILL.md's Stage 6 Parallel Dispatch list drops the step and renumbers; `skillMdContent.test.mjs` pins that the prose never re-introduces it.
- **`buildSessionPreflightBlock` is guarded instead, because it is not redundant — it is unwired.** It asserts the authoring canvas on the dashboard `/edit` URL, which lane auth does not do, so retiring it would have deleted behavior nothing else provides. It took no `sessionName` at all: it interpolated `$QA_BROWSER_PW_SESSION`, so there was nothing for `assertSessionNameFits` to check **even in principle** — the fifth pass documented that env var as deliberate on the sound ground that the orchestrator runs the block, and what that reasoning missed is that the same absence made the block unbudgetable. `sessionName` is now required and rendered as a literal, sourced from `run.json.pw_session_name`. Measured: the builder refuses `qa-lane-probe-run-w1` — the exact 20-char name whose orphaned browsers `playwright-cli list` still reports as `status: open` on this host — before the block is built, so no browser is opened to be orphaned.
- **One gate, three checks, still one definition of the budget.** The present/shell-safe/fits trio both blocks needed is now `requireSessionName(name, where)` in `sessionName.mjs`, which delegates length to `assertSessionNameFits` — a second CALLER of the budget, never a second copy of it. `buildSessionBootstrapBlock` routes through it too, which is what kept `buildSessionPreflightBlock` under its frozen 74-line ratchet baseline.

### Notes

- **Nothing in this repo writes `run.preflight`.** `derivePhase2PromptOpts` and `planEndOfRunScratchGc` both read it (via `executionStage.mjs` and `executionRequests.mjs`), and `executionDispatchManifest.mjs` says in a comment that it is "populated by the LIVE preflight" — but no code path assigns it, so `persistenceProbeEnabled` is `false` in every run that has ever executed and `decidePreflightOutcome`'s degraded-lane count has nowhere to go. `decidePreflightOutcome` is therefore kept (it opens nothing, and its shape is live in the consumers), and the gap is recorded rather than absorbed: closing it means deciding where a live observation enters the pipeline, which is a design question of its own.
- Two `skillMdContent.test.mjs` slices keyed on step NUMBERS (`'3. **Book the attempt'` … `'4. **'`) went silently EMPTY when the retirement shifted the list by one. Re-anchored on the steps' own prose so the next renumber cannot hollow them out.

## [0.15.80.0] - 2026-07-30

### Fixed

- **The Screenshot Location block promised an env var that a Claude-runtime dispatch never sets, and a `cd` guard that silently did nothing.** `screenshotBlock()` told every Stage 5 and Stage 6 executor to `cd "$QA_BROWSER_SCREENSHOT_DIR"` and to pass that variable's value to every `playwright-cli screenshot --filename=`. `buildScenarioManifest` does put the real absolute path in `requests[].openclaw.env` — but SKILL.md's dispatch contract forwards `task` verbatim and the Agent tool takes no env, so under `SUBAGENT_RUNTIME=claude` nothing carries it across and a manifest dispatch delivers exactly the bytes a hand dispatch does. Measured on a real `qa-scenario-executor` given a prompt from the current `buildScenarioPrompt`: `printenv QA_BROWSER_SCREENSHOT_DIR` printed nothing and exited 1 on its **first** Bash call and again on a **separate later** one — which rules out the filed "exports don't persist between Bash calls" reading; there was no value to persist. Worse, the guard meant to stop screenshots escaping to the repo root was leaving the shell *at* the repo root: with the variable unset `cd ""` **exits 0 and does not move** (`cd_exit=0`, `pwd_after=<worktree root>`). The block now renders the directory as a literal absolute path, derived from the same run dir + run-relative prefix `scenarioOutputBlock` cites, so write-location and cite-location are one expression — the technique PR #532 used to kill the phantom `<runDir>/screenshots/<scenarioId>/`. It lives in the new `scenario-execution/screenshotLocation.mjs`, with `outputAndScreenshotBlocks` assembling the pair; `unitPromptBlocks.mjs` was at 164 of 200 lines and the qbt ratchet has no accept path.
- **A refused `--filename` exits 0, so a run can cite a PNG that was never written.** The allowed-roots sandbox is not the repo root and is not anything qa-browser-test can declare: the roots derive from the working directory of the process that **opened the session**, so an `FQPO_RUN_DIR` override, an eval sandbox, a temp dir, or a session opened from a sibling worktree all fall outside. The block therefore stops promising an arbitrary absolute path works and teaches the failure instead — and the failure is nastier than filed. Confirmed directly against the binary: the refusal prints `File access denied: … is outside allowed roots`, writes no file, **and returns status 0**, so `|| fallback`, `set -e` and `$?` every one of them read it as success and only the error TEXT says otherwise. The block now mandates `test -f` after every capture as the detection, `mkdir -p`s its own destination, and gives a stage-into-an-allowed-root-then-`mv` fallback the executor performs itself. Verified end to end by two real executors: one authenticated against the live Library with the run dir inside the worktree (contract held literally, no workaround, no env var, both citations resolve on disk), and one with the run dir under `/private/tmp` **outside** the roots, which hit the refusal and followed the fallback verbatim.
- **"Do NOT rely on the audit" finally says why, and says it exactly.** The sweep reaches only the run-dir root and the repo root, so a file staged under `.playwright-cli` is never collected at all; `nextSequence` **renumbers** everything it does move; and `rewriteErrorScreenshots` repairs the new name into `errors[].screenshot` alone, for run-dir-root strays alone — a renumbered file cited in `verification[].screenshots` or `check_results[].screenshots` is left dangling, and `opts.parallel` skips the repo-root half outright.
- **The agent definitions carried the same false promise, plus a citation shape PR #532 missed.** `qa-scenario-executor.agent.md` and `qa-object-creator.agent.md` (and their `.github/agents/` mirrors) told the subagent "the orchestrator supplies the absolute paths via two env vars on your subagent process", and the executor's `errors[]` example cited `"$QA_BROWSER_SCREENSHOT_DIR/NNN-<slug>.png"` — a third path shape, in the one file #532 did not audit, and an example is what an executor copies. Both now point at the prompt's literal directory and the run-relative citation form.

### Notes

- `skills/qa-browser-test/scripts/test/__snapshots__/scenarioRunnerV2.test.mjs.snap` was **already stale on `main`** — PR #532 changed the prompt and never regenerated the byte-stability snapshot, so that test was red before this change. Regenerated here.
- The `outputDir`-less branch of `buildScenarioPrompt` now emits no Screenshot Location block at all, where it used to emit one naming the env var. With no run dir there is no absolute location to name, and the old text resolved to `/001-login.png`; both blocks staying silent together beats one of them inventing a path. No production call site takes that branch.

## [0.15.79.0] - 2026-07-30

### Fixed

- **`coverage_spine.json` was rendered as a file one phase touches, on a run where eight phases read it.** The trace showed `touched_by: 1` — `phase2_5::1:out`, the phase that WRITES it — while the phase-3 risk gate and ledger seeding, the phase-4a shard estimate, the 4a/4b/4c prompts that require every `Applies to:` and `Iterates:` token to be selected verbatim from it, phase 5a's collapse-evidence advisories and fixture feasibility gate, phase 6's spine-coverage and vocabulary validators and phase 7's promotion-boundary equivalence gate all read it. Nothing was under-reading the spine; the DECLARATION was missing, the same defect shape as phase 1's undeclared evidence one release ago. The new `cli/sharedArtifactInputs.mjs` is a fourth source of declared inputs — after the state files every phase reads through `loadState`, the prerequisite GATE, and the per-phase `DECLARED_INPUTS` table — covering the run-dir files more than one phase reads: `coverage_spine.json` for seven phases, `xf_audit.json` for `phase4_5` and `phase5b`, `objects_to_create.json` for `phase7`. Measured by replaying the real 2026-07-28 run's own 14 stage attempts through the current resolver and rebuilding the artifact ledger: **`touched_by` 1 → 9** for the spine, and the other two files, which appeared nowhere in that report's ledger, now carry 2 and 1 touches.
- **The grounding is data a test walks, not a comment a reader trusts.** A declared path nothing reads is worse than no declaration — it asserts a read that never happens — so every entry names its read site (`readSite`), the loader it calls (`via`) and the module that defines that loader (`viaModule`), and `sharedArtifactReadSites.test.mjs` resolves all three on disk: the read site must exist, must call the named loader, must import it from the cited module, and that module must hold the path literal. Re-broken three ways during development — a read site that does not reach the file, a loader cited to the wrong defining module, a loader the read site never calls — each caught by exactly one test.
- **Every shared read is declared OPTIONAL, and that is measured rather than cautious.** `loadCoverageSpine` and `loadCoverageSpineOrThrow` both return `{}` for an absent spine (pre-Milestone-④ runs have none at all), phase 5a's advisory writer try/catches its own `readFile`, phase 5b's reconciliation is `existsSync`-guarded, and phase 7 reads the objects manifest with a `null` default. A required input and an optional read are different claims, and flattening the second into the first would report the ordinary shape of such a run as a missing input. `objects_to_create.json` is declared `in` and never `out` for the same reason: a plan that genuinely needs no fixtures writes nothing, and an `out` row would turn that legitimate outcome into a permanent `missing_declared_artifact`.
- **`phase4b` declares a file node never opens, deliberately.** `buildPhase4bDescription` hands the spine path to the grouping subagent so its new stub scenarios carry a real `platform_matrix` coordinate. A file a phase hands to its subagent is an input of that phase — the rule qa-browser-test's `repro_report` stage settled — and the alternative is a trace that says phase 4b consulted nothing while its prompt names the file. `phase4_5` likewise gained the row `phaseDeclaredIo.mjs`'s own header had ruled out: it reads the prior `xf_audit.json` twice, once as background context and once to decide resume-or-dispatch, so the header was wrong rather than the row.

## [0.15.78.0] - 2026-07-30

### Fixed

- **"Jira content is sparse, no detailed ACs" was a statement about the DECLARATION, not about the evidence.** `context/jira_issue_BCIN-8194.md` carries 8 explicit acceptance criteria, 5 REQs, 10 author-supplied test cases, 4 child issues and a 12-PR change-surface table. Phase 1 declared none of it. `resolvePhaseSpawnOutputFiles` answers a different question — which file each phase-1 AGENT writes its session output to — and its answer is the four ~5.6 KB `phase1_<family>_output.md` summaries, which were therefore the only `out` rows `phase1::1` had. So the card rendered the summaries and the run read as under-evidenced. The new `cli/phase1EvidenceOutputs.mjs` declares the artifacts per REQUESTED FAMILY, each grounded in the requirement text that orders it, because a declared output a run was never going to write becomes a permanent `missing_declared_artifact`: a family nobody asked for declares nothing. Deliberately NOT added to `resolvePhaseSpawnOutputFiles`, which also drives cached-output detection in the max-attempts guardrail — widening it would make a phase-1 attempt look cached because an evidence artifact survived, which is a different claim. Verified against the real 2026-07-28 run: **13 declared phase-1 outputs, was 4.**
- **`confluence read` defaults to a lossy text render, and nothing in the pipeline ever specified the fetch.** The design doc's TypeScript interfaces came back as bare tokens like `typescriptwide1800` — language tag, the literal `wide`, and the block's pixel width, with the entire block body discarded — so every internal-state contract the design expressed as code was invisible to the Category C extractor, which then reported the design as having none. A statement about the fetch, rendered as a statement about the design. The confluence family prompt specified what to WRITE exhaustively and said nothing about HOW TO FETCH, and `sourceFamilyPolicy` maps the family to the skill and stops, so the agent picked the mode and the default is the lossy one. `evidence/confluenceRenderContract.mjs` now prepends a fetch protocol — `--format markdown`, then verify, then reject-and-re-fetch on the render signature, then a named `FETCH_DEGRADED:` outcome if it still collapses. The signature lives next to the protocol text that quotes it, so the rule an agent is given and the rule a test asserts cannot drift. Mirrored into `skills/confluence/SKILL.md` and recorded in `drafts/inbox.md`; confirmed against the real CLI, whose `read` help reads `--format <format> (html, text, markdown) (default: "text")`.
- **The GitHub change search found the real change set by the agent's own initiative, not by instruction.** The clause asked for the feature key plus "any linked child-**defect** keys" — and BCIN-8194's implementation was keyed to child **stories** (BCIN-7815, BCIN-9107, BCDA-10608, BCDS-3814). The 2026-07-28 pilot expanded to them unprompted and said so in its output, which means the correct behaviour was luck and the next run had no reason to repeat it. The jira artifact now MUST carry a `## Linked Key Inventory` table (parent chain, children, subtasks, linked customer and internal defects), the pure `evidence/linkedKeySet.mjs` reads the key set out of it at prompt-build time, and the rendered GitHub prompt NAMES every key it resolved. The scan reads a table's `key` COLUMN rather than regexing the document, because `TC-4`, `AC1` and `11.6.0800.00197` all match a naive key pattern and a search spent on `TC-4` invites a false traceability row. A `## Keys Searched` table makes the coverage auditable rather than asserted, with a row for every key including the ones that matched nothing.
- **Jira comments were the highest-yield search surface in the repo and were never a declared one.** This feature's own Jira artifact built its 12-PR change-surface table out of automation comments, and the GitHub prompt never told the agent to read them. It now mandates harvesting the comment stream of the feature AND of every linked key, extracting every PR/commit URL and `repo#number` reference into the change set. A change harvested from a comment still has to earn its traceability row by connecting back to a key — a PR mentioned in a thread but keyed to unrelated work gets no row.
- **`github_diff_<KEY>.md` is prose, so nothing downstream could re-read a single real hunk.** The 45 KB file the pilot produced contains descriptions of changes, not patches, and the dashboard had nothing to render. Phase 1 now captures `context/github_raw_diff_<KEY>/<change_id>.patch` per change plus an `index.md` mapping change → patch file(s) → traceability row. **Nothing is ever truncated**: `evidence/rawDiffSplit.mjs` is a pure splitter that cuts at `diff --git` file boundaries (each part individually appliable), falls back to `@@` hunk boundaries only when one file's own diff exceeds the limit and marks those parts `appliable: false` so the reader is told rather than discovering it when `git apply` fails, and writes a single oversize file+hunk WHOLE and over the threshold because cutting mid-hunk corrupts the diff. The byte-exactness is the contract callers depend on and is asserted directly — concatenating the parts reproduces the input — and the appliability claim is checked against real `git diff` output with real `git apply --check`, not against a hand-written fixture that would only prove the splitter agrees with the fixture. A phase-1 post-validation step emits one `io` record per captured patch and reconciles the index against the traceability table, non-blocking: evidence REACH is not a reason to halt a run that gathered good evidence.
- **Evidence reuse was STAMPED, not FRESH.** `--reuse-evidence-from` recorded what it carried forward and never asked whether it was still true. `context/jira_issue_BCIN-8194.md` states its own provenance — fetched 2026-07-17 — and the run reusing it was 2026-07-28; that run's own GitHub evidence named the casualty, BCIN-9138, created 2026-07-20 with `parent = BCIN-8194` and simply absent from the artifact. Each carried-forward family's recorded fetch date is now compared against its source's live timestamp (Jira `fields.updated`, Confluence `version.when`) and drift records a `failed` step `evidence_reuse_stale` naming the family, both dates and the delta. The date is parsed from the artifact's own provenance line rather than taken from its mtime, because a carried-forward copy's mtime is always "now" and would report every reused artifact as freshly fetched. `unknown` is a distinct verdict from `fresh` — figma has no version endpoint this pipeline can reach and is reported as unchecked rather than silently passed. **It never blocks**; `--allow-stale-evidence` silences the alarm, not the measurement. Verified live against real Jira with this machine's credentials: BCIN-8194 `fields.updated` is `2026-07-27T04:30:56-0400`, **10 days of drift**, recorded as a failed step naming both dates.

### Added

- `--allow-stale-evidence` — accept carried-forward evidence the live source has changed since. Documented in `run.sh --help` and `SKILL.md`.
- A golden fixture of the pilot run's 21 distinct GitHub changes, plus `compareChangeSetRecall` — a RECALL comparison, not an equality one. The golden set comes from a run whose key expansion searched child defects and not child stories, so a run built on the widened set may legitimately find MORE; only a drop is a regression.

## [0.15.77.0] - 2026-07-30

### Fixed

- **Phase 0 reported that BCIN-8194 has no summary. BCIN-8194 has a summary, and the machine had working credentials the whole time.** Two operator annotations against the pilot run — `jira_feature_summary` skipped as `no_summary`, `confluence_page_title` skipped as `missing_env` — were one root cause with two faces: **nothing anywhere under `skills/qa-plan-orchestrator/scripts/lib` ever called `loadDotenv`.** `wikiKnowledgeRetrieval.mjs` read `process.env.JIRA_*` directly, all three arrived `undefined`, and `fetchIssueSummary` returned `null` from its credential guard — **the same `null` it returns for a genuinely summary-less issue** — which the caller then filed as `no_summary`. Two true facts, that the operator has Jira credentials and that the ticket has a summary, were destroyed by one `return null`, and the report read as a statement about the ticket when it was a statement about the process. The operator's own hypothesis, that evidence reuse caused it, was sent chasing the wrong thing. `fetchIssueSummaryOutcome()` now returns which of six terminal states fired (`ok`, `bad_key`, `missing_env`, `http_error`, `fetch_threw`, `no_summary_in_body`), modelled on `confluenceTitleFetcher.mjs`, whose header explains why a discriminated **return value** beats a tracer argument; `fetchIssueSummary` survives as a one-line wrapper over `outcome.summary` with its `Promise<string|null>` contract and its never-throws guarantee intact, so not one caller changed. The key is validated **before** the credentials, matching the confluence twin's page-id-then-env order — a malformed key is not evidence about the operator's credentials, and blaming them for it sends the reader to the wrong file.
- **Phase 0 and phase 1 disagreed about whether Confluence was reachable, in the same run, minutes apart.** `confluenceEnv()` read `CONFLUENCE_*` and nothing else, and `.env` on this machine declares **no `CONFLUENCE_*` keys at all** — yet phase 1 read the design page successfully, because its path goes through `resolveConfluenceReadConfig`, which falls back to the `confluence` CLI profile. Phase 0 never consulted it. Both enrichments now resolve through the new `scripts/lib/phase0/credentials.mjs`, which merges `process.env` with `loadDotenv()` (so the main-worktree `.env` is actually read from a linked worktree) and, for Confluence, falls back to the same CLI-profile origin phase 1 has always used. The profile's **context path is carried across** — it stores a bare `protocol://domain` plus an apiPath of `/wiki/rest/api`, while the fetcher builds `${baseUrl}/api/v2/pages/<id>`, so dropping it would send every v2 request to the site root and 404. Derived from the profile's own apiPath rather than hardcoded, because a Server/DC profile's is a bare `/rest/api` with no context path. Bearer profiles are **declined rather than adopted**: the title fetcher is Basic-only, and handing it a bearer token would produce a 401 that blames the credentials instead of naming the unsupported auth type. Complete-or-absent per origin, never a mix — a half-set env tuple falls through to the profile whole. **No `CONFLUENCE_*` secrets were added to `.env`.** Verified live rather than by fixture: a real run of both enrichments resolved two genuinely different hosts — Jira at `strategyagile.atlassian.net` from `.env`, Confluence at `microstrategy.atlassian.net/wiki` from the CLI profile — and recorded `ok` for both.
- **`missing_env` is an error, not a benign skip.** On the operator's explicit ruling, `MISSING_ENV` moves from `SKIPPED_OUTCOMES` to `FAILED_OUTCOMES` in `confluenceTitleEnrichment.mjs`, and the new Jira `missing_env` is classified the same way. The original reasoning — that unset credentials are an expected state of an offline run — did not survive contact with what actually happened: phase 0 reported `missing_env`, painted the card green, and phase 1 read the page seconds later. A preflight skipped for absent credentials is never a property of the ticket, always a property of the machine, and it is silently fixable; a benign-looking skip is exactly how that stayed invisible for a whole pilot. `no_summary_in_body` and `bad_key` are `failed` for their own reasons — summary is a mandatory Jira field, so a 200 carrying none means we asked and got something unusable (the same reasoning that already made `no_title_in_body` a failure), and the feature id is the run's own key, never legitimately unusable, so it is **not** the analogue of confluence's `no_page_id`, where a tinyui seed url is a documented, expected state. `already_present` is now the only `skipped` outcome on the jira side.
- **A failed step was a recorded error that appeared in no number a reader looks at.** `errors_recorded` counted only `errors.failed_stages` — `kind: "stage"` rows with `lifecycle: "fail"` — so the phase-0 preflight above moved the phase off `closed_clean` and then vanished: the amber "N recorded" chip said zero, the dashboard's "errors" filter did not match the phase, and the disposition label read *"closed, with 0 errors recorded"*, a sentence that refutes itself. That is the operator's third P0 item, *"we have 1 error, should surface it"*, and it was a defect in the view model rather than in the instrumentation. A failed stage and a failed step are **different records and never the same event**, so summing them cannot double-count. One `recordedErrors(attempts, failures)` helper now feeds the chip, the disposition label and the run headline, so the three cannot drift apart again — reading `attempt.failures` alone in the label is precisely what produced the "0 errors" sentence.
- **`SKILL.md` still promised the old behaviour.** The read-path section claimed these failures "are silently swallowed"; it now documents the six terminal states, the one step record each lookup writes to `trace.jsonl`, the `missing_env`-is-`failed` rule, and the two credential origins.

### Added

- **`scripts/lib/phase0/jiraSummaryEnrichment.mjs`** — the jira twin of `confluenceTitleEnrichment.mjs`, with a pure, table-tested `classifyJiraSummaryOutcome`. Split out rather than left inline because it has that module's exact shape and had that module's exact bug, and keeping the pair symmetrical is what makes either one trustworthy to read; `wikiKnowledgeRetrieval.mjs` drops from 119 lines to 84 as a result.
- **Credentials are an injected parameter on both enrichments**, `enrichX(task, …, { credentials })`, defaulting to the phase-0 edge. This was forced rather than stylistic: once `confluenceEnv()` falls back to the CLI profile, clearing `CONFLUENCE_*` no longer means "no credentials" on any machine that has a profile — which is every machine this runs on — so the existing `vi.stubEnv`-based `missing_env` test would have gone on passing while testing nothing at all. Both enrichment test files now inject, and the fetcher mocks use `importOriginal` so the classifier's outcome sets are built from the real constants; a `vi.mock` returning a subset silently poisons them with `undefined`.
- **76 tests**, including the regression the operator asked for by name in both readings: with credentials injected, phase 0 records `ok` carrying the real summary string; with credentials **absent**, both steps record `failed` / `missing_env` and the test **asserts that failure**, so an unconfigured environment can never again produce a silently green phase 0. The `errors_recorded` claim is proven end to end through the real `stageRollup` → `analyzeErrors` → `buildRunDetail` chain rather than at the view model alone — two failed steps, `errors_recorded: 2`, `closed_with_recorded_errors`, *"closed, with 2 errors recorded"*, and two distinct `missing_env` rows in `steps_by_path`.

## [0.15.76.0] - 2026-07-30

### Fixed

- **The phase card filed every subagent's OUTPUT under "inputs", so a phase appeared to read the file it had just written.** Three separate operator annotations against the BCIN-8194 pilot — *"why github output is listed as input"*, *"coverage spine.json is listed in output"*, and *"the agent, prompts, table is malformed"* — turned out to be one defect in one function. `promptsBlock` emitted **two** rows per llm call, a `· prompt` line and a `· output` line, and the phase card renders that block underneath the `inputs` heading. So `phase1_github_output.md` read as an input of phase 1 and `coverage_spine.json` as an input of phase 2.5. **The ledger was right the whole time**: `run_report.json` files both as `out`, with one `touched_by` entry each, and it always did — this was purely what the page SAID about correct data, which is why no existing test saw it. The split now happens in `viewModel.mjs` rather than in the page, so `/api` consumers get the same answer the screen does: `prompts[]` carries the agent prompt and the dispatch manifest, `agent_outputs[]` carries what the subagent wrote back, and a call naming no file at all drops out of **both** rather than rendering a row with nothing to click. A one-sided call — a prompt with no output, which is the normal shape of a dispatch that never returned — appears only on the side it has, because suppressing it for want of a partner would hide the failure. Two decisions were taken in flight and are reversible: the outputs heading was `outputs — declared out`, which became a **false** label the moment that column also carried subagent outputs, since those are precisely the files a phase does NOT declare — it is now `outputs` with the two sources named by sub-heading; and the dispatch manifest gets its own row rather than sharing the prompt's, because it is as much an input as the prompt is. Evidence is the real report, not a fixture: across all fourteen phases, **0** input rows that are an output of some phase, down from 11 — one per llm call.
- **The same block was the "malformed table", and it was not a table.** It was a flat `<ul>` with two `<li>` per call, each holding a label plus a 90-character absolute run path in a `<span>`. It is now a real `<table>` — agent, attempt, file — with the **basename** in the cell and the full path on the `title`, one row per file. Verified numerically rather than by eye because screenshot capture returned blank frames against this page: the tables sit at exactly their column width with no overflow and single-line rows. The document does scroll sideways, but that is the pre-existing "Run record" card and was confirmed by A/B against an unmodified instance, not fixed here.
- **`.diff` and `.patch` now serve as text, so a raw patch opens in the viewer instead of downloading.** `TEXTUAL` in `tools/run-dashboard/server.mjs` did not list them, so they went out as `application/octet-stream`. This is the content type the saved raw diffs of a later stage will need — checking a traceability claim against the hunks it was drawn from is the entire reason for keeping them. Widening the list never widens what may be READ: `confine()` is the boundary, and `x-content-type-options: nosniff` still goes out on every response, which a test now pins.
- **The isolation gate was unrunnable in every git worktree, and it failed in a way that reads exactly like a real test failure.** `test-support/isolationGate.mjs` spawned `<repoRoot>/node_modules/vitest/vitest.mjs` as a literal join. A linked worktree under `.claude/worktrees/` has its **own** `node_modules`, and on a fresh worktree that directory is empty — nobody runs `npm install` per worktree. Node's own resolution walks UP the tree and finds the main checkout's install, which is exactly why `npx vitest` and `npm run test:vitest` worked in the same worktree where this one path did not, and why the setup problem was invisible until the gate named the file it could not find. `npm test` then failed with `MODULE_NOT_FOUND` for a reason that had nothing to do with any test in the suite; the same missing install took out both `vitestConfigParity` tests (they read `node_modules/vitest/package.json`) and is the likely cause of the subprocess suites timing out. The new `test-support/resolveVitestBin.mjs` asks Node instead of guessing. It is **its own module** because `isolationGate.mjs` executes the whole gate on import — there is no main guard — so the one piece of logic worth testing could not be reached by a test at all. It resolves `vitest/package.json` and derives the binary from its directory, because `vitest/vitest.mjs` is **absent from vitest's exports map** and resolving it directly throws `ERR_PACKAGE_PATH_NOT_EXPORTED`; a test pins that, so a future vitest that stops exporting its manifest reddens here rather than silently falling through. The answer is allowed to lie OUTSIDE `repoRoot` — that is the whole point, and re-anchoring on `repoRoot` reintroduces the bug — with the old path kept only as the fallback for when Node cannot resolve vitest at all. Verified against the state that broke it, not a mock: with the worktree's `node_modules` moved aside, the old hardcoded path does not exist while the resolver returns the main checkout's `vitest.mjs`.

### Added

- **`phaseCardRender.test.mjs` calls the phase card's render functions against a real DOM.** The defect above was invisible to every existing test: the view model was right, the report was right, and only the page was wrong — so a test that asserted on the view model alone would have passed with the bug in place. The assertions are therefore made the way an operator reads the screen: find the `<h4>`, take everything under it, and check which file paths appear beneath which word. It deliberately uses the **same harness** `dashboardPage.test.mjs` introduced one release earlier — `new JSDOM(html, { runScripts: 'dangerously' })`, no fetch stub because `boot()`'s rejection is swallowed by the page's own `.catch` — rather than the `vm`-context variant it was first written with; two ways to load one static page is a drift risk for no gain, and the convergence happened at merge. Twenty tests across the view model, the page and the server.

## [0.15.75.0] - 2026-07-30

### Fixed

- **Nothing on the ordinary write path stamped `generated_at`, so `0.15.74.0`'s provenance label was true of every report on disk and separated none of them.** `--generated-at` exists to PIN the clock for byte-reproducible output — it was never meant to be the only way to GET a clock — and both `runReportCli`s pass `generatedAt: options.generatedAt || null`, so a report written without the flag was unstamped **by construction** and all of them were. `generateRunReport` in `lib/run-trace/reportIo.mjs` now defaults the stamp to the real clock, and the flag is the override it always meant to be. The default goes at that boundary and nowhere upstream of it: `reportIo.mjs` is the I/O layer, while `buildRunReport` is inside the purity gate and must stay clock-free so the dashboard can reduce a LIVE directory on demand — `tracePurity.test.mjs` fails the build on a clock read there, which is the intended outcome. It is `generatedAt || new Date().toISOString()` rather than a default parameter value because **`null` does not trigger a default parameter**, so a defaulted signature would have stamped nothing for the only two callers that write reports; "no usable value means stamp it now" is a property of the boundary instead of of how carefully each caller was written. The clock is read **once** and threaded to both copies, because the durable record is the report verbatim and two reads would date the twins a millisecond apart. **It changes `status`, not only the stamp, and in the opposite direction to the one the handoff predicted:** `classifyRunStatus` answers `abandoned` for a null `now` — the age of a quiet trace tail is unbounded, not zero — and `abandoned` **is** gate-evaluable, so an unstamped report of a run that was live seconds ago recorded `abandoned` and reported its open stages as violations, the exact false alarm the six-hour staleness window exists to prevent. With a real `now` that run reads `in_progress` and the gate stands down; a run quiet for longer than the window still reads `abandoned`. Both sides are pinned by tests. **No retro-fill:** the reports already on disk stay unstamped, because stamping them with a later clock would manufacture precisely the evidence the provenance check looks for. `unknown_provenance` consequently narrows from "true of everything" to "written before `0.15.75.0`, or not written by `generateRunReport` at all" — still not evidence of hand-editing, and the banner still says *origin unproven* rather than accusing the file. Verified end to end on a real run rather than a fixture: `runReportCli --run-dir` with no flags stamped `2026-07-30T02:29:38.177Z` into both `run_report.json` and its durable twin, byte-identical, and the dashboard moved that run from `unknown_provenance` to `on_disk`.
- **The one committed report that disagreed with its own trace was diagnosed before it was repaired, and the diagnosis is the whole finding.** `0.15.74.0` reported the divergence and deliberately did not fix it — a viewer that edited what it observes would change the answers by being used. Measuring all five reports with the dashboard's own registry and reducer found **one** divergence, not the two `TODOS.md` recorded: `20260727T111947Z-b9510658` listing `missing_declared_artifact@phase5a::1` twice where the reducer produces it once. The cause is not tampering. `trace.jsonl` legitimately declares that output **twice** — phase5a::1 was dispatched twice, with `io/out` records at `13:41:26.551Z` and `14:04:18.590Z` — and the reducer of the day emitted one violation per declaring record because `traceEvidence` collected `declaredOut` as a plain array. Commit `a3210a61` (`0.15.67.0`, authored 2026-07-29 16:16) made it a `Map` keyed by `(stage::attempt, path)`; the file's mtime was **09:43 the same day**. The file was simply old. Every other comparable field already agreed — schema `1`, verdict `fail`, status `abandoned` on both sides — so the duplicate row was the entire divergence. Repaired by recording the divergence, its cause and the repair as an `error` annotation against the run **first**, then re-running `runReportCli` and letting the reducer win: the annotation store is append-only, sits outside every run directory and outlives `prune`, so the repair is auditable and the next reader does not re-derive `a3210a61` from mtimes. Evidence is a before/after of the API — `unknown_provenance` / `agrees: false` / `committed 2 recomputed 1`, then `on_disk` / `agrees: true` / no differences — and the annotation reads back from `runTrace.mjs annotations`. **No repair route was added to the dashboard:** a control plane is out of scope for it by decision 5 of its own plan, and this is exactly the kind of one-off that grows one.

- **The provenance banner stayed silent on a DECLINED comparison, and the default stamp above is what made that dangerous.** Found by this change's own pre-landing review, reproduced against the real reducers, and fixed before landing. `checkCompleteness` stands down for an `in_progress` run and records `not_yet_evaluated` with zero violations. Before the stamp defaulted, a report written mid-flight was unstamped — so it classified as `abandoned`, carried the run's real violations anyway, and rendered the unstamped banner regardless. Now such a report is stamped and honestly records the stood-down verdict; once the run dies, a fresh reduction says `abandoned / fail / N`, the two statuses differ, and `reportProvenance` **declines** the comparison with `agrees: null`. `provenanceBanner`'s guard was `stamped && !disagrees`, and `disagrees` is `agrees === false` — so that combination rendered **nothing**: a run that crashed hours ago showed a clean gate and zero violations behind a cyan "committed report" badge, with nothing on screen saying the verdict had been computed against a status that no longer holds. Reproduced as committed `not_yet_evaluated / 0` against a recomputed `fail / 1 missing_declared_artifact`. The guard now also requires `comparable`, and a third lead — *"Not checked against its trace"* — names the completeness gate specifically, because the stood-down verdict is the field a reader would otherwise take at face value. This does **not** collapse "cannot compare" into "disagrees": `agrees` stays null, the banner stays amber, and the numbers are not presented as wrong. The module's warning about a caveat that fires on the passage of time still holds, because a `finalized` run's status is terminal and never moves — so this cannot fire on a report written at finalize, which is where reports are normally written. The badge is deliberately left weaker than the page: a declined comparison still falls through to `source: on_disk`, because an eighth `source` value would be a breaking change to a set consumers branch on exhaustively. That residue, and the fact that the stood-down verdict also reaches the DURABLE record where nothing warns anybody, are recorded in `TODOS.md`.
- **`--generated-at` was unvalidated, so a typo could manufacture the one thing this subsystem exists to refuse to invent.** Flagged independently by all three pre-landing reviewers. The raw string went straight into `generated_at`, where `reportProvenance`'s `isStamped` accepts any non-empty string — so `--generated-at yesterday` produced a report the dashboard reads as **origin established**, while `classifyRunStatus` got an unparseable `now`, treated it as null, and answered `abandoned`. One typo fabricated both the provenance and the status. Harmless while the flag was the only way to get a stamp at all; load-bearing the moment a stamp became a real discriminator. Both `runReportCli`s now reject an unparseable value in `parseArgs` as a usage error with the usage text and exit 2 — validated there rather than at the write boundary, because it is an argument fault and `generateRunReport` should not start throwing on a write path. An omitted flag is still valid and still means "stamp the real clock".

### Added

- **`dashboard.html` has a DOM-level test, so its render functions can be CALLED rather than grepped for.** The page is one inline script with no exports, and `server.test.mjs` verifies it by parsing it through `new Function` and greping for shapes that must hold — no `innerHTML`, a `hashchange` listener, `openHash` reached by more than one caller. That is genuinely useful and it caught **nothing** about the provenance banner's layout: its first version rendered the differences into `dl.kv`, whose first column is 136px, and the field names are longer than that, so the values landed on top of the labels. A screenshot found it; nothing else could have. `tools/run-dashboard/tests/dashboardPage.test.mjs` loads the real page in jsdom with `runScripts: 'dangerously'` — the functions the browser gets, not a copied fragment — and calls `provenanceBanner` and `headlineCallout` with fixture view models. `jsdom` was already a devDependency; nothing new was added, and no fetch stub is needed because `boot()`'s rejection is swallowed by the page's own `.catch`. It asserts `textContent` and STRUCTURE, **never pixels**, and no screenshot-diff tool was reached for: this repo has a whole skill for image comparison and its own history of false alarms from it, and a viewer with three states per row does not need a pixel baseline. The 136px bug is pinned by the structural decision its fix rests on — the differences are not in a `dl` — and that assertion was **verified by reintroducing the bug**: two tests redden, and green again on revert. The harness earned itself on its first run by finding an untested corner: a **stamped** report whose comparison was merely **declined** renders no banner at all, which is correct (a warning that fires on the passage of time is one readers dismiss) and had nothing pinning it — the initial test asserted the wrong thing and the page was right. What this is NOT is declared in `TODOS.md` rather than left implied: a layout regression that keeps the structure and changes only the CSS is still found by looking.

## [0.15.74.0] - 2026-07-30

### Fixed

- **qa-browser-test declared input files for ONE of its thirteen stages, and the rule it was missing is the one every stage obeys.** `0.15.69.0` took qa-plan-orchestrator from six phases with declared inputs to fourteen and gave qa-browser-test the `invocation` record — and did not touch its input table at all, so twelve of thirteen stages rendered *"no input files declared"* on runs where every one of them had read files. `stageDeclaredIo.mjs`'s old header justified each absence per stage — profile_collection writes to the registry, object_creation writes to the environment, review's artifacts are content-named under `.staging/` — and **every one of those explanations is about OUTPUTS**; none was ever a reason a stage reads nothing. `run-context/workflowState.mjs`'s `loadState` reads `join(runDir, 'task.json')` and `join(runDir, 'run.json')` on every stage without exception, which is one read site rather than thirteen guesses, and it alone takes the count from 1 to 13. Per-stage reads are grounded the same way `DECLARED_INPUTS` is, each cited beside its entry: the classifier's plan and env identity, `manifestGeneration`'s four reads, the frozen coverage manifest wherever a stage reads it, `events.jsonl` where a stage's own driver counts spawns from it, the repro report's env summary, the defect store `github_issues` reads. `init` reads the state files **optionally**, because it is the stage that creates them — the same reason `phase0` does. **`stageTrace.mjs` was passing `declared: true` for every row**, so an optional read would have been recorded as a missing required input the moment the table stopped being empty; it now carries each entry's own flag. Three reads are deliberately still undeclared and say why: `execution`'s `test_progress.md` and `profile_collection`'s objects manifest, whose literals `test/run-artifacts/repositoryBoundary.test.mjs` reserves for their repository modules — naming them here would break that scan or force it to be loosened — and the strategy-test `cost_report.json`, which lives outside the run dir under a path only `run.json` carries. A guessed path is still strictly worse than no declaration. Both repairs were re-broken to prove they hold: dropping the state files reddens 12 tests across 3 files including the new "no stage in `STAGE_HANDLERS` has an empty input set" case, and making `init`'s state files required reddens 3.
- **The dashboard badged a report "committed" that disagreed with its own trace, and an mtime comparison cannot tell you otherwise.** `stalenessOf` compares the report's mtime against `trace.jsonl`, `cost_events.jsonl` and `events.jsonl` and answers `fresh` when the report is newer — which answers *"was this file touched after the trace"*, a different question from *"was this file produced from that trace"*. A hand-written, copied or partially-migrated report passes it trivially, and this is not hypothetical: at `0.15.69.0`'s branch point BCIN-8194's pilot showed `pass / 0 violations` on screen while recomputing from its own trace gave `fail / 4`. `buildRunReport` stamps `generated_at` from its own parameter, and **every committed report on disk carries a null stamp**: both `runReportCli`s pass that parameter only when `--generated-at` is given, a flag whose purpose is to PIN the clock for reproducible output, so a report written on the ordinary path is unstamped by construction. Those now serve as `unknown_provenance` rather than wearing the cyan "committed report" badge, and the page states the honest reading — *origin cannot be established from the file*, *not* "this was hand-edited", which is what an earlier draft of this said and what the evidence does not support. The label is consequently true of all five reports and distinguishes none of them, which makes the comparison below the half doing real work today; stamping by default is upstream work on the writers and is recorded in `TODOS.md` rather than smuggled in here. Precedence is one field so the badge and the caveat cannot disagree — unstamped outranks a comparison, *including one that happens to agree*, which a report copied from a sibling run can.
- **The dashboard page read `window.location.hash` exactly once, at load.** Pasting a new `#skill/feature/run` into an already-open tab updated the URL and left the previous run on screen with the breadcrumb agreeing with the old view — not visibly wrong, just silently stale, and a reload fixed it. That cost real time twice during `0.15.69.0`'s verification before the tool, rather than the change under test, was recognised as the culprit. `boot()`'s routing is now `openHash()` and one `hashchange` listener calls it; every `open*` it dispatches to already takes a nav ticket and discards a response holding a stale one, so a hashchange racing an in-flight click cannot land the older response. A cleared fragment takes a ticket and returns to the board rather than leaving a run on screen with no URL naming it.

### Added

- **Every committed report is now reduced from its own directory and compared against itself, and the first run over real data found a divergence.** The cheap check above catches every hand-edit and nothing that carries a plausible stamp, so `lib/run-trace/dashboard/reportProvenance.mjs` does the expensive half: one reduction per L2 load — measured at 6–19 ms on the run with 131 artifacts, against the artifact walk that already established that cost as acceptable — compared over the schema version, the completeness verdict, the violation count and the violation **identities**. Identities and not just the count, because a partially-migrated report can carry the right number of violations and the wrong ones; nothing clock-derived is compared, because a deep diff would disagree on `generated_at` for every run alive and would therefore mean nothing. `agrees` is **null, not false**, when the comparison cannot be made — the same three-answers discipline `stalenessOf` uses for `fresh | stale | unknown` — and the one thing that declines it is a run whose status changed since the report was written, because `checkCompleteness` takes that status and returns `not_yet_evaluated` for a run still in progress. Collapsing that into "disagrees" would fire on the passage of time, and a warning that fires on time passing is one readers learn to dismiss. When the two do differ, `source` becomes `on_disk_disagrees_with_trace` and the page states it field by field with both values, labelled which is which; the committed report is still what is served, because it is real — it is just not this directory's reduction. Found on the first live run: `qa-plan-orchestrator/BCIN-8194/20260727T111947Z-b9510658` lists `missing_declared_artifact@phase5a::1` **twice** where the reducer produces it once. The module is inside the purity gate's entry-point list, because a disk read in the thing that compares two given reports could compare something other than the two it was given — the exact failure it exists to detect.

## [0.15.73.0] - 2026-07-30

### Added

- **A test trigger that actually executes — the CI job added in `0.15.71.0` is dormant and will stay that way.** `0.15.71.0` shipped `.github/workflows/tests.yml` correct and unrunnable: Actions is disabled by MicroStrategy enterprise policy on this Enterprise Managed User account, `PUT /actions/permissions {enabled:true}` answers `204` and reads back `false`, and only a GitHub Enterprise admin can change it. That request has now been made and **declined**, so the decision plan S11 §1 deferred is taken: `.githooks/pre-push` runs the same four directories on every push, installed once per machine with `npm run hooks:install`. Its weakness is unchanged and is printed by the hook itself rather than papered over — `git push --no-verify` skips it silently, and it does not exist at all on a clone that never installed it. Neither is fixable from inside a hook. It **fails closed**: no node, or no `node_modules/.bin/vitest`, refuses the push naming the fix, because "I could not look" reported as "nothing is wrong" is the exact failure the run-trace subsystem exists to remove. `tests/bash/pre-push-hook.bats` reads the hook and the workflow and compares their suite lists, scoped to each file's declaration block — both carry prose naming *other* directories, and a whole-file grep would report a sentence as drift. Demonstrated both ways rather than described: with `isGateEvaluable`'s `status !== IN_PROGRESS` flipped to `status !== 'abandoned'`, a real `git push` was **refused** with 17 tests red across 10 files; reverted, the same push passed 1644 and went through.
- **The trace ratchet (plan S11 §2), gated where the hook runs it.** Both failure modes of the trace channel are silent, which is why they need a ratchet rather than a runtime check. `spawnAgents.mjs` resolves its context as `runDir: opts?.runDir ?? null` and both trace halves return early on null — so a spawn site that forgets to thread `runDir` still dispatches a subagent, still costs the tokens, and writes **no `llm` record at all**; the run reads as one that never called an agent. And a dispatch branch added outside its `beginPhaseTrace` / `runStageTraced` bracket loses the `stage` lifecycle **and** the `invocation` record, so the parameters that phase ran with are gone too, not just its timing. `test-support/trace-ratchet/` measures both across `qa-plan-orchestrator` and `qa-browser-test`, and **ratchets in two directions**: violations are a ceiling, while the per-module count of `appendTrace`/`appendTraceSync` calls is a **floor** — fewer than the baseline means instrumentation was deleted. That floor is what makes the plan's own acceptance test a one-liner, and it was run: deleting one `appendTrace` call turned it red naming `phaseTrace.mjs — 6 -> 5`; dropping one `runDir` turned it red naming `runSpawnPhase.mjs:147`; both green on restore. A spawn site whose options object cannot be read is reported as `unverifiableSpawnSites` and is **never baselineable**, on the rule `facadeImportAnalysis` already applies to unresolvable chains — a question that can be baselined becomes an answer the first time somebody runs `--update`. **The tree is clean at the baseline**: all 18 spawn sites pass `runDir`, both dispatch tables route through one bracketed choke point, 22 trace calls across 8 modules — so this locks in a good state rather than recording debt. The gate lives in `test-support/tests/`, which is the only reason S11 §1 came first.
- **The dashboard shows every annotation in one place, and says which runs carry one.** The store is one JSONL file per run and `readAnnotations` takes a single coordinate, so an annotation was only ever reachable from inside the run it was written against — you had to already know which run in order to find the note telling you which run. `listAnnotationSets` walks the store, `buildAnnotationDigest` (pure, inside the purity gate) reduces it, `GET /api/annotations` serves it, and an Annotations panel on L0 lists every note newest-first with its run coordinates and a click-through. Feature rows and run rows now carry a count toned by the highest severity present; the tallies ride along on `/api/index` rather than costing a second request the page could forget to make, and they reach the pure view model as an argument because it may not read the store itself. The write surface is still **exactly one route** — the new endpoint is a GET, and the constant the grep test reads is untouched.
- **`lib/eval-harness` has its first consumer, and it scores S10 finding #8.** Four handoffs recorded blind spot 8 as *"no `lib/eval-harness` consumer exists"*, which reads as though the harness did not exist. It does, and it is substantial — judge, metrics, gates, guardrails, runCase, runBatch, reporter, cost, adapter, schema, each tested; what was missing was anything calling it. The case is retrieval self-citation, in the pipeline's own words at `qa-plan-orchestrator/SKILL.md:84`: recompiling a wiki article from identical inputs churns it and *"feeds the next run's retrieval its own prior output"*. A run planning BCIN-8194 then counts what a previous BCIN-8194 run wrote as evidence, and nothing notices, because a retrieved article looks identical whoever authored it. The classification is **three-way**, and the third answer is the load-bearing one: an article with no provenance is `unknown` and leaves the denominator rather than counting as independent — folding it in would make the score IMPROVE the less the pipeline recorded, inverting the thing being measured. Likewise a run that retrieved nothing is `measurable: false`, not `1.0`; it has not achieved perfect independence, it has no retrieval to judge. `npm run eval:self-citation` scores the committed fixture at **0.75** — 5 retrieved, 3 independent, 1 self-cited, 1 unknown. `gates: {}` deliberately: whether self-citation should FAIL a run is a policy nobody has made, and an eval case is the wrong place to make it silently.

### Changed

- **The L0 board orders by recency instead of alphabetically, and so does every run list.** Features sort by their most recent run, runs sort by start time descending, and ties break on the feature key so the order is total — two features whose newest run landed in the same second cannot swap places between two renders of one index. The cost is real and was accepted on the operator's instruction: a feature no longer reads top-to-bottom as a chronology, so a plan run now appears BELOW the browser run that consumed its output, and finding a known key is the search box's job rather than a scan. A run with no start time still sorts **last** — the sentinel flips with the direction, because reversing the comparison without reversing the sentinel would have floated every undated run to the top and dated it before every run that has a timestamp.

### Fixed

- **A git hook that runs tests must clear `GIT_DIR`, or the tests rewrite the repository they are testing.** Found twice while writing the pre-push hook, and it cost about an hour because every signal points elsewhere. Git exports its repo-local variables into a hook's environment and every child inherits them; six suites in the hook's own scope build throwaway repositories with `git init` in a temp directory; and with `GIT_DIR` inherited, **`git init` ignores its `cwd` and re-initialises the repository `GIT_DIR` points at** — which, having no work tree from git's point of view, is written back as `core.bare = true`. That key lives in the COMMON config, so the main checkout and all ~20 linked worktrees start answering `fatal: this operation must be run in a work tree` at the same instant, while the first visible symptom is `lib/tests/source-hygiene.test.mjs` failing (it computes `REPO_ROOT` at import time), which reads as a source-hygiene regression. It does not reproduce outside a hook: `npx vitest` by hand is clean, bisecting the four suites individually is clean, and three sandbox repos rebuilt to match this repo's exact config shape are clean — so the bisect that matters is *hook vs no hook*, not *suite vs suite*. A concurrent session in a sibling worktree looks like a convincing culprit and is a red herring. The hook now unsets `$(git rev-parse --local-env-vars)` — git's own list, so it stays correct as that list grows — and `.githooks/install.sh` checks `git rev-parse --is-inside-work-tree` after writing config and refuses to claim success if the tree stopped being usable.
- **A one-line installer for `core.hooksPath` reports success and installs nothing.** Git resolves that key from the WORKTREE scope first, and this repo's worktree tooling writes an absolute `core.hooksPath = <main>/.git/hooks` into each linked worktree's `config.worktree`. That value outranks anything `git config core.hooksPath` writes, so the hook silently never fires — the same silent-success shape this repo keeps finding in other tools. `.githooks/install.sh` clears the worktree-scoped override, then prints and CHECKS the effective directory rather than asserting it.

## [0.15.72.0] - 2026-07-30

### Fixed

- **A durable record nobody could read was reported as one that does not exist — on the record the L0 board takes every number from.** `0.15.70.0` removed exactly this from `reportIo`'s `run.json` read; `indexIo.readDurable` had it one file over and on the more load-bearing file. Its outer `catch` answered `NO_DURABLE_RECORD` for EVERY read failure, and that constant's text is *"no durable record under `<main-root>/runs/`; run the skill's `runReportCli` to produce one"* — so a `chmod 000` or an `EISDIR` sent the operator to regenerate a file sitting right there. The rule it broke is stated in the function's own docblock three lines above: "never generated" and "generated but corrupt" are different findings and only one of them is fixed by running the report CLI. Its inner `catch` named no reason at all, so a truncated write, an empty file and a hand-edited array reached the board as one sentence. This matters more than the `run.json` case did, because `gate_verdict`, `gate_violations` and every metric come from the durable record — an unreadable one renders as `not indexed` with **no numbers**, which makes `index_reason` the only thing separating "nobody has reduced this run yet" from "somebody could not read the reduction". ENOENT is now the only absence; everything else carries `describeReadFailure`'s attributed reason, the parse goes through `parseJsonNamed` (path, byte count, empty-vs-truncated), and a record parsing to a non-object is a read failure naming the shape it got rather than absence. Measured: absent / truncated / empty / `chmod 000` / `[]` now produce **five distinct** `index_reason` strings where the first four produced two, and the `chmod` one no longer says "no durable record"; the reason survives `buildCrossRunIndex`, `viewModel`'s `admissionOf` and the `run-trace index` CLI listing. `describeJsonShape` moved to `lib/json-io.mjs` and `reportIo` now imports it instead of keeping a private copy — two readers rejecting a non-object in two wordings is the drift that module exists to prevent.
- **The migration reported "no run.json" for a run.json that was present, which is the sentence its own planner header warns about.** Scoped in the prompt as the *lesser* half of a pair — "they throw rather than swallow, so only the attribution is lost" — and that was wrong for one of the two, which is why this is a `Fixed` and not a one-line swap. `migrate.mjs`'s parse sat inside `catch { return null }`, so a truncated or `chmod 000` run.json became `hasRunJson: false` and `migrationPlan` answered `no_run_json`, rendered by the CLI as "no run.json". `migrationPlan.mjs`'s header was written to prevent precisely that message — *"a blanket 'no run.json' sends the next reader to a file that is present and healthy"* — and the module it guards produced it. Against a tree holding one truncated and one genuinely absent run.json, both directories printed `[id from directory name — no run.json]` before and now print different notes. `readRunJson` returns `runRegistry.listRuns`'s `{ data, present, readFailure }` shape (one vocabulary for one file), `hasRunJson` means PRESENT rather than "present and parsed", and `unreadable_run_json` joins `FALLBACK_ID_REASONS` — checked **ahead** of the missing-field ladder, because an unreadable manifest leaves every field null and the ladder would otherwise blame whichever it reached first. The pinned "a distinct phrasing for every reason the planner can emit" test drags the CLI note along with it. The genuinely mechanical half, qa-plan-gap-miner's `runManifestState.readRunJson`, still throws as designed — it just throws with the path attached now instead of the naked `SyntaxError: Unexpected end of JSON input` that halted BCIN-8194's phase-7 resume without naming a run directory — and it gained its first test file, including that the error is still a `SyntaxError` so `instanceof` classifiers keep matching.

### Changed

- **`listRuns` returns `{runs, error}`, and a blinded run listing now refuses instead of minting beside a run it could not see.** The design decision the leftovers brief left open, taken as option (a) rather than "leave it and document that the probe is mandatory at every call site" — because the probe was already mandatory and already forgotten: of the five places reaching this primitive, exactly ONE compensated (`collectIndexRows`, with a duplicate `listDirs` call and a comment noting the bare catch "cannot be changed as a rider here"), and the other four inherited `[]` for a directory they could not open, which reads as "this feature has no runs". A rule enforced by every future caller remembering a workaround is not a rule, and this is the one layer whose entire purpose is that blindness must not render as emptiness. ENOENT stays a real answer with `error: null` — a feature with no `runs/` genuinely has none, and faulting that would flag every unstarted feature. Per call site: `collectIndexRows` consumes the error and drops its duplicate probe; both `runReportCli` entry points and `run-trace prune` report `RUNS_ROOT_UNREADABLE` instead of `NO_RUNS_FOUND` / `RUN_NOT_FOUND` (the exact pair the old `indexIo` comment cited — "`chmod 000` on a `runs/` directory produced NO_RUNS_FOUND and exit 3"), still exiting non-zero but no longer telling the operator to re-run a pipeline that already ran; and **the write path refuses** with a new `REFUSAL.RUNS_ROOT_UNREADABLE`, checked in `decideRunResolution` ahead of every other branch, because each branch below it reads `runs` as the complete truth — mint because nothing is active, refuse because nothing is there to resume, refuse because a named run is absent — and all three are claims with no evidence after a failed `readdir`, the first of which FORKS THE RUN RECORD. That is not the throw the brief warned against turning a degraded read into a dead run: `mintRunDir` cannot create a directory inside an unreadable `runs/` either, so the run was already dead — it just died of an anonymous `EACCES` instead of a named refusal carrying the errno and the fix. Verified with three concurrent minters against a `chmod 000` runs/: all three refuse by name and **zero** directories are created. The two `resolveLatestRunDir*` read helpers drop the error deliberately, documented at both definitions with the reason — their contract with `publish.sh` and qa-summary's `resolvePlannerArtifact` is one path on stdout with no channel to report a fault on, and a blinded read there lands as "plan not found" at the consumer rather than as a clean board or a forked run.

### Docs

- **The schema-version rule is written down instead of being re-decided per field.** `run.state_read_failure` was added to `run_report.json` in `0.15.70.0` without bumping `REPORT_SCHEMA_VERSION`, which was correct — but it left the number meaning "1" for two different shapes with no recorded reason, so the next additive field faced the question from scratch. The rule taken is **breaking changes only**, and it is now stated beside the constant: additive is a field every consumer safely ignores whose absence in an older record is not damage (`state_read_failure` is read through `orNull`/`isObject` everywhere and a test pins that a report without it renders healthy), or a new member of an OPEN set such as a violation `type` or a metric id; breaking is a removal, a rename, a type change, a change in what an existing value MEANS, or a new member of a set consumers branch on EXHAUSTIVELY — a fourth gate verdict beside `pass`/`fail`/`not_yet_evaluated`, which a reader that has not been taught it will mis-file rather than ignore. A bump must arrive WITH a compatibility read, because run directories from every past week are still on disk and still get reduced; spending that on an additive field would also destroy what the number is for, since a consumer seeing `2` could no longer tell "I must handle this differently" from "one more optional field appeared". The other six `*_SCHEMA_VERSION` constants in the layer point at it — a versioning rule written into one of seven sibling files is half a rule. Two tests keep it operative rather than decorative: the literal `1` is pinned so an additive field cannot bump it as a reflex, and the additive field is asserted to be emitted as `null` rather than omitted, which is what lets a consumer stop distinguishing "absent because old" from "absent because healthy".

## [0.15.71.0] - 2026-07-29

### Added

- **A CI job that runs tests — the repo had ~15,000 of them and nothing that ran any.** Plan S11 §1's whole question was where a ratchet would fire, and the answer had to precede writing one: `release.yml` triggers on `v*` tags and has no test step, no workflow greps for `npm test` or `vitest`, and there is no `.husky` or `.githooks`. So every test in this repo ran only when a human remembered to type the command, and a ratchet added before fixing that would have been a check nobody runs. `.github/workflows/tests.yml` is configured for every `pull_request`, `push` to `main`, and `workflow_dispatch` — **and does not run yet**, for a reason found while trying to prove it does: `PUT /actions/permissions {enabled:true}` answers `204 No Content` and reads straight back as `enabled: false`, because `xuyin_mstr` is an Enterprise Managed User and Actions is disabled by MicroStrategy enterprise policy, which repo-admin cannot override. The same probe found there has never been a `v*` tag either, so `release.yml` is not "the workflow with no test step" — it is a workflow that has never executed. The file is therefore correct and **dormant**: what is proven is that the scope catches a real regression (a one-line logic change to `isGateEvaluable` turns the job's exact command red at exit 1 with 6 named failures, green at 1644 passed after revert); what is not proven, and is not claimed, is that GitHub runs it. Unblocking needs an enterprise admin, not a commit. The two alternatives are rejected on stated grounds rather than passed over: a `run.sh` preflight taxes every skill invocation — the hot path — and still lets a pure library change ship unexamined, and a pre-push hook is free but `--no-verify` bypasses it silently and it does not exist at all on a machine that never installed it, which is the failure mode you cannot see from the outside. **The scope is deliberately not the full suite**, and the reason is flakiness rather than importance: many suites here spawn subprocesses, and on a saturated host the OS kills the child, which `spawnSync` reports as `status: null` and a test reads as a failure. A measured full `npm test` on a busy host failed 25 files with 2 real breakages; the gap-miner suite alone is 146/146 in 24 s but shares badly at 133 s. A job that is red for reasons nobody caused teaches people to ignore it, and that is harder to undo than never having had one. What runs is `lib/tests/` (the hygiene, purity and isolation gates), `lib/run-trace/tests/`, `tools/run-dashboard/tests/` and `test-support/tests/` — 99 files, 1610 tests, ~30 s wall clock, green on three consecutive local runs and measured individually before being combined. `test-support/tests/` is in scope **so that S11 §2's trace ratchet gate lands somewhere that runs**, which is the only reason §1 came first. Concurrency is keyed on the head ref with `cancel-in-progress`, so a force-push does not leave a superseded runner burning; `permissions: contents: read`, since the job reads and publishes nothing; Node comes from `.nvmrc` rather than a second copy of the version.

### Fixed

- **The qbt ratchet had already drifted on `main`, which is the finding rather than the fix.** Running the chosen CI scope against a detached worktree at `origin/main` — before this branch touched anything — is 99 files green and `test-support/tests/qbtRatchetGate.test.mjs` red: #491 grew `progressReconciler.mjs` 243→246 and `unit-commit/reconciler.mjs` 406→411, with `reconcileProgress` 114→117 and `reconcileFromDisk` 195→200, and merged, because no trigger ran the gate. The baseline is reconciled to those numbers, which **loosens** it by 3/5/3/5 lines, and it is a hand edit for a reason worth stating: `npm run ratchet:qbt -- --update` only prunes now-compliant entries and exits 1 **without writing** when the tree has grown, so accepting growth cannot happen by running a command — the tool makes you do it visibly, and this records it visibly. The alternative was shaving eight lines off another session's freshly-merged error-attribution plumbing, a riskier edit than the drift it would undo. What matters is not the reconciliation but that it was reachable at all: a gate whose regression surfaces two merges after the PR that caused it is a gate that runs on nobody's schedule. From `tests.yml` on, it runs on every pull request.
- **A correction to the plan's own scoping rule, which would have picked the wrong set next time.** The prompt that specified this work concluded that "flakiness is a property of spawning subprocesses under load, not of a directory, so the selector that actually holds is *suites that do not shell out*" — and then named `lib/run-trace/tests/ tools/run-dashboard/tests/` as that set. It is not. Six files in it shell out: `lib/run-trace/tests/{repoFacts,stampProvenance,paths,tracePurity,resolveRunDirCli}` and `tools/run-dashboard/tests/server` — and `resolveRunDirCli` is one of the two suites that same table recorded flaking in the wider `lib/ tools/` scope. The set was measured green for a different reason than the one given, and a future session applying the stated rule literally would have excluded suites that are fine and kept none of the actual safety margin. What makes this scope stable is that ~30 s of work does not saturate an otherwise-idle runner, plus `test-support/spawnResilient.mjs`, which retries precisely the two events that produce no exit status (external signal, own timeout) and never retries a child that ran and exited non-zero. The rule that survives is narrower and duller: **widen the CI scope only against a repeated measurement, never against a directory name** — recorded in the workflow's own header and in the plan, where the next session will read it.

## [0.15.70.0] - 2026-07-29

### Fixed

- **A corrupt `run.json` made the completeness gate stand down, and it looked like health.** `0.15.68.0` fixed the gate OVER-reporting; this is the mirror image, and it is worse, because an over-report gets investigated and an under-report gets believed. `reportIo.mjs`'s `readRunJson` was a raw `readFileSync` + `JSON.parse` under a bare `catch { return null }` — so absent, truncated, `EACCES` and `EISDIR` all produced the same `null`, and `parseJsonNamed` never touched it. That `null` fed two things at once: `writeFailures` became `[]`, so no `trace_write_loss`; and `run.status`, which without a `finalized_at` resolved to **`in_progress`** — the one status that makes `checkCompleteness` return `not_yet_evaluated` and suppress **every** violation type. Measured on one run directory changing only `run.json`: intact (flag says the trace writer died 3×) → `finalized` / `fail` / `trace_write_loss`; **truncated mid-write → `in_progress` / `not_yet_evaluated` / no violations; absent entirely → byte-identical to the truncated one.** A run whose trace writer died and whose state file was then corrupted was indistinguishable from a run that never started, and the dashboard painted it as unremarkably mid-flight. The fix was a schema question, not a `try/catch`: "I could not read `run.json`" was not *representable*, which is why the reducer had nowhere to put the fact and dropped it. `readRunJson` now separates ABSENT (`ENOENT` — legitimate, a run that never started) from UNREADABLE (a parse failure through `parseJsonNamed`, `EACCES`, `EISDIR`, or a document that parses to a non-object); `run.state_read_failure` carries the path and reason; `run_state_unreadable` joins `COMPLETENESS_VIOLATIONS`, leading the instrumentation-health group because it is the one that invalidates the other two — the sticky flag `trace_write_loss` reads lives in the very file nobody could read, so `write_failures: []` beside it means "nothing could look", and the violation's detail says so. Status is `unknown`, a fourth `RUN_STATUS` that is deliberately gate-EVALUABLE: making it non-evaluable would have rebuilt the same blindness under a new name. The same fix landed on the L0 board (`indexIo`), so both views agree about one run instead of one saying `unknown` and the other `in_progress`.
- **One attempt's archival hid another attempt's loss.** `traceEvidence` collected relocated paths into a flat `Set` keyed by path alone, so a relocation recorded by ANY attempt of ANY stage suppressed `missing_declared_artifact` for that path everywhere — an attempt-1 archival cleared an attempt-2 report that the same file was lost. It sat directly beside a supersession rule that IS correctly scoped to `(key, path)`; same file, same concern, two different scopes, which is the tell. Now keyed by `(key, path)` as well. The archival case the flat set existed for still clears: `recordRelocation` stamps the relocation and the declaration it supersedes from one `resolveTraceAttempt`, so both land under the same key.
- **Eight `readJson(...).catch(() => null)` sites discarded the attribution `0.15.68.0` had just added**, and swallowed `EACCES`/`EISDIR` besides, rendering a permissions problem as "no manifest". Judged per site rather than swept. `lib/json-io.mjs` gained `readJsonOrFailure`, the honest form of the same intent: `{value, failure}`, with ENOENT still treated as absence rather than damage. The four GUARD sites (`executionStatePreparation`, `runV2Guard` ×2, `progressReconciler` ×2) now carry the reason into the typed `V2_MANIFEST_REQUIRED` error, which had named three possible causes — "missing, unreadable, or not a valid frozen manifest" — and distinguished none of them, though the reader was the last frame that knew. `runV2Guard`'s `task.json` read additionally treats present-but-unreadable as a v2 SIGNAL: the module is fail-closed by contract, and a file nobody could parse is not evidence of a v1 run. The two sites that render no message (`executionStage`'s v3 detection, `reconciler`'s manifest read) stay bare catches deliberately — the reason there is deferred, not lost, because every path out of them re-reads the same file somewhere a message IS rendered, and each now says so. `stickyFlag.readTraceWriteFailures` stops swallowing entirely: it is the gate's independent oracle for trace loss, so "I could not read the file that records the loss" and "no loss was recorded" must never collapse. `runRegistry` and `indexIo` both parse through `parseJsonNamed` and carry `provenance_read_failure` into the eligibility verdict, so `unreadable_provenance` finally distinguishes a `chmod` from a truncated write — two problems with two different fixes that had been reported identically.

### Changed

- **`package.json` no longer carries a `version`; `VERSION` is the one source.** It said `0.15.7.0` against a `VERSION` of `0.15.68.0` — sixty-one releases of drift, because release commits touch `VERSION`, `CHANGELOG.md` and `TODOS.md` and nothing else, so the manifest advertised an older release than the repo had cut. Deleted rather than synced: nothing in the repo reads `package.json.version` (`bin/qa-skills` and `bin/qa-skills-update-check`, the only code that acts on a version at all, both `cat VERSION`), the package is not published, and the three skill `package.json`s carry their own unrelated local versions that nothing syncs either. Syncing would have left two facts that must agree where one will do. `private: true` is the other half — `version` is only mandatory for a publishable package — and `lib/tests/versionSingleSource.test.mjs` pins both so the field cannot be helpfully restored.

## [0.15.69.0] - 2026-07-29

### Added

- **`invocation`, the sixth trace record kind: what a phase was CALLED WITH.** BCIN-8194's instrumented pilot rendered seven of its fourteen phases as *"no declared inputs"* — `phase0, phase0_5, phase1, phase2, phase2_5, phase4_5, phase7` — on a run where every one of them had read files, and its trace agrees: `direction: 'in'` records existed for exactly six stages. The cause was that `phaseDeclaredIo` sourced inputs from `resolvePhasePrerequisiteFiles`, which is a prerequisite **gate** ("refuse to start unless these exist") whose table covers six phases. It was answering a different question from the one the dashboard was asking. Inputs now have three sources — the state files every phase reads through `loadState`, the prerequisite gate, and a per-phase table grounded in each phase's own read site (`phase0_5`'s figma-metadata stat, `phase2_5`'s resume read of the spine, `phase7`'s draft promotion) — and `declared: false` distinguishes a required input from an optional read, so the normal no-figma shape is not reported as a missing one. Scoped to `PHASE_TO_GATE`, so an unrecognised phase id still declares nothing rather than a read on behalf of code that does not exist. Separately, a phase's inputs are its ARGUMENTS as much as its reads, and those had no record at all: `schema.mjs`'s own header said a sixth kind was cheap and a *rename* after data accrues was not, so `invocation` carries the entry point and the resolved parameters. Those are **allowlisted per skill**, because the trace is append-only and a credential written into it once cannot be unwritten — `FQPO_CDP_URL` (whose query string can carry a live devtools session token) and `QA_BROWSER_TEST_PASS` / `_PW_SESSION` / `_TEST_USER` / `_ENVS_JSON` are off both lists by name, and qa-browser-test traces environment NAMES only, never the urls and user slots in its `envs` tree. Driving the real writer through all 14 phases now yields 14/14 non-empty input sets and 14/14 invocation records, with a planted CDP token absent from the trace.
- **`--request-file` on both skills: the operator's verbatim request, and a producer for a field that had only ever had a consumer.** `task.raw_user_request_text` has been READ since it was written — `requestModel`'s `parseRawRequestText` mines it for the seed Confluence URL, the supporting issue keys, the research topics and the support-only policy — and written by nothing; `git grep` returned exactly two hits, that read and a comment. So the derivation ran on an empty string in every run ever made, and the operator's own words survived only as the pipeline's paraphrase of them in `request_requirements[].user_text`. A file rather than an inline argument because a real request is multi-line and full of quotes and URLs a shell mangles. The shared model lives in `lib/run-trace/operatorRequest.mjs` so both skills write an identical `run.json` shape and the dashboard needs one renderer; `report.mjs` carries it into provenance and the view model renders it verbatim beside its sha. **First capture wins**, which is correctness rather than preference: `applyRequestModel` re-derives routing from this text on every load, so letting a later invocation replace it would re-route a run already half-executed against the earlier one — a different later request is recorded as an amendment instead, because a changed ask mid-run is exactly what a later reader needs and must not become a silent no-op. A capture gap is never a pipeline fault: a missing or unreadable file is reported with its path and errno and the run continues, and the dashboard then says the prompt was not captured, carrying the reason, rather than showing a blank that would read as "this run was started with no instruction". **Not purely observational**, and this is the consequence to know: with a request file present `parseRawRequestText` finally has input, so a prompt naming a Confluence URL and a second issue key now seeds `seed_confluence_url` and `supporting_issue_keys` and thereby decides which agents phase 1 spawns. Explicit flags still win — both derivations are guarded on the field being empty — and a run without the flag behaves exactly as before.
- **Operator annotations, the one thing on the dashboard a human writes, and the reversal of `plans/2026-07-29-s9-minimal-dashboard.md` decision 2.** That decision cut `POST /api/annotate` on the gate *"annotations are only worth building once something consumes them"*; the reversal answers that gate in the same change rather than deferring it — the page renders them inline and `runTrace.mjs annotations` reads them from the CLI, so the store is never write-only. What replaces "read-only" is not "writable" but **bounded**: one route, declared in one `WRITE_SURFACE` constant, every other mutating method on every other path still 405, and the test that used to assert no write route now asserts exactly one, still by grepping the source so a second one fails the build. No PUT and no DELETE even on the annotate path — the store is append-only, so a correction is a new record with the same `annotation_id` (the row then says "revised 1×") and a removal is a new record marking it retracted; the log keeps every version while the fold shows current state. Annotations are stored **outside every run directory**, at `output/.annotations/<skill>/<feature>/<runId>.jsonl`: the completeness gate reads a run directory, the report's staleness is measured from its mtimes, and the artifact panel now walks it and counts what it finds, so a viewer that wrote into the thing it observes would change all three answers by being used — a test asserts the run directory is unchanged across a write, and they also outlive `prune`. The author comes from `git config` at the edge, never from the request: a client-supplied author on a localhost tool with no auth says whatever the client typed, which is worse than "unknown" because it looks like attribution.

### Changed

- **L0 aggregates by feature key, and gains three filters.** `crossRunIndex` groups by `` `${skill}|${feature}` ``, so BCIN-8194 arrived as two unrelated rows — qa-plan-orchestrator's plan run and qa-browser-test's execution of that plan — and an operator asking "what happened to BCIN-8194" had to know to look in two places and could not see them side by side. On the real tree, 40 skill×feature tracks collapse to 29 feature keys, 11 of them worked by both skills. The per-skill tracks are NESTED rather than replaced and metrics arithmetic stays per skill throughout: L1 prints "qa-browser-test 0/1 · qa-plan-orchestrator 2/4" rather than a summed population nothing on disk supports, because a plan run and a browser run against that plan are not two samples of one thing. `totals.features` keeps its old meaning — the index's skill×feature tally, which `runTrace.mjs index` also prints — and `feature_keys` is added beside it, because redefining a number both the CLI and the page report would make them disagree. The filters (feature key substring, skill, and status from the closed `RUN_STATUSES` vocabulary) compose and live in the query string so a filtered board stays shareable next to a `#deep/link`, and the count line always says `showing 19 of 29 feature keys · 24 of 56 runs match the filters` — a filtered board that did not say so would read as an empty tree. A status the reducer emits that the page's list does not know is appended rather than dropped: an unfilterable status is worse than an unfamiliar chip. Every existing deep link still means what it meant; the three-segment form is checked first so a shared run link lands on the run rather than on a differently-scoped page containing it.
- **The artifact panel shows the whole run directory, not only what was declared.** The ledger is built from `io` records alone, so it could only ever show what a phase declared: 26 files on BCIN-8194's pilot against **190** actually on disk, with all twelve spawn manifests, every `*.prompt.txt` sidecar, `drafts/`, `eval/`, `logs/` and the `.bak-*` files invisible in a tool whose entire job is to make a run legible. `tools/run-dashboard/runDirScan.mjs` walks the directory at the **server edge** and the result is passed into `buildRunDetail` as data — not stylistic, since `viewModel.mjs` is pinned pure by `tracePurity.test.mjs` so it can be pointed at a half-written run and at a fixture with equal confidence, and a walk inside it fails the build. Each row is labelled by how it is known — `declared` (an io record names it), `referenced` (an llm record names it: the agent prompt, the manifest, the subagent output) or `undeclared` (on disk, named by nothing) — with phase attribution wherever the trace supports it; on the pilot that is 26 / 23 / 141, each manifest attributed to the phase that dispatched it. A declared artifact the walk did NOT find is kept rather than dropped, because an output a phase promised and never wrote is the completeness gate's whole subject and deleting the row would delete the finding. Nothing is hashed: the ledger already carries the sha each phase recorded and `/api/artifact` serves the served bytes' sha on demand. Caps and blindness are reported — the first draft checked the entry cap only *between* directories, so a single large directory was walked to completion and reported as whole, which is exactly the silent truncation this panel must not do.
- **A phase's inputs on screen are now the three things they always were.** The panel showed declared input FILES only; it now shows the parameters the phase was called with, the files it declared, and the **agent prompts it dispatched** — the last recorded on the llm record since S5 and rendered until now only under "llm calls", where a reader looking for what a phase was *given* would never think to look. A run that predates invocation capture says why its parameters are absent rather than showing an empty table, which would state as measured fact the very thing nobody measured.

### Fixed

- **The async annotate route escaped the server's error boundary, and the oversized-body path turned a refusal into a dropped connection.** `handleRequest` was wrapped in a synchronous `try/catch`, so a rejection inside the one route that writes would have surfaced as an unhandled rejection on stderr with the client's fetch never settling — the exact silent failure the handler exists to prevent, on the newest and least-tested path. Both shapes are now caught. Separately, the body-size guard called `req.destroy()`, which kills the socket before the 413 reaches the wire: the client saw a dropped connection instead of the refusal and its reason, a silent failure produced by the code that was trying to report one. It now pauses, answers 413, and drops the rest of the upload after the response is flushed.

## [0.15.68.0] - 2026-07-29

### Fixed

- **The completeness gate counted a declared output that was LATER written as still missing, so the flagship traced run's headline verdict was wrong.** `traceEvidence` pushed onto `declaredOut` for **every** io record with `present === false`, and filtered only relocations — nothing superseded an earlier absence with a later presence for the same path. An attempt that RETRIED re-declares the same output on each round, so BCIN-8194's instrumented pilot carried **6** records for `qa_plan_final.md`, all `phase7::1 dir=out declared=true`: four `present:false` across the failed promotion rounds (10:06–10:11), then two `present:true` (10:27, 11:45). The gate reported the four and ignored the two, reducing to `completeness: fail` with 4 violations **on a file that is on disk with a matching sha** — four identical detail strings that were four records, not four paths. The fix is the argument `endedKeys` already makes across a stage boundary ("before a stage ends, 'the declared output is missing' is not yet a fact about the run — it is just where the pipeline currently is"), applied within one attempt that retried: `declaredOut` folds per `(key, path)` and keeps the last record's presence. A non-boolean `present` is "not recorded" and supersedes nothing, and the fold is per `(key, path)` rather than per path so one attempt landing an output never clears another attempt that did not. Scoped to this violation type deliberately — the others have no retry semantics. The pilot re-generated `fail`/4 → **`pass`/0**, and the dashboard's phase7 row lost its `4 outstanding` chip.
- **A JSON parse failure named no file, so phase 7's resume halted with a bare `SyntaxError` and nothing could say which artifact was bad.** BCIN-8194's pilot died 23 ms after the stage re-opened with `SyntaxError: Unexpected end of JSON input` — no path, no code, no `NEXT_ACTION`, while every other halt in that run named a path. An `ENOENT` guard (`readJson`) or a `fileExists` check (`assertRequestFulfillmentReady`, the resume's second call) covers ABSENCE and nothing else: a file that is present but EMPTY or TRUNCATED falls straight through into `JSON.parse` and throws where the reader is the last frame that still knows the filename. `lib/json-io.mjs` gained `parseJsonNamed`, which names the path and byte count, separates empty (a dispatched step has not written it yet) from truncated (a cut-off write), quotes the parser's own reason, and carries `JSON_PARSE_FAILED` — the same shape as `assertScenarioResultShape` (v0.15.66.0). It **extends** `SyntaxError` rather than replacing it, because `xfReservoirCategorize`'s `isParseError` classifies on `instanceof SyntaxError`. `readJson` routes through it, so all ~203 call sites gained attribution, as did `requestFulfillmentTracking`'s three raw parses. Note for the record: the trace does not support "the resume read the classifier's output" — the failure precedes the `prompt_sidecar` step the classifier dispatch emits, so it happened before the prompt was built. Which file it was is exactly what the bare error destroyed.
- **Two refusals printed a class label where they used to print the whole finding.** `error.code || error.message` is the right idiom for an fs error — `ENOENT` and `EACCES` ARE the fact — and exactly wrong for a parse failure, whose code is a class label and whose message carries everything. Adding a code therefore made `stickyFlag.mjs` and `validationHistory.mjs` report `run.json is unreadable (JSON_PARSE_FAILED)`, dropping the path, byte count and empty-vs-truncated at the one channel that reports a dead trace channel. Both now use `describeReadFailure`, which picks the informative half of each. `parseJsonNamed` also decodes a Buffer and names a caller bug instead of throwing the naked `TypeError` it exists to remove, and sizes the content only on the failure paths so a successful read no longer pays an O(n) UTF-8 scan for a sentence nothing throws.
- **Two dashboard guards raised by the S9 adversarial review, both unreachable from anything the pipeline writes.** A phase's `standing` and its recovery sentence are decided by POSITION in the attempts list, and a hand-edited `run_report.json` is served verbatim: out-of-order attempts crowned the wrong "final", and a repeated number produced *"…on attempt 2, 0 on attempt 2"* — a transition narrated from an attempt to itself. `phaseRow` now folds by attempt number and sorts ascending, exactly as `attemptsFromCost` does, so a pipeline-written report passes through unchanged. The fold reads only a number, or a string that is one: coercing would have made the guard its own silent deletion, because `Number(undefined)` is NaN and a Map treats every NaN as ONE key — three attempts would have rendered as "its single attempt" with their failures, gates and artifacts gone. Separately, `buildL0` reached for `.map` on `index.features` while every other list in the module goes through `list()`.

## [0.15.67.0] - 2026-07-29

### Added

- **`tools/run-dashboard/` — the S9-minimal run-trace dashboard, a localhost read-only viewer over the S6/S7 reducers.** It computes nothing new: S6 already reduced each run's trace into `run_report.json` and S7 reduced the run tree into the cross-run index. What it decides is what a row SAYS, and that is the entire step. `phase5a` on BCIN-8194's instrumented pilot failed 3 gates on attempt 1 and passed 17/0 on attempt 2 — rendered as *"3 gate failures"* that is a broken run; rendered as *"recovered on attempt 2 of 2 — 3 gate failures on attempt 1, 0 on attempt 2"* it is the review loop doing its job. The second is what happened, and `stageRollup.mjs` already carried the rule ("a stage's outcome is its LAST attempt's, because reporting the failure as the stage's outcome would make every recovered run read as broken") with nothing rendering it. The misreading it prevents has already cost real time on this project. Three tallies are computed and **never summed**: recorded errors are history (10 on the pilot, every phase that recorded one went on to close), outstanding completeness violations are still true at finalize (4, all phase7), and failures are phases whose last attempt ended failed (0). A dashboard that added them would print 14 — a number nothing on disk supports. `not_run` is likewise not a failure and is not coloured like one: phase4c renders with the committed Phase-Loop Truth Table's own reason ("conditional, exhaustive mode only", drift-guarded against `PHASE_ORDER`) rather than the dashboard asserting a `drafting_mode` causal link the trace never recorded. L0→L3 over all 14 phases; `lib/run-trace/dashboard/viewModel.mjs` is pure and inside the `tracePurity` closure, so the page is a reproducible function of the report plus the index and pointing it at a half-written run is the same operation as pointing it at a fixture. Cut per `plans/2026-07-29-s9-minimal-dashboard.md`: `POST /api/annotate` (decision 2 — the parent plan's own blind spot 8 says annotations are worth building once something consumes them, and no `lib/eval-harness` consumer exists across four handoffs), and run-vs-run subtraction (decision 5 — n=2 per feature across two different git shas). No LLM in any path; every label, pill and verdict is computed by code. Read-only is structural, not conventional: mutating methods answer 405 and a test greps the server source, so a route added later fails the build rather than passing unnoticed. `/api/artifact` is the only route reading arbitrary bytes and is realpath-confined to the run directory, answering **403** rather than 404 — "no such file" would hide the attempt.

### Fixed

- **The sticky trace-write-failure flag never reached `run_report.json`, so a run that lost trace lines to a full disk reduced to a clean board.** `stickyFlag.withTraceWriteFailure` writes ONE OBJECT (`{count, first_failed_at, last_failed_at, last_reason}`); `reportIo.mjs` gated the read on `Array.isArray` alone, so the flag recording *"the trace could not be written"* was discarded by the very reducer that exists to report it — `trace_health.write_failures` was structurally always `[]`. Found by S9 building the first view that consumes the field, and fixed here rather than shipping a health banner hardwired to "healthy": both shapes are now accepted (the array form so an older `run.json` still reads, the object form because it is what the writer produces), and the dashboard renders the result as a banner stating that every count below is a floor rather than a total. No committed report changes — every run on disk has an empty flag.

## [0.15.66.0] - 2026-07-29

### Fixed

- **A campaign's execution route is derived from its master surface instead of defaulting to `browser`.** `resolveRoute` in `executionCampaignGrouping.mjs` checked `scenario.route` → a `Route:` line → `fixtureRow.execution_route` and then hardcoded `return 'browser'`. BCIN-8194's fixture rows carried no `execution_route` at all, so all 23 execution units shipped `route: browser` — including nine whose `master.surface` reads `Android-Subscription` / `iOS-Subscription`. None could be dispatched, five were P1, and closing the run took two human-approved run-accounting gate waivers. The route cannot come from the fixture row: `DSH_SnapshotCapable` backs that run's Library, Android AND Apple-mobile campaigns at once — one object, three routes. What varies is the SURFACE, so `resolveCampaignRoute` now derives it from the campaign's MASTER coordinate (the one v3 dispatches first and unlocks canaries behind), resolved in `buildCampaign` after `selectMasterCoordinate`. An explicitly declared route still wins; an unregistered platform throws rather than defaulting. The platform → route table is registry DATA at `references/platform-execution-routes.json` (loaded by `lib/execution/platformRoutes.mjs`), not logic: a new delivery client gets a route by editing `references/`, the same accretion path a new surface token takes, and `scripts/lib/` is under the `noFeatureCoupling` guard whose token list contains the platform names. Auditing every contract and manifest on disk found the silent default hid more than the pilot saw — 8 mis-routes in BCIN-8194's first plan run, **17** in its second (11 mobile, 3 `Workstation` masters routed browser, and 2 `Library-SubscriptionList` campaigns declared `route: manual`, the REVERSE error), and 2 in BCIN-8337, a different feature. The schema now also rejects a route that contradicts its master surface, which is the only thing that catches that reverse case.
- **`run.sh` answers a verb's usage error in under a second instead of ~10.** Sourcing nvm was measured at **10.49s** on the reference host — not the ~0.38s the `#374` note assumed — and it sat above every direct verb's argument validation, so `prep-batch` with no runDir spent ten seconds before printing one line of bash. Test suites spawn those usage errors under a 15s `spawnSync` timeout; a timed-out `spawnSync` returns `status: null` and an EMPTY stderr, so `expect(r.status).not.toBe(0)` still passed while the message assertion failed with `expected '' to match /requires a runDir/` — the whole of the "empty stderr where an error message is expected" symptom, and why the failure count moved with machine load. The runtime now loads only where a node process is about to start, and nvm itself is the FALLBACK: when PATH already carries a node satisfying `.nvmrc`, sourcing it changes nothing and is skipped (the probe costs ~0.4s). Usage errors 10.38s → **0.75s**; the node path 7.12s → **1.44s**. Guarded by `tests/bash/run-sh-verb-usage-no-nvm.bats`, whose third and fourth cases pin the complement — every invocation that DOES reach node still gets a runtime, including with node stripped from PATH.
- **The report builders no longer die on a malformed `result.json` with an unattributable `TypeError`.** Stage 8 crashed 31ms into its first attempt with `(r.observations || []).map is not a function` — a hand-written seed whose `observations` was prose rather than a list — costing ~15 minutes to reopen the stage and re-dispatch the summarizer. `|| []` guards the ABSENT case and nothing else: a present-but-wrong type passes straight through and throws one line later, at a call site that has no idea which file it came from. Both the final-report and re-verification builders now read every `scenarios/<unit>/result.json` through `assertScenarioResultShape`, which names the file, the field, both types, and carries a `SCENARIO_RESULT_MALFORMED` code. Hand-written seeds are a supported operator move, so the check has to say which one is wrong.

### Added

- **`record-manual-gate <runDir> --unit-id <id> --verdict <pass|fail|blocked|unsupported> --reason <text> --approved-by <who>`** closes ONE `manual_required` unit with attributed off-browser evidence. It is the other half of the routing fix: once a mobile/Workstation/manual master is routed honestly, `GATED_ROUTES` freezes its campaign `manual_required`, which is in `V3_COMPLETION_BLOCKERS` — `v3ExecutionDispatch` says "record the manual gate result before completion" and, until now, nothing could. Deliberately NOT `reingest-unit`: that verb re-reads a unit's own `result.json`, which a browser executor writes; a manual gate has no executor and no `result.json`, only a human's account of what they did off-browser, so conflating them would let any unit be hand-passed while looking like a normal execution result. Refuses a unit whose frozen `initial_status` is not `manual_required`, a unit absent from the manifest, a non-terminal verdict, and a missing `--reason`/`--approved-by`. Recorded at `attempt: 0` like a derived event so a real result supersedes it; append-only, so a verdict can be revised and both stay visible.
- **`run.sh` now serves the coverage-contract v3 operator verbs** (`waive-gate`, `record-manual-gate`, `reingest-unit`, `reset-dependency-classification`). SKILL.md had documented `run.sh waive-gate <runDir> …` while `run.sh` implemented no verb dispatch at all, which BCIN-8194's operator discovered mid-run. The docs also cited `p0p1FixtureBlockMax` as a gate id — that is a metric key `addWaiver` rejects; the ids are `initial_amplification`, `realized_amplification`, `p0p1_fixture_block`, `total_fixture_block`. Both docs now carry a real, copy-pasteable invocation.
- **`reference/coverage-contract-v3-propagation.md`** — `failure_kind` is a propagation DIRECTIVE, not a cause: the value chosen decides what ELSE gets blocked, ingestion ORDER changes the answer, and `selectRunnableUnits` withholds every P2/P3 unit while any P0/P1 is pending. Documented nowhere until now.

### Changed

- **`domain-skills/library/subscriptions.md` became `subscriptions/`, an index over eleven sub-topics.** The BCIN-8194 inbox held 36 entries bound for a file already at 532 lines against a ~200-line topic ceiling. `TODOS.md` records what promoting into an over-ceiling file does — the BCIN-8337 run rebuilt a 152 KB monolith from 83 findings, three times, because `write-meta` re-runs the findings sync on every unit commit. So the Topic Growth Rule is applied FIRST, in the same change: sections were partitioned verbatim, no section rewritten or dropped, and every inbound link repointed. The 12 non-subscription entries went to their declared destinations; two of those files are new. No consolidated file exceeds 250 lines.
- **`QA_APP_URL` and the Stage-6 lane variables are in `.env.example`.** `ensure-lanes-authed` exits `Missing required config: QA_APP_URL` before touching a lane, so Stage 6 parallel dispatch cannot start without it, and it is not derived from `QA_LIBRARY_DEFAULT_URL`.

## [0.15.65.0] - 2026-07-29

### Fixed

- **`qaSkillDocumentationDiagrams.test.mjs` no longer pins `docs/recent-qa-skill-enhancements.html` to a document structure that stopped existing a day after the test was written.** PR #410 intentionally rewrote that report from a metric-dashboard format into a per-PR causal-chain trace, dropping the old section headings (`Executive Summary`, `Capability Timeline`, `Benchmark Health`, etc.) and removing its only `<svg>` diagram — but the test (added in PR #404, the day before) was never updated to match, so two of its assertions failed deterministically on every run. Verified this was a stale test, not a source regression: every claimed old marker is genuinely absent from the current file, the rewrite's rationale is fully documented in its own commit message, and none of the current 15 section headings match the old contract. The marker list now asserts 15 of the document's real section headings — including all five causal chains (`Chain A`–`Chain E`) and the diagnosis section, which are the "evidence" the test's own name promises — each individually verified present via `parseHtml`/jsdom before being written, not just `grep`. The now-inapplicable `.contract svg` responsive-scaling check was dropped from the second test's array (confirmed zero `<svg>` elements remain in that document); the other five documents in that check still have real diagrams and still pass.

## [0.15.64.0] - 2026-07-29

### Fixed

- **qa-summary phase 4 no longer spends a review round on a refactor pass that changed nothing.** PR #463 made a `return phase4` verdict dispatch a `qa-summary-refactor` subagent gated on a completion marker (`context/phase4_refactor_summary.md`), but that marker only proves the pass *ran*. A pass that wrote the marker over an untouched draft still bought a full review round, which re-flagged the identical findings — three of those exhaust `MAX_ROUNDS` with the draft never fixed. This was the residual PR #463 consciously deferred and tracked in `TODOS.md`. `emitRefactorSpawn` now hashes the draft (SHA-256) and records `task.phase4_refactor_draft_digest` *before* persisting any round state; the `refactor_requested` re-entry re-hashes and BLOCKs (exit 2) on a byte-identical draft, leaving `review_status` and the round counter intact so re-running `phase4.sh <key> <run-dir>` (no `--post`) re-dispatches the refactor. Hashing before the state write also turns a missing draft into a clean BLOCK instead of a burned round, which is why `emitRefactorSpawn` now owns the dispatch's single `task.json` write. The step-1 resume re-emit re-baselines against the current draft, so a second pass cannot satisfy the check for free against a stale digest; runs dispatched before this guard carry no digest and warn on stderr rather than blocking, keeping in-flight runs moving. An unreadable draft path now reports its actual cause (`EISDIR`/`EACCES`) instead of claiming the file is missing. Whether the refactored content is *correct* remains the reviewer's judgement on round N+1 — this closes the mechanical no-op only. The subagent prompt and both `qa-summary-refactor.agent.md` mirrors now state that the draft must actually change.

## [0.15.63.0] - 2026-07-29

### Fixed

- **defects-analysis Phase 5 no longer routes a combined generate+self-review task through the report-only `qa-reviewer` agent.** `build_report_spawn_manifest.mjs` hardcoded `agentName: 'qa-reviewer'` on a prompt titled "Report Generation + Self-Review Task" that asks the dispatched agent to both write `<runKey>_REPORT_DRAFT.md` and self-review it — but `qa-reviewer`'s contract is report-only ("Write findings only — do NOT edit the draft file"), shared with qa-plan-orchestrator's phases 5a/5b and qa-summary's phase 4. Git archaeology traced this to a one-line regression (`3938c037`): `agentName: 'qa-reviewer'` was bolted onto a combined-task prompt that predates `qa-reviewer`'s existence and was never rewritten to be report-only. Reverted by dropping the field so Phase 5 dispatches as an unrestricted general-purpose agent, matching how it worked before the regression and how qa-summary's phase 3 already does the same combined generate+self-review shape. Regression-tested in `build_report_spawn_manifest.test.mjs`: asserts the manifest never names a report-only-contracted agent while its prompt still asks for the draft, cross-checked against the real `.claude/agents/qa-reviewer.agent.md` contract text (plus a byte-identity check against its `.github/agents/` mirror, since the default `SUBAGENT_RUNTIME=copilot` dispatches from there).

## [0.15.62.0] - 2026-07-29

### Added

- **S7 of the run-trace plan: a cross-run index, an eligibility floor, and a `prune` verb** (`lib/run-trace/{eligibility,crossRunIndex,indexIo,prune}.mjs`, `lib/run-trace/cli/runTrace.mjs`). Plan: `plans/2026-07-26-run-trace-observability.md` revision 3.
  - **The index enumerates run DIRECTORIES across every skill and feature** and joins each to its durable record. Its one rule is that listing and aggregating are different acts: every run is listed, only eligible runs are aggregated, and an excluded run shows its verdict instead of going missing. Enumerated by directory listing and never through `latest` — that pointer is written only on finalize, so following it would hide every mid-flight and abandoned run, which are the ones worth seeing.
  - **What an `unknown` fingerprint may contribute to, decided explicitly.** Four run directories predate S0's provenance stamp, so they carry no VERSION and no git sha and fingerprint to the sentinel. The sentinel is a STRING, so `'unknown' === 'unknown'` is true — a plain group-by would file the two pre-S0 BCIN-8194 runs, seven days and an unknown number of generator versions apart, as ONE cohort, and print that assumption in the shape of a finding. So an unknown fingerprint may contribute to **presence** (being listed, its status, its gate verdict, triage, its own `run_report.json`) and to **nothing cross-run**. `classifyComparability` maps it to `cohort_key: null`, which no group-by can collapse. Confirmed against the real tree: the two stamped BCIN-8194 runs share a version but differ in git sha, so they form two cohorts of one rather than one cohort of two, and the two unstamped runs form none.
  - **Two axes kept apart.** Metrics eligibility is the version floor — may this run's NUMBERS enter an aggregate. Comparability is the fingerprint — may this run be GROUPED with another. A stamped version with an unreadable git sha passes the first and fails the second; collapsing them would either drop a measurable run or invent a cohort for it. `unstamped` and `below_floor` also stay distinct: one is a configuration outcome, the other is forward-only and no floor change can fix it.
  - **`prune` is the only deletion path, and it is a dry run by default.** It refuses the run `latest` names, refuses any unfinalized run (live or abandoned — an abandoned run is the finding, not the debris), and refuses when there is no pointer to check against. It removes the run directory only; the durable record survives, so a pruned run keeps its numbers in the workbook. "Never auto-delete" stays enforced by there being no reaper rather than by a dialog.

### Fixed

- **Five defects in the above, found by the pre-landing and adversarial reviews before it landed** — all five are the same class, and it is the one this plan exists to remove: an absence of evidence reported as evidence of absence. Regression-tested in `lib/run-trace/tests/indexHonesty.test.mjs`.
  - **The default invocation filed every live run as `abandoned`.** The pure reducer takes `now` as a parameter so it can be replayed; the CLI forwarded `null`, and `classifyRunStatus` returns `abandoned` whenever it cannot read a clock. A run started one second earlier reported `abandoned` — inverting the plan's central point on the one path no test covered, because every CLI test passed `--now` explicitly. The CLI is the I/O edge and now supplies the real clock; `--now` still overrides so reports stay reproducible.
  - **An unreadable `run.json` was reported as `unstamped`, with a reason that was FALSE.** A run whose `run.json` is present and stamped `0.15.56.0` but unreadable (EACCES, or truncated) collapsed into the same row as a pre-S0 run, carrying the reason "run recorded no version … cannot be reconstructed from git" — telling the operator a `chmod` away problem was a permanent one. `runRegistry.listRuns` had already separated the two cases and the index discarded the distinction. Now a distinct `ELIGIBILITY.UNREADABLE` verdict whose reason names the real, fixable cause.
  - **A blinded directory walk read as an empty tree.** `chmod 000` on `output/` produced "NO_RUNS_FOUND … matched" and exit 3 — a clean board reported because the tool could not look. ENOENT is now the only error treated as a real answer; anything else is collected into `walkErrors`, printed, and exits 4. Fixed at three levels: the skill directory, the feature directory, and `runs/` itself, where `listRuns`'s bare `catch { return [] }` still swallowed it after the first two were closed.
  - **`prune` deleted the run its `latest` pointer named.** `readLatestPointer` only trims, so a pointer repaired with `>>` instead of `>` reads back as `"r2\nr1"` — a string equal to no run id, so the `latest === target` guard passed and `prune --run-id r2 --yes` removed the pointee, leaving a dangling pointer for `publish.sh`, qa-summary and `parseQaPlan`. Reproduced, then closed with a `LATEST_MALFORMED` refusal on any interior whitespace. Refusing rather than taking the first line, deliberately: guessing right 99 times does not pay for deleting a baseline once. The underlying shared primitive is recorded in TODOS.md rather than changed as a rider.
  - **`--json` exited 0 where the table exited 4** on identical state, handing any CI consumer a clean board; and `partitionByEligibility` crashed on a cohort key named `__proto__` — unreachable from disk today, but it is an exported pure API.

## [0.15.61.0] - 2026-07-29

### Fixed

- **qa-summary phase 1 destroyed already-merged Confluence design content on re-entry** (`skills/qa-summary/scripts/lib/planner-artifacts/phase1.mjs`). `runPhase1`'s main-mode path unconditionally re-derived and overwrote `context/background_solution_seed.json`/`.md` on every invocation, with no guard for a run that had already completed `--post` (`task.phase1_step === 'feature_context_done'`). Reproduced live on BCIN-8337: `--post` correctly merged the Confluence design doc into the seed, but a second, accidental re-entry into phase 1 main mode (`orchestrate.sh` re-invoked instead of driving `phase1.sh --post` directly) reset the seed to empty and regressed `phase1_step` back to `'feature_context_spawned'` — the published QA Summary shipped with Section 2 ("Background & Solution") stuck at `[PENDING]` even though the source content was sitting unused in `context/feature_design.json`. Main mode now short-circuits (`PHASE1_ALREADY_DONE`, exit 0) once phase 1 has completed, and — closing the narrower window where a crash mid-`--post` leaves `phase1_step` at `'feature_context_spawned'` before the seed can be marked done — any re-derivation now preserves already-persisted non-empty seed content instead of blindly overwriting it, reusing the existing `mergeFeatureDesignSeed` merge semantics.

## [0.15.60.0] - 2026-07-29

### Fixed

- **`qa-summary` phase 6: a relative `run_dir` argument to `phase6.sh`/`phase6.mjs` crashed the Feishu notification with a doubled-path ENOENT.** `phase6.mjs` spawns `notify_feishu.mjs` with `spawnOptions.cwd = runDir` and the *same* (possibly-relative) string as `argv[1]`; when `run_dir` was relative, the child's `process.cwd()` was already the run directory by the time `main()` ran, so `updateRunJson`'s `` `${runDir}/run.json` `` re-joined it a second time (`<run-dir>/<run-dir>/run.json`) and the write threw `ENOENT`, silently swapping a real Feishu send failure for a confusing path error in `run.json`'s `notification_pending.last_error`. `phase6.mjs` now resolves `runDir`/`finalPath` to absolute once, before spawning, so the child never has to guess; `notify_feishu.mjs` additionally exports `resolveNotifyFeishuRunDir`/`resolveNotifyFeishuFinalPath` as defense-in-depth for standalone invocation, normalizing `./`-prefixes and trailing separators before the cwd-suffix match. This also transitively fixed a latent instance of the same double-join in `resolveNotifyFeishuDotenvPath`'s repo-root marker walk, previously masked because its regression test only ever exercised an already-absolute `run_dir`. `orchestrate.sh`'s default `run_dir` is always absolute, so the normal end-to-end flow never hit this — only a manual/resume `phaseN.sh <key> <run_dir>` invocation with an explicit relative path did.

## [0.15.59.0] - 2026-07-29

### Fixed

- **The four upstream defects the BCIN-8194 gating backtest surfaced, landed before the stratified-5 so none of them is paid five more times.** Full detail in `docs/handoffs/2026-07-29-bcin-8194-upstream-fixes.md`; the backtest itself is `docs/handoffs/2026-07-28-bcin-8194-backtest.md`.
  - **A traceability row must carry exactly one `change_id`** (`context/traceabilityRowContract.mjs`, new). `context/github_traceability_BCIN-8194.md` held the literal cell `PR-16224 + PR-16279`. `parseTraceabilityChangeIds` reads a whole cell as ONE id, so both real ids went missing from the frozen evidence inventory — and the run only noticed **three phases later**, when the spine's legitimate `evidence_ids: ["PR-16224"]` failed the phase-5a fixture-feasibility gate, which named the spine value rather than the row that broke it. Rejected now at phase-1 post-validation as a code-2 halt, where the cause is still on screen, and the phase-1 GitHub prompt gained the matching rule so the agent does not write one. `parseFirstTableCells` moved into the new pure module with it (copying it would have left two parsers for one column) and `fixtureFeasibilityGate.mjs` imports the physical home, because the qpo-ratchet rejects a re-export facade.
  - **Phase 5a's no-diff gate baselined on the wrong file** (`draftPaths/draftPathResolver.mjs`). The map sent `phase5a -> phase4b`, but phase 4.5 (the XF audit) sits between them and INJECTS scenarios — so a phase5a draft nobody touched still "differed" from phase4b by the injected scenario and the gate passed vacuously. In the backtest phase 5a closed `PHASE_5A_COMPLETE` on a byte-identical draft (all three drafts shared md5 `bbf0a652…`) with a `return phase5a` disposition standing, carrying five blocking findings — including a P0 value misbinding — into phase 5b, which caught it only because ITS baseline was the identical file. phase5a now resolves its baseline from the ACTUAL artifact on disk, exactly as phase4b already resolved phase4c.
  - **A phase-7 objects-manifest livelock** (`objectsManifestEmitter.mjs`, `final/phase7PlanPromotion.mjs`). `emitObjectsManifest` deletes `objects_to_create.json` whenever it is older than the plan; at the finalization-companion step that plan was `qa_plan_final.md`, which `promoteAndWriteFinalPlan` had just rewritten on the same pass (and `normalizeManifestFile` had rewritten the manifest just before it). The manifest was stale **by construction**, deleted, and the classifier re-dispatched forever — reproduced on three consecutive passes. Staleness is now judged against a `baselinePath` that defaults to `planPath`, so every other caller is unchanged, and the companion step passes the phase's own input draft.
  - **The dep-classifier keyed `scenarios[]` by an invented id** (`objectsManifestPrompt.mjs` and both `qa-dep-classifier.agent.md` mirrors). `executionCampaignGrouping.mjs` resolves a scenario's fixture by TITLE first; both instruction surfaces said "by ID" and the agent definition's schema examples literally showed `["scenario-08", "scenario-10"]`, so the classifier invented `scenario-01..81` and 9 P0/P1 campaigns came back `fixture_binding: "unbound"`, refusing promotion. Three facts now stated in both places: the title is the join key; most scenarios inherit their fixture through a `From Common Setup CS-N` reference (of 29 unbound scenarios, **zero** named one directly); and only `strategy_objects` reach the execution contract, so a P0/P1 scenario listed solely under `environment_prerequisites` stays unbound — which is not licence to reclassify a real account/environment/build.

- **Seven findings from the pre-landing review of those four fixes**, each verified before acting. A present-but-unreadable traceability artifact reported clean (`fileExists` is `access(F_OK)`) and now fails closed — that degradation reproduced the very defect the gate exists to kill. A stale or zero-byte `phase4_5` draft could win as phase 5a's baseline, because `phase4_5` is not in `ROUND_TRACKED_PHASES` and `shortCircuitXfAudit` guarantees no draft mutation when the lane is off; an interposed draft must now be non-empty and at least as new as the phase it interposes on. The change-id tokenizer was wrong in both directions: it missed `PR-16224 + 16279` and `16224 + 16279` entirely, and it falsely rejected a repeated id, a date or build number, and a GitHub-verbatim link whose short SHA prefixes the full one — each false positive would newly halt a healthy run. `baselinePath` no longer silently falls back for `''`/`null`, and a missing baseline counts as stale rather than being swallowed into a skipped manifest.

### Added

- **A direct test for `finalizeSpineContract`'s `siblingPlansDisabled() ? null : manifest` branch** (TODOS.md "## Tests"). The predicate and the prompt block were covered; this call site — the switch that makes an `FQPO_NO_SIBLING_PLANS` run legible, where an uncited selection is the switch working rather than evidence ignored — was exercised only end to end. Four cases, mutation-checked: replacing the call site with a bare `siblingManifest.manifest` turns the flag-on case red.

## [0.15.58.0] - 2026-07-29

### Fixed

- **Three defects that made Stage-6 lane dispatch unusable, found by the BCIN-8194 traced pilot.** The first run to exercise Stage 5/6 dispatch end to end on a live browser (`output/qa-browser-test/BCIN-8194/runs/20260728T100433Z-e4466533/`, env `tec-l-1183620`). Each was invisible to the 4400+ existing tests; together they made `ensure-lanes-authed` **incapable of ever returning `authed`**, and the shared browser session unusable on macOS.
  - **Session names blew the macOS socket-path cap** (`sessionName.mjs`). Run-scoping (`<feature>/runs/<runId>/`) moved the basename from an 8-12 char feature key to a 25-char run id, so `qa-<basename>` became 28 chars and lane names 31. The socket path is `$TMPDIR/pw-<id>/cli/<16hex>-<name>.sock` against a 104-byte `sun_path` cap, leaving ~17 chars for the name. It fails as a SILENT half-failure: `open` dies with `listen EINVAL` and registers nothing, yet `playwright-cli list` still REPORTS the name while every subsequent command answers "is not open" — so it reads as a flaky browser rather than a naming bug. Under a `<feature>/runs/<runId>` layout the name is now derived from the FEATURE KEY, the short stable identity used before run-scoping; the run boundary already forbids two unfinalized runs per feature, so it cannot collide. Any other path shape keeps the basename, so non-run-scoped callers are byte-identical. `skills/strategy-test/interaction-skills/named-session.md` had documented the ~17-char ceiling that this violated.
  - **Login fills targeted a hidden form** (`ensureLanesAuthed.mjs`). The Library login page serves three forms at once — `#loginForm` plus the hidden `#miscLoginForm` and `#changePwdForm` — so a bare `input[name=username]` matches 3 nodes and `input[type=password]` matches 5; measured live, `#loginForm`-scoped matches exactly 1 each. Unscoped, the fill landed on a hidden form and every lane returned "still on a login page after the auth attempt", which is indistinguishable from a bad password and therefore burns the ~5-attempt MSTR lockout budget chasing a selector bug. A known-good `mstr1` failed here while authenticating normally through the documented flow. `interaction-skills/login.md` already documented the trap and the fix.
  - **The href verifier never parsed its own input** (`ensureLanesAuthedPlan.mjs`). `playwright-cli --raw eval` serializes the return value as JSON, so a string href arrives QUOTED (`"https://host/app"`). `new URL()` throws on that, so `classifyLaneOrigin` reported `final href is not a valid URL` for EVERY lane, including lanes that had authenticated perfectly — the verb could never return `authed` at all. `unwrapEvalString()` unwraps it, falling back to the trimmed raw text so a future plain-string CLI output does not become a new silent failure. Extracted to the plan module because it is pure and the qbt ratchet has no accept-growth verb.
  - **Why CI never caught any of it:** the unit stub emitted a BARE href where the real binary emits a JSON-quoted one. Correcting the stub to the real shape turns the suite red without the production fix, so the regression is now pinned by the test rather than by a comment. Verified: 4413 qa-browser-test tests pass, `ratchet:qbt` clean, and against the live environment lane auth went **0/5 to 5/5 `AUTHED` in `mode: parallel`**.

### Changed

- **`QA_APP_URL` is documented as a required variable** in qa-browser-test's env table. `ensure-lanes-authed` calls `requireConfig(envInfo, 'QA_APP_URL')` and does NOT derive it from `QA_LIBRARY_DEFAULT_URL`, so without it the verb exits `Missing required config: QA_APP_URL` before touching a single lane and Stage 6 parallel dispatch cannot start — while the variable appeared in neither SKILL.md nor `.env.example`.
- **SKILL.md now states the session-name and `TMPDIR` budget, and the lane/fixture ownership conflict.** The per-unit manifest env re-points `TMPDIR` at a ~155-char scratch path, which blows the same 104-byte cap regardless of session name, so every `playwright-cli` call in a unit must run under the saved real `TMPDIR`. Separately, the documented bootstrap guard `grep -qw "$QA_BROWSER_PW_SESSION"` false-positives against lane names because `-` is not a word character, so `-w` matches inside `qa-BCIN-8194-w1`.
- **Stage 5 creates fixtures as `QA_LIBRARY_DEFAULT_USER` while Stage 6 lanes authenticate as `QA_LANE_<k>_USER`.** For per-user object types — subscriptions above all — the run's own fixtures are then INVISIBLE from every lane, and a unit sees an empty list rather than an error. Observed on the pilot: units on lane `w1` (`ai-admin-1`) could not see a single `mstr1`-owned subscription the run had just created and verified. Documented with the required verdict (report `blocked` naming the mismatch; never `fail`, and never silently substitute a visible fixture); prefer `QA_BROWSER_LANES=1` for per-user plans until it is reconciled.

### Notes

- **The run-trace PILOT is done for its trace goals.** 184 trace records where the legacy run had zero — 93 `stage`, 40 `io`, 40 `step`, 11 `llm` — across all eight stages, with 9 units carrying the B2 grain (one at `execution`), so the X1 workbook's `Units=0` is fixed. The completeness gate reads `pass, 0 violation(s)` against the legacy run's `fail, 10 violation(s), untraced_stage`. Coverage-contract v3 `enforce` ran live: contract validated and digest-checked, manifest frozen at 20 campaigns / 23 units / 68 checks. The run is NOT finalized — 13 of 14 browser-executable units remain, and the planner routed 9 mobile units (6 Android, 3 iOS, 20 of 68 checks) as `route: browser`, five of them P1, which makes the frozen `p0p1FixtureBlockMax` unsatisfiable without a `waive-gate`. Full detail in `docs/handoffs/2026-07-29-bcin-8194-traced-pilot.md`.
- **28 durable findings** captured by the pilot's Stage-5 units and synced into `skills/strategy-test/`, including a genuine `PRODUCT_GAP`: bursting stayed hard-disabled even on purpose-built content carrying `Customer Email` on PageBy, because the Library dashboard editor exposes no page-by/group-by surface at all — so the P1 bursting round-trip (risk_81bc704e) has no reachable fixture on this build.

## [0.15.57.0] - 2026-07-28

### Fixed

- **The phase-0.5 UX preflight no longer gates a `--reuse-evidence-from` run on a Figma session it does not need.** `decidePreflight` keyed only on (figmaUrl, live probe, allowProvisional) and never asked whether the evidence was already on disk, so the BCIN-8194 gating backtest halted `HALT_UX_PREFLIGHT` while holding 25,509 bytes of `figma_metadata` carried forward from the 2026-07-17 run. Both escapes damaged the artifact rather than fixing it: clearing `seed_figma_url` makes the gate skip but drops the `UX / Figma` provenance row from `finalPlanHeader`, so the finished plan stops citing the design it was built from; `--allow-provisional-ux` stamps `figma-pending` on a plan whose figma evidence is complete. `isCarriedForwardUxEvidence` requires BOTH the reuse manifest's `families_reused` claim AND non-zero metadata bytes — either alone would be a silent-degrade backdoor letting a stray or zero-byte file buy a pass past the auth gate. `runPhase0_5` short-circuits BEFORE `probeUxAccess`, which dispatches a subagent by throwing `OrchestratorSpawnSignal`, so checking after it would still stop the run for a dispatch it does not need; the pass records a traced step so a gate that stops firing stays visible in `run_report.json`. All five stratified-backtest features reuse evidence and would have hit this.

### Added

- **`FQPO_NO_SIBLING_PLANS` withholds sibling-plan evidence from the phase-2.5 resolver.** Off by default. A selected sibling generation is ~19 page/XMind artifacts the resolver reads in full before writing a single dimension; the switch drops the BCIN-8194 resolver prompt from 14,880 to 7,594 chars. Implemented as a switch rather than a removal — the sibling subsystem spans ~15 modules plus its own provenance validators, digest gate and manifest contract, and other features still consume it. Two sides move together: suppressing only the prompt would leave `validateSiblingConsumption` looking at a manifest with selections and no citations, which is exactly `SIBLING_EVIDENCE_NOT_CITED`, so `finalizeSpineContract` nulls the manifest for that check when the switch is on — the same path a generation with no selections already takes. The default lives in `buildSpineResolverPrompt`, not its callers: there are three call sites, and threading it through `siblingSpineGate` alone left `resolveOrDispatchSpine` — the no-spine-yet path — silently re-emitting a byte-identical prompt. The withheld block says WITHHELD and names the count, never "none selected", so the resolver can tell absent evidence from withheld evidence instead of going to look for the directory itself.

### Notes

- The BCIN-8194 gating backtest finalized on this pipeline — 81 scenarios, 14 canonical top layers, `stages_untraced` 0 against 13 on both pre-instrumentation runs, risk traceability 24/24 direct, and phase 7 verified end to end for the first time. Outcome, twelve operator deviations and the four upstream fixes it surfaced are in `docs/handoffs/2026-07-28-bcin-8194-backtest.md`.

## [0.15.56.0] - 2026-07-28

### Added

- **run-trace B1–B4 and X1 for qa-browser-test: stage instrumentation, a unit grain, converted silent failures, the reducer, and one cross-run workbook over BOTH skills.** Steps B1, B2, B3, B4 and X1 of `plans/2026-07-28-run-trace-qa-browser-test.md`, continuing from B0 (0.15.54.0 / 0.15.55.0). The dashboard (S7–S9) remains unstarted.
  - **The cost-events filename is now a parameter, not a constant** (decision 3). `reportIo.mjs` hard-coded `cost_events.jsonl`; qa-browser-test writes `events.jsonl` and must keep writing it — renaming breaks `eventsLogger`'s idempotency key and every run directory on disk. `readCostEvents` / `collectRunInputs` / `generateRunReport` take a `costEventsFilename`, and there is deliberately **no fallback** to the default when the named file is absent: silently reading the other skill's filename would report a run as never having started.
  - **Only `start` and `end` may open or time an attempt.** qa-plan-orchestrator's `cost_events.jsonl` carries nothing else, but qa-browser-test's `events.jsonl` — same builders, different filename — also carries `spawn`, `scenario_start`, `scenario_end`, `progress`, `object_start`, `review_dispatched` and more. One of them makes the cost concrete: **`review_dispatched.attempt` counts dispatch rounds PER DIGEST**, so a review stage that opened once would have sprouted a third attempt that never ran, reported forever as an untraced stage. Fixed in both `completeness.mjs`'s `attemptsFromCost` and `stageRollup.mjs`'s `costClock`.
  - **`scripts/lib/run-context/stagePipeline.mjs`** — qa-browser-test's `TRACE_PIPELINE`: the 10 `STAGE_ORDER` stages plus `repro_report`, `suggestion_generation` and **`github_issues`**, all three flagged `post_completion: true` (decision 6). The plan named two; the third is the same class — dispatched by `run.sh` after `final_report`, driven by the same `postCompletionStages.mjs`, and emitting no lifecycle events at all — and omitting it would hide a real stage, the exact failure decision 6 rejects. `gate` repeats `stage` rather than being null, because qa-browser-test has one name per stage where qa-plan-orchestrator has two vocabularies, and a null gate renders every violation with a blank stage column.
  - **`pipeline/stageDispatch.mjs` is the single choke point.** Every dispatched stage is bracketed `open` → `close`/`fail`, or left **open with a `spawn_pause` step** — `run.sh` exits 0 on `SPAWN_MANIFEST` without closing the stage, so terminating it in the trace would make the two channels disagree and every normal spawn read as an unclosed stage. `runStageHandler` now returns which of its two exits fired, because it catches and swallows the spawn signal and no caller outside it can otherwise tell a pause from an end.
  - **The trace attempt is DERIVED from `events.jsonl`, never invented** (`scripts/lib/trace/stageAttempt.mjs`). The completeness gate joins its two independent channels on `<stage>::<attempt>`; a trace that numbered its own attempts would report every stage as untraced on a run where nothing went wrong. The same module answers as a CLI, because `run.sh` names its per-stage log `logs/<stage>-r<attempt>.log` and a log filed under a different number cannot be joined to the record it belongs to.
  - **`run.sh` persists each stage's output to `logs/<stage>-r<round>.log`.** `set +e` around the capture is what makes the FAILING case loggable at all: with `set -Eeuo pipefail` on, a non-zero node exit aborted the script at the assignment, so an append written afterwards would only ever have run on success. Deliberately not `node … | tee` — the capture is a command substitution, so `pipefail` would hand back tee's status and report a passing stage as failed.
  - **The unit grain** (`scripts/lib/trace/unitTrace.mjs`, decision 4): `step` records carrying a `unit` field plus one `llm` record per unit, folded from the `scenarios/<id>/{meta,usage}.json` the pipeline already writes — **no subagent receipts** anywhere in the chain. Reuses the two existing record kinds rather than minting a sixth, so `schema_version` stays 1.
    - **The envelope `attempt` and the unit's `generation` are different numbers** and are kept apart: the first is the gate's join key, the second is the retry counter `markUnitDispatched` books against. Conflating them would orphan unit rows from their stage.
    - **`call_id` is keyed on the unit, not on `llm.mjs`'s `deriveCallId`.** That helper keys on the output file's basename, which is right when each call writes a distinctly-named artifact and catastrophic here: every unit's output is `result.json`, so a whole run's units would have folded into one call.
    - **`tokens_source: estimator_skipped` renders `unmeasurable` with a reason, never 0** — 0 claims the call was free, the reason says nobody looked. The committed fixture (`test/fixtures/unit-grain/BCIN-8194/`, with a provenance record and a checksum gate) is deliberately the real unit whose estimator never ran, so both halves of the contract are exercised at once.
    - **Scenario pass/fail/blocked stays out** (decision 11): the builder is never handed `result.json`, so there is no path by which it could reach the trace.
    - The dispatch hook is in **`markUnitDispatched`**, not in `dispatchBatch`'s booking loop as the plan named — that is the one function both dispatch paths go through, so hooking the caller would have left every serially-dispatched unit untraced.
  - **Seven silent failures converted** (B3): `close_shared_session`, `persist_session_close_marker`, `list_unit_dirs`, `stat_unit_symlink`, `inventory_sync`, `read_agent_output_for_usage`, `write_usage_sidecar`. Every one keeps its caller's return value and its (non-)throw exactly — these sites are non-fatal on purpose, and instrumentation that turned a best-effort cleanup into a thrown error would be worse than the silence it replaced. `closeSharedSession` stays **synchronous**; a floating promise from a cleanup path never settles.
    - **`scripts/lib/trace/reasonCodes.mjs`** is a closed lower_snake enum whose SHAPE is load-bearing: `errorAnalysis.mjs` groups a failed step by its reason's leading token, so a code that does not match `/^([a-z][a-z0-9_]*):\s/` groups under `null` alongside every uncoded reason in the run. `reasonFor` refuses an unknown code and an empty detail — a coded shrug is still a shrug.
    - **The stage is read off `events.jsonl`, not guessed.** These are cross-cutting utilities with no stage of their own, and `schema.mjs` requires a non-empty one. The currently-open stage is the honest answer; when none is open, an explicit `run_boundary` sentinel says so rather than blaming whichever stage closed last.
    - **ENOENT on `scenarios/` stays silent, and must.** A run with no scenarios directory has simply not executed anything yet; a failed step in every run's trace before its first unit is dispatched is how a real signal gets trained out of a reader.
    - **The taxonomy boundary of decision 10 holds**: no trace module imports `defect-detection/errorCodes.mjs`, and no trace reason code collides with a product defect code. Both asserted.
    - **A new backlog gate, `silentFailureInventory.test.mjs`,** scans `scripts/lib/` for the three shapes and fails on any swallow not recorded in `ACCEPTED` with a reason — so a count in a commit message cannot rot into a claim nobody can check. Six remain, each with its reason, including `commitLock.mjs`'s two, which cannot reach the trace without an `eventsLogger` import cycle the ratchet rejects.
  - **`scripts/lib/trace/runReportCli.mjs`** (B4) mirrors qa-plan-orchestrator's down to the exit codes, and writes the durable record **verbatim** beside `run_report.json` — one shape, not two.
  - **The cross-run phase workbook** (X1): `lib/run-trace/workbook/` plus `lib/run-trace/cli/exportWorkbook.mjs`, six sheets over the durable records of **both** skills. `Phases` is one row per `(skill, feature, run, phase)` **including phases that never ran**, with the four reserved `eval_*` columns last so populating them later is an append rather than a reshape. Cells are scalars: an unmeasurable field flattens to a null plus a sibling `*_unmeasurable_reason`, because a bare blank in a spreadsheet reads as zero. Pure builder, no LLM on the path (decision 9), asserted by an import scan.
  - **`exceljs@4.4.0` is a new runtime dependency** — the fifth (decision 8). The rejected alternative was hand-rolling sharedStrings and styles on the `jszip` this repo already carries: about 150 lines of someone else's solved problem that we would then own, including the parts that decide whether Excel opens the file or offers to repair it.

### Fixed

- **`bcin8194Compat.e2e.test.mjs` read a path that B0's migration turned into a container.** `output/qa-browser-test/BCIN-8194/` still exists — as the feature directory holding `runs/` and `latest` — so the suite's `existsSync` guard passed and the very next line threw `ENOENT` on a `task.json` that had moved one level down. The fixture now points at `runs/legacy-BCIN-8194/` and the guard is on `task.json`, the one artifact every run directory has and no container ever does.

### Verified

- **The reducer executed against the REAL BCIN-8194 run** (copied into a sandbox main root, so the operator's data tree was untouched), reading its genuine 171-line `events.jsonl`: `legacy-BCIN-8194  abandoned  fail  10 violation(s)  untraced_stage`. All ten `STAGE_ORDER` stages read as ran-but-untraced, which is the honest answer for a run that predates B1's instrumentation — an untraced stage is a statement about the **instrumentation**, never about the pipeline. The three post-completion stages render as reserved `not_run` rows and raise no violations. Nothing was backfilled from mtimes.
- **A real two-skill workbook** from actual durable records — the qa-browser-test run above plus the three existing qa-plan-orchestrator BCIN-8194 records: `4 run(s)  Runs=4  Phases=55  Units=0  LLM=9  Errors=53  Artifacts=12`. 55 = qa-browser-test's 13 phases + three qa-plan-orchestrator runs x 14. Both skills appear in `Phases`, 9 rows are never-ran phases, and the emitted file was read back through ExcelJS and confirmed to be a real OOXML package.
- **Full suite: 13,931 passing, 4 failing** — the same four that are red on `main` (`qaSkillDocumentationDiagrams` x2, `runPhase2_5`, `featureKeyedBacklink`). Both ratchets green; `qa_browser_run_boundary` 12 assertions and `run_trace_main_root` 7, the latter reporting `LINKED WORKTREE` so it genuinely exercised the stranding case.

## [0.15.55.0] - 2026-07-28

### Fixed

- **qa-browser-test: every run of one feature shared a single strategy-test run, and its recorded path pointed at a directory that was never created.** Decision 5 of `plans/2026-07-28-run-trace-qa-browser-test.md`, closing B0. `run.json.strategy_test_run_dir` is now absolute at `<run-dir>/strategy-test/<FEATURE_KEY>/`, so a run is **one directory** and "persist a backtest" means copying one path.
  - **The tree was shared per feature, not per run.** `bin/strategy-test-run begin` is keyed on `task.run_id`, which in qa-browser-test is the *feature* key, so `output/strategy-test/runs/<KEY>` was reached by every run of that feature — the second run either inherited the first's knowledge or died on `RUN_DIR_EXISTS`. The same variant symptom the run directories had is visible in that tree too (`BCED-4819-xverify-0613b`). The new regression test drives two runs of one feature and asserts two live run dirs; before the fix its first run exits non-zero.
  - **The old default was worse than flat — it was relative.** `runnerPaths.resolveRunDir` returned the bare string `output/strategy-test/runs/<id>`, so `mkdir` created the tree at the **process cwd** while `bindStrategyTestRun` recorded it resolved against `repoRoot`. The two silently disagreed whenever cwd and `repoRoot` differed, meaning the stored path named a directory that had never been created; it only ever appeared to work because cwd and the worktree root normally coincide. This is the mechanism behind BCIN-8194's lost strategy-test run, one level below the diagnosis in 0.15.54.0.
  - **The data stranding closes by construction, not by a second resolver.** The qa-browser-test run dir already resolves to the main worktree root (0.15.54.0), so folding the strategy-test tree underneath inherits that with no new resolution rule — `lib/run-trace/paths.mjs`'s own header warns that two resolvers for one rule is how output trees split apart.
  - **`repoRoot.mjs` is deliberately left module-location-derived, correcting the follow-up recorded in 0.15.54.0's TODOS entry.** Its result is not a data root: it is passed as `--repo-root`, which `lib/strategy-test/sessionRunner.mjs` hands to `stageFile({ cwd: repoRoot })` → `git add` and to `preexistingModifiedFiles({ cwd: repoRoot })` → `git status`. Knowledge articles under `skills/strategy-test/` are git-tracked, so resolving that root to the main worktree would make a linked worktree's `knowledge_save` stage stage files into the **main checkout's** working tree, onto whatever branch it had out. It is correctly worktree-local at 11 of its 13 call sites, and `createStrategyTestRepoFixture` confirms the intent from the test side by building `QA_STRATEGY_TEST_REPO_ROOT` as a `git init`'d directory with `bin/` and `lib/` copied in.
  - **`QA_STRATEGY_TEST_RUNS_ROOT` is preserved and still takes precedence**, which is why the ~20 test files that sandbox through it needed no change. An empty value now reads as unset rather than resolving to cwd, which `resolve('')` would otherwise do.
  - **`scripts/lib/pipeline/strategyTestBegin.mjs`** extracted from `runInit` — a pure `resolveStrategyTestRunsRoot(runDir, env)` plus the `beginStrategyTestRun` I/O. Forced by the qbt ratchet catching `runInit` at 169 → 188 lines and the module at 204 > 200; the ratchet has no accept-growth verb by design.
  - **`SKILL.md`'s Output tree had never been updated for 0.15.54.0's run-scoped directories** and still documented the flat `output/qa-browser-test/<RUN_ID>/`. It now shows `<FEATURE_KEY>/runs/<RUN_ID>/` with `strategy-test/` in the tree, and records the pre-fold-in location for runs that predate it — the qa-browser-test run migration does not move those.

### Changed

- **The qa-browser-test run migration was applied** (operator-approved): 20 directories moved into `<feature>/runs/<run-id>/`, 6 skipped as `already_migrated`, all six variants grouped under their base feature exactly as the dry run predicted with zero code change. **All 13,251 files byte-identical**, verified by diffing a sha1 manifest of the whole output tree before and after; the `.run-trace-migration` staging directory was cleaned up.
  - **`latest` pointers had to be written by hand for four features, and the reason generalizes.** The migration reported `LATEST POINTERS (0)`: `finalized_at` is only stamped going forward, so no legacy run carries it, and `resolveLatestRunDirIn` therefore falls through to `runs[runs.length - 1]` — the **lexicographically last** run, which is not recency. Before migration the flat fallback happened to name the real run; after it, the four variant-bearing features each named the wrong directory. `BCIN-8194` resolved to a 37-file `.bak-20260724-preregen` instead of the 444-file run, `BCIN-8211` to a 20-file `.descoped-discarded-20260626` instead of 981 files, and `BCDA-9359` to an **empty** directory. Pointers were written through `writeLatestPointer` — the same function the migration uses — for `BCIN-8194`, `BCIN-8211`, `BCDA-9359` and `BCED-4819` (the last already correct, being both newest by mtime and a real run), and all 20 features were then verified to resolve to a non-empty run. **Any future skill migration whose runs predate `finalized_at` will hit this same silent mis-selection.**

## [0.15.54.0] - 2026-07-28

### Added

- **run-trace B0 for qa-browser-test: run identity, run-scoped run directories, and main-worktree-root resolution.** Step B0 of `plans/2026-07-28-run-trace-qa-browser-test.md`, which extends `plans/2026-07-26-run-trace-observability.md` (revision 3) to the second skill. That plan put qa-browser-test explicitly out of scope — "adapter interface + stub only" — and this closes the two channels that were destroying its run history. No trace, reducer, workbook or dashboard code: B1+ remains unstarted.
  - **`lib/run-trace/` needed almost no change, because it was built for this.** `completeness.mjs` states the intent in its own header — "qa-plan-orchestrator owns PHASE_ORDER, qa-browser-test will own a different one" — and both `cli/resolveRunDir.mjs` and `cli/migrateRuns.mjs` already took `--skill`. This is an adoption, not a second implementation.
  - **Run directories resolve to the MAIN worktree root.** `scripts/lib/common.sh` derived `REPO_ROOT` from module location, so every linked worktree wrote its own `output/` tree and its runs died with the worktree. Demonstrably live, not theoretical: BCIN-8194's `events.jsonl` still records manifest paths under `.claude/worktrees/bcin-8194-browser-test/`. The resolver moved to the new **`lib/run-trace/mainRoot.sh`**, which **both** skills now source — qa-plan-orchestrator's private `main_repo_root()` is deleted rather than duplicated, since `paths.mjs`'s header already warns that two resolvers for one rule is how the output trees split apart. CODE root and DATA root are distinguished the same way they are in qa-plan-orchestrator.
  - **A run now has an identity.** `run.json` carried `{run_id, strategy_test_run_dir, started_at, pw_session_name}` — where `run_id` is the *Jira key*, shared by every run of that feature — so the skill minted no run identity at all. `run_key` is now minted per run, and run directories are `<feature>/runs/<run-id>/`: a fresh start mints, a fresh start over an unfinalized run is **refused** (exit 3) printing the resume command, and `--resume` resolves the unique unfinalized run **by state** rather than by directory name. Six of the twenty directories on disk are the hand-made backups the old behaviour produced (`BCIN-8194.bak-20260724-preregen`, `BCED-4819-defect-driven`, …).
  - **The new resume disambiguator is `--resume-run-id`, not `--run-id`.** qa-browser-test already has a `--run-id` meaning the *feature* identifier; a second `--run-id` case in the same `case` statement is dead code, since bash takes the first match.
  - **`run-context/runIdentity.mjs`** extracted from `workflowState.mjs` (320 → 293 lines, below its recorded ratchet baseline of 301). Identity and lifecycle are a different concern from stage transitions, and `defaultRun` turned out to have zero production importers outside its own module.

### Fixed

- **qa-browser-test: nothing ever set `finalized_at`, so its completeness gate could never have fired.** `grep -rn "finalized_at" skills/qa-browser-test` returned **zero** hits — not even in tests. `lib/run-trace`'s `classifyRunStatus` keys on that field, so every qa-browser-test run would have classified `in_progress` or `abandoned`, `checkCompleteness` would have returned `not_yet_evaluated` forever, and `writeLatestPointer` would never have been reached. The migration dry run reported the last one directly: `LATEST POINTERS (0)`. It is now stamped in `finishStage` — the one seam every stage already routes through that returns `run` — keyed on the run being *closed* rather than on the stage being `final_report`, so a skipped `final_report` finalizes too and a post-completion stage backfills a run predating the field. It never moves an existing stamp; a resume that re-runs `final_report` would otherwise silently reorder a feature's history. `task.json.status` stays the in-pipeline signal and is not repurposed.
- **run-trace: the migration planner blamed the wrong missing field.** Every directory that fell back to a directory-name id was annotated `[id from directory name — no run.json]`, which is wrong for most of qa-browser-test's twenty: `run.json` is present and carries `started_at`, and what is missing is `run_key`. `planMigration` now emits `idReason` (`no_run_json` | `no_run_key` | `no_started_at` | `unformattable_started_at`) and the CLI phrases each distinctly — which immediately separated two groups the old message merged, since `BCDA-9359` and its two variants genuinely have no `run.json` while the rest have one without a key. A pinning test asserts every reason the planner can emit has a distinct phrasing, so a newly added reason cannot reach an operator as `undefined`.

## [0.15.53.0] - 2026-07-27

### Added

- **run-trace S0: run identity, run-scoped run directories, and main-worktree-root resolution (`lib/run-trace/`).** Step S0 of `plans/2026-07-26-run-trace-observability.md`. Closes the two channels that were destroying qa-plan-orchestrator run history, and stamps the provenance that makes runs comparable later. No trace, reducer or dashboard code — S1+ remains unstarted.
  - **`--resume` is now load-bearing.** It was `--resume) ;;` in `run.sh` — parsed and discarded — and `runStateIO.loadState` inherits `run_key` *and* `started_at` from any existing `task.json`, so a re-run was byte-indistinguishable from a resume and silently continued the previous run's record, overwriting its artifacts in place. `--resume` now resolves the unique unfinalized run; a fresh start mints a new identity (directory + `run_key` + `started_at`); a fresh start over an unfinalized run is **refused** (exit 3) printing the exact resume command; two unfinalized runs make `--resume` ambiguous, which refuses and lists both, requiring the new `--run-id`.
  - **Run directories resolve to the MAIN worktree root, not the current worktree.** Both resolvers derived the root from module location, so every linked worktree wrote its own `output/` tree and its runs died with the worktree — three worktrees held stranded runs. Resolution now uses `git rev-parse --path-format=absolute --git-common-dir` (the absolute form is required: plain `--git-common-dir` answers the relative `.git` from the main checkout), with a `.git`-directory-vs-file filesystem fallback, and all paths canonicalize through `realpath` so git and the fallback cannot disagree. CODE root and DATA root are now distinguished explicitly — scripts run from the current worktree, output goes to the main root.
  - **Run identity** is `<started_at compact>-<run_key[0:8]>`, but that string is only a label: `mkdir({recursive:false})` is the uniqueness authority, suffixing `-r2`/`-r3` on `EEXIST`. The id demonstrably collides — `BCED-4819` and `BCIN-8337` each had two directories sharing both `run_key` and `started_at`.
  - **Provenance is stamped at both ends** — `version_at_start`/`git_sha`/`flags` at phase 0, `version_at_finalize` + a `version_drifted` tag at phase 7 — because VERSION bumps several times a day and non-monotonically (2026-07-24 went `0.15.49 -> 0.15.51 -> 0.15.49 -> 0.15.52.0`) and BCIN-8194's run straddled three bumps. Flag *values* are dropped from the stamp; they can carry tokens.
  - **`<feature>/latest` is a pointer file written only on finalize**, so a read consumer can never land on a half-written run. Four load-bearing path sites were re-pointed (`runStateIO.mjs`, `scripts/lib/common.sh`, `tools/qa-plan-portal/publish.sh`, qa-summary's planner resolution) plus one prompt string; read consumers resolve through `latest` and fall back to a pre-migration flat directory.
  - **One-time migration applied** (`lib/run-trace/cli/migrateRuns.mjs`, dry-run by default): 28 directories moved into `<feature>/runs/<run-id>/`, all 2362 files byte-identical, 18 `latest` pointers written. The two same-`run_key`/same-`started_at` pairs are reported as ONE run snapshotted twice — neither merged (a snapshot would be lost) nor counted as two runs (history would be invented). `create` and `fix` are not feature keys and were skipped.

### Fixed

- **qa-plan-orchestrator: the module-size ratchet was red on `main` and nothing caught it.** `executionContractBuilder.mjs` had grown to 209 lines against the 200-line cap while absent from both `baseline.json` (deliberately emptied in batch 9) and `assignments.json`, failing three tests in `qpoRatchetGate.test.mjs` and one in `qpoRatchetCloseBatch.test.mjs`. There is no CI — `release.yml` triggers only on `v*` tags and has no test step — so the debt accumulated silently. Split along the seam the module already had: `executionCampaignBuilder.mjs` (new, 100 lines) owns what a single campaign *is* (checks, fixture binding, reset contract, envelope), `executionContractBuilder.mjs` (133 lines) keeps assembly (journey units, dependency resolution, ordering, ordinal stamping). Pure code motion, proven byte-identical on a contract snapshot exercising every branch that moved.

## [0.15.52.2] - 2026-07-26

### Fixed

- **qa-plan-orchestrator: harden BCIN-8194 plan generation.** Refine and XF changes now target markdown sections using shared grammar-aware placement, generated refine additions require executable steps, and the final refined plan receives a structural lint.
- **qa-plan-orchestrator: make sibling-spine generation converge and enforce evidence use.** Retry attempts are generation-scoped and deterministic, selected sibling plans receive one citation-feedback redispatch before an advisory, and collapse review checks citation topicality.
- **qa-plan-orchestrator: make fixture classification atomic and value-form compatible.** Classifier output is validated in staging before promotion, while Phase 6 accepts both legacy string and metadata-object spine values.

## [0.15.52.1] - 2026-07-26

### Fixed

- **qa-plan-orchestrator: fixed spine dimension values rendering as `[object Object]` in Phase 6 validator feedback (BCIN-8194).** `dimensions[].values[]` entries can be either bare strings (legacy) or value-metadata objects (Task 4B — `role`/`reason`/`evidence_ids` fields), but three readers stringified rich-object entries directly instead of unwrapping them via the existing `spineValueString` helper — `spineCoverageValidator.mjs` (both the `[object Object]` id in failure messages and, more seriously, the underlying vocabulary/coverage/mapping-derivation checks silently mismatching real values against the raw object), `spineTaxonomyCoverage.mjs`'s `buildValuePool` (every rich-object value collapsing into one bogus `"objectobject"` pool entry, corrupting the phase 2.5/6 taxonomy-axis completeness gate), and `capabilityProvenance.mjs`'s `carryingRows` (rich-object dimension values always failing `values-not-subset`, so capability-consumption provenance could never be proven for a Task 4B spine). All three now unwrap via `spineValueString` at the point of ingestion, matching the pattern already used elsewhere (`coverageSpine.mjs`, `spineShapeValidator.mjs`).
- **qa-plan-orchestrator: fixed a crash on a malformed (non-array) dimension `values` field in `validateVocabulary`.** Found by adversarial ship-review of the above fix — the added `spineValueString` unwrap called `.map()` on `d.values` without the `Array.isArray` guard used everywhere else in the same diff, turning a pre-existing silent-wrongness case (a non-array `values` field, e.g. a bare string) into an uncaught `TypeError`. Now degrades to an empty menu like every other dimension reader in the file, instead of throwing.



Consolidates the four friction-fix checklists (A1-A8, B1-B2) developed on one branch.
That branch bumped VERSION four times locally (0.15.48.0-0.15.51.0); `main` independently
published different 0.15.48.0 and 0.15.49.0 releases in the meantime, so the branch-local
numbering is superseded by this single release and the entries are merged here.

### Added

- **One shared fixture-capability grammar consumed by both skills (checklist 4, fixes B1/B2).** `lib/fixture-capabilities.mjs` is the single source of truth for three line-anchored annotation forms — `Fixture: <name>`, `Provides fixture capabilities: <tokens>`, `Requires fixture capabilities: <tokens>` — with semicolon-separated, open-vocabulary kebab-case flag tokens plus exactly one numeric token, `axis-cardinality` (`=N` on the Provides side, `>=N` on the Requires side). The other line's operator, or `=`/`>=` on any other token, is grammar misuse: the token is dropped from the lenient parse and reported by `collectCapabilityDiagnostics` (`malformed_capability`, `duplicate_capability`, `conflicting_cardinality`, `malformed_fixture`, at most once per line+code) rather than thrown. A missing `axis-cardinality` declaration is UNKNOWN, never zero — that distinction is what makes the gates below safe.
- **qa-plan-orchestrator: a deterministic Requires↔Provides compatibility gate at Phase 5a and Phase 6.** Every scenario carrying a `Requires fixture capabilities:` line must verbatim-reference at least one fixture declared in `## Pre-Requisites` whose `Provides` satisfies every requirement. A requirement met only "by prose" — a fixture that declares nothing — fails, because a fixture with no matching token reports `absent`. When the only shortfall is unknown cardinality, the gate emits an ADVISORY instead of failing (`ok` stays true) and routes it to the Phase 5 reviewer; the advisory names the actual floor (`axis-cardinality>=2`) and, in the mixed case, also names the candidates that definitively cannot satisfy it, so a provable mismatch is never silently dropped behind a possibly-satisfying one.
- **qa-plan-orchestrator: a bounded deterministic vacuity lint.** A reorder / move-before / move-after / swap outcome over an axis holding fewer than two members asserts nothing. `lintVacuousAssertions` fails such a scenario, but only under three deliberate bounds: a pinned closed keyword class (`VACUITY_ASSERTION_PATTERNS`, word-boundary regexes so "removed" is never read as a "move", and a two-word window on the move-* forms so ordinary temporal prose — "the user moves to the Data tab **before** the report saves" — is not read as a positional reorder); LEAF bullet lines only, so a keyword in a setup or action step is not an assertion; and only when EVERY fixture the scenario binds explicitly declares `axis-cardinality < 2`. A leaf asserting the affordance is ABSENT ("Reordering is disabled") is exempt — that is a claim about the control, and on a one-column fixture it is exactly the boundary coverage such a fixture exists for. One bound fixture with unknown cardinality downgrades to a reviewer advisory, one at `>= 2` passes, and a scenario binding no declared fixture emits nothing at all (empty-set vacuity must never fail). Recall is traded for zero false failures on purpose — a deterministic failure halts the phase.
- **The authoring and review sides now teach the grammar.** The Phase 4a Pre-Requisites prompt section documents all three forms, the open-vocabulary-vs-numeric token split, and that annotations are metadata rather than steps; `FIXTURE_NAMING_BLOCK` adds the binding duty (a shape-dependent scenario must carry a `Requires` line AND reference a `Provides`-capable fixture); `references/review-rubric-phase5a.md` gains a **Fixture-capability guard** telling the reviewer not to re-litigate deterministic failures and to adjudicate exactly the unknown-cardinality advisories the gates deliberately cannot decide; `references/phase4a-contract.md` carries the grammar reference.
- **qa-browser-test: batch orchestration ergonomics released (checklist 3, A5-A8).** A whole Stage-6 batch's attempt-spend and commit decisions can now be driven through three CLI verbs instead of the per-unit `mark-scenario-dispatched` → spawn → `write-meta` dance: `prep-batch <runDir>` deterministically selects the next eligible batch and writes `batches/prepared_batch.json` (prompts, scratch dirs, lane plan) — spends no attempt, appends no event, safe to re-run; `dispatch-batch <runDir>` revalidates the prepared batch end-to-end (manifest content hash, per-prompt SHA-256, paths, eligibility, and lane auth) and only then books the real `scenario_start`/`spawn` events and writes the launch manifest, validate-all-then-book, manifest-before-booking, dispatching each stored lane verbatim; `commit-batch <runDir>` folds every DISPATCHED unit's result back best-effort and independently, reporting five typed outcomes (`committed` / `already_committed` / `missing_result` / `invalid_result` / `stale_generation`) and never rolling back. The pre-existing single-unit three-step pattern is unchanged; this trio is an alternative batch-level path built on top of it.
- **Secure per-lane authentication with a LOUD serial fallback replaces the old silent shared-account degrade.** `resolveLaneAccounts` (`laneAuth.mjs`) requires every parallel lane's `QA_LANE_<k>_USER`/`QA_LANE_<k>_PASS` to be complete AND pairwise-distinct (normalized trim+lowercase); any missing, blank, or duplicate account is a loud `serial-fallback` (`formatLaneFallbackWarning` names the exact missing var(s) or colliding lane/user pairs) to exactly one serial lane on the shared default account — never a silent same-account parallel run. The new `ensure-lanes-authed <runDir>` verb (`ensureLanesAuthed.mjs`) is a DIRECT, serialized I/O implementation of this decision — replacing the prompt-text bash blocks (`buildLaneAuthBlock`/`buildEnsureLanesAuthedBlock`/`laneLoginStanza`) an Agent-tool subagent could never reliably execute (it does not inherit the orchestrator's shell env) — authenticating each lane with exactly one login attempt (protecting the ~5-failed-login MSTR lockout budget), verifying the final app origin per lane, and persisting a redacted `<runDir>/lane_auth.json`; password values are read from env only at the moment of use and never appear in the return value, logs, or the persisted file. `dispatch-batch` re-invokes it automatically, scoped to only the lanes about to redispatch.
- **Every scenario attempt now owns an isolated scratch directory.** `attemptScratchDir` creates `scenarios/<id>/attempts/<gen>/scratch/`, exposed to the dispatched subagent as both `QA_BROWSER_SCRATCH_DIR` and `TMPDIR`; `buildScenarioPrompt` injects `templates/exec_briefing.md` so every scenario prompt is told to write scratch artifacts there. Findings and other transient files no longer land in the shared `/tmp`, so concurrent lanes can no longer collide on a shared scratch path.
- A regression fix landed alongside this work: attempt generations are now counted by `result.json` existence rather than attempt-directory presence, so a directory created but never populated (e.g. by a hung/killed dispatch) no longer inflates the next generation number.
- **qa-browser-test: verified component-level object readiness (checklist 2, fix A4) — object trust is no longer boolean.** A structured verification record (`{component_id, verified_field, observed_value, verified_at (ISO-8601), status: 'ready'|'failed'|'unverified', evidence_ref}`) is the ONLY thing that ever satisfies a component's readiness; an object's top-level `created|partial|failed` status is ALWAYS *derived* from its `components[]` (all ready → `created`; some ready → `partial`; none/empty/unverified → `failed` with reason `NO_COMPONENTS_VERIFIED`), never hand-written. Commit-time validation (`atomicUnitCommit.mjs`) rejects malformed evidence or a result whose top-level `status` conflicts with its own derived status atomically — no manifest/meta/event writes on rejection — via typed codes (`OBJECT_COMPONENT_EVIDENCE_INVALID`, `OBJECT_RESULT_STATUS_CONFLICT`, `OBJECT_COMPONENT_STATUS_CONFLICT`, `OBJECT_RESULT_COMPONENTS_EMPTY`).
- **The matrix (sub-object-v1) reconciler's invalid-status trust bug is fixed.** An unrecognized per-object status used to silently default to `created`; it now fails to the `failed`/`partial` side, pinned by a named regression test — the same "cached IDs/row-counts alone are never proof" principle now applies uniformly across the legacy and matrix paths.
- **A partial object's ready component unblocks its own consumers while its failed sibling stays retryable.** `evaluateUnitEligibility` gains `OBJECT_COMPONENT_NOT_READY` (via `requires_object_components: [{object, component_id?, capability?}]`); a scenario needing only the READY component of a partial object is eligible even though the object as a whole never reached `created`. Retry is now component-scoped — the Stage 5 retry prompt names ready components as "do not recreate" and failed ones as "re-create and re-verify ONLY these"; `write-object-meta` MERGES incoming `components[]` with the prior set by `component_id`, so an already-ready component's verification survives every subsequent retry attempt verbatim. Legacy manifests (no `components[]`) keep the gate and retry behavior byte-identical (inert).
- **An explicit legacy advisory adapter (`legacyObjectAdapter.mjs`) keeps every pre-existing run readable without silent reinterpretation.** `adaptLegacyResult`/`adaptLegacyEntry` map a legacy or sub-object-v1 record (including the real `created:true` + `status:'failed'` contradiction seen in production data) to ONE synthetic `unverified`/`failed` component plus a `classifyAdvisoryClaims` advisory list — never `ready`, so adapter output can never satisfy a readiness gate. Cached `location`/`object_id`/`grid_col_ids`/row-column counts and presence-only standalone files are advisory-only everywhere now, reportable but never authoritative.
- **Audit/final/repro reports render component-level outcomes, not just the object-level status.** `auditReportBuilder.mjs` and the `finalReportBuilder.mjs` summarizer prompt both describe a per-object component table (component, status, verified field, observed value, verified_at, evidence ref) where `components[]` exists, and label every un-backed cached claim `advisory — no live evidence`. `reproReportBuilder.mjs`'s `resolveUses` resolves a scenario's `uses[]` through real component records when present and through the legacy adapter otherwise, so a re-verification dossier can show exactly which capability of a `uses`d object was actually live-verified.
- **`inventorySyncHook.mjs` syncs a partial object's verified capabilities, not just a fully-created object.** A `partial` object with at least one structurally-valid `ready` component now syncs into the env inventory too, recording only its ready component id(s) as `capabilities[]` (never claiming the whole object was created). A component-less (advisory-only) synced record no longer marks `deep: true` from a cached location/id alone — only a genuine component, `open_url`, or capability earns it.
- The BCIN-8194 temp-copy compatibility suite (`bcin8194Compat.e2e.test.mjs`) stays 12/12 green — every object in that fixture predates the `components[]` schema and is exercised strictly through the legacy advisory adapter, never reinterpreted as component-aware.
- **qa-browser-test: the frozen coverage-contract v2 manifest is now the authority for browser-unit identity end to end.** The manifest's `execution_units` own the ordered set of browser units; `task.json`'s `scenarios` array is a materialized PROJECTION over it — seeded pending at freeze time, restored (never silently dropped) when a resume finds a unit missing, and quarantined (never dropped) into `quarantined_scenarios.json` when task.json carries an id the manifest does not own. A 244-vs-190-style regression now reports the exact IDs that diverged instead of a bare count; status totals and coverage denominators derive from the manifest, never from a possibly-truncated task.json.
- **Every v2 mutation path fails closed without a readable frozen manifest.** A run carrying a `coverage_contract_version: 2` marker or a v2-shaped unit id (`scenario-NN--surface--mode`) without a structurally valid `coverage_execution_manifest.json` throws typed `V2_MANIFEST_REQUIRED` before execution dispatch, progress reconcile, or the reconcile-from-disk repair path ever mutates anything. A true v1 run gains no inferred v2 dependencies and stays byte-identical.
- **Serial and parallel dispatch now share one `evaluateUnitEligibility`.** A pending unit that is not yet eligible persists as `blocked` with an identical machine-readable `status_reason: { code, detail }` (`DEPENDENCY_UNMET` / `SETUP_BLOCKED` / `RETRY_EXHAUSTED`) regardless of lane count, and a later resume reopens any blocked unit whose condition has cleared — except `RETRY_EXHAUSTED`, which stays terminal.
- **`manifest_schema_version` distinguishes a manifest's on-disk SHAPE from the pre-existing `coverage_contract_version`.** Absent resolves to legacy v1 — every manifest frozen before this release — and resumes forever through `buildManifestLegacy`, a frozen-in-time re-export pinned byte- and hash-stable against a committed fixture, so a v1 manifest never spuriously hash-mismatches once the current builder's shape moves on. New manifests freeze with `manifest_schema_version: 2` via the current `buildManifest`.
- **v2 checks are now a tagged union.** Every check carries `check_kind: 'iteration'` (the pre-existing per-`(dimension, value)`-member shape) or `'acceptance'` — one per expected-bearing step, generated for every zero-iteration source scenario per browser unit, content-addressed, bound via explicit optionally surface-scoped `acceptance_fixture_bindings` — and acceptance checks are excluded from failure-expansion. Carry-forward, the renderer, the validator, the scheduler, and reports all consume the tagged shape.
- **A frozen BCIN-8194 compatibility suite** (`bcin8194Compat.e2e.test.mjs`) drives the real pipeline entry points (`reconcileCli.mjs`, `showStatus.mjs`, `runStage.mjs execution`) against a real pre-existing v1 manifest and its genuine post-freeze environment drift, proving byte-identical resume with zero schema staleness, append-only events, no redispatch of already-terminal units, and stable status totals. Machine-local: skips cleanly wherever the frozen fixture is absent.

### Changed

- **qa-browser-test lifts capability annotations as METADATA, never executable steps.** `parseQaPlan` scans for annotations in the plan preamble only and returns them as a plan-level `fixtures` map (`{ [name]: { provides: [...] } }`); an annotation line can no longer degrade into a browser-executable step. Malformed nameless `Fixture:` bullets stay visible as a category rather than being silently dropped. On the orchestrator side the same lines are exempted from executable-step linting through the existing `PINNED_METADATA_GRAMMAR_RE` class, `preRequisitesValidator` returns per-fixture `provides`, and the dead-fixture strip carries a fixture's annotations with its row.
- Backward compatibility is structural, not incidental: both gates append **zero** check entries to a plan carrying no annotations, verified against all five real plans in the tree (`BCIN-8337` plan-snapshot, `BCFR-3801`, `BCIN-976`, and the `coverage-contract-real-plans` `BCIN-8337`/`BCIN-8171`). All three BCIN-8337 golden locations are byte-identical to `main` across the whole branch.
- A cross-skill integration test (`fixtureCapabilityIntegration.test.mjs`) drives ONE synthetic annotated plan through both skills and asserts their fixture→provides maps are equal — a divergent copy of the grammar in either skill breaks the build.
- **SKILL.md and `reference/cli-flags.md` document the released contract.** SKILL.md's Stage 6 Parallel Dispatch section and Required Environment Variables table now describe the `ensure-lanes-authed` verb and the `QA_LANE_<k>_USER`/`PASS` loud-fallback contract in place of the retired prompt-text bash instructions; `reference/cli-flags.md` gains a **Lane Auth Verb** table alongside the existing **Batch Orchestration Verbs** table. `lanePreflight.mjs` no longer exports `buildLaneAuthBlock`/`buildEnsureLanesAuthedBlock`/`laneLoginStanza` — a repo-wide grep confirmed no production caller ever invoked them (only stale prose and this module's own tests referenced them by name) — while its decision/GC helpers (`decidePreflightOutcome`, `buildScratchGcCommands`, `isLoginPageBlock`, `laneCredEnvVars`, `buildEditorOpenCommands`, `buildSaveAsProbeCommands`) are untouched.
- The BCIN-8194 temp-copy compatibility suite (`bcin8194Compat.e2e.test.mjs`) stays 12/12 green.

### Fixed

- **Coverage-contract v2 reconciliation no longer erases a v3 execution projection.** The v2 materializer, drift diagnosis, mutating guard, and orphan-result quarantine now explicitly defer campaign-keyed v3 manifests to the v3 runtime; v3 manifests also bypass the v2 `scenario-NN--surface--mode` freeze grammar. This fixes the merge-time failure where `review` rewrote four valid `campaign_*:master` task entries to zero and execution then reported that non-terminal units existed but none were runnable.
- **A `serial-fallback` lane decision can no longer fan out across lanes on one shared account.** `prep-batch` sized its batch from the raw lane count and used the lane decision only as a label, and `dispatch-batch` skipped lane authentication entirely for any non-`parallel` mode — so a missing or duplicated lane credential produced N concurrent lanes all logging in as the single default account, the same-account parallel run this skill treats as a hard prohibition, against a ~5-failed-login lockout budget. The loud fallback warning that was supposed to prevent it had exactly one caller: the function being skipped. A non-parallel decision now collapses the batch to one laneless request, `dispatch-batch` rejects a multi-request non-parallel batch outright, and both verbs announce the fallback.
- **`prep-batch` refuses to overwrite an in-flight batch.** It was documented as unconditionally safe to re-run, but overwriting the prepared record between dispatch and commit retargeted generation N+1 for still-running units: `commit-batch` then hard-walled with `BATCH_NOT_DISPATCHED`, `dispatch-batch` re-dispatched units that already had passing results, and the real results were discarded as `stale_generation`. It now throws `BATCH_IN_FLIGHT` naming the units, with a `QA_BROWSER_PREP_BATCH_FORCE=1` escape hatch for genuinely abandoned attempts, and `dispatch-batch` independently refuses to book over an uncommitted prior attempt.
- **A crash between bookings no longer orphans a spent attempt.** The retry narrowed the launch manifest to the units still pending, leaving an already-booked attempt with no prompt on disk and no signal distinguishing "booked" from "spawned". Each booking is now recorded — with its full launch request — in `batches/booked_attempts.json` before it happens, and `dispatch-batch` reports such units as `booked_not_launched`.
- **The batch verbs read their lane count from the same merged environment as their credentials.** `run.sh`'s batch branches never sourced `.env`, so an operator's explicit `QA_BROWSER_LANES=1` was ignored while that same file's lane accounts were honoured — making the shared-account fan-out above the default outcome rather than an edge case.
- A NUL byte in a password value made `spawnSync` throw rather than return an error, and the uncaught throw carried the value into stderr.
- **The fail-closed `V2_MANIFEST_REQUIRED` guard now actually covers every v2 unit.** `isV2UnitId` did not round-trip `buildExecutionUnitId`: its grammar demanded non-space segments, but an `Applies to:` coordinate with no `/mode` parses (deliberately) to an empty mode, and a surface may contain a space. Those units committed, wrote meta, and rewrote `task.json` to `pass` with no manifest present at all. The grammar now mirrors the constructor, and `freezeManifest` asserts every execution-unit id is recognizable and unique so the two definitions cannot drift apart again.
- **Object-kind commits are guarded before they mutate.** The hoisted guard keyed on the unit id being v2-shaped, which an object's name never is, so object commits fell through to the trailing reconcile guard — by which point the objects manifest said `created` and `object_end` was on the event log while `meta.json` was absent, leaving the unit to be re-dispatched against an entry already marked terminal. A new `runV2Guard.mjs` gives commit, check and reconcile one shared definition of the v2 signal.
- **A component-less result can no longer overwrite a component-aware entry.** A legacy retry result claiming `created` used to flip an entry holding a FAILED component to `created`/`created: true`, so the object was never retried and the handoff report stopped naming the gap — a direct regression of the A4 promise that `components[]` is the only authoritative readiness signal. It reproduced through `reconcileFromDisk` alone, so every later CLI invocation re-poisoned the entry.
- A plan repeating one `Applies to:` coordinate now fails to freeze rather than running with a doubled unit that mis-reports `expected_counts` for its whole lifetime (`planGrammar` already flagged it as `duplicate_matrix_tuple`). Neither real plan in the tree is affected.
- **A scenario binds its fixtures through `## Common Setup` too.** Real plans hoist the shared preamble into a `CS-N` block (the phase4a contract mandates it) and the scenario then cites only `From Common Setup CS-1`. Binding on the scenario block alone saw zero fixtures for 83 of 83 BCIN-8337 scenarios and 44 of 65 BCIN-8171 scenarios — so the compatibility gate would have hard-failed essentially every real scenario the moment Phase 4a started emitting `Requires` lines. Both gates now resolve the citation through the shared `scenarioBindingText`, and neither can disagree with the other about a scenario's fixtures.
- **A fixture declared without capabilities advises instead of failing.** A Form-A table row carrying no `Provides` line declares nothing — strictly more unknown than an unpinned cardinality — so failing it contradicted the rule that unknown never fails deterministically, and the message wrongly told the author the fixture was undeclared when it was in the table.
- **The vacuity lint no longer treats four non-assertion line shapes as assertions**: `Iterates:` and `Applies to:` declaration lines (pinned metadata, and an `Iterates:` line legitimately enumerates the word "reorder" as a dimension value), a trailing action step with no expected result, and — reproduced against the real BCIN-8337 golden — the *next* subcategory heading, which bleeds into the previous scenario's block because `scenarioBlocks` only closes on a column-0 bullet. Assertions must now sit at least two nesting levels below their scenario header.
- **A capability annotation written after a real step is no longer executed as one.** The lift loop only consumed a contiguous leading run, so a later `Requires:` line — and `Fixture:`/`Provides:` lines, which had no lift path inside a scenario at all — reached qa-browser-test as browser-executable step text. Scoped to the declaration level, so a deeper `Fixture: Setup` in expected-result prose stays ordinary text as before, and a stray `Requires:` line is folded into the scenario's metadata rather than dropped.
- **The orchestrator accepts the bulleted annotation shape qa-browser-test already accepted.** The Pre-Requisites section terminator treated a column-0 `- Fixture: …` bullet as the start of the category tree and cut the section short, so the two skills disagreed about a plan's fixtures.
- **Conflicting `axis-cardinality` values resolve to unknown, not first-wins.** An omitted `Fixture:` line makes the next fixture's `Provides` attach to the previous name, leaving one entry holding two cardinalities; picking either was a guess, and a guess must never drive a phase-halting failure.
- The vacuity lint's move-before/move-after windows were narrowed so ordinary temporal prose ("the user moves to the Data tab **before** the report saves") is not read as a positional reorder, and a leaf asserting the affordance is absent ("Reordering is disabled") is exempt — on a one-column fixture that is exactly the boundary coverage the fixture exists for.

## [0.15.49.0] - 2026-07-24

### Added
- **Frozen four-feature replay evidence for the defect-recall benchmark:** three provenance-pinned trials each for BCIN-8337, BCIN-8171, BCIN-2681, and sealed BCED-4819; case-insensitive contamination scanning; a replay-freeze contract; and an independently adjudicated semantic calibration set at 12/12 agreement. The BCED-4819 semantic holdout remains pending independent QA-architect adjudication and is not self-approved by this release.
- **Live coverage-contract-v3 execution in qa-browser-test:** immutable manifest projection, digest-bound Stage-4.5 approval, P0/P1-first scheduling, state-compatible batching, budget-aware canaries, typed failure propagation, append-only unit accounting, retry ceilings, amplification gates, and sanitized knowledge-feedback results.
- **Observable execution projection:** Phase 7 now applies evidence-backed substitutions before contract emission and routes impossible dimensions to explicit manual gates.

### Changed
- Coverage-contract mode now defaults to `enforce` for plans carrying a valid sidecar; old plans without sidecars retain legacy execution, `shadow` remains available for comparison, and `off` is the rollback mode.
- The four-feature offline execution-contract shadow benchmark is green at 40/40 gates with amplification at or below 1.0 and zero fixture-block rate.

### Fixed
- V3 review, approval, and execution now use and revalidate the frozen manifest instead of reopening the mutable planner sidecar; tampered, structurally inconsistent, evidence-free, or untyped terminal results fail closed.
- Parallel result ingestion records explicit outcomes before propagating fixture/reset blocks, approval evidence survives state-save interruption, and feedback no longer claims inventory persistence before an inventory writer runs.

## [0.15.48.0] - 2026-07-23

### Added
- **Four-role defect-recall benchmark for qa-plan-orchestrator** (`npm run eval:defect-recall`): BCIN-8337/BCIN-8171 training regressions, sealed BCED-4819 blind predictive holdout, BCIN-2681 proportionality control — deterministic structural scoring, typed fixture sanitization with SHA-256 pinning, contamination/provenance scans. Red-on-purpose until the Milestone-A three-trial replays land (scorecard + approvals register in `benchmarks/defect-recall/MILESTONES.md`).
- **GitHub change impact is a default planner evidence source**: `github_diff`/`github_traceability` artifacts, a four-state evidence contract (`available | legitimately_empty | pre_implementation | unavailable`) persisted to `evidence_state_<KEY>.json`, reconciled at phase-1 completion and on `--refine` (nonterminal states always re-dispatch); P0/P1 finalization blocks when Jira names changes and GitHub is unavailable.
- **Structured risk vectors with deterministic semantic IDs** (`risk_<8hex>`, display ordinals only for humans) in the Phase-3 coverage ledger, with blocking post-validation: unresolvable evidence refs, category-only rows, P0/P1 rows without precondition→transition→oracle, unmapped GitHub changes, N/A-without-evidence, and unbounded platform expansion all halt; silent candidate surfaces get exactly one P3 presence smoke per platform family.
- **Hard risk-to-scenario traceability gates** at Phases 5a/6: every P0/P1 risk must be directly covered (single scenario or one ordered `depends_on` journey) through a verified route before accept; `risk_traceability_<KEY>.json` artifact; approved `deferred_coverage[]` replaces silent trimming; picker/browse consumption-leg and cross-surface save/reopen journey rules.
- **Value equivalence and criticality in the coverage spine**: representative/promoted/collapsed roles with R1-R4 promotion codes, reviewed boundary-class registry (`references/value-boundary-classes.md`), P0/P1 unresolved-equivalence blocking with frozen-evidence-inventory resolution, first-value-executed `Iterates:` projection.
- **Fixture feasibility and typed observability contracts**: prerequisite kinds, field-specific evidence semantics (name-only inventory match never proves authorability), capability-level Workstation routing (`workstation_via_webstation` only with parity evidence), degenerate-representative rejection, provenance windows (90-day/release-train downgrade), `physical_base` alias normalization.
- **Machine-owned execution contract**: Phase 7 atomically emits schema-validated `qa_execution_contract.json` (v1 schema, browser coverage-contract v3) with evidence-first master selection, ordered multi-leg journeys, state/reset contracts, fixture-binding tri-state, sanitized feedback probes; promotion refuses on any P0/P1 gap, empty check, unapproved deferral, or GitHub-unavailable evidence block.
- **qa-browser-test v3 consumer** behind `off | shadow | enforce` rollout (default `off`): digest-checked fail-closed sidecar consumption, shadow builds v3 while executing legacy, designed enforce boundary pending maintainer approval; append-only journal status vocabulary, amplification metrics (≤1.5 initial / ≤2.0 realized), sanitized `knowledge_feedback_results.json` recorder with the unsupported-evidence ladder. Offline four-feature gate: `npm run eval:execution-contract-shadow`.
- **Learning loop**: qa-plan-gap-miner emits reviewable `boundary_class_proposals.json` (never edits the registry); strategy-knowledge collects exactly the feedback sidecar through a typed validator that rejects secrets, absolute refs, and unrestricted payloads.

### Changed
- qa-dep-classifier no longer demands every `Iterates:` member bind to a fixture: routes bind only on verified authorability, otherwise `unverified` with remediation; P0/P1 needs some verified route, not necessarily browser.
- Interrogation taxonomy gains a conditional mode-state bank (outline, subtotal-visibility, empty-container, search-active, view-mode-toggle, navigate-into-child-and-back) consulted even when no defect names the state.

### Fixed
- Stale `objects_to_create.json` from a refused phase-7 promotion is regenerated (not silently reused) when the plan file is newer than the manifest; manifest normalization and knowledge-reindex failures now log instead of being swallowed.

## [0.15.47.2] - 2026-07-23

### Fixed
- **qa-browser-test progress reconciliation now treats per-unit `result.json` files as the verdict authority.** Stage 6/7 sweeps update each structured scenario in place, surface block reasons from `errors[].component`, count dispatched units without results as `No Result`, reset stale runtime verdicts, remove only genuine legacy Test 0 append stubs, and derive one consistent header summary without appending duplicates.
- **Scoped Stage 6 resumes no longer finalize execution when their requested units are already terminal or cannot run.** The orchestrator continues with the next globally runnable pending batch, while malformed dispatch history fails reconciliation loudly instead of silently corrupting no-result classification.

## [0.15.47.1] - 2026-07-23

### Fixed
- **The spawn-timeout-budget gate no longer merges or drops test bodies when comments contain quote characters.** Parenthesis matching and executable-call discovery now share Acorn's JavaScript token stream, so `//` and `/* */` comments are skipped without confusing apostrophes for string boundaries, while string, template, and regex literals remain atomic. Regression coverage pins the original adjacent-test misattribution to the correct line and spawn count and guards regex literals containing comment-like text.

## [0.15.47.0] - 2026-07-23

### Added
- **qa-browser-test: canonical sharded run artifacts released (ADR 0027, run-dir-sharding Tasks 1–18).** Every NEW coverage-contract v2 run now stores progress as the canonical `test_progress/` directory (lean `manifest.json` + static `header.md` + strict per-family `shards/<family>-NN.md` unit fragments, ≤ 40 units / 24 KiB target per shard, derived Status Summary) and every new object manifest as `objects_to_create/` (manifest + metadata + shards, both flat and `sub-object-v1` schemas, atomically promoted). Stage 3 planning runs as resumable per-shard waves with bounded 64 KiB prompts and staged checkouts; Stage 4 reviews the header and every shard as independent content-hash-bound targets with per-shard rewrite rounds; structural-gate defects route to their owning shard; Stage 4.5 approval is digest-bound to an immutable `derived/test_progress.<sha256>.md` snapshot; runtime unit updates mutate exactly one owning shard through the progress repository. V1 runs stay monolithic throughout, byte-identical.
- **`migrate-run-artifacts <runDir>` now migrates progress too** (`scripts/lib/run-artifacts/migrateProgressArtifact.mjs` + pure `progressHeaderSemantics.mjs`): a legacy v2 `test_progress.md` monolith is decomposed into the canonical directory only after semantic header equality (parsed fields/table rows vs the deterministic re-render — differing semantics fail with `PROGRESS_HEADER_MISMATCH`, never silently rewritten), unit-body equality under CRLF→LF normalization, parsed deep-equality, identical ordered unit/check ids and status counts, an identical structural-gate result, and full store validation; only then are the exact source bytes archived at `archive/test_progress.v1.md` and verification evidence merged into `archive/run-artifact-migration.json` (objects entry never truncated; a refusal aborts before any evidence write). Idempotent, interruption-recoverable (equal coexistence completes, unequal refuses), no `--force`; v1 monoliths report `absent` and are never touched.
- Task 18 integrated E2E coverage (`coverageContractE2E.test.mjs`): one-shard and multi-family/multi-chunk canonical runs, partial planner-wave resume with oversized-staging rejection, a failed shard review rewritten alone with scoped re-review, cross-shard dependency closure stubs, gate-violation ownership routing, digest-bound approval round-trip, runtime tick + derived-summary reconcile, v1 monolith isolation, both object aggregate schemas, and the final boundary assertion (transitional allowlist mechanisms absent; only the permanent repository/migrator modules construct legacy artifact paths).

### Changed
- qa-browser-test docs describe the snapshot-based canonical flow: SKILL.md (new **Canonical Run Artifacts & Migration** section; Stage 4.5 now instructs reading the immutable `manifest.snapshot_path` snapshot instead of the stale "Read `test_progress.md` at `manifest.test_plan_path`"), `templates/test_progress.md`, `templates/objects_to_create.md` (classifier output remains aggregate staging — not made untruncatable by this work), `reference/cli-flags.md` (Migration Verb table), and `docs/workflow-diagram.html`. SKILL.md size-budget gate raised 500 → 600 lines to hold the mandated section.

### Fixed
- Pre-landing review fixes: hoisted the per-scenario `resolveProgressPath` re-read out of the execution loop (was O(shards×units) per completed scenario on canonical runs); the approval stage's six operator-control-file unlinks now rethrow non-ENOENT errors instead of blanket-swallowing them (`unlinkIfExists`, mirroring the #374 pattern); `reproReportBuilder` no longer double-catches repository reads, so a corrupted/ambiguous objects store fails the repro report closed instead of silently reporting zero objects.

Note: the run-dir-sharding plan pinned this entry's date as 2026-07-22; the release landed 2026-07-23 (calendar rolled during the 18-task execution), so the actual date is used.

## [0.15.46.0] - 2026-07-22

### Added
- **qa-browser-test: `Webstation` is now a browser platform** in `matrixExpansion`'s allowlist. Webstation is the browser Workstation client (the `/MicroStrategyLibrary/apps/…` admin-modeling/workstation SPA) driven via the existing `webstation` role URL — a genuine browser surface, distinct from the `Workstation` desktop client, which stays manual. Previously any Workstation/Webstation surface fell through to manual/unsupported, so a plan whose Workstation legs are exercised through the browser SPA (BCIN-8194, per operator direction) could not have those units dispatched. `matrixExpansion.test.mjs` asserts Webstation → browser while Workstation stays non-browser.
- **8 BCIN-8194 test users recorded in the tec-l-1183620 inventory** (previously-empty user shard): `ai-admin-1..5` (existing System Administrators → USR_FullPrivilege; `ai-admin-2/3` doubling as the two distinct MBX_TwoRecipients mailboxes) plus the three privilege-restricted fixtures the env lacked (`qa8194-noemail`, `qa8194-scheduleonly`, `qa8194-subothers`). All 8 carry distinct `@microstrategy.com` addresses on the Webmail device — previously all five ai-admins shared one address, which made MBX_TwoRecipients unsatisfiable.
- Domain-skill knowledge from the BCIN-8337 run: Library advanced-sort and report-authoring articles (advanced-sort-report-editor, save-and-save-as, sort-verification, report-editor) plus new `drafts/inbox.md` entries.

### Fixed
- **qa-test-planner could not build large test plans** — with only Read+Write it had to emit all of `test_progress.md` in a single response, which truncates on coverage-contract v2 plans (BCIN-8194: 283 units repeatedly landed as ~126 with the BI Web and Webstation sections dropped). The agent now carries Edit (both `.claude` and `.github` mirrors) so it appends unit batches incrementally, matching the access most other qa-* agents already have.

### Changed
- The tec-l-1183620 real-inventory regression guard now pins post-migration growth explicitly: stripping exactly the 8 recorded BCIN-8194 user rows (and the refreshed scan stamp) must re-produce the archived v1 monolith byte-for-byte; the rebuild `totalObjects` pin moves 253 → 261.

## [0.15.45.1] - 2026-07-21

### Changed
- **The Library admin-console knowledge article was sending readers to a URL that 404s, and that specific staleness had already cost a real QA run.** The app slug was renamed `admin-modeling` → `workstation` (and the trailing slash is now required: `/apps/workstation` without it also 404s). The failure mode is nastier than a broken link — a server-side Tomcat 404 on the admin console reads exactly like *"this admin UI was never implemented"*, which is how a whole cluster of BCIN-8171 units came to be reported blocked. The article now leads with a read-first callout carrying the verified path table, so the next reader cannot repeat the inference. Every in-body occurrence was updated; the old slug is retained deliberately in the frontmatter tags and in the callout table so a search for the dead name still lands here.
- Article retitled and re-tagged to cover object-browser column defaults as well as the original System Status/banner material, and `source` now credits both `qa-browser-test/BCIN-2681` and `qa-browser-test/BCIN-8171`. The filename is left unchanged on purpose — seven docs reference it by path.

### Added
- **The object-browser default-column setting is now documented: `api/v2/applications` → `reportSettings.objectInfoVisibility`**, six keys (`type, owner, acg, dateCreated, dateModified, description`) and deliberately no `name` (Name is locked visible). Includes the admin path (Report Settings tab → INFORMATION DISPLAY), the privilege split (write is gated behind *Library-Anwendung verwalten* with a 403 `ERR014`; **read is not gated at all**), and the fact that writing a `name` key returns 204 but is silently stripped on read-back — so a 204 must not be read as "stored as sent".
- **The application-context trap, written up because it produced a false product-defect verdict before being caught.** The report editor runs under the *default* "Strategy" application, not whatever app surface you navigated in from; setting `objectInfoVisibility` on a custom app and browsing in from its `/app/config/<id>` surface never enters that app's context, so the setting is simply never read. The resulting "zero network requests referencing my application id" is indistinguishable at a glance from "the product ignores the setting". The article gives the tell (read `applicationId` off the editor's own `POST /api/model/reports/<id>/instances` bootstrap call) and the general lesson: before concluding a feature is ignored, prove it was in scope for the surface under test.
- Two trap notes that cost time in this run: the `workstation-web` plugin `404` is **noisy but non-blocking** (Applications/Report Settings are served by `workstation-administration-monitors` and work for an admin; a non-admin's blank pane is the role gate, not this bug), and the same-name parallel-lane hazard that surfaces as a spurious `Cannot create object because the name is in use` on save.
- An end-to-end recipe for testing column defaults, including the reminder that the persistence key is the PREFIXED `mstr.report.objectBrowserGridColumnOptions` (the bare key is a no-op) and that the ag-Grid Columns tool panel — not the virtualized header row — is authoritative.

## [0.15.45.0] - 2026-07-21

### Fixed
- **The symlink-fragile main-guard sweep is finished — 30 further CLI entry points now actually run when reached through a symlink.** Node resolves `import.meta.url` to a file's **real** path while `process.argv[1]` keeps the path as typed, so any guard comparing the two never fires through a symlink (`.claude/skills/<name>` is one) and the process exits **0** having printed nothing. Four more spellings were involved, none of which the original sweep's grep matched: the ``import.meta.url === `file://${process.argv[1]}` `` template (21 files), `process.argv[1] === new URL(import.meta.url).pathname` (4), `process.argv[1] === fileURLToPath(import.meta.url)` (2), and `resolve()`-wrapped comparisons (3) — `resolve()` normalizes a path but does not follow symlinks. The template form carries a **second** defect on top of the symlink one: it builds a file URL by string concatenation instead of `pathToFileURL`, so it also breaks on any path needing percent-encoding, a single space being enough.
- **`skills/jenkins/scripts/analyze.mjs` could not run at all** — it imported `matchPattern` from `./jenkins.mjs`, which declared the function without `export`, so the module died at load with a `SyntaxError`. `analyze.mjs:170` genuinely uses it. Unrelated to the guard work and pre-existing on `main`; found by running every script before writing its test.
- **`skills/rca-orchestrator/scripts/lib/generate-rcas.mjs` could not run at all** — it imported `dirname` from `'fs'` rather than `'path'`, while calling it at lines 27 and 59. Same story: pre-existing, unrelated, load-time fatal.

### Changed
- **The symlink regression test no longer accepts a load-time crash as proof that a guard fired.** It asserts output, because a guard that does not fire prints nothing — but a module that dies *before* the guard is reached also prints, and also exits non-zero, so output alone passes **vacuously**. That is not hypothetical: the two broken imports above would have been certified by it. The test now additionally asserts the output does not look like a module-load failure, and that assertion was verified to bite by re-breaking the `matchPattern` export.
- The test's entry table carries **per-entry driving arguments**, because some scripts must not be run bare. `benchmarks/qa-plan-v2/run-eval.mjs` would start a real eval with LLM calls, so it is driven with `--validators-only`, which it refuses outright without `--run-dir`. Every other entry was verified by hand to be read-only and to answer no arguments with a usage message. All 30 were confirmed failing before the fix.
- `capability-draft-admin.mjs` sheds a `fileURLToPath` import the change left dead; its `resolve` import stays, still in use.

### Known gaps
- `runtimeEnv.mjs` appeared on the reported list but was **never broken** — it already carries an `endsWith('/runtimeEnv.mjs')` fallback that fires regardless of symlinks. The real count was 30, not 31.
- **Roughly 18 files still hand-roll the same `realpathSync` comparison inline** (`_realArgv1` / `_resolvedArgv1`). They are **correct**, merely duplicated, so replacing them with the helper is cleanup rather than a fix and is deliberately not bundled here.

## [0.15.44.0] - 2026-07-21

### Fixed
- **Eighteen CLI entry points exited 0 having done nothing when reached through a symlink.** Node resolves `import.meta.url` to a file's **real** path while `process.argv[1]` keeps the path exactly as the caller typed it, so every guard comparing the two directly fails to fire the moment the script is reached through a symlink — and this repo ships one: `.claude/skills/<name>` → `skills/<name>`. The process then prints nothing, does nothing, and exits **0**, which is indistinguishable from a successful no-op. `resolve()` does not rescue it; it normalizes a path but does not follow symlinks, and three of the fixed spellings were already `resolve()`-wrapped. The 12 files carrying the exact `fileURLToPath(import.meta.url) === process.argv[1]` form are fixed, plus six more found while verifying: `test-support/qpo-ratchet/cli.mjs` (the `ratchet:qpo` entry point, missed by the first sweep because it assigns the comparison to a `const` before testing it) and qa-plan-orchestrator's remaining CLI entry points — `runPhase.mjs`, `refine.mjs`, `costTrackerHook.mjs`, `run-eval-orchestrator.mjs` and `canary-capability-fetch.mjs`. **Every one of the eighteen has a real `main()` behind its guard**, so none was dead code that could simply be deleted: seven are wired to a `.sh` or npm script and the rest are manually invocable, and fixing preserves the CLI that deleting would have removed.
- **Three tests had pinned this defect as expected behavior rather than fixing it.** `cliMatrix.generateFixture.test.mjs` asserted, in its own words, that a symlinked invocation *"exits 0 with ZERO output, not even usage"* — including the **directory-symlink** shape, which is the realistic trigger, since `run.sh:4` computes `SCRIPT_DIR` with a logical `pwd` that preserves a symlinked directory's spelling. Those characterization tests now assert the repaired behavior. Their `runPhase.mjs` cases are deliberately driven with **no arguments**: `phase1` enters the real phase and blocks, which is silent for an unrelated reason and so cannot distinguish a guard that fired from one that was skipped.

### Added
- **`lib/isMainModule.mjs`** — one tested home for a comparison eighteen call sites were getting subtly wrong. It compares **real** paths, which is exact and sidesteps the trap in substring matching: two skills may each own an `entry.mjs`, so `argv[1].includes('entry.mjs')` can fire the wrong one, and a dedicated test pins that case. This is not a new idea in the repo so much as a consolidation of an existing one — **18 other files already hand-roll the same `realpathSync` comparison inline** — and the import direction is well established, with 91 files already importing from the repo-root `lib/`.
- **`test-support/tests/mainGuardSymlink.test.mjs`** — drives all eighteen entry points through a symlinked copy of the repo from a scratch working directory. Each was verified by hand to be read-only and to print usage when given no arguments, so the assertion is simply that it *runs*; silence plus exit 0 is the bug. All eighteen were confirmed to fail this test before the fix.

### Changed
- `refine.mjs` and `costTrackerHook.mjs` shed their now-dead `resolve`/`fileURLToPath` imports. This is not tidying: the single added import line had pushed `refine.mjs` from 1018 to 1019 lines and tripped the qpo ratchet's no-growth gate, and dropping the dead imports returns it to exactly its baseline.

### Known gaps
- **31 files across roughly a dozen skills remain symlink-fragile in other spellings**, the bulk of them ``import.meta.url === `file://${process.argv[1]}` `` — a form that additionally breaks on any path containing a space, since it builds a file URL by string concatenation rather than `pathToFileURL`. Recorded here rather than swept into this change.
- `skills/qa-summary/scripts/lib/phase1.mjs` is fixed separately in the qa-summary pipeline release and should be migrated onto `isMainModule` once both land.

## [0.15.43.0] - 2026-07-21

### Fixed
- **Phase 1 never actually read Jira, so every QA Summary published under the last-resort placeholder title.** `phase1.mjs` called the `jira` CLI with `--output json` — a flag this CLI does not have (`jira issue view --help` lists only `--comments`, `--plain` and `--raw`). The call exited non-zero, `fetchJiraFeatureMeta` swallowed it with a bare `return null`, and `jira_feature_meta.json` was written with `summary: null`, so phase 5 fell back to `QA Summary — <KEY>` instead of `<KEY>: <summary>`. `release` was null for the same reason. Three distinct defects sat behind one symptom and all three are fixed: the flag is now `--raw` (identical response shape, so the existing field parsing is untouched); the call routes through `skills/jira-cli/scripts/jira-run.sh`, because the bare binary needs `JIRA_API_TOKEN` exported and would have failed even with the right flag; and a failed fetch now logs a warning carrying the CLI's stderr, since the original defect was invisible precisely because a failed lookup was indistinguishable from an issue with no summary. Verified against live Jira, not a fixture: BCIN-8038 now resolves to summary *"Support to create snapshots with multiple selections."* and release *26.08*. **The test suite had been green throughout, because the stubs encoded the bug** — they emulated a `jira` that accepts `--output json`. The stubs now mirror the installed CLI and reject the flag exactly as it does, and the tests pre-export credentials so they no longer silently read the developer's own `.env`.
- **The documented APPROVE command was a silent no-op that read as a rejection.** `SKILL.md` documents the approval handshake as `QA_SUMMARY_APPROVAL_DECISION=APPROVE bash scripts/phase4.sh <key> <dir> --post`, but the approval branch was gated on `mode !== '--post'`. Passing the documented flag skipped approval, fell through to the verdict re-read, found the still-`accept` verdict left by the review round, and looped back to `awaiting_approval` — printing `Awaiting APPROVE or revision feedback` and exiting 2, exactly as though approval had been refused. The code now accepts both spellings rather than the doc being changed to match it: `--post` is the convention every other phase uses, so phase 4 stops being the lone exception. An approval decision supplied in a state that cannot consume it now fails loudly and names the actual `overall_status`, because silently ignoring it is what made the original bug expensive to diagnose; the `changes_requested` re-entry is exempt, since that is the documented step immediately after supplying feedback. **Phase 4 had no test coverage at all** before this.
- **Re-running phase 0 discarded the Confluence publish target.** `phase0.mjs` rebuilt `task.json` from scratch on every invocation, so `publish_mode`, `parent_page_id` and `confluence_target` reverted to `null` unless the operator re-supplied them, leaving phase 5 with nothing to publish to. This fires routinely rather than rarely: `orchestrate.sh` restarts from phase 0 on every invocation, and the input-validation block that would otherwise prompt for a target only runs while the report state is `FRESH` — which it stops being as soon as phase 0 has run once (it becomes `CONTEXT_ONLY`). So nothing re-asked for the target and nothing warned that it had been dropped. The target is operator-supplied configuration captured once, not derived state, and is now carried forward; explicitly supplied input still wins, which a second test pins.
- **Two further silent paths, found by pre-landing review of this very branch.** `fetchJiraFeatureMeta`'s `JSON.parse` still sat inside a blanket `catch { return null }`, so a payload that arrives with a **zero** exit but is not JSON — an SSO or error page, a banner line prepended to the response, a truncated body — reproduced the exact silent null this release exists to remove. The parse now has its own handler that logs the parse error and the first 200 characters of what actually came back. Separately, the new phase-4 guard exempted the whole `changes_requested` re-entry, which meant a stray `APPROVE` set during draft regeneration fell through to the review re-spawn and was discarded without a word; only lingering **feedback** is exempt now, and a contradictory `APPROVE` blocks. Both are covered by tests confirmed to fail against the pre-fix code.
- **`phase1.sh` exited 0 and printed nothing when reached through the `.claude/skills` symlink.** Root-caused rather than worked around: the wrapper is correct, but phase 1's main guard compared `fileURLToPath(import.meta.url)` against `process.argv[1]`. Node resolves `import.meta.url` to the real path while `argv[1]` keeps the path as typed, and `.claude/skills/qa-summary` is a symlink to `skills/qa-summary`, so the two sides never matched, the guard never fired, and the process exited 0 having done nothing — indistinguishable from a successful no-op. Phase 1 was the **only** phase using strict equality; `phase0` and `phase2`–`phase6` all use `process.argv[1]?.includes('phaseN.mjs')`, which is symlink-immune, and that is exactly why `phase1.sh` alone appeared inert. Phase 1 is now the seventh consistent guard rather than an eighth spelling. Reproduced before and verified after through the symlink path: `EXIT=0` with no output became `BLOCKED: Missing task.json. Run Phase 0 first.` with `EXIT=2`. A subprocess regression test symlinks the skill root into a temp directory so the failure mode is covered rather than described. **Twelve further `.mjs` files repo-wide carry the same guard**; they are recorded rather than swept into this release.

### Changed
- **PR risk classification now has a single source of truth, and that source now recognises the format the pipeline actually emits.** `parse_pr_impact_md.mjs` and `summarize_pr_impacts.mjs` both parse `pr-N_impact.md`, and disagreed — the report and the phase-4 summary are read side by side, so a contradiction between them is indistinguishable from a real difference in assessment. The older parser classified by proximity across the whole document (`/high.{0,20}risk|risk.{0,20}high|critical|p0/i`), which both invented ratings and missed real ones: *"no high risk areas touched"* became `HIGH`, an incidental `p0` mention became `HIGH`, and the `### QA Regression Risk` + `**Rating: High**` shape became `MEDIUM`, because `.` does not cross the newline between label and value. Risk now delegates to `summarize_pr_impacts.parseRiskLevel`; `linked_jira`, `merged_at` and `risk_note` have no equivalent there and stay put. Measured against all **171** real `pr-*_impact.md` files under `output/`: 131 unchanged, 40 reclassified. Spot-checked against the documents themselves — BCIN-8038 `pr-1` `MEDIUM → HIGH` is the file that states `**Rating: High**` (the masked high-risk PR noted when #379 landed), and BCIN-8211 `pr-4` `HIGH → MEDIUM` states `**Risk rating: Medium**` while the old `HIGH` came from the prose *"highest-risk surfaces"*.
- **`parseRiskLevel` itself required a colon, and so read 27 real impact files as MEDIUM while they declared otherwise.** This is a pre-existing defect shipped in #379, found while consolidating and fixed here rather than propagated into the report. `phase4.sh:122` gives the impact subagent **no output template**, so format variance is expected — and the most common shape it emits states the rating as a heading with the value on its own line, with no colon anywhere:

  ```
  ## 3. QA Regression Risk Level

  **LOW**
  ```

  The colon-anchored pattern could not see it, so it fell through to the `MEDIUM` default. **27 of the 171** files state their rating only in this form, and for **12** of them the declared value is not `MEDIUM` — genuine `HIGH` and `LOW` ratings were being reported as `MEDIUM`, which `references/report-review-rubric.md:45` separately treats as a review failure when risk levels come out uniform. `parseRiskLevel` now recognises both shapes and takes whichever appears **first** in the document. The heading form requires the level to be **alone on its line**, which is what stops a `Risk` heading followed by *"Low latency improvements"* from being read as a rating — covered by an explicit negative test. Corpus distribution went from MEDIUM-dominated to `MEDIUM` 68 / `HIGH` 60 / `LOW` 43.
- One caveat is left deliberately unfixed and stated rather than buried: `parseRiskLevel` takes the **first** stated rating, so a document enumerating per-area risks reports its first area rather than its maximum. Exactly **1 of the 171** files states more than one rating (BCDA-9155 `pr-2`: first `LOW`, max `MEDIUM`); changing first-wins to max-wins is a policy decision beyond this consolidation. The older parser had **no `risk_level` test coverage at all**, which is how the drift survived; the heading form now has fixtures copied from real pipeline output rather than invented ones.

## [0.15.42.0] - 2026-07-21

### Changed
- **`qa-plan-orchestrator`'s production modules are being decomposed against a hard 200-line/50-line limit; batches 1-4 of 9 are done.** Measured, not estimated: **36 → 8 modules over 200 lines and 63 → 25 functions over 50**, across 125 → 229 files. `qaPlanValidators.mjs` went **2,704 → 94 lines** (now a pure re-export facade with all 42 original public exports verified intact by an `Object.keys` diff), `workflowState.mjs` 893 → 57, `run-eval-orchestrator.mjs` 723 → 88, `capabilityFetchRunner.mjs` 555 → 147, `contextRules.mjs` 483 → 43, `ensureCapabilityEvidence.mjs` 456 → 193. This is a **structural refactor only** — every extraction preserves public imports, CLI exit codes, structured markers and their ordering, prompts, artifact bytes, validation decisions, error types and codes, and side-effect ordering. Behavioral defects found along the way were recorded unfixed rather than repaired inline, so that no behavior change rides inside a structural commit. **The remaining five batches are not done** — `runPhase.mjs` (2,900), `refine.mjs` (1,018), `promptBuilders.mjs` (968), `phase4aShards.mjs` (501), `runPhase2_5.mjs` (451), `runPhase4_5.mjs` (338), `uxAccessProbe.mjs` (252) and `compressEngine.mjs` (202) are still over the limit, and the ratchet baseline ships deliberately non-empty to record exactly that.

### Added
- **A size and dependency ratchet that makes the remaining work mechanically enforceable** (`npm run ratchet:qpo`, `test-support/qpo-ratchet/`, 252 tests). Function size is measured on a real JavaScript AST — `acorn` is now an explicit devDependency rather than a transitive parser borrowed from vite — because a brace-count heuristic mismeasures exactly the constructs this refactor produces: multiline signatures, callbacks, arrows, object methods, nested functions, getters and setters. A parse failure in an in-scope production file **fails closed**; it can never read as zero violations. The import graph covers static imports, re-exports and relative dynamic imports, detects cycles via Tarjan SCC, and flags any domain module importing a composition entrypoint. `baseline.json` shrinks and never grows: `--update` prunes resolved entries and **refuses** to absorb a regression, so a red run cannot be silenced by regenerating the baseline. `--close-batch <id>` checks the **absolute** limits for one batch's assigned violations, which plain `check` deliberately does not — `check` gates regressions, and a function that shrank from 150 to 62 lines against a 50-line limit passes it. That trap bit batch 1 before the mode existed.
- **A CLI compatibility oracle for all eight entrypoints** (`scripts/test/cliMatrix.*`), pinning exit codes, structured markers, marker **order**, and which **stream** each marker is written to, for `runPhase.mjs`, `refine.mjs`, `runPhase2_5.mjs`, `runPhase4_5.mjs`, `run-eval-orchestrator.mjs`, `canary-capability-fetch.mjs`, `generateFixture.mjs` and `costTrackerHook.mjs`. `runPhase4_5.mjs` had no subprocess coverage at all before this. The oracle is proven to bite rather than assumed to: patching a `SPAWN_MANIFEST` emission from stdout to stderr turns the relevant tests red, and reverting turns them green. Two of the four modules involved have no main guard and can only be driven through `runPhase.mjs`'s CLI, which is why they had been untested at this level.
- **A facade-routed-import check, because the same defect recurred in three consecutive batches.** A module that imports a name through a compatibility facade rather than the name's physical home works today and breaks the moment the facade is removed. The check resolves, for every import, whether the name is physically declared at its source or only re-exported by it, following `export * from` chains transitively and reporting unresolvable chains rather than passing them. **It found 127 instances where manual code review had found 7**; all are repointed, with every binding verified identical before and after.

### Fixed
- **Fixture staleness detection had silently lost most of its coverage — a real regression this refactor introduced, caught before merge.** `EVIDENCE_SOURCE_FILES` hashes a fixed list of source files to decide whether a committed eval fixture is stale, and three of the six listed files had been hollowed into near-empty facades (`workflowState.mjs` 33,035 → 2,482 bytes, `runtimeEnv.mjs` 8,181 → 3,978, `contextRules.mjs` already hollowed). The logic moved to eleven leaves that were not hashed. Proven rather than inferred: mutating `saveState`'s write call in `runStateIO.mjs` left the computed hash **unchanged**, so `run-eval-orchestrator` would have run against a fixture generated by materially different state-serialization code while reporting it fresh, and every downstream eval gate would have scored stale evidence as current. The hashed set is now expanded to each hollowed facade's measured transitive closure, with a guard test that recomputes those closures and fails if a future batch hollows a listed file again. `runPhase.mjs` is deliberately excluded from closure expansion and hashed directly — it still reaches 194 of 228 files, so expanding it would mark the fixture stale on nearly any unrelated edit.

### Security
- **The capability trust boundary (ADR 0025) was re-verified against the decomposition, not assumed.** `GROUNDING_TOOLS` remains a single shared constant excluding Tavily — it was deliberately not duplicated into a second leaf, so the two copies cannot drift apart. Hash verification survives at all three sites, each hashing bytes the runner itself read, and no agent-supplied value reaches a receipt. The SSRF guard extracted to `capabilityDnsPolicy.mjs` is byte-identical to the previous inline logic and is now better covered than before — 14 disallowed cases including CGNAT, `0.0.0.0/8` and IPv6 ULA/link-local, with redirect-to-private still covered end to end.

## [0.15.41.0] - 2026-07-21

### Changed
- **The object inventory is now a sharded directory, not one JSON file.** `environments/<env-id>/inventory.json` is replaced by `environments/<env-id>/inventory/` — exactly six files: `metadata.json` plus one shard per category (`report.json`, `dashboard.json`, `document.json`, `user.json`, `others.json`). The single blob had stopped being reviewable in a PR and conflicted on every concurrent write; sharding by object type localizes both. Sharding would ordinarily destroy the aggregate order consumers rank against, so each shard entry is an envelope `{ position, object }` carrying the object's index in the one aggregate list — reassembly sorts by `position` and *requires* it to be contiguous and unique from zero, making an exact round trip verifiable rather than assumed. `metadata.json` additionally records a per-shard `{ file, count, sha256 }` digest that every read verifies, so a hand-edited or half-written shard fails loudly instead of silently shrinking the inventory.
- **All production access goes through one locked repository boundary.** `scripts/lib/inventoryRepository.mjs` (`readInventory` / `updateInventory` / `initializeInventory`) is the sole entry point; no caller opens a shard file or composes its own lock. Every operation takes the per-environment lock and runs crash recovery *before* it reads. Writes stage a complete validated snapshot in a sibling directory and promote it by directory swap (active → `.inventory-rollback`, staging → active, re-validate, drop rollback), so a crash at any point resolves deterministically on the next locked access rather than leaving a partial inventory. Two boundaries are deliberate and worth stating: an absent environment directory returns the seed *without* taking the lock, because taking it would create the lock file — and the directory — as a side effect of a pure read; and **browser capture runs outside the lock**, with only the final merge locked, so a hung browser walk cannot block every other consumer.
- **`tec-l-1183620` was migrated and the v1 file archived, audit-only.** A one-shot migrator produced the committed shards (253 objects: report 126, dashboard 84, document 10, user 0, others 33), and the original was moved with `git mv` to `environments/tec-l-1183620/archive/inventory-v1-monolithic-2026-07-20.json`, byte-identical (SHA-256 `670419e449770125a645f5ecb7e777144b31492b175848f03384d170efde9020`). It is retained so the migration stays auditable and nothing more. **No runtime code path reads it and there is no fallback to v1** — a missing v2 store yields the seed, never a v1 read; the only readers are the migrator and the real-data regression test, both by explicit path. Regression coverage asserts the v2 store reassembles to the archived v1 aggregate exactly and that limited queries for `BCIN-8324`, `BCIN-8337` and `BCED-4945` are unchanged.

### Added
- **A `rebuild` verb, because the sharded store had no way back once it was touched by hand.** Sharding localizes content conflicts, but every write rewrites `metadata.json` (five digests, five counts, `total_objects`), so that one file conflicts on *any* two branches that both recorded an object — and resolving it by hand means recomputing SHA-256, which nothing shipped could do. A stray `.orig` left by `git mergetool` had the same effect. In that state every read failed and `initializeInventory` could not repair it either, because recovery classifies the store terminal and throws before any write logic runs. `rebuild` regenerates `metadata.json` from the five shards, deliberately skipping recovery so it can run on a store that fails validation, and promotes through the same staged directory swap so the repair is itself crash-safe. It repairs the derived file and never invents data: shards that do not parse, violate the ordering invariants, or hold entries whose `object` is not a usable named object are refused outright. Stray non-dot files are quarantined rather than deleted; dot-prefixed files inside the inventory directory do not survive the swap. One deliberate refusal is worth stating — when a valid `.inventory-rollback` is present it is the only intact copy, so `rebuild` blocks with `INVENTORY_REBUILD_BLOCKED` rather than promoting over it, and recovering first will shelve the current active directory as `.inventory-invalid-active-*`.
- **Three stable error codes**, `INVENTORY_REBUILD_BLOCKED`, `INVENTORY_OBJECT_INVALID` and `INVENTORY_ACCESS_FAILED`, joining the existing set. `INVENTORY_ACCESS_FAILED` exists because the existence checks that decide "is there a store here?" previously swallowed *every* `stat` error as "absent" — so an `EACCES` or `EIO` on a real, populated environment read as "no inventory yet" and returned an empty seed, masking existing data as missing, and fed the recovery matrix a `missing` classification for a directory that was merely unreadable. Genuine absence (`ENOENT`, and `ENOTDIR` on a path component) still reads as absent; every other fault now propagates with the offending path. The same narrowing was applied to `activeSnapshotEquals`, `readAggregateFields` and the staging reaper, each of which had been treating an I/O fault as a benign default. `INVENTORY_OBJECT_INVALID` closes an asymmetry that would otherwise have been reachable through sanctioned verbs alone: `record` accepted an object with no usable `name` (`mergeObjects` coerced it via `String(obj.name ?? '')`), but `rebuild` refuses such an object — so recording one could brick the escape hatch. Validation now sits at the single `mergeObjects` choke point that `record`, `sync-run` and `scan` all pass through, and rejects the whole batch rather than writing a partial one. All 253 committed objects satisfy it.

### Fixed
- **A stale-broken lock could put two writers inside the critical section at once.** The holder's `finally` unlinked the lock path unconditionally, without checking the file was still its own — so when a holder was stale-broken by a waiter, the original holder's release deleted the *new* holder's lock file, leaving that holder running with no lock on disk and a third process free to acquire. Under v1 this was survivable: the lock guarded a single `tmp`+`rename` of one file, so two writers meant last-write-wins. Under the v2 directory swap it is a lost update — one writer renames active to rollback, the other promotes into the gap, and the first fails with a bare `ENOTEMPTY` having discarded its merge. The lock payload now carries a nonce and release only unlinks while that nonce still matches, and a holder refreshes the lock's mtime during a long hold so a legitimately slow write is not guaranteed to be broken. Stated precisely, because the weaker claim is the true one: the nonce prevents a broken holder from *evicting* its successor, which is what caused the lost update. It does not restore mutual exclusion for a holder blocked past the stale window — that remains possible in principle, and is unreachable in practice only because every critical section here is `fs/promises` I/O that never blocks the event loop.

## [0.15.40.0] - 2026-07-20

### Fixed
- **The vitest worker RPC timeout that 0.15.39.5 recorded as "not fixable from this repository" is closed ([#374](https://github.com/xuyin_mstr/qa-skills/issues/374)).** That entry was accurate when written: vitest 3.2.4 vendors birpc with `DEFAULT_TIMEOUT = 6e4` hardcoded and exposes no `rpcTimeout`, so no amount of local configuration could lengthen the window in which a worker must answer. The route out was not to configure around the timeout but to leave the runtime that hardcodes it. Vitest is now pinned to exact `4.1.10` across the root, `skills/qa-plan-orchestrator` and `skills/qa-plan-gap-miner` — manifests, lockfiles *and* installed runtimes each verified, because a manifest that names a version it does not install is precisely the failure 0.15.39.4 had to fix once already. The legacy per-pool thread-count option was replaced with a top-level `maxWorkers: 6` in all three configs; `qa-plan-gap-miner` had **no** cap at all beforehand and is subprocess-heavy across ~24 files, which is why its workers were the ones starving the RPC channel. The `skills/strategy-knowledge` subprocess fixture was made hermetic with a per-module temporary `HOME` and its per-spawn timeout cut 30s→10s, so its two-call idempotency test now budgets 20s inside vitest's 30s rather than exceeding it. Evidence: a three-run soak, **3/3 exit 0, 805 files / 8580 tests each, four green gates, and zero `onTaskUpdate`, `Channel closed` or unhandled-worker occurrences**. The 3→4 major bump required **zero** test-compat fixes across ~8,600 tests. Stated plainly: three consecutive clean runs is strong evidence against an intermittent flake, not a proof of its absence. One migration detail is worth recording because it decides how the work had to be sequenced — re-introducing the legacy pool configuration under 4.1.10 prints a deprecation notice and **still exits 0**, so a version bump that left the configs alone would have silently dropped the worker cap to unbounded while looking entirely successful. The config migration was mandatory, not cosmetic.
- **Stage 6 charged retry attempts for manifests that were never dispatched.** `scenario_start` was appended during manifest *emission*, so merely rebuilding a manifest burned an attempt, and a scenario could exhaust its retry budget having never once run — the accounting measured the orchestrator's bookkeeping rather than the work. The transition moved to `mark-scenario-dispatched`, which is now the sole writer of that event. `generation` is computed once from the recorded dispatch events and threaded through both the serial and the parallel manifest requests, so the two lanes cannot disagree about which attempt they are on. `--attempt` is now required and validated: the previous `Number(x) || 1` collapsed `0`, `-1`, `abc` and an absent flag alike to `1`, which is indistinguishable from a correct first attempt. `resume_count` consequently now counts real dispatches instead of emissions; it is telemetry only and drives no control flow.
- **The coverage contract now fails closed in three places where it had been failing quiet.** A missing required check now names the check IDs it could not find, so the diagnostic identifies the gap instead of merely asserting one exists (warning text only — result status and exit semantics are unchanged). A frozen v2 coverage manifest can no longer silently survive a source plan that has been downgraded to v1: that combination now throws, and the existing manifest is left byte-identical rather than partially rewritten. And result-cleanup failures other than `ENOENT` propagate instead of disappearing into a blanket catch, which previously made a permissions or I/O fault on cleanup indistinguishable from a file that was simply already gone.
- **A hung parallel unit could silently destroy a valid finding.** `SKILL.md`'s parallel-lane instructions booked `mark-scenario-dispatched` on unit *return*, while the serial lane marked *before* spawn. A unit that hung therefore never advanced its generation, so redispatch reused the same one and minted duplicate finding ids — and the new `duplicate_target` rule then resolved that collision by suppressing the earlier, valid claim along with the duplicate. The loss was silent because every individual step behaved as designed. The parallel lane now marks before spawn, matching serial.
- **`parseDockerTag` could return another image's tag.** It returned the first tag-shaped entry it found regardless of which repository that entry belonged to, so a payload whose first entry is an ARM or cgr image yielded a confidently wrong answer. Selection is now keyed on `DOCKER_BUILD_REPOSITORY === "web-dossier"` in both the JSON path and the ANSI-tolerant regex fallback. The fallback was preserved rather than deleted: live builds ship escape residue that makes `JSON.parse` throw, so the regex path is the one that actually runs on real output more often than not. Parsing is now also nesting-aware and fail-safe — an entry's own top-level tag is taken and never a nested sibling's, and genuine ambiguity yields `null` rather than a plausible-looking wrong tag.
- **EKS NFS-migration capture had no wall-clock bound.** The five capture-phase `kubectl exec` calls in `skills/eks-env/scripts/migrate-nfs.sh` could block the entire pre-flight phase indefinitely against a degraded API server or a hung exec, with no output to indicate which call was stuck. They are now wrapped in a `capture_exec` watchdog bounded by `MIGRATE_CAPTURE_TIMEOUT_SECONDS` (default 30). The destructive migration calls are deliberately **not** wrapped — interrupting those mid-write trades a hang for a corrupted target. `kubectl --request-timeout` was considered and rejected: Kubernetes documents it as a bound on a single server request, whereas `exec` is a streaming connection that can hang *after* the connection is established, which is exactly the failure mode here. Binary fidelity was verified independently of the timeout work — a 64 KiB payload containing all byte values round-trips byte-identical through `tar czf -`.

### Security
- **`stale_findings_review.json` wrote unredacted findings text to disk.** The new artifact persisted finding text gated only by `containsSecret`, which matches just `Bearer`, `Set-Cookie:`, `JSESSIONID=`, `sessionid=` and `eyJ` — so live `authToken=` values, `password=` values and internal IP addresses were written out in plaintext, while the repository already carried `redactEvidence` built for exactly this purpose. The two were never connected. Fixed by extracting a shared `lib/redaction.mjs` and redacting **before** the gate rather than trusting the gate to recognise every secret shape.
- **A `stale` record could delete another unit's durable claim.** `finding_id` was unvalidated at ingest, so a record originating in one unit could name a finding belonging to a different unit, suppress that unit's claim, and be reported `VALID` while doing so. Ids are now shape-checked at ingest, with a `cross_unit` invalid reason for a reference that reaches outside its own unit. Recorded honestly: the `cross_unit` gate keys on a `unit_id` that the executor authors and the committer never re-stamps, so it stops a confused executor but not a determined one. It is advisory, not a provenance boundary, and that limit is tracked in TODOS.md rather than presented as a security control it is not.

### Changed
- **Stale corrections — a durable claim can now be retracted by a later one.** A finding of `type: "stale"` carrying `supersedes_finding_id` suppresses the earlier durable claim it invalidates, plus itself, leaving an auditable `stale_findings_review.json` and three new counts in `sync_report.json`. Suppression is by **explicit id reference only** — never by text similarity, because a heuristic match here deletes knowledge rather than merely mis-ranking it. Because `captureFinding` returns no id at capture time, executors self-assign `finding_id` as `${scenario.id}:local:${generation}:<n>`, a shape provably disjoint from both committer-minted and backfill ids, so a self-assigned id can never collide with one the committer will later issue.
- **`allowOnly: false` is set in all three vitest configs.** The default is `!isCI`, and this repository has no CI — so a stray `it.only` reaching main would have quietly passed a partial suite as a full one, on every machine, indefinitely.
- **The config parity guard now checks all three vitest configs and reads each sub-package's own installed vitest.** Both sub-packages do install their own `node_modules`, contrary to a stale comment that asserted otherwise and that had been shaping how the guard was scoped.
- **`dispatch-credentials.mjs` was added to `qa-plan-gap-miner`.** The root `exclude` does not cover it, so its tests had been running twice under two different setups — doubling their cost and making it ambiguous which setup a failure belonged to.

  Final state: `./test-all.sh` exits **0** with **809 files / 8701 tests** and all four gates green.

### Known issues
- Ten follow-ups are tracked in `TODOS.md`. The most significant is a deliberate trade-off rather than an oversight: **Stage 6 manifest emission is no longer self-bounding.** Before this change, emission itself advanced the attempt counter, so the loop was bounded even against a misbehaving orchestrator — an orchestrator that emitted without dispatching still eventually ran out of attempts and moved on. Now that attempts are charged only on real dispatch, an orchestrator that emits manifests but never marks dispatch will re-offer generation 1 indefinitely. This is the intended consequence of making the counter measure work instead of bookkeeping, and the fix is additive — a separate emission cap — not a revert of the accounting change. It is partly mitigated already: a `mark-scenario-dispatched` call with a bad or missing `--attempt` now exits 2 loudly instead of silently coercing to 1.

## [0.15.39.5] - 2026-07-20

### Fixed
- **`npm test` could silently skip three of its four gates ([#374](https://github.com/xuyin_mstr/qa-skills/issues/374)).** The command was `test:vitest && test:isolation && test:bash && test:bash:cleanup`. A single unhandled vitest worker error — `[vitest-worker]: Timeout calling "onTaskUpdate"` — makes vitest exit non-zero *even at zero test failures*, and the `&&` short-circuit then skipped the isolation gate, the bats suite and stray-cleanup entirely. A measured run passed 8536/8536 tests, exited 1, and ran only the first gate. Because that red was read as "the known flake", a genuine isolation-gate regression could have ridden along undetected for as long as the flake persisted. `npm test` now delegates to `test-all.sh`, which runs every gate, prints a per-gate verdict summary, and aggregates exit codes; a skipped gate is no longer expressible. Verified by forcing `test:vitest` to fail and confirming the other three still ran and reported. `dangerouslyIgnoreUnhandledErrors` was considered and rejected — it would also swallow genuine unhandled rejections.
- **Six tests allowed their child processes to outlive them.** A subprocess test has two budgets — vitest's per-test timeout and the `timeout:` handed to each spawn — and when the *sum* of the spawn budgets exceeds the test's own, the test cannot survive its own worst case: it fails once spawns slow down no matter how correct the code is. `run.missingFindings.test.mjs`'s AC-D-2 issued three sequential 30s spawns inside a single 30s test, a 90s worst case against a 30s budget. This is arithmetic that can never hold, not load sensitivity, and it was misread as environmental flakiness across several full-suite runs. Five further instances existed in `runShDryRun.test.mjs` (three tests with a *single* 60s spawn against a 30s budget) and `runStageKnowledgeSave.test.mjs`. All six fixed — spawn budgets lowered where the work was cheap, test budgets raised where the spawn cost was deliberate.
- **The inversion is now a gate, not a one-off audit.** `lib/spawnTimeoutBudget.mjs` (pure) plus `lib/tests/spawn-timeout-budget.test.mjs` walks every tracked *and untracked-but-unignored* `*.test.mjs` and fails on any test whose summed spawn budgets exceed its own. It understands both vitest budget forms (`it(name, fn, 120000)` and `it(name, { timeout: 120000 }, fn)`), `_`-separated integer literals, module-level numeric constants, and retry multipliers; it ignores code inside string literals and comments; and a timeout it cannot resolve — a computed expression, a shorthand `{ timeout }` — is *reported* rather than skipped, so it fails loud instead of open. **It is a floor, not a proof of absence**: spawns reached through a module-level helper, options objects hoisted to a variable, `it.each` tagged-template tables, and spawns with no `timeout` at all are all invisible to it. Those limits are enumerated in the module header and tracked in TODOS.md rather than papered over, because a gate that overstates its reach is worse than one that admits it. Its parser carries 25 unit tests, because during development it was wrong five separate times — ignoring `_` separators, reading only one budget form, counting parens inside string literals, counting only the first token of a computed expression, and reading its own quoted fixtures as real tests. Three of those were found by pre-landing review, not by the author. A gate whose parser is untested lies in both directions.
- **`run.sh --help` paid ~0.38s of nvm to print a static heredoc.** Five entrypoints sourced nvm — effectively 100% of a `--help` invocation — before reaching a usage block that never invokes node. Test suites spawn `bash run.sh --help` repeatedly, so on a saturated host that per-spawn cost is what got children signal-killed (`spawnSync` returning `status: null`). The usage heredoc now answers above both the nvm source and the `source lib/*.sh` lines: **~0.38s → ~0.02s (≈19x)** with byte-identical output, pinned by `tests/bash/run-sh-help-no-nvm.bats` (which runs with `NVM_DIR` pointed at an empty directory). `fix-tracker` and `strategy-object-inventory` answer `--help` by invoking `node cli.mjs`, so they genuinely require nvm and were deliberately left alone.
- **`daily-update --help` was broken in any linked git worktree** — exit 1, zero output. `lib/common.sh` resolves config eagerly at source time, and with neither `<worktree>/.env` nor `~/.qa-skills/.env` present, `daily_update_env_file` yields empty and `set -e` aborts before `usage()` is reached. This is the bash-side twin of the canary `.env` gap: no main-worktree-root fallback, which `lib/env.mjs` does provide for Node. Hoisting the usage block above the `source` lines fixes `--help` as a side effect; the underlying bash env-resolution gap is untouched and tracked in TODOS.md.
- **Signal-killed spawns are retried once and, when they still fail, explained.** `spawnSync` reports `status: null` for two different events — an external signal kill under load, and its own `timeout:` elapsing — and the default `expect(r.status).toBe(0)` prints only "expected null to be 0", which is why #374 read as an unexplained flake for so long. `test-support/spawnResilient.mjs` retries **only** when no exit status was produced (never a real non-zero exit, which would mask genuine failures) and names the cause on failure. Retries multiply a test's worst case, so the budget gate models the multiplier rather than letting a retry quietly reintroduce the inversion it just fixed.

### Changed
- Two contract tests were repaired rather than relaxed after this branch weakened them. `npmPrefixIsolation.test.mjs` exists to prove the `npm_config_prefix` guard is **non-vacuous** by showing an nvm-sourcing entrypoint really does die (exit 11); hoisting `--help` above nvm made `--help` immune, so the control itself went vacuous. It now probes a non-help argument — the cheapest path that still reaches nvm — with a new negative control asserting the same path exits non-11 once the variable is absent, and a new test pinning `--help`'s immunity. `testRootIsolationGate.test.mjs` asserted the isolation gate is wired into `npm test`; it now follows the indirection into `test-all.sh` and additionally asserts that **all four** gates appear in whatever `npm test` resolves to.

### Docs
- ADR 0025 gained two dated amendments. Its record of the microstrategy.com→strategy.com redirect gap still stated the superseded "instrument and document only" decision, which PR #369 reversed without updating the ADR — enough to make a reader re-file the closed issue. The amendment records the reversal and why the residual risk is contained (the suffix matcher is dot-boundary anchored, and every redirect hop is still re-validated, so a chain cannot escape the allowlist). A second amendment marks the canary `.env` gap as fixed.

### Known issues
- `npm test` still exits 1 on a run where **all 8567 tests and all four gates pass**, because of 1–2 `[vitest-worker]: Timeout calling "onTaskUpdate"` unhandled errors. This is not fixable from this repository: vitest 3.2.4 vendors birpc with `DEFAULT_TIMEOUT = 6e4` hardcoded and exposes no `rpcTimeout` option. This change removes that error's power to *skip gates*; it does not stop it from reddening an otherwise-passing run. A fully green exit code therefore remains unachieved, and the [#374](https://github.com/xuyin_mstr/qa-skills/issues/374)-gated closure of the qa-plan-orchestrator drift-remediation Plan 1 stays blocked — on a materially narrower cause than when it was filed.

## [0.15.39.4] - 2026-07-19

### Fixed
- **qa-plan-orchestrator drift remediation (Plan 1)** — the repository presented three conflicting views of this skill's behaviour: tests that read developer-generated state, docs that described removed architecture, and ADRs whose latest word had been overtaken by the implementation. Restores one coherent, testable contract without changing any production workflow, phase order, exit code, structured marker, artifact contract or trust boundary.
  1. **Tests no longer depend on developer-generated state.** `capabilityDiscovery.test.mjs` read the gitignored, generated `knowledge/_catalog.json`, which other suites rebuild mid-run — so its BCIN-8194 exit-gate pin passed when the file ran alone and FAILED inside a full `npm test` (Advanced Sort scored 0.2 against a History List reference instead of 0). It now builds catalog state in memory from the committed articles with the same parser. `coverageContractRealPlanSmoke.test.mjs` read `output/qa-plan-orchestrator/**` behind `it.skipIf`, so on a checkout without those local run artifacts ten assertions reported green while proving nothing; the BCIN-8337/BCIN-8171 plans are now committed, checksummed fixtures and the skip is gone (13 assertions now execute). The BCDA-9155 seed moved into the fixture tree byte-for-byte.
  2. **Root and package-local test commands now agree.** Twelve test paths resolved from `process.cwd()`, so `docs/adr/0021-*.md` existed from the repository root and was MISSING from `skills/qa-plan-orchestrator`. Separately, `npm test --prefix` exports `npm_config_prefix`, which nvm refuses to load under (exit 11) — so every subprocess test spawning an nvm-sourcing `run.sh` failed under one invocation and passed under the other, on identical code. The skill also declared vitest `^4.1.4` while installing none, so the root's 3.2.4 always ran: the manifest described a version that never executed.
  3. **Active docs, ADRs and runtime messages reconciled.** SKILL.md's phase table omitted phases 0.5 and 2.5 and listed 4.5 after phase 6; it now matches `run.sh` execution order, with `run.sh` named as the phase-order authority. Usage documented 5 of 10 CLI options — including neither `--feature-type` (the only channel for the ask-once decision, whose absence halts at exit 5) nor `--allow-provisional-ux`. ADR 0021 and ADR 0025 gained dated, append-only corrections; no historical rationale was rewritten. `describeCapabilityFetchFailure` no longer tells an operator to "wire the summarizer" — already wired on both legs — and now points at the receipt diagnostics.
- **Recurrence guards.** Static and dynamic isolation gates for mutable-state reads, cwd-independence, CLI/parser/documentation parity, phase-order parity parsed from `run.sh`, ADR append-only placement, and fixture SHA-256/provenance agreement. Fixture refresh is manual, diff-reviewed and never performed by a test.

### Known issues
- Root `npm test` is not fully green on a contended workstation: one to three `skills/qa-plan-gap-miner` subprocess tests fail per run with signal-killed children and vitest worker RPC timeouts. Pre-existing (the same signature is present before this change), environmental (both files pass in isolation; the whole gap-miner directory passes alone), and untouched by this branch. Tracked separately.

## [0.15.39.3] - 2026-07-19

### Fixed
- **Text-extraction and budget fidelity in the capability-evidence lane** — the three findings deferred from #372, each of which corrupts evidence *silently*. That silence is the point: `artifactExcerptText` is the one definition of "the text the tool-less draft-resolver saw", consumed by the prompt renderer AND the span validator, so anything it loses is lost from both sides at once — the corrupted text validates clean and lands in a durable knowledge article rather than failing loudly.
  1. **`htmlToText` deleted prose containing unencoded angle brackets.** The tag-strip pass was `/<[^>]+>/g`, which treats any `<`…`>` span as markup — so `if a < b and c > d then stop` became `if a d then stop`, with no truncation marker. Comparison operators are ordinary prose in the technical docs this lane fetches. Stripping now requires a letter (or `/`, `!`, `?`) immediately after `<`, which keeps comparisons and arrows intact while still removing real tags, doctypes and closers. `<b>` in prose stays ambiguous with the bold tag — the accepted limit, now stated in the code.
  2. **`looksLikeHtml` false-positived on Markdown that merely names a tag.** `looksLikeHtml('a table describing <body> semantics')` returned true, so a Confluence Markdown export was run through the tag stripper and had its tables and newlines collapsed — the exact corpus this lane fetches, and the opposite of what the function's own "deliberately narrow" comment claimed. The marker must now be structural: a doctype, a document-level tag that OPENS a line, or one that is actually CLOSED. The paired-tag arm keeps a minified page whose first line begins with a comment recognisable, since prose naming `<html>` essentially never also writes `</html>`.
  3. **`estimateTokens` undercounted non-Latin text ~3x.** It divided UTF-16 `.length` by 3.5 while `PER_ARTIFACT_MAX_BYTES` is a UTF-8 byte budget. A 128 KiB CJK artifact (43,690 chars) estimated 12,483 tokens, so **nine** fit the 120K ceiling at a real cost of ~393K tokens — leaving the prompt undeliverable, which is the one thing that ceiling exists to prevent. It now measures UTF-8 bytes, so a max-size artifact costs the same estimate in any script and the fourth one always sheds. Arithmetic is unchanged for ASCII. Still approximate: CJK runs nearer 3 bytes/token, so this under-counts such corpora by ~15% rather than by 250%.
- **Budget-shed evidence is now announced to the operator.** Omissions were recorded only inside the rendered prompt text, which no operator reads, so a run grounded on a third of its evidence looked identical at the console to a complete one — unlike every other degrade path in this lane, which warns. `selectPromptExcerpts` now emits `CAPABILITY_EVIDENCE_OMITTED` naming each shed receipt and its reason. The validator passes `announce: false`, since re-deriving the same selection is not a second incident.

  Verified: all three defects reproduced first, then 23 new tests written RED against them (`capabilityDraftPersistHelpers.test.mjs` and `capabilityPromptExcerpts.test.mjs` — neither function had direct coverage before). Full qa-plan-orchestrator suite **3076 passed, 0 failed**; `eval:phase2_5-integration` **21/21**; `eval:capability-acquisition` **PASS**. Critically, the narrowed `looksLikeHtml` and the new tag pattern were replayed against the **24 real artifacts** of the live BCIN-8194 fetch plus the eval fixtures: **zero** classification or extracted-length differences versus `origin/main`, with 11 of those still correctly detected and stripped as HTML (73 KB → 22 KB) — so the narrowing fixes the synthetic false-positive without moving the real corpus.

## [0.15.39.2] - 2026-07-19

### Fixed
- **Five orchestrator defects exposed by the first live BCIN-8194 capability-fetch run** — each one made some feature shape structurally unrunnable, and none was reachable by the offline suites alone.
  1. **The draft-resolver prompt was undeliverable.** The render budget was token-blind (128 KiB/artifact, 1.5 MiB total ≈ 2× any context window), so the live prompt reached **942 KB (~283K tokens)**. The resolver is tool-less by design (ADR 0025 §4), so every byte of evidence must arrive inline — an oversized prompt is not a degraded run, it is no run at all. Measured on the real artifacts, HTML markup was **85% of the payload and grounded nothing** (991 KB raw → 147 KB extracted text). `renderCapabilityDraftPrompt` now inlines the extracted TEXT of HTML artifacts and applies a ~120K-token backstop that sheds raw `http-fetch` excerpts *before* curated Confluence grounding. Result on the live shape: **942 KB → 124 KB (~35K tokens), all 11 excerpts retained, nothing silently omitted.**
  2. **That fix broke the span validator — caught by the trust anchor, as designed.** `assertion_span` was matched against each artifact's RAW bytes while the resolver could only quote the EXTRACTED text the prompt showed it, so every HTML-grounded row failed `CAPABILITY_EVIDENCE_SPAN_NOT_FOUND` and the lane rejected an honest 42-stanza / 69-binding article. Extraction now lives in ONE shared helper — `artifactExcerptText` (`capabilityDraftPersistHelpers.mjs`) — called by both the renderer and the validator so the two cannot drift apart again.
  3. **Escaped pipes in audit table cells.** `extractTableRows` split on every bare `|`, so no cell could contain one. `listContextAuditRequirements` captures `##` headings verbatim, and BCIN-8194's Jira artifact legitimately carries `## Child Issue: BCDS-3814 — Server | Add the flag…` — making the required audit row **inexpressible** and phase 5a unpassable for that feature in every form tried (raw pipe, `\|`, `&#124;`, list-row). Rows now split on unescaped `|` only and unescape `\|` back to a literal; rows without a backslash-pipe split exactly as before. The same change re-pins the BCIN-8194 capability-discovery exit gate, which asserted `proposal === null` — a premise the research lane invalidates by authoring the very article that then matches, and which depended on the gitignored, locally-regenerated `knowledge/_catalog.json` (green in CI, red on any machine that had run the pipeline). Re-pinned to the guarantee actually at stake: a History List feature must never be handed the Advanced Sort article.
  4. **Legacy + spine was structurally unpassable at phase 6.** `seedLedgerFromSpine` seeds placeholder candidates (`title === knowledge_pack_row_id`) unconditionally, but `resolveSpineMappingTable` only augmented the mapping in exhaustive mode — so a legacy run carrying a spine built a mapping whose every entry named a title no live scenario has, failing all 40 dimension-value rows, and the `return_to_phase: phase5b` bounce could not clear it (no draft edit repairs a mapping defect) → the run looped. Augmentation now runs in **both** modes. Safe because augmentation yields to reality: a ledger entry resolving to a LIVE scenario keeps precedence, so only already-dead entries are filled, and a spine value no scenario proves stays underived and still fails the gate — both now pinned, with a negative control asserting no mapping is invented. **ADR 0021 amended**; its flag-gated no-op guarantee is unaffected.
  5. **The XF-auditor prompt never named the `target_category` enum.** It said `"<10-layer-enum-OR-cross-cut AC>"` without listing the members, so the auditor guessed plausible truncations — `Regression` for `Regression / Known Risks`, `Error` for `Error Handling / Recovery`, `Functional` for `Core Functional Flows` — plus a `UI` layer that does not exist. 9 of 19 verdicts were rejected and phase 4.5 hard-failed **after a full audit had already been paid for** (~36 min, ~78K tokens), for want of a list the orchestrator already held. The hint now renders from `CANONICAL_TOP_LAYERS`, the same constant the validator rejects against.

- **The grounding gate no longer fails open on evidence the prompt never carried** (found by pre-landing review of the five fixes above; the weakness pre-dates them, but fix 1's token ceiling made it far more reachable). `validateCapabilityDraft` resolved each `assertion_span` against the artifact's *entire* text, while the prompt inlines at most 128 KiB per artifact and sheds whole artifacts once the budget binds. A span quoted from past the truncation cut — or from an artifact omitted altogether — therefore validated clean against text the tool-less resolver could never have read, which is precisely the hallucination the gate exists to catch. Excerpt selection now lives in ONE module, `capabilityPromptExcerpts.mjs` (`selectPromptExcerpts` / `promptExcerptsByReceipt`), which the renderer and the validator both consume, and an omitted artifact is absent from the validator's map rather than mapped to its full text — so a receipt citing it fails `CAPABILITY_RECEIPT_ARTIFACT_NOT_IN_PROMPT`. The selection is a pure function of `(manifest, fetchRoot)`, making "the validator sees exactly what the prompt showed" true by construction rather than by comment. Pinned by three tests — a budget-shed artifact, a span past the per-artifact cut, and a non-vacuity control that a fully-included artifact still validates.
- **A degenerate spine value can no longer prove itself** (same review). Title-based derivation in `augmentSpineMappingFromDraft` and `scenarioProvesValue` share one substring rule, so a title-derived row is its own witness — tolerable for a real value, vacuous for an empty one, since `''.includes` matches every title and would mark the row covered by whichever scenario happened to be first. Because fix 4 above extends augmentation to legacy mode — the mode live runs use — this now fails closed: only an explicit `iterates` declaration can carry a degenerate value. Two tests pin both directions.

  Red-green verified: the 11 regression tests for the five defects were replayed against `origin/main` source in a throwaway worktree and **all 11 fail pre-fix**; the two review findings above were likewise reproduced as failing tests before being fixed. On this branch the qa-plan-orchestrator suite is **3052 passed** (the single failure is foreign — an unrelated uncommitted working-tree deletion of a `knowledge/` article, whose committed copy is intact). `eval:phase2_5-integration` **21/21** and `eval:capability-acquisition` **PASS** — the latter replays the real BCIN-8194 grounded fetch end to end, so the tightened validator demonstrably still accepts the genuine live-run article.

## [0.15.39.1] - 2026-07-18

### Fixed
- **qa-browser-test: three reliability fixes distilled from the BCIN-8171 run's improvement suggestions** (plan: `docs/2026-07-18-qa-browser-test-bcin8171-run-fixes/plan.md`).
  1. **Stage-6 dispatch no longer silently drops setup-only v2 units.** The executable filter (`runStage.mjs`) admitted only units carrying `steps` or `checks`, so a v2 unit with `setup_steps` but no `Iterates:` checks resolved to `steps=[] & checks=[]` and vanished — 37 of 59 units on the BCIN-8171 run. The rule is extracted into a pure `partitionExecutableScenarios` (`executableScenarios.mjs`) that also admits `setup_steps`, and any non-skipped unit resolving to zero of all three is announced loudly (`DISPATCH_EMPTY_UNITS_EXCLUDED`) instead of dropped.
  2. **Per-scenario findings are attributed correctly and the final report stops contradicting the file beside it.** The executor now tags each captured finding with its `unit_id` (`scenarioRunner.mjs`); the committer hydrates `scenarios/<id>/findings.jsonl` from the shared strategy-test store filtered by that tag — race-safe under parallel lanes, unlike a before/after delta — so `findings_captured` is no longer structurally 0 (`atomicUnitCommit.mjs`, `findingsTracker.mjs`). The report's "Findings captured" section now leads with the authoritative consolidated `findings.jsonl` count and reconciles any untagged remainder (`runStage.mjs`).
  3. **First-class per-lane authentication + liveness** (`lanePreflight.mjs`, `SKILL.md`). `buildLaneAuthBlock` authenticates each parallel lane as its own account (`QA_LANE_<k>_USER`/`PASS`, falling back to the shared default), serialized to protect the ~5-failed-login MSTR lockout budget, so lanes no longer share and corrupt one session; `buildEnsureLanesAuthedBlock` forces a hard nav *before* reading `location.href` so a ~30-min idle lapse is caught rather than hidden behind a stale href; `isLoginPageBlock` lets the orchestrator auto-reset idle-lapse blocks instead of reporting them as product BLOCKED verdicts.
- Also lands the run's durable **domain-skill knowledge captures** (the prefixed `mstr.report.objectBrowserGridColumnOptions` localStorage key, multi-select-first-column-only, Access-Granted rendering, Report Filter pagination, dashboard object-browser legacy `taskProc` browse). #4 (localStorage key) and #6's root cause (PR #359 run_id scrub) were already resolved upstream; #5/#9/#10 are deferred (see the plan's backlog). Every added path is unit-tested (full qa-browser-test suite green); Workstream B's end-to-end multi-lane auth still needs a live smoke against distinct provisioned accounts.

## [0.15.39.0] - 2026-07-18

### Changed
- **The Confluence multi-hit summarizer is now live-dispatched, and the capability-fetch phase blocks until it finishes before advancing to the next stage (#370).** ADR 0025 §4 previously *deferred* the summarizer's production Agent spawn — so a Confluence multi-hit degraded to an audit-only `ambiguous` receipt and the phase advanced without waiting (HTTP carried grounding). This wires it: a new `capabilityConfluenceSummarizer.mjs` adapter (`makeConfluenceSummarizer`) fills the runner's pre-existing `summarize` seam, backed by `runSingleAgent`, and is threaded into `ensureCapabilityEvidence` at both entry points (`runPhase2_5.mjs`'s `prepareCapabilityEvidence` and `refine.mjs`'s `prepareRefineCapabilityEvidence`) as pure data, exactly like `execFile`/`confluenceConfig`. Under `SPAWN_BRIDGE=orchestrator` the adapter's `select`/`summarize` throw `OrchestratorSpawnSignal` on first entry (the orchestrator spawns `qa-capability-summarizer`, writes its output, re-enters via `--resume`) and return the cached output on resume — so "wait for the summarizer, then advance" IS the throw→spawn→resume protocol the draft/spine resolvers already use. Because `runConfluenceAdapter` runs first and the manifest is written only at the end, the two spawn cycles abort the fetch before the Tavily/HTTP legs run and before any manifest is sealed, so each `--resume` cleanly re-enters the fetch. **New load-bearing invariant:** a spawn signal is control flow, not a summarizer failure — the runner's two best-effort seam catches and `ensureCapabilityEvidence`'s fetch catch now re-throw `OrchestratorSpawnSignal` before degrading (`refine.mjs` already held this). Failure policy is **best-effort**: a summarizer that selects nothing, whose exports fail, or that returns an empty summary still degrades to an audit-only `ambiguous` receipt — the summarizer is an *added* grounding path, never a new hard-fail. The trust anchor is unchanged: the summarizer stays tool-less and the runner (never the agent) writes+hashes the `confluence-summary` grounding receipt. Proven offline end-to-end by `capabilityConfluenceSummarizerResume.test.mjs` (hand-plays the orchestrator across both spawn cycles → asserts `fetch-prepared` grounded by the summary); pins added to the runner + `ensureCapabilityEvidence` suites; new `capabilitySummarizerAgentContract.test.mjs` for the now-live role. `eval:phase2_5-integration` 21/21, `eval:capability-acquisition` GREEN. ADR 0025 amendment (2026-07-18b) + SKILL.md updated. **Honest status:** the live multi-agent run under the production bridge is still not exercised end to end — the offline resume test is the committed stand-in.

## [0.15.38.1] - 2026-07-18

### Added
- **BCIN-8337 Advanced Sort domain knowledge, with the held-back `report-authoring` findings editorially re-routed into curated sub-topics.** The 83 findings still pointing at the split `report-authoring.md` (a 157-line index since `989a0747`, not a monolith) were agent-authored into **4 new sub-topic files** — `advanced-sort-report-editor.md`, `sort-verification.md`, `save-as-folder-targeting.md`, `metric-editor.md` — and **merged into 5 existing files** (`panels-and-grid`, `report-editor`, `save-and-save-as`, `object-browser`, `consumption-view`) + the `report-authoring/README.md` index, so the index stays a pointer instead of rebuilding the ~1305-line monolith. 5 findings dropped (1 stale + 4 duplicates of `advanced-sort.md`), 1 skipped-redundant. Also lands the batch-3/4 dashboard Advanced Sort knowledge in `advanced-sort.md` + `dashboard-authoring/advanced-sort.md` (the `#hrl-sort-checkbox` default lifecycle, subtotaled-grid metric sort, multi-form-attribute sort, multi-key sort, the `metric.dt` data-type oracle, plain-vs-derived attribute detection, and the row-axis metric-sort ceiling that replicates from the report surface to the dashboard grid). Every file ≤250 lines (`enforce-line-limit` hard gate), source-hygiene clean, 0 run-id leaks in prose. The underlying systemic gap — the findings sync (including the `write-meta` path) re-inflates a split index — remains open; see TODOS.md.

## [0.15.38.0] - 2026-07-17

### Added
- **Capability-matrix evidence is now *acquirable* for any parity feature — the ADR 0025 §3 `required`-means-consumed gate becomes satisfiable in-band (#361).** The gate always existed and always blocked, but nothing could acquire evidence. Four blockers fixed: the Tavily fetch subprocess now pins `cwd` to the repo root (was `MODULE_NOT_FOUND` off-root, swallowed to `urls: []`); Confluence discovery swaps exact-title lookup for CQL full-text via the sanctioned `searchPages` read client, with credentials resolved only at entry-point edges (`runCapabilityFetch` takes `confluenceConfig` as pure data); the HTTP allowlist gains `microstrategy.com`; and the fetch lane flips ON by default behind a fail-safe opt-out predicate (`0/false/no/off/n/''`→disabled, unrecognized→throws) that shares one flag with credential resolution. Adds deterministic discovery that **proposes and halts** (never auto-binds) with confirm (`capability_matrix=`) / reject (`capability_matrix_rejected=`) declaration channels; makes the gate block on fresh + finalized-re-entry + refine with new **exit code 6** whose remedy names only reachable actions; and adds an offline benchmark scenario that drives research→receipts→draft→validate→publish→shard-write-back through the real adapters, plus a RED baseline pin for `eval:capability-article`. Also fixes a pre-existing test-isolation leak where running suites from a skill directory wrote real shards into the committed `references/parity-map/`. **Honest status:** the live canary still fails on networks where the MicroStrategy product-docs host resolves to a private address (split-horizon DNS) — the SSRF guard correctly refuses it; the lane is correct where it runs. Known follow-ups: #362–#366.

# Changelog

## [0.15.37.3] - 2026-07-17

### Fixed
- **`ocu-sanity-test` runs against an environment whose account has no password.** A stock `administrator` with a blank password is a normal MicroStrategy configuration, but `validateConfig` truthiness-checked `OCU_PASSWORD`, so an empty value read as *absent* and preflight refused to start — a whole class of environment the skill simply could not be pointed at. Empty is now a value, not a hole. It is gated: see `OCU_ALLOW_EMPTY_PASSWORD` below, because empty is also what a `.env` looks like when nobody filled it in.
- **Part 2 completes on builds where ALL OBJECTS offers no object-type picker.** `scopeToType` treated a matching `.ant-select.ant-tree-select.tree-select-style` as proof it had found the type picker and failed hard when the dropdown listed no `Attributes`/`Metrics` node. On builds whose panel renders a **folder** picker into that same selector, `p2-s06` aborted with `object-type "Attributes" not selectable (no-node)` while the shortcut tiles that do work sat unused on screen. A tree-select miss now dismisses its dropdown and falls through to the tile instead of giving up.
- **Export no longer defeats itself on a slow Share menu.** The menu's export section populates asynchronously — on a real environment it renders an `Exporting ... / Loading...` placeholder for ~10s, well past the old ~4.2s budget. Each retry re-clicked the Share icon, which **toggles the menu shut** and restarts that load, so the retry meant to help was what guaranteed the item never appeared (`download failed: Element not found`). Share is now clicked exactly once, then polled.
- **A broken export can no longer pass on another part's leftover file — this was a false pass.** Every part wrote the fixed name `p1-<fmt>.<fmt>` into one shared `downloadDir` with no pre-delete, and `--resume` reuses `runDir` across runs. When an export broke but the CLI still exited 0, `statSync` found the *earlier* file, size > 0, and `downloadExists` reported **PASS** — the one direction a sanity harness must never fail in, since the defect ships behind a green report. Downloads are now named per part and the destination is cleared before exporting, so a missing file cannot be mistaken for a stale one.
- **A fall-through no longer forgets why it fell through.** `scopeViaTypeSelect` computes four precise reasons it bailed (`dropdown did not open`, `not selectable`, …) and every one was discarded on the way to the shortcut tile. A product regression breaking the type dropdown surfaced as the downstream symptom — `row not found` — pointing the failure analyst at search results instead of the actual defect. The reason is now carried into the eventual failure.

### Added
- **`OCU_ALLOW_EMPTY_PASSWORD=1`** — declare that an account genuinely has no password. `.env.example` ships a blank `OCU_PASSWORD=` and `run.sh` sources it with `set -a`, which exports `''`: by value, a passwordless account and a copied-but-never-filled `.env` are **indistinguishable**. Accepting both would trade a fast, exact preflight error for a browser launch and a ~60s failure that looks like the Library rejecting valid credentials — precisely the wrong signal in front of an analyst agent whose job is to classify product-vs-script, where a config slip could be escalated as a product defect. Intent is therefore declared, not guessed: a passwordless environment opts in once, and a forgot-to-fill run still fails at second zero with the flag named in the error.
- **Run inputs for passwordless accounts and self-signed certs are documented.** Labs hosts (`*.labs.microstrategy.com`) serve an untrusted cert and Chrome blocks the Library behind an interstitial before the first step can run; `AGENT_BROWSER_IGNORE_HTTPS_ERRORS=1` clears it. `SKILL.md` named these hosts as validation targets without mentioning either requirement.

## [0.15.37.2] - 2026-07-17

### Fixed
- **The findings promotion gate silently discarded 84% of every run's captured knowledge, and its own safety net could not fire.** The `durable` gate rejects any finding whose free text carries the one-off `run_id` (spec: "Operational gate rules in v1" — `finding`/`snippet`/`why`/`evidence`). The rule is right and stays — a promoted doc must carry no one-off identifier — but its **reach** was wrong: executors are instructed to cite evidence, and a citation names the run. Measured on the BCIN-8337 qa-browser-test run: **139 of 147 findings dropped as `not_durable` solely for containing the run id, 123 of them carrying it ONLY in `evidence`** while the claim itself was durable. Just **3** findings ever reached `promoted_at`. The failure was silent by construction — `synced_at` is stamped on accepted *and* rejected findings alike, so a re-sync reconsiders nothing, and `buildSyncReport`'s "0 of N promoted" warning cannot fire on a re-sync (`candidate_count` is 0 by then); the run's own `sync_report.json` recorded `skipped_count: 147` with no warning at all.
  `planConsolidation` now applies **`scrubRunId()` before dedupe and evaluation**, so the text reaching the gate — and written into the doc — genuinely carries no run id. The invariant is *satisfied*, not waived. Narrowing the gate to the claim (checking `finding`/`snippet`/`why` but not `evidence`) was rejected as the fix: it would let run identifiers reach durable docs, which is precisely what the rule exists to prevent. `scrubRunId` mirrors `containsRunId`'s matching semantics exactly (`>=8` chars as a substring, shorter only as a whole token — so run_id `r1` never mangles `gr1d`) and touches nothing else, so secrets, UUIDs and the type allowlist reject exactly what they rejected before and scrubbing can never launder a non-durable finding. Verified against the real run: promoting 143 findings introduces **0** new run-id occurrences, while object names (`RPT_BCIN8337_NoSortGrid`, `BCIN8337_HTML`) are correctly preserved — those are fixture names, not the identifier. Spec amended in place; regression tests in `findingPromotion.test.mjs` and `consolidator.test.mjs` (including a no-laundering guard).

### Added
- **Advanced Sort domain knowledge, promoted from the BCIN-8337 run** — 60 findings across 16 files whose destinations were unambiguous: 174 new lines in `domain-skills/library/advanced-sort.md`, new `domain-skills/library/dashboard-authoring/advanced-sort.md` and `domain-skills/library/metric-editor.md`, plus `interaction-skills/` dropdown/dialog/wait/screenshot traps that each produced a wrong verdict during the run (the hover-phase combobox; `playwright-cli screenshot` silently closing React portals so the capture is byte-identical to one taken before the dropdown opened).
- **`TODOS.md`: two silent-failure classes found by reviewing the staged output** — (P1) a `stale`-type finding can never promote, so a doc *correction* is dropped while the claim it corrects **is** promoted; observed live, where the pipeline was about to write a claim scenario-53 had already refuted and drop the refutation. (P2) a finding's `proposed_destination` goes stale when a topic file is split — promoting BCIN-8337's 83 `report-authoring.md` findings would have rebuilt the 152 KB monolith that `989a0747` dismantled hours earlier.

## [0.15.37.1] - 2026-07-17

### Added
- **`skills/strategy-test/domain-skills/library/advanced-sort.md` — the first Advanced Sort documentation in strategy-test.** The editor was documented nowhere (zero grep hits), so every BCIN-8337 lane re-derived it and several produced wrong verdicts doing so. Captured by the qa-browser-test run and promoted by the `write-meta` findings sync. Two facts carry it:
  - **Dashboard Advanced Sort state persists server-side per user with NO save.** Apply a sort, reload, and the order survives byte-for-byte with the modal re-showing the rule; a rule *deletion* persists identically; and a header quick-sort is not ephemeral either — it writes into Advanced Sort slot 1, so both surfaces share one persisted sort model. Concurrent sessions running as the same user therefore silently rebaseline each other's grids: **arrival row order is never a baseline, and "do not save" is necessary but not sufficient.** The method that survives it is a within-lane differential — reset to the true default (delete all rules + OK), sort DESCENDING first (the default is usually already ascending, so an ascending-only test is a no-op oracle that cannot tell a working sort from a dead pipeline), then require an exact reversal. Corroborated across four independent sessions: one arrived to a saved rule on the `col - top` page and a later one found the slots empty, because a sibling had deleted it and the deletion persisted — so the saved sort is per-user mutable server-side state, **not a shipped property of the page**.
  - **On a metric-on-top crosstab the metric group-cell menu offers Advanced Sort but no quick-sort entries**, and the leaf `.ag-header-cell` beneath it is the *attribute* element — right-clicking the leaf returns a menu with no Advanced Sort at all, which mimics the multi-columnset suppression signature and reads as a false product gap. Coherent product behaviour (a non-innermost metric header spans multiple leaf columns, so per-column quick-sort is meaningless), not a defect — but any quick-sort scenario must pin a metric-innermost page or it reports a false `UI_CONTROL_ABSENT`.
- **`selector-catalog.md`** gains the paired selector notes (`col-id` is not page-unique — scope by vizKey via `[id*="<vizKey>"]`, never by `.ag-root` index).
- **`drafts/inbox.md`** carries the read-only dashboard recon as a **draft for review, not promoted**: the DocModel `gsi` structural oracle (`model.templateInterface.data.gsi[]` — per-grid rows/cols/pages/mx, template-unit order preserved), the `document.title` page gate, and the Advanced Sort suppression signature reproduced with a control.

## [0.15.37.0] - 2026-07-17

### Changed
- **`qa-plan-orchestrator` reaches the UX page through the operator's own Chrome, not a debug port (ADR 0026).** Phase 0.5 and the `--refine` step-0.5 gate used to open the Figma design by pre-checking a CDP endpoint and running `playwright-cli attach --cdp` from a script edge (`figmaCapture.mjs`, now deleted) — which meant the operator had to quit Chrome and relaunch it with `--remote-debugging-port=9222` before a run could see the design. Access is now agent-driven and tiered: **tier 1** reuses the everyday, already-signed-in Chrome via the `claude-in-chrome` MCP; **tier 2** opens a headed `playwright-cli` browser on a persistent profile and halts asking the operator to log in, the login surviving into the `--resume`. Because phase 0.5 is a deterministic script step and the MCP is agent-side, the probe became a subagent dispatch (`uxAccessProbe.mjs`) that reports raw markers only — the pure `decidePreflight` stays the sole judge, so `uxPreflight.mjs`, the `HALT_UX_PREFLIGHT` renderer, the refine arrival recognizer, exit 3 and `--allow-provisional-ux` are all unchanged. Verified live against a real BCIN design URL: a first-time profile lands on `/email_only` with all three login-wall markers firing, and those markers drive the gate to `HALT_UX_PREFLIGHT` exit 3.
- **`playwright-cli open` is no longer forbidden for Figma URLs; capturing an unauthenticated page is.** The old blanket ban existed because an anonymous browser is CloudFront-blocked — but opening a browser is now the whole point of tier 2. The rule that actually mattered survives, narrower: a login wall is never evidence, must never be captured as frames, and must never be reported as authenticated.

### Added
- **`FQPO_UX_TIER=browser`** skips tier 1 outright, for machines with no `claude-in-chrome` extension installed. This is the mitigation for a cost accepted deliberately: MCP chrome tools can block ~300 s when the extension is absent — the very reason the previous design chose a debug port — so the probe calls `list_connected_browsers` at most once and falls through. A subagent cannot impose a hard timeout on an MCP call.
- **`docs/adr/0026-ux-access-agent-driven-chrome-mcp-or-manual-login-no-cdp.md`**, recording the two tiers, why the probe had to become an agent dispatch, why the probe artifact is single-use and lives outside `context/`, and the tier-1 latency cost. Amends ADR-0016's "live CDP probe is the fallback" paragraph; that gate's shape is untouched.

### Removed
- **`FQPO_CDP_URL`**, and with it the "quit Chrome, relaunch with a debug port" prerequisite — the two failure modes that setup generated most often. Suites that pointed it at a closed port to force an unreachable probe now seed an unauthenticated probe artifact instead: closer to production (it can express *every* failure mode, not just one), fully offline, and with no network at all.

### Fixed
- **The probe artifact could never be trusted to be single-use, and three review rounds each found a way for that to pass a login wall as authenticated.** All are covered by regression tests that fail on the pre-fix code. (1) `runSingleAgent`'s readiness check short-circuits dispatch on *any* non-empty output file, so a retained "login wall" probe re-halted every later `--resume` — even after the operator logged in — while a retained "authenticated" one passed the gate with no live session; the artifact is now **claimed by an atomic `rename` before it is read**, which is the retirement and the concurrency guard in one step (two runs on one runDir can no longer both consume it; a crash in the read/decide window cannot strand it). (2) It lives at the run-dir root, never `context/` — `buildRefineEvidenceManifest` hashes every file in `context/` (a probe there would break `REFINE_NOOP`) and `context/` is where the `/figma/i` arrival family matches. (3) `parseProbeResult` trusted any `reached:true` object, discarding a co-reported `failure` and coercing absent markers into "not a wall" — so `{"reached":true,"pathname":"/design/x/Y","failure":"eval failed - page never rendered"}` scored **authenticated**; it now requires the full marker set and rejects the self-contradictory `reached:true`+`failure`. (4) Loose JSON recovery anchored every candidate on the text's *last* `}`, hard-selecting the final object — so an agent that correctly reported a wall and then illustrated what an authenticated result would look like had its illustration picked, and the gate passed on the wall; recovery now brace-matches each candidate's own closing brace and, since the contract is "the JSON object alone", **refuses to choose** when more than one probe object is present.
- **`bodyText` is sent whole.** It had been truncated to 400 chars, silently disabling one of `evaluateAuthMarkers`' three markers — the backstop for a wall that neither bounces the path nor renders an email input (SSO-only / in-page modal), which would then have scored authenticated.
- **The probe prompt emits its JSON as the response, not a file path.** The orchestrator loop writes a subagent's response over `output_file`, so a prose-or-path response destroyed the artifact the agent had just written and the gate reported "never reached" for a session that was in fact authenticated — the happy path would never have passed in production. `SKILL.md`'s re-emit handshake gains a probe carve-out: a re-emitted probe manifest after a halt means "you logged in, now re-probe", not "you forgot to write the file", and re-writing the old response would resurrect the stale result.

## [0.15.36.0] - 2026-07-17

### Fixed
- **`qa-browser-test` no longer re-dispatches scenarios the author already settled.** Three defects compounded in `parseTestProgress`: a scenario block ran to **EOF**, so an executor's appended log bled into the last authored scenario; `**Status:**` was **last-wins**, so that noise outvoted the author; and an unreadable Status silently became `'pending'` — which means *dispatched*. On BCIN-8324's real 6,089-line `test_progress.md`, scenario-69 is authored `⏭️ Skipped` at line 1236, then **585** `**Status:**` lines follow, the last (line 6082) a glyph-less `**Status:** PASS` matching no glyph → `'pending'` → re-run. It now parses as `skipped`. Blocks terminate on any H2/H3 heading (v1 **and** the v2 twin), the **first** glyph-bearing Status wins, and `parseStatusLine` returns `null` rather than defaulting, so the dispatch path rejects by name instead of converting a parse failure into unplanned browser work.
- **A status named in prose can no longer outrank the authored verdict — this was a false pass.** `parseStatusLine` resolved by glyph-**table order**, returning the array-earliest glyph found *anywhere* in the Status body; the body absorbs the lines under it, and those lines routinely name other statuses (`**Status:** ❌ Fail` / `Note: prior run was ✅ Pass` → **`pass`**). An authored **FAIL reported as a pass** — the one direction that must never fail silently, since the defect ships behind a green report. `⛔ Blocked` and `⏭️ Skipped` were upgraded to `pass` the same way. The verdict is now what the **first line opens with**, and the verdict word must *end* it — a following letter means the word is part of a phrase (`✅ Pass criteria not met — ❌ Fail`), i.e. prose that merely starts with a glyph, which is rejected rather than guessed at. Position alone was insufficient: a retest note naturally names the OLD verdict first (`Was ✅ Pass on 783; now ❌ Fail on 784`).
- **Three `Blocked` glyphs reconciled; a writer/reader mismatch fixed.** `progressReconciler`'s `STATUS_LABEL` **writes** `🚫 Blocked` while the reader only knew `⛔` — so every reconciled *blocked* scenario read back as `pending` and was re-dispatched on the next resume. Also `🚧 Blocked` and `🟡 Partial` (18 scenarios across a real run, all silently `pending`; `🟡 Partial` maps to the existing terminal `degraded` bucket). A round-trip test now pins every label the writer emits to a successful read, and emoji **variation selectors** (invisible, emitted by the macOS picker) are tolerated on every glyph — previously `⚠️` required one while `⛔`/`🚫` rejected one, so a hand-edited `⛔️ Blocked` threw.
- **Scenario cost attribution restored under parallel dispatch.** The scenario branch resolved prompts from `spawn_manifest_exec_<unitId>.json` — a **serial-only** filename — while parallel (the default) writes one shared `spawn_manifest_exec_batch.json`, so the lookup could never hit and all 67 BCIN-8324 executors degraded to `prompt_not_found`: zero attribution for the run's largest stage. Every kind now resolves by manifest **prefix** + `QA_BROWSER_UNIT_ID`, as the object branch already did. `not_applicable` (a reused fixture, never dispatched, genuinely zero cost) is now distinguished from `prompt_not_found` (a real lookup failure), scoped to the kinds reuse can apply to and consulted only *after* a lookup fails, so it can never mask a live estimate or a parse error.
- **`trap` findings promote.** The executor prompt teaches `"type": "selector | workflow | api | trap"`, but `DURABLE_TYPES` omitted `trap`, so all **58** traps BCIN-8324 captured were silently discarded — a type the system teaches must be promotable. Replaying the real 232 findings through the real gate: promotable **64 → 99**. (Short of the ~111 projected: 23 traps independently trip the run-id/UUID scan, a deliberately deferred open item.)

### Added
- **The credential contract is declared and asserted before dispatch.** Unit prompts reference `$QA_LIBRARY_DEFAULT_USER`/`$QA_LIBRARY_DEFAULT_PASS` and `sessionBootstrap` hard-fails on them with `${VAR:?}`, but no builder declared them and nothing checked up front — so a missing credential surfaced only *inside* the subagent, after a lane, a browser and a login attempt were already paid for, once per unit, with lanes free to improvise. Browser-driving units declare `openclaw.requires_env`; all **three** dispatch sites assert it first, failing once and naming every missing var. Declared **by name, never by value**: manifests are serialized into the run dir, so a value would write a plaintext secret to disk (inverting `stripPasswords` and `run.sh`'s mktemp/trap exports) — and would be inert anyway, since the orchestrator dispatches `Agent({description, prompt})` and never injects `openclaw.env`. A test pins that the secret cannot be serialized.
- **Login is capped at ONE attempt per unit.** The bootstrap told every executor to "perform the login flow and continue" with no bound; all lanes share one account the server disables after ~5 failed logins, so a few lanes each retrying is enough to lock it and wedge the run. A blocked scenario is cheap; a locked account is not.
- **`parseTestProgress(md, { onUnknownStatus: 'degrade' })`** for read-only consumers. The re-execution harm exists only where scenarios get dispatched; `showStatus` and `reproReportBuilder` only read a settled run and are exactly what you reach for *because* a run looks wrong, so they degrade instead of crashing. The degraded status is `'unknown'` — never `'pending'` — so a degraded read can never make a scenario dispatchable.

### Changed
- **`qa-browser-test` dispatch contract states the real guarantee.** It claimed lanes share no mutable state and that a batch is "always safe to run concurrently". Both false: per-lane isolation covers run-dir artifacts only and **stops at the browser** — every lane authenticates as the same user against the same objects, so lanes share server-side state keyed by (object, user) (BCIN-8324's scenario-22 was contaminated by a sibling lane's personal prompt answer, no save involved). And the `depends_on` gate is not weak on v1 plans, it is **inert**: `**Depends on:**` is a v2-only section key, so `depends_on` is always `undefined` → `[].every()` → vacuously true. Stated plainly rather than replaced with a softer claim the code still doesn't make.
- **`strategy-test`: BCIN-8324's highest-value report-editor traps hand-ported** (the run is `finalized`, so `findingsSync` hard-throws and the gate fix benefits future runs only). All five are false-FAIL generators: File > Save is a **two-click** commit whose `.mstrmojo-Button.okBtn` is an mstrmojo widget, not a native `<button>` (without it the save silently never fires — an empty network log, so a persistence check measures unsaved state and reports a fabricated defect); the File dropdown closes via `visibility:hidden`, making `offsetHeight>0` a false-positive open-check; `div.mstrmojo-Editor-curtain` (z-index 99998) and a `.mstrd-DossierViewCurtain` left mounted by Escape both swallow clicks while `playwright-cli` still reports success; and Save As is a **one-click** commit embedding User Comments inline — the asymmetry with Save.

## [0.15.35.0] - 2026-07-17

### Added
- **`qa-browser-test` coverage contract: fixture bindings can now be scoped to a surface.** `iteration_fixture_bindings[]` entries accept an optional `surface`; a scoped binding wins for that surface, and the surface-blind binding remains the fallback for every other. Previously the binding key was `(source_scenario_id, dimension, value)` — **surface-blind** — while a scenario's report unit and dashboard unit share one `source_scenario_id`, so both inherited the *same* fixture. Since every real fixture is a report (33 of 43 objects; the sole dashboard fixture advertised `covers_iterates: []` and was named by none of the 54 bindings), **every dashboard unit inherited a report that is not one of the dashboard's datasets and could only ever report `DEPENDENCY_BLOCKED`** — confirmed live on 4/4 dashboard units of the BCIN-8337 run (Advanced Sort itself is present; positive controls pass), i.e. ~91 of 190 units structurally unable to produce a verdict. `manifestBuilder` gains `resolveFixture` (scoped → surface-blind → null) and threads `surface` through `fixtureKey`; `fixtureGroups.fixtureForUnit` mirrors the same precedence so a unit's fixture-group and its check can never key on different fixtures — the two are independent implementations of one rule, so a differential test pins their agreement across every nullish/scoped binding shape (they did diverge on a null `fixture_name`, `"QA-Report"` vs `null`, with only gate-ordering hiding it; presence is now tested with `Map.has` rather than a nullish check on the value). This matters because fixture groups key on `[surface, mode, fixture]`: had all dashboard units collapsed onto one fixture, 20 groups would have become 1, demoting 19 checks to `conditional` — and conditional checks never run, trading a visible `DEPENDENCY_BLOCKED` for silent non-coverage. Backward-compatible: all 54 existing surface-blind bindings resolve byte-identically (202 checks re-resolved against the frozen manifest, 0 mismatches), so no `content_hash` churn.

### Changed
- **`validateFixtureCoverage` now checks completeness per `(member × browser surface)`, not per member.** The gate must model what resolution models, or it promises more than it checks: the invariant callers depend on is that `ok === true` implies every check `buildManifest` emits carries a non-null `fixture_name`. With surface-scoped bindings available, a surface-blind `findMissing` would let a member whose only binding is scoped satisfy the gate while every *other* surface resolves `fixture_name: null` — and null is not a hard failure downstream (`testPlanBuilder` renders it `(none)`; `coverageValidator` recomputes `(none)` and compares equal), so a **required** check would reach an executor naming no fixture at all and improvise. That is the false-coverage class this contract exists to prevent. `missing` keeps its member-level shape; non-browser matrix rows stay exempt (they become `unsupported` units and carry no checks). **No existing plan is affected** — all 54 real bindings are surface-blind and every declared member resolves on every surface exactly as before. Caught pre-landing by three independent reviewers, each with an executed repro.
- **A binding scoped to a surface that no unit of its scenario runs on is `dangling`.** Without this, a plausible typo (`Library-Dashboard` where the matrix says `Library-Dashboard-ModernGridViz`) silently degrades to the surface-blind fallback and **binds a report fixture to a dashboard unit with the gate green** — reintroducing the exact bug the field exists to prevent. An empty-string surface is rejected the same way rather than being silently dead. The error names the scenario's known surfaces.
- **`qa-dep-classifier` prompt and both `agent.md` mirrors teach the field — and its hazard.** The rule insists the surface-blind binding is **always** emitted (it is the fallback every surface resolves through; a member left with only scoped bindings is a hard `missing` failure), that a scoped `surface` must exactly match the scenario's `Applies to:` matrix, and that a fixture must be usable *on* the surface of the unit that binds it — a report is not a dataset of a dashboard. An earlier draft of this wording ("exactly one binding per surface") was flagged in review as itself inviting the scoped-only failure, and was rewritten.
- **`strategy-test`: two live-run findings promoted into the skill.** `interaction-skills/named-session.md` documents the macOS 104-char `sun_path` ceiling on lane names — a name >17 chars launches a browser that `playwright-cli list` reports as `status: open` while its control socket never binds, so every command to that lane fails and each retry leaks an orphan. `domain-skills/library/dashboard-authoring/lifecycle.md` documents that dashboard-editor **menubar** entries are `a.item.<action>` (not `div`, not the `mnu--*` classes grid context menus use — a `div`/`mnu--` selector reads as a false "Save As absent"), that Save As proposes the source's name byte-identically for an already-saved dashboard (no "copy" suffix — it will create a same-named sibling), and that an invisible `offsetHeight:0` `.mstrmojo-Editor-curtain` intercepts clicks on a plainly-visible Cancel.

## [0.15.34.5] - 2026-07-17

### Fixed
- **`qa-browser-test` Stage-6 task template taught a `mark-check` path that could not resolve.** The emitted command used the *skill-relative* `scripts/lib/markCheckCli.mjs` while interpolating an *absolute* runDir beside it, and the task never tells the executor which directory to stand in — so every executor working from the repo root (where they actually run) got `MODULE_NOT_FOUND`, exit 1. This is the same class as the v0.15.34.4 `--evidence` defect: a documented invocation that cannot succeed, silently losing the verdict whenever the command is piped. Three independent scenario executors on the live BCIN-8337 run hit it and reported it. The path is now absolute, so the working directory cannot matter. `coverageContractE2E.test.mjs` resolves the emitted script token the way a shell would and asserts it exists on disk (red-green verified).
- **`qa-browser-test` Stage-6 task template never stamped the dispatch generation.** `markCheckCli` defaults `--generation` to 1 and the template omitted the flag, so an executor copying it verbatim on a redispatch (generation 2+) under-stamps to 1 — and the journal's `STALE_GENERATION` guard rejects any event below the journal max with exit 4, silently, whenever piped. Observed live: 12 of 14 units in the BCIN-8337 run committed at generation 1 despite the run being at generation 2. The dispatch generation is now threaded from `runStage.buildEntry` through `buildScenarioPrompt` into the emitted command, and pinned by an E2E assertion.

## [0.15.34.4] - 2026-07-17

### Fixed
- **`qa-browser-test` Stage-6 mark-check contract — the documented invocation could never record a verdict.** The v2 Stage-6 task template taught executors `markCheckCli.mjs mark-check <runDir> <unitId> <check_id> --status pass|fail|blocked`, but `checkJournal.appendCheckEvent` rejects *any* terminal status (`pass`/`fail`/`blocked`) carrying empty evidence with `EVIDENCE_REQUIRED` (exit 3) and does not record the transition. Executors routinely pipe the command, which masks exit 3 — so the verdict was silently lost and the unit then aggregated to `partial` for a check it had actually evaluated. Across the in-flight 244-unit BCIN-8337 run this would have quietly gutted the results. `scenarioRunner.mjs` now emits the `--evidence` form with a worked example and warns against piping; `coverageContractE2E.test.mjs` asserts the emitted line carries `--evidence` (red-green verified against the bare form). Found by a scenario executor that hit `EVIDENCE_REQUIRED` and reported it rather than working around it silently.
- **`qa-browser-test` `qa-scenario-executor.agent.md` (both mirrors) still taught the evidence-*optional* form.** `.claude/agents/` and `.github/agents/` documented `--status pass|fail|blocked [--evidence '<json>']` — the same defect fixed in `scenarioRunner.mjs`, but on the surface the executor actually reads when dispatched by `agentName`. Fixing only the emitted template would have missed its own target. Both mirrors now teach the required form, state that `--evidence` is mandatory for terminal statuses, and warn to run the command unpiped.
- **`qa-browser-test` `markCheckCli` — prose evidence crashed the CLI on a value the journal calls valid.** `--evidence` was `JSON.parse`d *outside* the CLI's try block, so a non-JSON value exited 1 with a raw `SyntaxError` stack and no `[mark-check]` line — even though `checkJournal.hasSufficientEvidence` explicitly accepts a non-blank string. Since the Stage-6 template now invites executors to pass the observation a verdict rests on, this latent crash was about to become likely, reintroducing the very lost-verdict class the template fix targets. Evidence is now taken as structured JSON only when it parses to an object/array, and as prose otherwise — so a formatting slip degrades to prose instead of taking the verdict with it. This also fixes a quieter trap: a bare observed value (`--evidence '2640094'`, `--evidence '0'`) is valid JSON but parses to a *number*, which `hasSufficientEvidence` rejects — the observation the verdict rested on was being discarded for looking numeric. Structurally empty evidence (`{}`, `[]`, blank) is still correctly rejected.
- **`qa-browser-test` `markCheckCli` — the evidence contract is now machine-checked, not prose-advisory.** A terminal status (`pass`/`fail`/`blocked`) with missing or empty evidence is now rejected up front with an actionable message naming the flag and warning against piping, instead of travelling into `commitCheck` and surfacing as an internal `appendCheckEvent` message. It keeps the documented `EVIDENCE_REQUIRED` exit 3 rather than reusing the argv exit 1, so "you forgot a flag" and "your evidence was empty" stay distinguishable and the exit code referenced by `SKILL.md` and the task template stays true. Previously the *only* thing standing between an executor and a silently-lost verdict was prompt text telling it to pass `--evidence`. Adds `markCheckCli.test.mjs` (15 subprocess tests) — the entry point had no test coverage at all.
- **`drafts/inbox.md` — removed unresolved stash-conflict markers committed to `main`.** `93d38f65` landed raw `<<<<<<< Updated upstream` / `>>>>>>> Stashed changes` markers into the tracked file, fusing two legitimate append-only sections (parity-capability-gaps-v5 remediation, BCIN-8324 lane gotchas) into an unparseable blob. Both sections are preserved verbatim; only the markers are gone. The `lib/tests/source-hygiene.test.mjs` gate covers NUL bytes but not conflict markers, so nothing caught this.

### Added
- **28 BCIN-8337 fixtures recorded into the `tec-l-1183620` inventory** (191 → 218 objects) so future runs reuse them instead of rebuilding. The classifier's original "0 reusable" verdict was wrong — it demanded exact-fixture matches for a brand-new feature; ~14 units collapsed to pure Save-As once reuse was applied.

## [0.15.34.3] - 2026-07-17

### Fixed
- **`strategy-object-inventory` `queryCore` — a plan-derived keyword token naming a known `object_type` no longer silently drops the rest of the corpus (#347).** A free-text `--keywords` token that happened to exactly name a known `object_type` in the env (e.g. `prompt`) was treated as a hard type filter — reasonable for a hand-typed query, but `buildInventoryKeywords` (`lib/inventoryMatchPlan.mjs`) derives keywords from a QA plan's declared fixture names, where a token like `prompt` in `RPT_ValuePrompt` is incidental, not intent. On BCIN-8324 this silently collapsed dep-classifier reuse candidates from 12 objects to 0 — no error, no warning, just a re-created fixture that already existed. Every keyword token is now only ever ranked, never used to exclude rows; `object_type` was also dropped from the scored corpus (it's low-cardinality, so matching it would admit every object of that type and swamp genuine matches). Callers that want a hard type narrow still pass the existing explicit `type` filter param. Affects both consumers: `qa-browser-test` (Stage 2, `inventoryQuery.mjs`) and `qa-plan-orchestrator` (Phase 7, `objectsManifestEmitter.mjs`).

## [0.15.34.2] - 2026-07-16

### Docs
- **Parity capability-gaps plan (v5) — reconciled the body to the grilling delta; recorded ADR 0025.** The 2026-07-16 `/grill-with-docs` session cut a large amount of v4 machinery, but only the delta block at the top of `docs/superpowers/plans/2026-07-16-parity-capability-gaps-remediation.md` was updated — the body still specified the deleted design across Global constraints, Design revisions, the decisions table, Items 1–7, Verification, and Out of scope. The body now matches the delta and the shipped code: remote capability evidence is **ephemeral** (per-run fetch + validate; receipts run-local audit only), so Ed25519 receipt signing, the public-key registry, key rotation, the content-addressed durable bundle under `knowledge/evidence/`, `verifyPersistedCapabilityDraft`, and the `capability_evidence_*` / `capability_content_hash` fields are struck; the parity map is per-feature shards at `references/parity-map/<KEY>.json` via `FQPO_PARITY_MAP_DIR`, so `lib/file-lock.mjs` / `withFileLock` and the monolithic `parity-map.json` are struck; remote-built and local unreviewed drafts converge on **one lifecycle** where operator promotion is the trust gate. Kept: SSRF-guarded `capabilityHttpFetch.mjs`, orchestrator-owned receipts, receipt-grounded stanza sources, inline `## Evidence bindings` spans (validated once at build time), and the env-gated live canary.
- **Corrected an error in the delta block itself.** It struck Design revisions 16, 27, and 30. Only 30 (durable evidence binding) is crypto; **16** (orchestrator-owned remote proof) and **27** (receipt-grounded stanza sources) contain no signing language and are exactly what the delta's own KEEP list and ADR 0025 §4 retain — striking them would have left the remote lane with no evidence model. 16 and 27 now stand.
- **Removed a self-defeating verification gate.** The plan's final check asserted `Ed25519`/`withFileLock`/`verifyPersistedCapabilityDraft` appear "nowhere in the tree" — but the plan and ADR 0025 necessarily name that machinery *in order to forbid it*, so the gate flagged its own prohibition record. An implementer chasing a green gate would delete the ground truth and the next agent would rebuild the crypto layer. The gate is now scoped to the executable surface (`skills/ lib/ scripts/ package.json Jenkinsfile`) plus two precise `test ! -f` assertions.
- **Closed gaps the delta mandated but no step owned:** the monolith→shard hard migration (Item 1.5, including `referenceFiles.test.mjs`, which hard-asserts the deleted monolith exists and which the plan's own preflight grep provably missed), the named flagship promote step (Item 7.2), `feature_type` being descriptive-only (Item 7.3), and the `capabilityAssociationMatchesDecision` interface declaration. Open questions Q1/Q2 marked resolved; the shared-slug demote/associate race and same-shard concurrency documented as explicitly deferred.

## [0.15.34.1] - 2026-07-16

### Fixed
- **`qa-browser-test` subagents — missing `Edit` tool permission.** `qa-scenario-executor`, `qa-object-creator`, `qa-standalone-file-creator`, `qa-run-summarizer`, `qa-repro-reporter`, `improvement-suggester`, and the shared `qa-dep-classifier` had only `Read`/`Write`(/`Bash`) declared in their `.agent.md` frontmatter, forcing any in-place file change through a full-content `Write` overwrite. All seven now also declare `Edit`, matching a general-purpose subagent's file-mutation privileges (`qa-standalone-file-creator` also gained `Read`, since `Edit` requires reading the target first); `.claude/agents/` and `.github/agents/` mirrors stay identical.

## [0.15.34.0] - 2026-07-15

### Added
- **`qa-plan-orchestrator` — deterministic pertinent sibling-plan retrieval + XMind ingestion (approved design `docs/superpowers/specs/2026-07-15-qa-plan-orchestrator-sibling-retrieval-design.md`; run `docs/2026-07-15-sibling-retrieval/`).** Replaces the weak `includes(anyTerm)` sibling filter (generic corpus words like `report`/`library`/`grid` dominated the cap; no relevance scoring, no page content, no eval gate) with a full deterministic lane — no LLM ranking (`sibling-ranker-v1`). **Metadata recovery:** a new post-Phase-1 `normalizeSiblingMetadata` backfills `task.json`'s `feature_summary`/`jira_labels`/`jira_components` from `context/jira_issue_<KEY>.md` + `jira_related_issues_<KEY>.md` (parses the 3 observed heading variants — `## Core Fields`/`## Summary Fields`/`## Metadata` — by row cell-prefix, not heading name), recording per-field origin provenance + a stable RFC 8785 `profile_hash`; fixes the `filter: []` starvation when Phase 0 enrichment left metadata empty. **Discovery + ranking:** Confluence CQL search over the `0_Feature` index unioned with a bounded newest-12-month-folder catalog; a candidate is excluded only when its OWN parsed Jira key equals the current key (mentions elsewhere never exclude); two-stage scoring (`stage1` title/excerpt, `stage2` page-body + converted-XMind overlap) where generic tokens score zero and can never satisfy eligibility, so a sparse/generic profile returns `empty` instead of filling the cap. **Ingestion:** every pertinent page keeps its Markdown body AND every successfully converted `.xmind` attachment via `@markxmind/markxmind-core`'s `parseXMindToXMindMarkFile`, run in a terminable worker (15s deadline + `resourceLimits` memory containment) behind archive-safety inspection (25 MB compressed / 100 MB uncompressed / 2,000 entries / 8 path segments / 2 MB converted; rejects encrypted/traversal/nested-archive/oversized/missing-content); a failed attachment is recorded but never discards another usable artifact. **Generation-scoped manifest:** each fetch publishes an atomically-written `context/sibling_plans_<KEY>/_fetch.json` (schema v2) pointing at a UUID generation dir under `generations/<profile-hash>/<generation-id>/`; stale generations (incl. after `FQPO_FORCE_SIBLING_FETCH=1`) are never exposed. **Shared read client:** new `lib/confluence/` read client (native `fetch`, credential precedence env-tuple→CLI-profile, ≤2 retries honoring `Retry-After`, same-origin-only redirects that never forward `Authorization`, Content-Length + streaming download-size enforcement, Cloud `/wiki/rest/api` URLs, secret + stderr + redirect-URL redaction). **Phase 2.5 consumption + provenance:** the resolver prompt names `_fetch.json` and enumerates only manifest-selected artifacts (no more "read every `*.md`"), cites `sibling:<page-id>#page` / `#attachment:<id>@v<n>` provenance tokens, and on re-entry compares the manifest digest against the persisted spine (reuse / attempt-file-scoped re-resolve / grandfather / fail-and-preserve); `source_accounting.sibling_plans = used` is now impossible without a surviving spine token that resolves to a selected artifact (sibling-provenance errors hard-fail, never degraded on refine re-entry). **Eval gate:** a frozen, network-independent `benchmarks/sibling-retrieval/` corpus + `npm run eval:sibling-retrieval` enforces 9 shipping gates (Recall@5 = 100%, NDCG@5 ≥ 0.85, Precision@5 ≥ 0.60, current-key exclusion = 100%, zero generic-sweep/no-result-filled/stale-cache/invalid-provenance cases, 100% XMind discovery+conversion) and reports the legacy `includes(anyTerm)` baseline (recall 0.80→1.00, precision 0.35→0.95) for comparison; a Vitest integration test runs the same evaluator so `npm test` also blocks regressions. Live Confluence smoke test converted the real 522 KB `BCIN-7289-Embedding-Report-Editor-In-Workstation.xmind` to a 45,694-character XMindMark doc (exact match to the design's own live-verification numbers). `SKILL.md` + `docs/qa-plan-orchestrator-workflow.html` updated to reflect the new lane.

## [0.15.33.7] - 2026-07-16

### Added
- **`qa-browser-test` coverage-contract v2 — exhaustive, manifest-authoritative execution of `Applies to:` / `Iterates:` declarations (ADR 0024).** QA-plan-orchestrator plans that declare Surface-coordinate/mode rows and coverage-spine dimension values are now consumed under an immutable, content-addressed `coverage_execution_manifest.json`: every master-mode browser surface executes every declared value exhaustively; secondary modes get one honest per-fixture-group parity canary (`pass_with_parity`) with automatic diagnostic/full-group expansion on failure; and every value has a stable SHA-256 `check_id` with an append-only, attempt-fenced check journal so `Date` / `String` / `Char` pass or fail independently. A deterministic, non-waivable completeness gate proves every declared value has an exact fixture binding before planning; the LLM reviewer now judges only qualitative execution quality (structural gaps are never waivable, even under proceed-at-risk). Non-browser rows are honestly accounted as **Unsupported Execution Units** (never marked pass/skipped/delegated → run status `partial`), replacing v1's "Manual Execution" delegation. Version-1 runs are fully byte-compatible and never auto-migrated (`coverage_contract_version: 2` gates every new behavior).

## [0.15.33.6] - 2026-07-15

### Fixed
- **`qa-browser-test` — the v2 coverage manifest is now atomic and stale-safe.** The content-addressed `coverage_execution_manifest.json` persists via the same atomic write the rest of the pipeline uses (no truncation on crash mid-write); resuming a run whose source plan or fixture inputs changed since the manifest was frozen now fails loud with an actionable error instead of silently reusing a stale manifest and under-covering; and `show-status` surfaces `Coverage: ERROR` for a present-but-corrupt manifest instead of silently reporting no coverage.

### Added
- **`ocu-sanity-test` now supports interactive OIDC login in addition to standard username/password.** Set `OCU_AUTH_MODE=oidc` (default is `form`, unchanged) and the run opens a headed browser, waits for you to complete the identity-provider sign-in (including MFA) by hand, then auto-continues the deterministic journey once the authenticated home appears — no password is ever typed by the script. Applies to both Library (Parts 1–2) and BI Web (Part 3); BI Web SSOs through from the Library session or waits for a second sign-in if needed. Preflight is now scope-aware: `WEB_URL` is required only when Part 3 runs and Mobile inputs only when Part 4 runs, so a Library+Web run needs no Mobile config.

### Fixed
- **`ocu-sanity-test` Part 2 report flow no longer races the editor.** The post-save "back to Library" navigation now waits for the nav link to re-render before clicking, fixing an intermittent "Element not found" on slower environments.

## [0.15.33.5] - 2026-07-15

### Added
- **`strategy-test` Library knowledge — save-with-comment dialogs and the report Change Journal.** Dashboard authoring (`lifecycle.md`): saving a *prompted* dashboard first shows a "Prompt options" dialog before the User Comments dialog; documented the User Comments save-dialog selectors and verbatim strings; and noted that Save As embeds User Comments as an inline section of the "Save Dashboard" dialog rather than the standalone modal that plain Save uses. Report authoring (`report-authoring.md`): saving a report with a comment writes a "Change" row to the report Change Journal (comment lands verbatim, newest row on top), readable via the Workstation `type=3` `changeJournal` iframe.

## [0.15.33.4] - 2026-07-14

### Fixed
- **`qa-plan-orchestrator` — live golden-oracle acceptance re-run of BCIN-8337 through phases 5a-7 (item 005 of the 2026-07-13 recall-fix plan), surfacing and fixing 3 more live orchestrator validator defects plus 3 defects found by the ship's own pre-landing/adversarial review.** `validateCoveragePreservationAudit` false-positived a legitimately retitled (`clarified`) scenario whose steps were preserved (title-overlap gate blocked recognition despite high body overlap) — added a body-only carve-out for the `clarified` status. `validateArtifactInventoryCoverage` summed two orthogonal review-table axes (the canonical-top-layer checklist and the per-artifact-section audit) and compared the sum to an artifact-only inventory — now counts only real-section audit rows. `validateSpineCoverage`'s Applies-to fast-path checked the wrong string, so the primary in-scope platform surface (proven by every scenario's `Applies to:` line but never iterated) was falsely flagged uncovered — fixed with an exact, dimension-scoped surface-token check. `shardCommonSetupPrefix` discarded which ledger section a phase-4a shard came from, so two different sharded sections could reintroduce the exact cross-shard Common-Setup-id collision this code was written to prevent — the prefix now carries a section tag. `findOrphanAcceptanceCriteriaRows`'s ledger-column lookup is now case-insensitive. `qa-browser-test`'s `commonSetup.mjs` (the skill that executes a plan's Common Setup blocks) had grammar regexes that only matched a purely-numeric `CS-<digits>` id — the exhaustive-mode shard prompt generates multi-segment ids like `CS-p1-1`, which silently failed to resolve at execution time with no warning; confirmed live against the real shipped plan (13 blocks) and fixed by widening the shared id grammar. Full acceptance-run result reported honestly: `recall.combined = 0.490` (47/96, MISS vs the 0.70 gate, `untrusted` — calibration agreement 0.75), `duplicateRate = 0` (PASS), `size.bytes = 69,717` (MISS, exhaustive-mode residual) — G6 disposition is ship-honest + file residual, not a clean pass; details in `docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md`.

## [0.15.33.3] - 2026-07-13

### Added
- **`qa-plan-orchestrator` benchmarks — deterministic oracle credit + split recall (item 004 of the 2026-07-13 recall-fix plan; ADR 0022).** `goldenOracle.mjs` gains a pure deterministic pre-pass: plan `Iterates:` declarations credit golden terminal leaves on exact D4-normalized match (value AND base dimension AND — for binding branch names, computed depth-agnostically over full normalized ancestor chains — the right axis context), with the verbatim declaration line as evidence (`credited_by: "declaration-expansion"`). The judge receives only the residual (multiset-safe for duplicate-text leaves; judge verdicts intersected against the residual actually sent, strays dropped and recorded). The golden's sibling-repeated sub-branch names are precomputed in code and injected into the rubric as one additive `## Inputs` data line (Rules 1/2/3 byte-identical). Recall is reported split `{deterministic, judge, combined}` with `bundle_version: 2` as the comparability key vs the 2026-07-12 scalar bundle; `Iterates:` parse accounting `{seen, parsed, rejected}` and dropped-verdict records land in the bundle; rubric fills self-check for unreplaced placeholders. D6: the golden's two non-behavioral URL leaves are credited from the plan header's UX/Figma + design-doc rows via URL-host equality. Trust model documented in ADR 0022: an `Iterates:` line is a per-value execution contract (ADR 0018 grammar semantics), bounded on the authoring side by G2 + audit + 5a.

## [0.15.33.2] - 2026-07-13

### Added
- **`qa-plan-orchestrator` — generate-all-then-compress pipeline inversion behind `FQPO_EXHAUSTIVE_DRAFT=1` (item 003 of the 2026-07-13 recall-fix plan; ADR 0021).** Exhaustive phase 4a: one candidate scenario per ledger row per value (value-only, per repeated axis G3, each candidate carrying its `Applies to:` line — no value×surface cross-product), sharded by coverage-ledger section into parallel drafting agents with mechanical assembly (Common-Setup dedup-or-halt, Pre-Requisites fixture-row union, cross-shard title disambiguation with a global uniqueness registry, failed shards hard-error by name — never folded in empty). New phase **4c compress** between 4a and 4b: mechanical grouping (`findDuplicateCandidates`) → new `qa-compress` agent (qa-refine-diff pattern, JSON-validated dispositions incl. group-membership validation, one group per call) merging ONLY under the steps-identical rule (G2) → assembly via the extracted `scenarioBlockEngine`/`compressEngine` (survivor `Iterates:`/`Applies to:` rewrites, one audit-sidecar row per merged candidate, tag-stripped titles) with `validateDraftCoveragePreservation` spanning 4a→4c, per-value spine proof, JST-presence relocated to the exhaustive 4b contract, parse-lint. Priority budget removed from exhaustive prompts entirely — recomputed post-4c as diagnostic telemetry `{candidate_count, compressed_count, band}` in task.json (the §8.1 calibration data collection); phase-6 band applies to the compressed count; lens demotion removed on the exhaustive path (always-blocking 9-lens audit, D3). Drafting mode is stamped per-run (`task.drafting_mode`) — mid-run flag flips warn and honor the stamp; unstamped runs are legacy everywhere; flag-off legacy prompts are byte-identical (snapshot-proven; `phase4a.mjs`/`phase4b.mjs` untouched). Poisoned cached agent outputs are archived + attempt-bounded instead of wedging resume. 5a duplicate-pair inline block capped with sidecar overflow.

## [0.15.33.1] - 2026-07-13

### Added
- **`qa-plan-orchestrator` — mechanical spine-completeness contract (item 002 of the 2026-07-13 recall-fix plan).** New pure module `spineCompletenessContract.mjs` + `validateSpineShape` v2 delegation: every interrogation-taxonomy axis must be mechanically covered by dimension values (platform token segments credit ONLY the platform-leg axis) or carry an explicit `taxonomy_dispositions[]` row (`covered|not-applicable|deferred` + reason); `source_accounting` (one entry per contract source: `capability_matrix`, `sibling_plans`, `taxonomy_backstop`, outcomes `used|empty|unreachable|not-applicable` + evidence pointer) is derived MECHANICALLY by the orchestrator from data it already holds (`_fetch.json` manifest incl. unreadable→`unreachable` diagnosis, capability stanza overlap, taxonomy reference) — a silently skipped source is now a validation error, closing the exact BCIN-8337 sibling-miner failure shape. Parity gate: parity-port routing with no capability evidence consumed → loud `SPINE_PARITY_EVIDENCE_MISSING` warning, escalating to a hard error when `unconfirmed[]` is empty. Enforcement is gated on a `spine_contract_version: 2` stamp applied on fresh authoring only (ADR 0020): pre-002 spines grandfather with a loud `SPINE_CONTRACT_PRE_002` warning; finalized re-entries (`--refine`/`--resume`) degrade v2 errors to loud `V2_ERRORS_DEGRADED` warnings instead of wedging, and the refine leg re-derives `source_accounting` from current inputs (stamp carried forward; the resolver is contractually forbidden from authoring orchestrator-owned fields).

## [0.15.33.0] - 2026-07-13

### Added
- **`qa-plan-orchestrator` — parity capability-matrix knowledge lane (item 001 of the 2026-07-13 recall-fix plan).** Closes the dominant golden-oracle recall loss (spine under-population): the legacy capability matrix is now a **local, trusted-for-enumeration** input to phase 2.5 instead of a remote degraded-optional fetch. New `knowledge/domain/capability-matrix-advanced-sort.md` authored exclusively from legacy sources (KB236004/KB8453/KB220151, producthelp, Developer docs — never the golden xmind), with a machine-liftable fenced `## Capability matrix` stanza block (`|`-separated values; per-dimension `axes:` field driving per-axis dimension-id expansion, G3). `references/parity-map.json` maps BCIN-8337 → the article (parity-port, real `legacy_reference`); `upsertParityMap` is now **merge-on-upsert** (ADR 0019) so phase-7 routing persistence can't drop hand-authored fields, and `persistFeatureTypeResolution` re-reads fresh + writes via atomic temp-rename (cross-process locking recorded as follow-up). `spineResolverInputs.mjs` passes phase-0 wiki knowledge, capability-matrix articles, and local sibling plans into the resolver prompt; the agent contract makes the local article source #1 and demotes the remote fetch to fallback.
- **Sibling-plan lane made local (D5).** Phase 1 fetches sibling QA plans from the 0_Feature Confluence index via a two-level traversal (index → month folders → plan pages, newest-first, cap 5; per-folder failure tolerance, newest-12 folder cap, 60s per-call timeouts, partial-failure accounting in `selected/exported/failed[]/failedFolders[]`, idempotent across `--resume` with `unreachable` retried and `FQPO_FORCE_SIBLING_FETCH` override) into `context/sibling_plans_<KEY>/`; phase 2.5 consumes local files only.
- **Routing gate G4.** T3/`type_unconfirmed` routing + word-bounded parity signals in local evidence → `HALT_ROUTING_UNCONFIRMED` (exit 5, manual-resume handshake documented in SKILL.md next to HALT_UX_PREFLIGHT); the operator's answer is written back to parity-map.json so each feature asks at most once. Refine re-entries never halt and never adopt a strictly-worse re-resolution over confirmed routing (`preserveConfirmedRouting`).
- **Spine-value sanitization for the byte-pinned `Iterates:`/`Applies to:` grammar (ADR 0018).** `sanitizeSpineValue` strips `;` from dimension values, dimension ids, platform tokens, and modes in both the phase-2.5 and `--refine` legs, upstream of the untouched hard lint.

### Fixed
- `readOptional` evidence reads feeding the G4 gate now warn loudly on non-ENOENT failures instead of silently returning null (silent parity-evidence loss).

## [0.15.32.8] - 2026-07-13

### Fixed
- **`qa-plan-orchestrator` — `--refine` now re-renders the final-plan header when a late Figma capture clears the `figma-pending` marker.** `runRefine` cleared the marker in `task.json` on capture arrival (`shouldClearFigmaPending` → `clearMatchingProvisional`) but never re-rendered `qa_plan_final.md`'s deterministic header, so the committed plan kept the stale `> **PROVISIONAL — UX evidence pending.**` banner and omitted the `UX / Figma` row — both pure functions of the marker in `buildFinalPlanHeader`. Surfaced live on the 2026-07-12 BCIN-8337 golden-oracle §8 acceptance re-run, where the operator had to fix the header by hand. New `reRenderClearedFigmaHeader` (`finalPlanHeader.mjs`) reconstructs the old header from the marker-still-present task and swaps it for a header built from the marker-cleared task, matched as an **exact prefix** of the committed plan; it is wired into `runRefine`'s commit phase and applied to `plan` before `commitRefinedPlan` writes it, reusing the same `jiraBaseUrl`/`jiraIssueArtifactBody` inputs `runPhase7` used. The deterministic header sits with no blank separator immediately before the body's own `| Field | Value |` feature-overview table, so a textual "through the first `## ` section" delimiter would have swallowed that table — the exact-prefix swap avoids that and no-ops (`replaced: false`) on a hand-edited header rather than corrupting it. TDD red-first; unit tests in `finalPlanHeader.test.mjs` + subprocess smoke in `refine.runSmoke.test.mjs`.

## [0.15.32.7] - 2026-07-12

### Fixed
- **`qa-plan-orchestrator` — the `figma-pending` provisional-marker predicate is now single-sourced.** Item 001 (refine UX-evidence gate, v0.15.32.4) added a canonical `hasFigmaPendingMarker(task)` in `captureArrivalRecognizer.mjs` but left two pre-existing byte-identical copies in place: a private `isFigmaProvisional` in `promptBuilders.mjs` and an inline computation in `finalPlanHeader.mjs` (flagged as a deferred nit during that item's review to avoid scope creep). Both now delegate to `hasFigmaPendingMarker`; behavior is unchanged (verified byte-identical before refactoring). Tests added covering figma-pending / non-figma-marker / no-provisional-array / undefined-task at both consumers. The unrelated marker-stripping filter in `buildFigmaRecapturePrompt` (`promptBuilders.mjs`, `.filter(m => m.kind !== 'figma-pending')`) is a distinct single-use operation and was left as-is.

## [0.15.32.6] - 2026-07-12

### Added
- **`qa-plan-orchestrator` + `qa-browser-test` — `Iterates:` dimension-declaration grammar makes sampled per-value coverage declarable, enforceable, and creditable (autodev item 003 of the golden-oracle recall + refine-gate design).** Before this, the only declaration grammar was `- Applies to: <Surface-coordinate>/<mode>; …` (surface×mode roll-up); content dimensions (`coverage_spine.json.dimensions[]` per ADR-0013) had **no declaration grammar at all** — phase-4a drafted them as representative samples, the Scenario Mapping Table could resolve N value-rows to one scenario that never instructed per-value execution, and the judge (rubric v3 rule 3, shipped in v0.15.32.5) could credit at most the single leaf quoted as evidence (live recall 8/96). New grammar: `- Iterates: <dimension-id> = <value>; <value>; …` — one dimension per line, repeatable, values selected **VERBATIM** from this run's `coverage_spine.json` `dimensions[]` (byte-identical to the grammar rubric v3 rule 3 embeds — enforced by a runtime byte-identity test, trailing `…` = U+2026). The chain: **parser** (`qa-browser-test/scripts/lib/parseQaPlan.mjs`) recognizes `/^Iterates:/` on leading level-3 declaration lines and emits `iterates: [{dimension, values[]}]`; malformed lines fall through as plain steps (lenient per ADR-0012). **Drafting mandate** (`phaseDescriptions/phase4a.mjs` §Dimension iteration block + `phase4a-contract.md` + phase-4b preservation): for every spine dimension, exactly one of **enumerate** (per-value scenarios) / **iterate** (one scenario whose steps instruct executing each declared value) / **disposition** (justified `unconfirmed`/`out-of-scope`/`deferred`); bare representative sampling and prose "repeat for all" without the declaration line are now contract violations. **Validator** (`spineCoverageValidator.mjs`, phase 6): `validateSpineCoverage` proves a value row covered **iff** the Scenario Mapping Table resolves it to a live scenario that names the value (enumerated) or declares it on a matching `Iterates:` line (robust to duplicate scenario titles), else it needs a justified disposition; `validateVocabulary` hard-fails an off-menu `Iterates:` dimension-id/value, symmetric with off-menu surface/mode tuples. **Spine lint** (`validateSpineShape`, phase 2.5): rejects `;` in any dimension value (unrepresentable in the grammar), visible before drafting, reused by `--refine`. **Phase-5a reviewer guard**: one check line challenges an `Iterates:` declaration on a dimension whose spine rationale shows per-value behavioral differences (demand enumeration or written justification). Executor-side per-value expansion is documented for qa-browser-test consumers but not implemented here. Mechanism fully generic (keyed to the spine dimensions schema, zero BCIN-8337 hard-coding). Decision recorded in **ADR-0018**.

## [0.15.32.5] - 2026-07-12

### Fixed
- **`qa-plan-orchestrator` golden-oracle — rubric v3 + calibration pinning restore a certifiable recall trust gate (autodev item 002 of the golden-oracle recall + refine-gate design).** The calibration trust gate previously conflated three defects: (i) rubric v2 made the full ancestor path the leaf's identity, refusing cross-path credit the human labels grant; (ii) the fictional negative control was **never shown to the judge** (the recall manifest embedded only the 96 real leaves), so it registered as disagreement-by-absence; (iii) the replay judged the *regenerated* plan while the labels were hand-checked against the *pre-fix baseline*, so the gate partly measured plan drift. **Rubric v3** (`benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md`, `rubric_version: "v3"` in both the heading and `BCIN-8337.calibration.json`) adds three rules: **mandatory verdict** (one verdict per GOLDEN_LEAVES entry — unrelated/no-evidence → `missed`, never skip; fixes the unscored control), **binding-constraint ancestor path** (ancestor segments are organizational by default; a binding constraint only when the golden repeats the same sub-branch by name, depth-agnostically, under 2+ sibling ancestors — otherwise credit equivalent behavior on a sibling axis with `"path_variant": true`), and **declaration-credit** (a leaf is `covered` when its terminal value is a declared member of a scenario's `Applies to:`/`Iterates:` line **and** the scenario's steps instruct executing declared members; declaration without iteration → `missed`). **Calibration pinning:** `goldens/BCIN-8337.plan-snapshot.md` freezes the pre-fix 76-scenario baseline the labels cite; calibration replay is now a **separate small judge invocation** over ALL labeled rows — **including the injected negative control** — against the pinned snapshot(s), run before main recall judging, so the trust gate measures judge quality, never plan drift. The one operator-approved label amendment (`multi-form` covered→missed, rubric rule 2 reconciliation clause) is applied. A **rule-3 certification mini-fixture** (`goldens/rubric-rule3.{plan-snapshot.md,calibration.json}`) with `Applies to:`/`Iterates:` lines exercises declaration-credit; replay agreement is computed over the union of labeled rows (≥ 90% ⇒ `trusted`). The recall manifest still targets the current plan with real leaves only. Mechanism is fully generic (keyed to snapshots/fixtures by `featureId`; zero BCIN-8337 hard-coding in `goldenOracle.mjs`). Decision recorded in **ADR-0017**.

## [0.15.32.4] - 2026-07-12

### Fixed
- **`qa-plan-orchestrator` `--refine` now applies the main workflow's UX-evidence practice — no more silent PROVISIONAL strip (autodev item 001 of the golden-oracle recall + refine-gate design).** The refine leg previously ran **no** reachability/arrival check and cleared the `figma-pending` provisional marker **unconditionally** after any successful refine, so refining with only an operator supplement while Figma was still behind the `/email_only` auth wall silently stripped the **PROVISIONAL — UX evidence pending** banner and re-rendered the `UX / Figma:` header as if evidence existed. A new **step 0.5 in `runRefine`** (after the parse-lint gate exit 4, **before** the evidence-hash no-op gate) now: (1) **skips** when the task carries no `figma-pending` marker (parity with phase 0.5's `seed_figma_url` skip); (2) runs a deterministic, browser-free **capture-arrival recognizer** — a new/changed `context/` file whose basename matches `/figma/i`, excluding `figma_metadata_<KEY>.md` while it still carries the `DEFERRED EVIDENCE` sentinel; (3) on no arrival, mirrors phase 0.5 exactly via the shared `captureFigmaProbe`/`decidePreflight` pieces — `pass` re-dispatches the phase-1 Figma capture leg, `halt` prints the same `HALT_UX_PREFLIGHT` block and **exits 3** (marker retained, nothing modified), `provisional` (`--allow-provisional-ux`) proceeds with the marker **retained** and the banner persisting. `figma-pending` is now cleared **iff** the gate observed capture arrival (pure predicate `shouldClearFigmaPending({markerPresent, captureArrived})`). The `--refine` arm of `scripts/run.sh` now accepts `--allow-provisional-ux` and exports `FQPO_ALLOW_PROVISIONAL_UX` exactly as the pipeline arm does. The `DEFERRED EVIDENCE` sentinel is pinned to a single source (`uxEvidenceSentinel.mjs`) shared by the phase-1 provisional writer and the recognizer, so a still-provisional metadata file can never be mis-read as a real capture. New modules: `uxEvidenceSentinel.mjs`, `captureArrivalRecognizer.mjs`, `refineUxGate.mjs`, `uxPreflightHalt.mjs` (extracted shared halt renderer). Exit codes: **3 = UX halt** (parity with phase 0.5), **4 = parse-lint** (unchanged). Decision recorded in **ADR-0016**.

## [0.15.32.3] - 2026-07-12

### Docs
- **`qa-plan-orchestrator` structural-coverage — filled the spec §6 acceptance numbers from the live golden-oracle run (2026-07-12).** Regenerated BCIN-8337 end-to-end through the post-fix pipeline (`SPAWN_BRIDGE=orchestrator`, real spine-resolver + drafting + review + XF-audit) and scored it against `goldens/BCIN-8337.xmind` with a **real judge** (`claude-opus-4-8`, rubric v2 — not `LLM_GRADER_BRIDGE=stub`). Results recorded in `docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md` §6 and `output/qa-plan-orchestrator/BCIN-8337/eval/ACCEPTANCE-RUN-2026-07-12.md`: **duplicate rate 0%** (judge-confirmed 0/6 candidate pairs; baseline ~25%) and **size 56 scenarios / 48,728 B vs baseline 76 / 60,667** both PASS; **spine recall 8/96 = 8.3% but `untrusted`** (judge↔calibration agreement 68.4% < 90% — the trust gate correctly refused to certify it). Root finding (judge + human calibration agree): the golden decomposes the feature as an enumerated ~96-cell input matrix while the plan decomposes behaviorally (56 sampled scenarios), so the metric-data-type / grid-position / object-type / Xfunc / platform-leg branches are genuinely missed — a recall-vs-size methodology tension logged for a later spec/rubric decision. The `--refine` late-Figma leg remains PENDING (blocked on the Figma deep-link auth wall; authenticated-capture how-to logged). `TODOS.md` item updated with both follow-ups; findings captured in `drafts/inbox.md`. Documentation/record-keeping only — no source code touched.

## [0.15.32.2] - 2026-07-12

### Fixed
- **`knowledge/cross_functional` — remapped 8 XF articles from free-text `target_category` values to canonical categories, restoring a green `xfCorpusHealth` suite.** The PR #292 batch import predated the authoring-time canonical guard (added in v0.15.32.0), so 8 articles carried mined defect-cluster names ("Drag-and-Drop in Object Browser Tree", "Tree View UI Consistency and Icon Behavior", …) that `normalizeTargetCategory` rejects, failing corpus-health red #16/#18 on main and silently excluding those patterns from phase-4.5 reservoir projection. Remapped by scenario content: ACL-gated browse parity → **Security**; load-failure actionable detail → **Error Handling / Recovery**; the six tree-view interaction/rendering patterns (container-context sync, disabled-object rendering, display-mode persistence, drag lifecycle, hover stability, set-membership parity) → **Core Functional Flows**. Frontmatter-only change; no test or code touched.

## [0.15.32.1] - 2026-07-12

### Docs
- **`qa-plan-orchestrator` — workflow diagram synced with the shipped v0.15.32.0 implementation.** The main pipeline SVG in `docs/qa-plan-orchestrator-workflow.html` now draws all 13 steps in actual `run.sh` order, adding the two missing phases: **Phase 0.5 UX Evidence Preflight** (Figma CDP probe, `HALT_UX_PREFLIGHT` exit 3, `--allow-provisional-ux` → PROVISIONAL banner) and **Phase 2.5 Coverage Spine Resolver** (T0–T3 feature-type routing, `qa-spine-resolver` → `coverage_spine.json`, registry reads, `operator_overrides` merged forward). Fixed three diagram-vs-code mismatches: Phase 7 notification is **Feishu by default with Teams opt-in via `NOTIFY_TEAMS=true`** (was drawn Teams-only), the 5a/5b review loop is bounded by the **fresh-spawn attempts cap 5** (`FQPO_PHASE_MAX_ATTEMPTS`; was "max 3 rounds"), and the phase-5b verdict set includes **`return phase5a`**. Phase boxes now carry the structural-coverage machinery at the phase where it runs (spine seeding + priority budget at P3, spine `platform_matrix` Applies-to + budget directive at P4a, duplicate gate ≥0.6 + preservation sidecars at 5a/5b, XF reconciliation at 5b, spine vocabulary/coverage gate + 1.25× budget band at P6, `reservoirPartition` skip-not-wipe at 4.5), and a new **`--refine` pipeline card** documents the out-of-band verb (no-op guard → parse-lint → spine re-resolve → `qa-refine-diff` dispositions → `applyRefine` + preservation gates → duplicate hints → atomic commit). Subagent/truth-table cards updated (`qa-spine-resolver`, `qa-refine-diff` added); rendering verified in-browser with zero text-overflow findings.

## [0.15.32.0] - 2026-07-12

### Added
- **`qa-plan-orchestrator` — structural coverage, dedup, and refine pipeline (spec 2026-07-10, rollout ①–⑥).** Six independently-shippable pieces landed as one feature branch: **phase 0.5 UX-evidence preflight gate** (`--figma-url` either captures from an authenticated session or halts visibly with `HALT_UX_PREFLIGHT`; `--allow-provisional-ux` stamps a `figma-pending` marker rendered as a PROVISIONAL banner; the agent-time `BROWSER_CAPTURE_UNAVAILABLE`-and-continue silent degrade is removed); **phase 2.5 coverage spine resolver** (T0–T3 reliability-tier feature-type routing with no silent `net-new` default, `qa-spine-resolver` agent selecting Surface coordinates verbatim from the registry, per-value + declared-interaction ledger expansion per ADR 0013, `parity-map.json` accretion at phase 7); **matrix scenarios + priority budget** (`Applies to:` first-leaf grammar parsed by `parseQaPlan.mjs` and expanded into per-surface browser + manual execution units, Common Setup CS-n resolution at expansion time, deterministic budget with tolerance-banded phase-6 enforcement and budget-aware lens demotion); **validator rework** (merge-aware preservation via phase-qualified `coverage_preservation_audit_<phase>_r<N>.json` sidecars, duplicate gate with BF-DUP blocking rows, deterministic spine-coverage + `(token, mode)` tuple-membership vocabulary validators); **`run.sh --refine` verb** (strict-grammar parse-lint gate, evidence-hash `REFINE_NOOP` idempotency, `qa-refine-diff` dispositions applied under the §4 validators with crash-safe plan commits, spine re-resolution on new evidence); **golden-oracle benchmark** (raw BCIN-8337 xmind fixture, 96-leaf path-qualified universe, versioned v2 judge rubric with mandatory quoted evidence, 19-row hand-labeled calibration trust gate at ≥90% agreement).

### Fixed
- **`qa-browser-test` — `parseQaPlan.mjs` now recognizes leading `<P#>` priority tags (incl. `<P0>`).** Real production plans tag scenarios leading (76/76 in the BCIN-8337 final plan); the trailing-only regex silently defaulted every real scenario to P2 and left the tag embedded in the title. Detection is now position-agnostic, matching the validators' convention.
- **`qa-plan-orchestrator` — XF retrieval no longer wipes the whole reservoir on one bad article** (per-article skip + visible end-of-phase warning; gap-miner refuses non-canonical `target_category` at authoring time and refusals are reported, not listed as emitted); keyword bag drops bare numerics and stopwords before retrieval.
- **Crash-safety:** `task.json`/`run.json` writes are atomic, and `--refine`'s plan commit never leaves `qa_plan_final.md` absent at any kill point.

## [0.15.31.14] - 2026-07-11

### Docs
- **`qa-plan-orchestrator` — redesigned the coverage-spine platform vocabulary into an enumerated Surface-coordinate registry (design/docs only; ADR 0015).** `platform_matrix` moves from two independent `{surfaces, modes}` axes — which conflated delivery platform (BI-Web) with object type (Report) and made the phase-6 validator reject correct-but-unexpressible coordinates — to an enumerated `[{token, modes, def}]` menu of fully-qualified **Surface coordinates** (`<Platform>-<Object>[-<SubObject>[-Variant]]`, hyphenless segments, `/` reserved for the mode), validated by exact `(token, mode)` tuple membership with `mode` a frozen `authoring|consumption` binary. Adds a selected-from registry (`skills/qa-plan-orchestrator/references/surface-coordinates.md`, seeded with 14 recurring-core tokens for Library/BIWeb/Workstation/Developer/iOS/Android), a three-way off-menu Case-B flow (ADD/REJECT/DEFER) persisted via `operator_overrides` (merged forward by phase 2.5; `added`/`excluded` disjoint, later decision wins), and a workflow-doc panel. Captured across ADR 0015 (+ amended 0012/0013), `CONTEXT.md`, and the structural-coverage design spec §2–§3/§5. No runtime code yet — spec and docs only.

## [0.15.31.13] - 2026-07-08

### Fixed
- **`ocu-sanity-test` — no longer stalls creating a blank dashboard on short viewports.** Fresh runs now launch the browser daemon and force a `1440x1000` viewport before executing steps. The previous default viewport (`1280x577`) clipped modal dialog footers below the fold, so the "Blank Dashboard" button in the New Dashboard dialog sat outside the visible area and clicks never landed — every fresh run hung at `part1-dashboard/p1-s09` waiting for the editor. Verified end-to-end against a cloud Library environment: all 43 steps across Library dashboard/report, BI Web, and Mobile Server pass on a clean run.

## [0.15.31.12] - 2026-07-08

### Fixed
- **`eks-env` — `migrate-nfs.sh` no longer hardcodes the `odbc.ini` path; resolves it from the live MSTRSvr process at runtime.** Found while fixing a "MySQL driver not loaded" error on `lod74`: the real DSN file's path is not fixed across envs/builds (`/opt/mstr/ContainerState/odbc.ini` vs `/opt/mstr/ContainerState/iServer/odbc.ini`), so the NFS-migration pre-flight capture could silently grab the wrong file (or nothing). `migrate-nfs.sh` now resolves the path via `kubectl exec ... pgrep -x MSTRSvr ... /proc/<pid>/environ` before capturing, logs a `WARN` and leaves no false-success marker file if resolution or the capture itself fails (previously a resolution failure was silently swallowed with no trace, and a `.path` marker could be written even when the capture failed), and uses `pgrep -x` (exact match) instead of `-f` to avoid the resolver matching its own wrapper process's argv. `references/mysql-odbc.md` gains a Step 0b resolving `ODBCINI`/`ODBCINST` from the live process instead of assuming a fixed path, plus an `ldd`-based driver-load verification recipe; `SKILL.md` and `references/migrate-nfs.md` are updated to match. New `scripts/test/migrate_nfs_odbcini_resolve_test.sh` (8/8 passing) regression-guards the resolution, the silent-failure fix, and the shipped `tr`/`grep`/`cut` parse pipeline itself (via a synthetic `/proc/<pid>/environ`-shaped fixture, not just a stubbed short-circuit).

## [0.15.31.11] - 2026-07-07

### Added
- **`ocu-sanity-test` — can optionally validate Catch Error intake traffic.** Added the default-off `CatchErrorDetect` workflow flag, the P5 `UnpublishCubeError` scenario, required P5 dashboard URL input, and final-report detection rows for P1/P2/P5. When the flag is off the run stays P1-P4; when it is on the run appends P5 and requires the intake POST for P5.

### Changed
- **`ocu-sanity-test` — created dashboard/report objects now save and verify from `My Reports`.** The save handler waits for the SaveAs dialog and folder browser before choosing `My Reports`, BI Web opens the created objects from that folder, and the tec-l validation environment accepts the user-facing `Platform Analysis` project name even when the UI displays `Platform Analytics`.

## [0.15.31.10] - 2026-07-07

P1 batch from the 2026-07-07 five-skill review.

### Added
- **`eks-env` `references/known-issues.md` — a new symptom-indexed runbook porting 18 operator-memory-only incident lessons into the skill.** Sections cover: ACR pre-check before any operator restart + a ≤2-restart stop-loss for the persistent boot-informer race, the collab CrashLoop triad (V8 GC death-spiral, stale istio sidecar, Redis stale secret projection), nightly ~22:33 revert traps, the repository PG-on-NFS startup race, the iserver node-local NFS wedge, the iserver-restart NFS metadata-migration kill-loop, `pk_jrninfo` duplicate-key / Memory Contract Manager OOM, the cgr (Chainguard) family (postgres locale, upgrade deadlock, byob coordinator secret bug, cloud-connector corrupt jar), upgrade-in-progress 409 + rejected resume, the 0202/0217 requests-over-limits wedge, the `universalSemantic:STOPPED` orphan coordinator rollup, the PA-ETL login-hang I/O starvation, the webhook combined-patch admission race, and a wedged-operator-pod-vs-service-blocks-finalization case. `references/debug.md` gains a top-of-file **Triage order** section (run `eks-doctor.sh` → `eks-operator-watch.sh` → match `known-issues.md`) plus a **Do NOT** list, and loses its duplicated Common-failure Elasticsearch section (35 insertions / 75 deletions). `SKILL.md`'s WEDGED remediation section gains the ACR-reachability pre-check + ~2-restart stop-loss guard, and new caveats on `kubectl delete mstrenvironment` (the shared PVC and `MstrEnvironmentRecord` CR both survive the delete and block a clean recreate). `scripts/backup-to-s3.sh` now sources the shared `resolve-ns.sh` (all 22 aliases) instead of a private 11-alias `to_namespace()` map, fixing `eks-backup 54nav` failing "Unknown alias: 54nav"; new `scripts/test/backup_to_s3_test.sh` (9/9 passing) regression-guards the 54nav alias plus existing-alias and full-namespace passthrough behavior. `references/scripts.md` documents the previously-undocumented `--restore-sap` flag on `update-env.sh`. `references/backup.md`'s stale embedded copy of the backup script (still showing the old `xuezhang` path and 11-alias map) is replaced with a pointer at the real `scripts/backup-to-s3.sh`.

### Fixed
- **`qa-plan-orchestrator` — review-loop termination, a stuck re-validate loop, and phase-4.5 draft discovery.** Three defects, all in `scripts/lib/runPhase.mjs` / `workflowState.mjs`:
  - **Attempts guardrail miscounted resumes.** `FQPO_PHASE_MAX_ATTEMPTS` (default 5) was incremented on every `--resume` entry, including cached-output resumes that only re-validate already-produced content — so a full 3-round 5a/5b review loop (spawn + validate per round) cost 6 attempts and could never complete under the documented ceiling. New `resolveMaxAttemptsCeiling`/`isCachedOutputResume` helpers make a cached-output resume (detected via `resolvePhaseSpawnOutputFiles`) free; only a genuine fresh re-spawn consumes an attempt.
  - **A validation failure could loop forever.** On post-validation failure, the rejected round's output is now archived to a `.rejected-<timestamp>` sibling (`archiveFailedRoundOutputs`) and `context/<phaseId>_round_feedback.md` is written (`writeRoundFeedbackArtifact`) — previously the failed output stayed in place, so the next `--resume` just re-validated the identical rejected content instead of re-spawning with feedback.
  - **Phase 4.5 (XF audit) drafts could be silently skipped.** The `qa_plan_phase*_r*.md` discovery regexes in `workflowState.mjs` and the promotion-source fallback order in `runPhase.mjs`'s `selectPromotionSource` didn't recognize `phase4_5` drafts, so a lost `task.json` could promote the older pre-XF-audit `phase4b` draft instead.
  - `SKILL.md` synced: the `SPAWN_BRIDGE` valid set now reads `orchestrator, claude, codex, stub` (mandatory `orchestrator` for real runs; `copilot`/`api` documented as removed), Feishu-by-default Phase 7 notification with `NOTIFY_TEAMS=true` opt-in, a new Phase 4.5 table row, a resume/re-emit handshake section, and the validation-failure repair protocol. `run.sh`'s usage text updated to match (Feishu env vars, `--dry-run` now skips both channels).
  - 138 files / 1181 tests green (verified via `npx vitest run skills/qa-plan-orchestrator`), +9 new tests across `runPhase.test.mjs`, `workflowState.test.mjs`, `promptBuilders.test.mjs`.
- **`qa-summary` phase 6 plumbing — re-run notification spam, a dotenv cwd bug, and a dropped notification target.** `scripts/lib/phase6.mjs` adds an already-sent guard (`task.notification_status === 'sent'`) that short-circuits before re-sending, since `resolveResumePhase` keeps re-selecting phase 6 on repeat invocations once the task reaches `completed`; `FORCE_NOTIFICATION=1` (env or `force_notification` input) is the explicit resend override. `notify_feishu.mjs` is spawned with `cwd=<run-dir>`, so its bare `loadDotenv('.env')` call resolved against the run dir instead of the repo root, silently missing repo-root `FEISHU_*` credentials; a new `resolveNotifyFeishuDotenvPath` resolves the repo root explicitly via the same marker logic phase0/phase2 use. Separately, `NOTIFICATION_TARGET`'s resolved chat id was computed in `phase6.mjs` but never reached the spawned `notify_feishu.mjs` process — it now travels via a `NOTIFICATION_TARGET_CHAT_ID` env var (never argv, keeping with the no-secrets-in-argv convention) and `notify_feishu.mjs` prefers it over the `FEISHU_CHAT_ID` default. 18 files / 93 tests green (verified via `npx vitest run skills/qa-summary`), +8 new tests (`notify_feishu_dotenv.test.mjs`, `phase6.test.mjs`).
- **Agent-definition mirror + committed skill shadows.** `.github/agents` and `.claude/agents` are now content-identical (30 files, diffed pairwise with zero differences) — `qa-scenario-executor.agent.md`'s retired `playwright-cli attach --cdp=chrome` line is replaced with the named-session contract (`$QA_BROWSER_PW_SESSION`, pointing at `interaction-skills/named-session.md`), and the stale `## Usage Sidecar` / `$QA_BROWSER_USAGE_PATH` sections are removed from the 3 `.github` copies that still had them (`qa-object-creator`, `qa-scenario-executor`, `qa-standalone-file-creator`). Model pins: `qa-test-planner`'s pre-existing `model: opus` carried over unchanged; `model: sonnet` newly added to `qa-test-reviewer`, `qa-dep-classifier`, and `qa-run-summarizer`. The `.claude/skills/fix-batch` shadow — which still had the old contract (missing `lint_run_dir.sh` and its tests) — is deleted and consolidated behind a `fix-batch → ../../skills/fix-batch` symlink pointing at the current lint-gated `skills/fix-batch`. `employee-review` and `playwright-cli` are moved from `.claude/skills/<name>/` (real directories) to `skills/<name>/` with symlinks left in their place. The dangling `.claude/skills/markxmind` symlink (target long gone) is removed. 9 skill directories that existed under `skills/` but had no `.claude/skills` symlink (`agent-browser`, `agent-idempotency`, `explain-defect`, `library-language-users`, `locale-test`, `ocu-sanity-test`, `rca-orchestrator`, `ready-defects`, `strategy-object-inventory`) now have one, matching every other skill's discovery convention.
- **`strategy-test` safety alignment.** `known-product-gaps.md` is added to the Topic Map with a **MUST-consult-before-recording-a-product-defect** note. The retired `interaction-skills/cdp-attach.md` is deleted, and every live CDP reference across the skill is reframed to the named-session model (`interaction-skills/named-session.md`'s "No CDP attach, no Chrome remote-debugging port" / "CDP-attach is retired for qa-browser-test runs"). REST-ban contradictions are fixed in three files that previously told agents to re-authenticate or retry operations via `POST /api/auth/login` or "the API with a fresh token" — `session-handling.md`, `report-based-authoring.md`, and `login.md` (which also drops its `[ ] Login API fallback` TODO and replaces it with an explicit **Rejected** note) now route re-auth and retries through the UI first, with API fallback demoted to last-resort-plus-explicit-user-confirmation; all four touched interaction/workflow files gain a point-of-use `> **Non-negotiables:**` reminder (no unconfirmed REST/`fetch()`, never `click <x> <y>` — raw-coordinate click crashes the CLI, pace actions 2–4s apart). The ticket-scoped `domain-skills/library/pin-filter-summary-bcda-9233.md` is renamed to `pin-filter-summary.md` (git-tracked rename) and its now-redundant Capture-log entry removed. The routing-rule spec reference is linked to its real path (`docs/superpowers/specs/2026-04-22-strategy-test-design.md`). `waits.md` replaces the retired CDP-attach viewport-resize recipe with the named-session-bootstrap version, corrects the Python-style `pc('resize', ...)` snippet to real `playwright-cli resize 1400 900` syntax, and documents the **1680×1050** viewport requirement for Library authoring; the quick-start snippet in `SKILL.md` adds a `QA_BROWSER_PW_SESSION` unset guard (`: "${QA_BROWSER_PW_SESSION:?set QA_BROWSER_PW_SESSION}"`).

## [0.15.31.9] - 2026-07-07

### Fixed
- **`fix-script-failure` test isolation — full vitest runs no longer mutate the tracked learnings corpus.** Three test files drove the real `phase2.sh`/`phase4.sh`/`learnings-replay` with `SKILL_ROOT`/`--root` pointed at the actual `skills/fix-script-failure/learnings/` directory, so every full suite run bumped the `hits` counter and `updated_at` on `patterns/unsorted/xpath-text-mismatch.md` and rewrote `index.json`'s `generated_at` (`learnings-save` rebuilds the index unconditionally; `learnings-search`'s `readIndexLazy` rebuilds on mtime drift). Fixed in tests only — the CLIs were already parameterized by `--root`/`rootDir`, no production change:
  - `iteration-loop.test.mjs` and `phase4.test.mjs` now use a scratch `SKILL_ROOT` (new shared helper `scripts/test/helpers/temp-skill-root.mjs`: symlinked real `bin`/`lib`/`references` + fresh empty `learnings/`), with seeded fixture patterns asserted in the scratch corpus.
  - `learnings-replay.test.mjs` copies the real corpus into a `mkdtempSync` dir per test.
  - Verified over 4 repeated suite runs: 19 files / 127 tests green, `git status` clean under `learnings/` after each.

## [0.15.31.8] - 2026-07-07

Fixes from the 2026-07-07 five-skill review.

### Security
- **`skills/strategy-test/env.json` was tracked in git with plaintext lab credentials, violating the skill's own no-secrets rule.** The file held real `mstr1`/`123456` creds for `tec-l-1183620.labs.microstrategy.com` even though `strategy-test/SKILL.md`'s Credential contract says the skill "never prompts for or persists credentials" (real creds must come from `QA_<ROLE>_<SLOT>_*` env vars). `env.json` is now untracked and gitignored (`.gitignore` gains `skills/strategy-test/env.json`), a new `skills/strategy-test/env.json.example` template ships in its place (placeholder `CHANGE_ME` values + a comment pointing at the env-var contract), and `SKILL.md` gained a note describing `env.json` as a gitignored, local-only scratch registry for env URLs/folder IDs that must never contain real credentials. Also deleted the orphaned `skills/eks-env/env.json`, which held expired AWS S3 presigned URLs with embedded STS session tokens for several `mci-*-dev` backup tarballs — zero references to it exist anywhere in `skills/eks-env` scripts or docs, and it's fully superseded by `skills/eks-env/scripts/migration-config.json`. **Note:** both files remain recoverable from git history; rotating the `mstr1` lab credentials is recommended regardless of the untrack.

### Fixed
- **`qa-browser-test` — a scenario with a missing or off-enum result status silently counted as `pass` (pass-bias).** Three call sites independently defaulted an absent/invalid `result.status` to `'pass'`: event reconciliation (`reconcileFromDisk` in `scripts/lib/reconciler.mjs`, both the scenario-result and legacy-object-reconciliation paths), execution interim/end-event emission (`runExecution` in `scripts/lib/runStage.mjs`), and final-report count aggregation (`runFinalReport`, same file). A new shared pure resolver, `scripts/lib/scenarioStatus.mjs` (`resolveScenarioStatus`), now maps any status outside `pass`/`fail`/`blocked` — missing, empty, or an unrecognized string — to `blocked`, carrying a `status_reason` (`"missing status"` / `invalid status "<value>"`) alongside it; all three sites now call it instead of `result.status || 'pass'`. The final-report Total in `runFinalReport` also now includes every **planned** scenario, not just those that produced a `scenarios/<id>/result.json` — a scenario that never completed (executor crash, retry-cap exhaustion, or a dependency-stranded scenario) is synthesized as `blocked` with reason `"no result.json produced"` so a partially-broken run can no longer shrink its own Total to look clean. Separately, legacy object reconciliation no longer coerces an invalid object `result.status` to `created: true`; it now falls back to `partial` (mirroring the matrix-path behavior), and `created` is only ever `true` when `status === 'created'`. `skills/qa-browser-test/SKILL.md` documents the Stage 6/8 status-resolution rule. New regression tests: `scripts/test/scenarioStatus.test.mjs` plus coverage added to `reconciler.test.mjs`, `runStageExecutionInterimEnd.test.mjs`, and `runStageFinalReport.test.mjs`.
- **`qa-summary` phase 5 could publish an unapproved draft.** Publishing replaces the entire Confluence QA Summary section, but nothing stopped phase 5 from running while the task still sat in `awaiting_approval` (phase 4 accepted the draft but is waiting on a human) or `review_in_progress` (a revision round is in flight). `runPhase5` (`scripts/lib/phase5.mjs`) now calls a new `approvalGateBlocked` guard before any publish work and exits 2 with the exact remediation command (`QA_SUMMARY_APPROVAL_DECISION=APPROVE bash scripts/phase4.sh <feature-key> <run-dir> --post`) when blocked. Tasks that never entered a review state (e.g. a cached/`use_existing` resume) are exempt, since the gate only fires on the two known unapproved-review states. `SKILL.md`'s phase-4 section was rewritten to document the real state machine — the automated review loop (max 3 rounds) is followed by a mandatory human approval handshake, and phase 5 now refuses to run until `overall_status` is `approved`. New tests: `scripts/test/phase5_approval_gate.test.mjs`.
- **`qa-summary` phase 2 could report a false "no defects found" when its auto-invoked defects-analysis run never actually completed.** Under the mandated `SPAWN_BRIDGE=orchestrator`, `defects-analysis`'s `orchestrate.sh` exits 0 at its first `SPAWN_MANIFEST` without producing any artifacts, since nothing in this synchronous invocation dispatches the child's manifest — so a zero exit code from the spawned `defects-analysis` process didn't mean the run had produced data. `runPhase2` (`scripts/lib/phase2.mjs`) now checks `hasDefectArtifacts` (extended to also accept `context/defect_index.json`, the file the downstream defect-summary subagent actually prefers) after the spawn returns, and BLOCKs (exit 2) with remediation guidance if none of the expected artifacts exist, instead of letting the summary subagent read an empty directory and synthesize a plausible-but-wrong "no defects" summary. The defects-analysis invocation is now injected via `deps.runDefectsAnalysis` (defaulting to the real `spawnSync` call) to make this path testable without shelling out. `SKILL.md` documents the new gate. New tests: `scripts/test/phase2_artifact_gate.test.mjs`.

### Changed
- **`CLAUDE.md` skill-routing table referenced seven skills that no longer exist in this repo.** The gstack-era routes for `office-hours`, `investigate`, `document-release`, `retro`, `design-consultation`, `design-review`, and `plan-eng-review` were removed, along with the generic `qa`/`review` catch-all routes. The table now routes QA execution to `qa-browser-test`, and adds explicit routes for `qa-plan-orchestrator`, `defects-analysis`/`single-defects-analysis`, `qa-summary`, `rca`, `fix-script-failure`/`fix-batch`, `eks-env`, `jira-cli`/`confluence`/`github`, and `fix-tracker` — matching the skills that actually ship in `skills/`.
- `package-lock.json`'s `version` field synced to `package.json` (`0.15.3.0` → `0.15.7.0`) as an `npm install` side effect.

## [0.15.31.7] - 2026-07-07

### Added
- **`eks-env` `migrate-nfs` — capture and restore Web/Library visualization plugins across an NFS storage-class migration.** The mstrbak backup does not repopulate the viz-plugin PVC subtrees onto the new storage class, so a recreated env silently came up with only image-default plugins, dropping every custom/community viz (Sankey, GanttChart, AutoNarratives, D3WordCloud, …). `migrate-nfs.sh` now tars each web tier's plugins during its capture phase — library (`<REL>/library/webapps/library-wa-default/plugins`) and biweb (`<REL>/web/webapps/web-wa-default/plugins`), both bind-mounted to `/usr/local/tomcat/webapps/0/plugins` — into `$EKS_DIR/<ns>-nfs-migrate/plugins-capture/`, and the post-restore checklist prints the verify + `tar xzf` re-deploy commands. New `migrate_nfs_plugins_capture_test.sh` exercises the capture path via a stubbed `--dry-run` and asserts both tarballs are written as valid gzip; `references/migrate-nfs.md` documents the gap and the capture/restore flow.

## [0.15.31.6] - 2026-07-02

### Changed
- **`fix-tracker` — added the resolution-path architecture diagram under the skill and linked the skill for Claude Code discovery.** Moved `fix-tracker-resolution-path.html` into `skills/fix-tracker/docs/` (was a gitignored `output/` artifact) so the diagram of the fetch/correlation path ships with the skill, and added the `.claude/skills/fix-tracker → ../../skills/fix-tracker` symlink (matching the other skills' convention) so the skill is discoverable via the Skill tool.

## [0.15.31.5] - 2026-07-02

### Fixed
- **`fix-tracker` — terminal war/image resolved to `null` (card stuck Stalled) once Jenkins discarded the build that carried the fix.** The war/image jobs keep only ~30 recent builds; the build whose `changeSet` first held the web-dossier merge commit ages out, and a discarded build's `changeSet` doesn't migrate to a survivor, so `findWarBuild` returned `null` permanently (confirmed live on `BCIN-8897`: build `#33929`/`11.6.0700.01312` was `404`). Raising `WINDOW_DEFAULT` cannot help — Jenkins serves `builds[…]{0,N}` from a lazy list that exposes only ~30 recent records regardless of `N` (measured: `{0,30}`→30, `{0,60}`/`{0,200}`→31 = newest 30 + `firstBuild`). Added a **git-ancestry fallback** in `resolveTerminal` (since the merge commit lives permanently in the branch, any surviving build whose revision descends from it still contains the fix — self-healing):
  - **War**: `listWarBuilds` (`scripts/lib/jenkins.mjs`) reads each surviving build's `lastBuiltRevision.SHA1` + version + result; `commitContains` (`scripts/lib/github.mjs`) uses `gh compare base…head → behind_by == 0` to pick the earliest surviving build whose revision descends from the merge commit. Marked `warCorrelation: 'ancestry'` (the version stays a real `APPLICATION_VERSION`, so `warVersionSource` keeps its true `params` provenance and does not trip the config-drift warning).
  - **Image**: the docker job checks out `container-web-dossier` (no web-dossier revision to ancestry-test), so the image is bridged **version→version** — the earliest surviving image whose `APPLICATION_VERSION` equals a surviving war build that ancestry-confirms the fix (`listImageBuilds` + the shared ancestry check), marked `imageCorrelation: 'ancestry'`.
  - For `BCIN-8897`/object-browser#457 the card now resolves **Built** (war `#33942`/`.01379`, image `#26596`/`.01444`) instead of Stalled.
- **`fix-tracker` — `commitContains` swallowed a transient GitHub 404 as "not contained" (false negative).** The compare endpoint intermittently 404s under secondary rate limiting even when both commits exist and the base IS an ancestor (retrying returns `behind_by: 0`); a genuine "not contained" is a `200` with `behind_by > 0`, never a 404. So `commitContains` now **retries a not-found with backoff** and only concludes `false` on a persistent 404 in an accessible repo — without this the ancestry correlation dropped builds that do carry the fix.
- **`fix-tracker` — a war/image already seen could regress to `null` on a later sweep.** A non-Built fix is re-resolved every sweep and a build can be discarded between sweeps. Added `stickyTerminal` (`scripts/lib/sweep.mjs`): a cached non-null war/image wins over a fresh re-resolve, preventing null-erasure and keeping the first-seen version stable as builds age out. See [ADR 0011 → Correction 2026-07-02](docs/adr/0011-fix-tracker-terminal-versions-from-build-env-not-artifacts.md).

### Changed
- **`fix-tracker` dashboard now prints the resolved terminal build on each card.** `card()` (`static/dashboard.html`) only rendered the hop version-trail; the war/image build number + version/tag were resolved but never shown. Each card now shows e.g. `war ✓ #33942 · 11.6.0700.01379   image ✓ #26596 · m2021-.-11.6.0700.01444` (result glyph ✓/✗/⋯, all strings HTML-escaped), plus a neutral "located via git-ancestry" note when a build was found by descent.

## [0.15.31.4] - 2026-07-02

### Fixed
- **`fix-tracker` — a genuinely-merged hop could still misresolve as unmerged on a hot terminal repo.** `commitsForPath` (`skills/fix-tracker/scripts/lib/github.mjs`) called `gh api repos/.../commits?path=...&sha=...` with no `per_page`, silently defaulting to GitHub's 30-result page with no pagination. `web-dossier`'s `production/src/react/package.json` is bumped by many unrelated upstream packages, so an older-but-still-valid auto-bump commit can scroll past page 1 before a hop is ever checked. Found re-verifying the 0.15.31.3 fix live against `BCIN-8897`: the `web-dossier` hop flipped between merged/unmerged across two runs minutes apart, and the target commit was confirmed present at `per_page=100` but absent from the default 30-result page. Requests `per_page=100` explicitly.

## [0.15.31.3] - 2026-07-01

### Fixed
- **`fix-tracker` — a fix that had genuinely propagated stayed stuck at "Source Fixed" forever
  because downstream repos were queried on the wrong branch.** `resolveFix` derived a single
  `releaseLine` string from the root PR's base branch and reused it verbatim for every repo in
  the hop chain, but repos in this topology don't share branch names for the same conceptual
  release line — `react-object-browser`'s mainline branch is `next`, while
  `react-report-editor`/`web-dossier` only have a bare `m2021` branch (confirmed live:
  `branches/next` 404s on report-editor, `branches/m2021` 404s on object-browser). The 0.15.31.1
  fix made that 404 degrade gracefully to an honest "unmerged" state instead of crashing, but the
  hop was still permanently misclassified — it never found the real bump commit even after it
  landed. Found tracking `BCIN-8897`: `react-report-editor` merged the exact matching version bump
  (`@mstr/react-object-browser` `^3.16.71` → `^3.16.73`) within 10 minutes of the root PR, on its
  own `m2021` branch — `fix-tracker` just never looked there. Added `canonicalReleaseLine` /
  `branchFor` (`skills/fix-tracker/scripts/lib/topology.mjs`) backed by a new
  `release_line_aliases` map in `topology.json`, so each repo's own branch name is resolved from a
  shared canonical release line instead of propagating one repo's branch name into every other
  repo's lookup.

## [0.15.31.2] - 2026-07-01

### Fixed
- **`fix-tracker` — the terminal war/image build correlation was fully broken; fixes never
  showed as Built.** Three defects, found tracking `BCIN-8897` (see
  [ADR 0011 → Correction](docs/adr/0011-fix-tracker-terminal-versions-from-build-env-not-artifacts.md)):
  - The shared `skills/jenkins/scripts/jenkins.mjs` CLI had **no `--tree` flag**, so
    `status --job … --tree 'builds[…]'` silently fell through to the hardcoded job-summary
    tree (no `builds` array). Correlation always saw an empty list → war/image **always
    `null`** even when the build existed. Added a `--tree` passthrough to the job-level
    `status` command (empty `--tree` still falls back to the summary).
  - The **image** job (`container-web-dossier-…-docker`) can't be correlated by the
    web-dossier commit — its `changeSet` tracks `artifacts_info`, not web-dossier source.
    It's now matched by **`APPLICATION_VERSION` equality** against the war build's version
    (`correlateBuildByVersion` / `findImageBuildByVersion`; newest build wins on a retry, and
    a null/empty version never matches a versionless build).
  - `parseDockerTag` broke on the live `METRICS_DOCKER` value, which ships trailing ANSI
    escape residue (`\x1b[0m`) that makes `JSON.parse` throw; it now regex-extracts
    `DOCKER_BUILD_TAG` on parse failure.

## [0.15.31.1] - 2026-07-01

### Fixed
- **`fix-tracker` — GitHub PR resolution was completely broken on the first live run.** `prView`
  requested `gh pr view --json merged`, but `gh pr view` has no `merged` field (the valid field is
  `state` → `OPEN`/`CLOSED`/`MERGED`), so `gh` exited non-zero and **every** tracked fix failed to
  resolve. Now requests `state` and derives `merged = state === 'MERGED'`
  (`skills/fix-tracker/scripts/lib/github.mjs`).
- **`fix-tracker` — a release line present in only some repos of the chain crashed the whole fix
  into a false `stalled/broken` card.** A fix merged to a branch that a downstream repo doesn't
  carry (e.g. `react-object-browser` has `next` but `react-report-editor` does not) made
  `commitsForPath` 404. It now maps a genuine 404 to an empty commit list so the hop degrades to an
  honest un-merged / "source-fixed, not propagated on this line" state. The 404 match is anchored to
  gh's actual status shapes (`(HTTP 404)` / `"status":"404"`) over **gh's own output only** (not the
  echoed command, which carries the caller-controlled branch name), and a genuine 404 is only
  swallowed after a repo-accessibility probe confirms the repo is reachable — so an access / scope /
  SSO failure (GitHub hides private repos behind 404) re-throws loudly instead of masking as a false
  un-merged hop. Non-404 errors (auth, rate-limit) always re-throw.

## [0.15.31.0] - 2026-07-01

### Changed
- **`ocu-sanity-test` — Library dashboard/report sanity now runs in a chosen project (e.g. Platform Analytics)**
  (`skills/ocu-sanity-test/`). Creating the dashboard (Part 1) and report (Part 2) now selects the
  project named by `OCU_WEB_PROJECT` in the New Dashboard / New Report dialog before opening the
  editor, via a new `selectProject` handler. The Part 2 report now adds the **Year** attribute
  (A06. Time) plus the **Actions** metric (M01. Telemetry) and validates the executed grid. Verified
  end-to-end headed on `tec-l-1265449.labs` (Parts 1+2: 39/39 steps; Part 4 mobile: 1/1).

### Fixed
- **`ocu-sanity-test` — adding a metric after an attribute, and reopening a freshly-saved object, no longer race the UI**
  (`skills/ocu-sanity-test/scripts/lib/handlers/addObjectToRows.mjs`, `reopenObject.mjs`).
  `addObjectToRows` now scopes the report editor's ALL OBJECTS panel via the object-type dropdown
  (Attributes/Metrics), which works mid-state — the old "Shortcut, <type>." tile exists only at the
  panel root, so switching to Metrics after adding an attribute silently searched the wrong type (the
  tile approach is kept as a fallback). `reopenObject` now waits for the Library home search box to
  render before typing, instead of racing the slower editor→home transition of a heavier report.

## [0.15.30.0] - 2026-07-01

### Added
- **`fix-tracker` — new skill: fix-propagation tracker + auto-refreshing board** (`skills/fix-tracker/`).
  Tracks a fix as it propagates through the `mstr-modules → web-dossier` build chain (root PR →
  `react-report-editor` hop → web-dossier `svc-corp-jenkins` auto-bump → war + x86 image terminal
  build on the `mstr_internal` Jenkins) and serves a static auto-refreshing status board. Decouples
  collection (a launchd cron `sweep` → `snapshot.json`) from viewing (a thin `serve` HTTP viewer),
  mirroring the `eks-operator-watch` pattern. Version strings are **equality-matched only** (never
  parsed/ordered — heterogeneous semver vs. calendar). Functional core (`model`/`discovery`/
  `topology`) with effects at the edges (`github`/`jenkins`/`jira` adapters wrapping the existing
  `gh`/`skills/jenkins`/`jira-cli` tooling via an injected runner seam); verbs
  `sweep`/`serve`/`add`/`remove`/`list`/`resolve`. Terminal war/image versions come from the Jenkins
  build env across two correlated jobs, not artifacts (see
  [ADR 0011](docs/adr/0011-fix-tracker-terminal-versions-from-build-env-not-artifacts.md)). In-app
  notification only (tab-title badge + advance/stall highlights); no chat alerting; observe-only
  (never merges/bumps/triggers builds). New env keys: `JENKINS_MSTR_INTERNAL_{URL,USER,TOKEN}` +
  `FIX_TRACKER_*` (see `.env.example`). 98 vitest + 4 bats tests.

## [0.15.29.2] - 2026-07-01

### Changed
- **`eks-operator-watch` — scheduled operator healthiness probe now runs hourly instead of every 5 min**
  (`skills/eks-env/scripts/eks-operator-watch.sh`). The default `StartInterval` for the launchd
  LaunchAgent installed by `install-cron` (and the `launchd-plist` renderer default) changed from
  `300` to `3600` seconds, cutting probe frequency 12×. Override with `install-cron --interval 300`
  to keep the old 5-min cadence. The interactive `--watch` foreground loop default is unchanged
  (still 300s). Applies to **new** installs only — re-run `eks-operator-watch install-cron` to
  regenerate an existing plist. Docs and the `eks_operator_watch_test.sh` default-interval assertion
  updated accordingly.

## [0.15.29.1] - 2026-06-30

### Fixed
- **`defects-analysis` — feature/parent ticket no longer counted as a defect**
  (`skills/defects-analysis/scripts/phase2.sh`, `phase3.sh`, `lib/build_report_spawn_manifest.mjs`,
  `lib/build_feature_summary.mjs`, `lib/gap_bundle_phase.mjs`). For single-key (Story/Feature/Epic)
  runs, the feature ticket itself was fetched alongside its linked defects and then surfaced in the
  report's defect table, counts, and risk derivation — e.g. a feature in *Validation In Progress* at
  *Highest* priority was reported as an open Highest-priority defect and skewed the readiness verdict.
  The parent ticket is still scanned for its title and implementation PR links, but is now excluded
  from `defect_index.json`, `processed_defects`, the report defect table, feature-summary counts /
  blocking-defect list / risk level, and qa-plan-evolution source-defect summaries. The exclusion is a
  no-op for JQL/release run keys (which never match a Jira issue key).

## [0.15.29.0] - 2026-06-30

### Added
- **`eks-doctor` — Platform Analytics warehouse (paconsumer) detection** (`skills/eks-env/scripts/eks-doctor.sh`).
  A new check flags a crash-looping `paconsumer` (PA data-migration failure) that holds an env in
  `SERVICE_DISRUPTION` and silently **freezes an upgrade** (`spec.build` ahead of `installed.build`,
  because the operator will not finalize the build while paconsumer is `ERROR`). It fires when
  `.status.errorMessage` names paconsumer or a `-paconsumer-` pod is in CrashLoop/Error, points at the
  real failing SQL `STATEMENT` in the repository Postgres log on the PVC, and routes to the new
  playbook. Adds verdict line 7.
- **debug.md playbook — "paconsumer CrashLoop, Platform Analytics warehouse migration aborts (upgrade frozen)"**
  (`skills/eks-env/references/debug.md`, linked from `SKILL.md` reference table + notes). Documents the
  diagnostic (read the warehouse Postgres log on the PVC; the error repeating at the crashloop cadence is
  the blocker) and two fixes: **(A)** stale `etl_pa_version` marker → `column already exists` → INSERT the
  missing `Platform_Analytics_DDL.<ver>` marker into the live table **and** the backup CSV (do **not** drop
  columns); **(B)** guardless `DROP TABLE … CASCADE` → `relation does not exist` → create an
  `mstr_pa`-owned stub table.

### Fixed
- **`eks-doctor` paconsumer check no longer reports a false-green when the pod list cannot be fetched.**
  A `kubectl get pods` failure (expired token, RBAC, API unreachable) was indistinguishable from "no
  crash"; the check now separates the two and reports `paconsumer/PA state UNKNOWN, not confirmed clean`
  instead of a clean bill of health.
- **doctor bats `stale` test (pre-existing red on `main`).** Section 6b's `kubectl get jobs` had no stub
  case, so under `set -euo pipefail` the script aborted before the secret-ownership check. Added the
  missing stub case; the `stale` ownership test now reaches and verifies the `eks-clear-err` hint.

## [0.15.28.1] - 2026-06-30

### Fixed
- **`eks-operator-watch install-cron` failed under macOS TCC** (`LastExitStatus=32256`,
  `Operation not permitted`). A LaunchAgent executes via `/bin/bash`, which lacks Full Disk
  Access and cannot run a script located in a TCC-protected folder (`~/Documents`, `~/Desktop`,
  `~/Downloads`) — and this repo lives under `~/Documents`. `install-cron` now copies the script
  to `~/Library/Application Support/com.mstr.eks-operator-watch/` (not TCC-gated) and points the
  LaunchAgent there; `uninstall-cron` removes that copy. Re-run `install-cron` to refresh the copy
  after updating the repo script. Verified: the launchd run now exits `0` from the copy.

## [0.15.28.0] - 2026-06-30

### Added
- **`eks-operator-watch` — cluster-wide mstr-operator reconcile-health probe** (`skills/eks-env/scripts/eks-operator-watch.sh`).
  Catches the boot-time informer race that silently kills event-driven reconcile while the timer
  monitor keeps every env looking `RUNNING` (the failure mode that froze upgrades for ~10h with no
  visible error). Two independent, read-only detectors via the cluster-admin context: **(A)** a
  boot-log classifier — each operator pod's most-recent boot marker must be
  `Operator is fully started and all event sources are healthy`, not `Informer not ready ... giving up`;
  **(B)** reconcile liveness — the newest operator status-write (`managedFields`) across all
  `mstrenvironment`s must be newer than the newest operator pod `startTime`. Exit `0`=healthy,
  `1`=WEDGED (prints the exact `rollout restart` remediation + OOM-surge / `spec.internalRevision`
  follow-ups), `2`=unreachable. `--quiet` (cron-silent unless WEDGED), `--notify` (macOS
  notification + optional Teams via `TEAMS_WEBHOOK_URL`), and `--watch [N]` foreground loop.
- **launchd "cron" for the operator probe** — `eks-operator-watch install-cron [--interval N]`
  writes and loads a LaunchAgent that runs the probe every 5 min and alerts only on WEDGED;
  `uninstall-cron` removes it. Pure, cluster-free units (`classify` stdin→verdict, `launchd-plist`)
  are unit-tested in `skills/eks-env/scripts/test/eks_operator_watch_test.sh` (20 cases).
- SKILL.md: new "Monitor the cluster-wide operator" section, `eks-operator-watch` shell alias,
  usage lines, and a reference-table row. Note recorded that `observedGeneration`/`lastReconcileTime`
  are empty on every env on this operator build and must not be used as a freshness signal.

## [0.15.27.0] - 2026-06-29

### Added
- **`qa-browser-test` re-verification report (Stage 8.6).** After a run, a new post-completion
  stage joins each **failed/blocked** scenario's reproduce steps (`test_progress.md`), actual
  behaviour + errors + screenshots (`result.json`), resolved object ids (`objects_to_create.json`),
  and environment (`environment.json`) into a tested, secret-redacted `reverification_data.json`
  **join sidecar**, then dispatches the new `qa-repro-reporter` agent to write
  `reverification_report.md` — a self-contained per-scenario **re-verification dossier** (header,
  a defect-cluster index reused from `final_report.md`, and hybrid Reproduce / Expected-vs-Actual /
  Evidence dossiers). Per-step ✅/❌/🚫 markers are derived authoritatively from `result.json`
  `errors[].component` (not the inconsistent `[x]`/`[!]`/`[~]` checkboxes). Built purely from
  on-disk artifacts — no browser tests are re-run — so it is backfillable against completed runs.
  Independent of the dormant product-defect store (documented trade-off).
- **`--repro-report <ISSUE_KEY>` flag** on `skills/qa-browser-test/scripts/run.sh` — rebuild the
  re-verification report for a completed run without re-executing any browser tests. Streams the
  agent spawn manifest live and **fails loud** on missing/corrupt required artifacts (`task.json`,
  `test_progress.md`) rather than emitting a misleading empty report.

## [0.15.26.0] - 2026-06-26

### Added
- **`library-language-users` skill** — provision MicroStrategy Library test users each set to a
  specific base language. For each configured base language it idempotently (a) adds the base
  language to the metadata via REST if it isn't already configured, (b) duplicates the `aexpm` user
  as `aexpm_<locale>` (e.g. `aexpm_en-IN`) with a `<username>@test.com` email, and (c) sets that
  user's "My Language" through the Library GUI (`agent-browser`) and verifies it by reading it back.
  Deterministic — AI engages only on a browser-step failure. Live-validated end-to-end for English
  (India), English (Australia), and Chinese (Simplified).

## [0.15.25.0] - 2026-06-24

### Added
- **QA Plan Portal (`tools/qa-plan-portal/`)** — QA plans are now browser-readable HTML documents at
  `http://10.23.38.9:8060` instead of force-downloaded `.xmind`. A Python-stdlib server serves each
  plan's `qa_plan_final.md` as `<KEY>.md`, rendered client-side with vendored `marked.js` (offline,
  no CDN) and a "Download .md" button. The index lists all plans with titles, search, and Jira links;
  new plans appear automatically on upload. Runs as a hardened, auto-restarting `systemd` service.
- **`publish.sh <KEY>`** — one-command publish: uploads a plan's `qa_plan_final.md` to the box and
  repoints the ticket's "QA plan" Jira link to the in-browser viewer (`…/view?key=<KEY>`). `deploy.sh`
  installs/updates the service (systemd, with a hardened `nohup` fallback).

### Security
- **QA Plan Portal sanitizes rendered markdown with DOMPurify (vendored, offline).** Plans are
  LLM-generated from Jira ticket fields (semi-trusted), so the viewer runs `marked.parse` output through
  `DOMPurify.sanitize` before injection, and the index HTML-escapes plan keys/titles — closing a
  stored-XSS sink while preserving tables/links/formatting. Path-traversal on every route was verified
  blocked.

## [0.15.24.0] - 2026-06-23

### Removed
- **`queryCore` `requireKeywordMatch` filter option — dead-code cleanup.** The flag was already inert:
  `queryCore` never destructured it and a keyword search always drops zero-overlap rows, so passing it was
  a no-op. Removed from both consumer call sites (`objectsManifestEmitter.mjs`, `inventoryQuery.mjs`), the
  now-stale `queryCore.mjs` comment, the two `queryCore` tests that only documented the flag (their
  behaviors stay covered by the existing keyword / no-keyword tests), and the two `SKILL.md` references.
  No behavior change — keyword reuse search is byte-for-byte identical.

## [0.15.23.0] - 2026-06-23

### Changed
- **`strategy-object-inventory` `query` verb — capability/type-aware ranking.** Keyword search now scores
  against `name + folder_path + object_type + capabilities + feature_tags` (previously only `name +
  folder_path`), so objects whose match signal lives in the `capabilities` tag (e.g. an `mdx` report) are
  found. Builds on the env-wide reuse search added in 0.15.22.0:
  - `tokenize` splits camelCase and acronym-to-word seams, so a concatenated name like `mdxReport` matches
    the keyword `mdx`.
  - A keyword token that exactly names a known object type acts as a hard type filter, so
    `--keywords "mdx report"` means capability=`mdx` AND type=`report`.
  - Zero-overlap rows are always dropped for a keyword search; the 0.15.22.0 `requireKeywordMatch` opt-in
    is now implied and retained only for backward compatibility.

## [0.15.22.0] - 2026-06-23

### Changed
- **qa-dep-classifier inventory reuse search is now environment-wide.** When an environment is given,
  the reuse search looks across the whole `environments/<env-id>/inventory.json` for any object that
  could satisfy a planned fixture — objects already tagged with the feature **plus** objects whose
  name/folder match the QA plan's `## Pre-Requisites` fixtures — instead of only feature-tagged objects.
  Applies to both **qa-plan-orchestrator** Phase 7 and **qa-browser-test** Stage 2.
  - qa-plan-orchestrator: `objectsManifestEmitter.mjs` gains `resolveEnvId` (explicit `QA_ENV_ID` wins,
    else the host label of `QA_BI_DEFAULT_URL`/`QA_LIBRARY_DEFAULT_URL`; no env ⇒ search skipped) and a
    reworked `resolveInventoryMatches` that merges feature-tagged + plan-keyword candidate groups (capped
    at 30). The Phase 7 workflow diagram now shows the `environments/<env-id>` read step.
  - qa-browser-test: Stage 2 `inventoryQuery.mjs` does the same env-wide search, sourcing keywords from
    the Stage-2 plan text.
  - Both remain best-effort and non-fatal: no env, a missing/disabled inventory, or any query error
    degrades to no matches (fresh emit), never breaking the classifier.

### Added
- **Shared `lib/inventoryMatchPlan.mjs`** (used by both consumers) — pure helpers `preRequisitesText`,
  `extractFixtureNames`, `buildInventoryKeywords`, `mergeInventoryMatches` that derive the reuse-search
  keywords from a plan's `## Pre-Requisites` fixture names and merge candidate groups deterministically.
- **`queryCore` `requireKeywordMatch` option** — a keyword query becomes a true search that drops
  zero-overlap rows instead of padding the result up to the limit.

## [0.15.21.0] - 2026-06-22

### Added
- **`strategy-object-inventory` skill — per-environment inventory of reusable test objects.** A committed,
  env-keyed store at repo-root `environments/<env-id>/inventory.json` (parallel to `knowledge/`) so browser
  QA reuses existing MicroStrategy objects instead of re-creating them.
  - **CLI verbs:** `query` (pure, fast read API — keyword/type/feature filters + deterministic token-overlap
    ranking), `record` (idempotent single-object upsert), `sync-run <runDir>` (backfill `created` objects from
    a finished `qa-browser-test` run's `objects/*/result.json`), and `scan` (browser-walk interface; the live
    BI-Web `mstrWeb` walk is gated behind `STRATEGY_OBJECT_INVENTORY_BROWSER` and surfaces
    `BROWSER_CAPTURE_UNAVAILABLE` until wired — pure parser + merge are complete and tested).
  - **Pure core / I/O-at-edges:** `envIdFromUrl`, `scanParser`, `inventoryMerge` (merge key
    `(folder_path, name)` case-insensitive via a U+0000 separator; `source:"created"` rows are never clobbered
    by a scan; add/update only — no auto-delete), `queryCore`, `resultToInventory` are pure and unit-tested.
  - **Shared helper** `lib/env-id.mjs` (`envIdFromUrl`) consumed by ≥2 skills.
- New bash guards `tests/bash/qa-dep-classifier-inventory-rule.bats` and
  `tests/bash/strategy-test-topic-map-inventory.bats`.

### Changed
- **qa-plan-orchestrator (Phase 7):** `buildDepClassifierPrompt` now seeds a `## Existing Objects (inventory)`
  block from an inventory lookup; matched objects are emitted `created:true, reused_from_inventory:true` and
  kept out of the creation work (additive — no-match features behave exactly as before).
- **qa-dep-classifier:** new audit-and-enrich rule maps a `source:"inventory"` seed entry to
  `created:true, reused_from_inventory:true` with its real `folder_path`/`object_id` preserved.
- **qa-browser-test (Stage 2 read):** `buildStage2SeedAwarePrompt` now best-effort **queries the inventory
  itself** by feature/issue key (`inventoryQuery.mjs`, env URL from the run's `context/environment.json`) and
  seeds the `## Existing Objects (inventory)` block into the dep-classifier prompt (fresh + audit modes), so a
  **standalone** qa-browser-test run reuses existing objects — no longer only transitively via an
  orchestrator-produced manifest. Best-effort/non-fatal; lazily imported so non-Stage-2 stages don't load the
  inventory deps.
- **qa-browser-test (Stage 5 write):** best-effort, **non-fatal** inventory `record` hook in the per-object
  commit path (opt-out via `QA_OBJECT_INVENTORY_SYNC=0`); a missing/disabled inventory never blocks a run.
- **strategy-test:** one Topic-Map line pointing scenario executors at `strategy-object-inventory query`.
- **`buildInventorySeedBlock` moved to shared `lib/inventorySeedBlock.mjs`** (consumed by both
  qa-plan-orchestrator and qa-browser-test, per the `lib/` decision guide).

## [0.15.20.0] - 2026-06-22

### Added
- **`load-test/` — Auto Expert intake / case-service load-test harness** (Node ESM, native `fetch`,
  TDD, 64 unit tests). Replays MicroStrategy's `POST /api/autoExpert/intake` (and optionally the full
  dashboard-open flow `POST instance → GET instance → POST intake`) under controlled concurrency to
  measure case-service capacity.
  - **Modes:** `stress` (configured stages), `pilot` (step-up knee finder), `flow` (3-call dashboard
    open with per-API metrics). `--once` runs a single validating iteration; `--dry-run` prints the
    plan without sending traffic.
  - **Auth:** login via `LT_USER`/`LT_PASS` (auto-refresh on 401) or a static captured browser session
    via `LT_TOKEN`/`LT_COOKIE` (no login). Credentials are read from env, never config or CLI args.
  - **Closed-loop concurrency driver** with a rolling-window circuit breaker (abort on error-rate or
    p99 threshold), per-stage + per-API metrics (throughput, RPS, latency percentiles, error rate),
    and JSON/Markdown reports under `output/load-test/<run-id>/`.
  - Pure/IO separation: `config`, `auth`, `intake`, `flow`, `pool`, `breaker`, `pilot`, `metrics`,
    `report`, `run`. Design spec in `docs/superpowers/specs/2026-06-19-load-test-autoexpert-intake-design.md`.
  - **Findings (captured envs):** case service is drain-rate bound (~460–500 RPS on luna; ~250-concurrent
    sustainable / ~2000 burst on env-4apau…); memory raises burst tolerance but not sustainable rate;
    full-flow load is bottlenecked by iServer instance-creation, not the case service.

## [0.15.19.0] - 2026-06-13

### Changed
- **`qa-browser-test` Stage 6 now runs in parallel by default (`QA_BROWSER_LANES=5`).** Wired the
  previously-scaffolded per-lane machinery (Plan C/D) into the live `runStage.runExecution` selection +
  emit path so the default-5 fan-out actually takes effect — until now Stage 6 always dispatched one
  scenario at a time regardless of the lane env vars (which nothing read).
  - **New env resolver.** `envParser.resolveLaneCount(env)` (pure): `QA_BROWSER_LANES` clamped to 1–5
    (**default 5**); `QA_BROWSER_PARALLEL` in `{false,0,no,off}` forces serial, overriding `QA_BROWSER_LANES`.
  - **Batch selection + manifest.** New pure `scenarioRunner.selectUnblockedBatch` (first N eligible,
    order-preserving) + `buildScenarioBatchManifest` (one lane-pinned, fenced `attempts/<gen>/` request per
    scenario; run-level `lane_count`/`lane_sessions` for the Stage-5.5 preflight). `runExecution` emits one
    `spawn_manifest_exec_batch.json` per resume (≤ `QA_BROWSER_LANES` independent unblocked scenarios),
    round-robined across `qa-<run>-w1..wN` via `assignLanes`. A partial final batch provisions only as many
    lanes as it has scenarios (no idle browsers).
  - **Serial path preserved byte-for-byte.** `QA_BROWSER_LANES=1` (or `QA_BROWSER_PARALLEL=false`) emits the
    unchanged single `spawn_manifest_exec_<id>.json` on the canonical container + shared session.
  - Reuses the existing fenced-commit machinery (`commitUnit` promote + `commitLock` single-writer +
    per-unit findings sync), so concurrent commits are safe. SKILL.md gains a **Stage 6 Parallel Dispatch**
    protocol (lane preflight → concurrent dispatch → `write-meta --parallel true --generation <gen>` →
    `closeAndVerifyGone` on timeout). Unit/integration tested (full qa-browser-test vitest green); live
    5-lane==1-lane equivalence remains the deferred Plan-D golden-run (pinned defective MSTR build).
  - Adds `skills/qa-browser-test/docs/workflow-diagram.html` (10-stage pipeline diagram).

## [0.15.18.0] - 2026-06-13

### Added
- **`qa-browser-test` Plan D — T1 trace-replay eval harness (deterministic, CI) + live-dispatch wiring**
  (branch `plan-d/eval-harness-t1-wiring`). The buildable subset of the eval harness that needs no live
  MSTR build. All wiring is additive + default-OFF — default serial / no-oracle runs are byte-for-byte
  unchanged.
  - **T1 trace-replay formalized.** New `skills/qa-browser-test/benchmarks/t1Replay.mjs` (pure
    `replayC3`/`replayC1`/`evaluateCase`/`runT1Corpus` over the **real** C1/C2/C3 detection modules) +
    `benchmarks/fixtures/t1-corpus.mjs` (state-sequenced BCED-4819: the 6 open High defects fire on their
    positive sequences; the lone-selector "born un-targeted" control and a clean-copy control fire nothing;
    intermittency retained) + `benchmarks/t1.mjs` CLI (exit 0/1) + `benchmarks/test/t1Replay.test.mjs`.
    Formalizes the manual probe at `docs/2026-06-10-qa-browser-defect-detection/verification/bced4819-t1-replay.mjs`.
  - **`benchmarks/adapter.mjs` de-stubbed.** Surfaces the T1 harness (`runT1()` + re-exports); `runStage`
    no longer returns a blanket `{ok:true}` — every result carries an explicit `deferred` marker
    (`requires-live-agent-runtime` by default; `live-stage-entrypoint-not-wired` under `QA_BROWSER_EVAL_LIVE=1`).
  - **Live-dispatch wiring.** New pure `scripts/lib/phase2Wiring.mjs` (`derivePhase2PromptOpts`,
    `planEndOfRunScratchGc`, `resolveCommitParallel`) wired into `runStage.runExecution`: Phase-2 prompt
    opts (`c3Enabled`/`persistenceProbeEnabled`/`boundInvariants` from `invariants.json` + `run.preflight`/
    `run.capture`), end-of-run scratch-GC artifact (`scratch_gc.json`, only when the persistence probe ran),
    and `commitUnit({ parallel, generation })` threaded through the `write-meta` subcommand
    (`--parallel`/`--generation`). A present-but-malformed `invariants.json` now fails loudly with its path.

### Changed
- **`laneScheduler` call-site validation.** `assignLanes` throws a contextual error on a non-array
  `scenarioIds`; `buildDispatchTasks` throws when an assignment lacks a positive-integer lane or when
  `laneSessions` is shorter than the max assigned lane (no more silent `undefined`-laneSession dispatch).

### Notes
- **Still blocked on a pinned defective MSTR build (T2 territory):** live-golden T2 recall, T3 holdout, the
  item-003 precision **measurement**, and live execution of the persisted scratch-GC commands. §6.9
  reservoir feedback remains a spec non-goal. See `docs/2026-06-11-qa-browser-phase2-oracle/SKIPPED.md`.

## [0.15.17.0] - 2026-06-11

### Added
- **`qa-browser-test` Phase 2 — C1 invariant oracle + in-place persistence probe + report-only/flag-gated
  defect filing** (run dir `docs/2026-06-11-qa-browser-phase2-oracle/`; 3 items, each its own merged PR
  #265/#266/#267). All new behavior is additive + flag-/env-gated; default serial / no-oracle runs are
  byte-for-byte unchanged. Live `runStage.runExecution` opts-population + eval-protocol/precision
  measurement are deferred to a Plan-D + live-env session (see the run dir's `ISSUE-REPORT.md`/`SKIPPED.md`).
  - **C1 invariant oracle (item 002).** qa-plan-orchestrator now emits APPLIED-only `invariants.json`
    (`xfInvariants.mjs`: `buildInvariantsJson` + stable `inv_id = sha1(pattern_id:index)` minted from the
    **article** frontmatter, emitted at Phase 4.5 and pruned at 5b on review-override; always emits an
    empty file on an empty/failed reservoir). New `operation_class` field flows article → projection
    (`xfReservoirProjection`) → auditor prompt/output → tolerant `validateAuditShape`. qa-browser-test
    `invariantOracle.mjs` does **two-stage content-key binding** — bind by `operation_class`, then gate
    each assertion on a runtime-observed predicate (`co_copied` / `always`, fail-closed on unknown). The
    lone-selector "born un-targeted" control is proven to **not** assert (0 false defects on controls).
    `relocation.md` reframed to document the `co_copied` gate.
  - **In-place persistence probe (item 001).** `executorProbes.renderPersistenceProbeBlock` (scratch
    Save-As → direct-Save → reload canonical, never the canonical object), `scenarioPersists` deriver,
    `deriveScratchObjectName`/`scratchPrefix` naming, and `buildScratchGcCommands` prefix-scoped GC.
    Gated in `buildScenarioPrompt` on `persistenceProbeEnabled && scenarioPersists` (default-off
    unchanged).
  - **Report-only defect surface + flag-gated filing (item 003).** `defectTriage.mjs` (dedup-by-fingerprint
    at triage only, severity filter, `redactDefectForOutput` wiring `redactEvidenceObject` + `serializeDedupedSignal`,
    defect→issue adapter, precision-gate decision). The Stage-9 wrapper always writes a report-only
    `product_defects_triage.json` and files issues only behind `QA_BROWSER_FILE_DEFECTS` +
    `QA_BROWSER_DEFECTS_PRECISION_MEASURED` (both default OFF → never auto-files). Stage-8 report gains a
    conditional Product Defects section. `productDefect` optional-field guards (`inv_id`/`lane`/`generation`/…).

## [0.15.16.0] - 2026-06-10

### Added
- **`qa-browser-test`: Phase-1 sessions + scheduler + executor wiring + live capability adapter (Plan C)** —
  wires the merged Plan-A detection core (v0.15.14.0) and Plan-B parallel-safety primitives (v0.15.15.0)
  into the live execution path. All new behavior is flag-gated so default serial / no-C3 runs are unchanged.
  - **`captureAdapter.mjs`** — the live capability adapter. Pure `normalizeCapture()` maps a structured
    `playwright-cli` `page.on(console|pageerror|requestfinished|requestfailed)` capture into the `ErrorSignal`
    shape (a shape that exists nowhere as JSON and must be constructed). Stamps `ts` from capture order;
    maps `requestfailed → status:null` (never `0`); infers network level from `status>=400`/failure; filters
    success/info network noise. `parseStructuredCapture()` tolerates the `--raw run-code` double-encoding.
    `decideCaptureCapability()` records the CLI version and disables C3 — never silently — when a channel or
    the version is absent (§6.4 / §8). Validated against the committed real-`playwright-cli` trace fixture.
  - **Amendment A (cross-channel collapse)** — drops console "Failed to load resource …" resource-error
    echoes and trusts the network channel, so a failure reported on both channels collapses to one
    `signalKey` (the corrected adapter's 3 keys, not the naive 1). User-authored console echoes key off the
    page URL and stay distinct, as intended.
  - **Amendment B (security)** — `redactEvidence` now redacts the MSTR `?authToken=`/`auth_token`/`token` URL
    query param (previously only the header form was matched; `pwd=` already worked).
  - **Deferred-nit fixes** — `redactEvidenceObject()` deep-maps redaction over nested evidence strings
    (nit #3); deduped-signal `channels` `Set` is serialized to an `Array` before persistence (nit #5);
    `readDefects` skips a single corrupt JSONL line with context instead of aborting the whole read (nit #4).
  - **Per-lane sessions + round-robin scheduler** — per-lane session names `qa-<run>-w<k>` (cap 5, default 4);
    a round-robin lane scheduler that reuses `sliding-semaphore` to cap fan-out; the scheduler drops only the
    chapter-asc *ordering* while keeping the prerequisite-capability gate (flag-gated); per-lane manifests
    write to `attempts/<gen>/` and pin `QA_BROWSER_SCREENSHOT_DIR` for fenced redispatch.
  - **Stage-5.5 lane preflight** — pure command builders + fallback decision (N-editor failure → fewer
    lanes / serial; concurrent-Save-As failure → Phase-2 persistence probe disabled; both reported).
  - **C3/C2 executor-prompt wiring** — pure renderers for the C3 watermark→act→read error-channel loop and
    the simple C2 probes (undo/redo restore, residual sweep, config-dialog survival), injected into
    `buildScenarioPrompt` only when the C3 flag is on (prompt byte-identical when off).
  - **`screenshotAuditor`** — the repo-root cross-lane stray-screenshot sweep is skipped under the parallel
    flag (it self-documents misattribution under concurrency); default serial behavior unchanged.
  - **`SKILL.md`** — the Stage-6 dispatch contract is updated to describe the flag-gated parallel-lane model
    gated on the Stage-5.5 preflight, replacing the unconditional "sequential STRICT CONTRACT" disclaimer.
  - Live-golden (T2) catch-rate / 5-lane==1-lane equivalence and the C1 invariant oracle remain deferred
    (Plan D eval harness + Phase 2) — see `docs/2026-06-10-qa-browser-sessions-scheduler/`.

## [0.15.15.0] - 2026-06-10

### Added
- **`qa-browser-test`: Phase-1 parallel-safety contracts (Plan B)** — the C-Iso + C-Fence
  primitives that make the run-directory bookkeeping safe for concurrent multi-lane scenario
  execution, while remaining behaviorally identical to today's serial executor (generation
  defaults to 1; a run with no `attempts/` dir commits unchanged):
  - `commitLock.mjs` — a zero-dependency O_EXCL lockfile mutex (pure `staleLockDecision` + shell
    `withCommitLock`). Single-writer enforced by an OS lock, not orchestrator discipline. Releases
    on the throw path; reclaims a crashed holder by same-host dead-pid (immediate) or mtime age.
    `maxAge`/`timeout` default to 35 min so a healthy committer running the in-lock `runFindingsSync`
    (30-min ceiling) is never reclaimed mid-commit.
  - `laneRecovery.mjs` — `classifyVerifyGone` (pure) + `closeAndVerifyGone` (injectable exec):
    fenced lane recovery that runs `playwright-cli close` then `list` as the oracle, **never**
    `kill-all`, and reports (does not swallow) a session that won't close.
  - `findingId.mjs` — `mintFindingId({unitId,generation,seq})` → unique `<unit_id>:<gen>:<seq>`
    identity (distinct from QPO's `AF-*`); `lib/strategy-test/findingBackfill.mjs` stamps a
    namespaced `finding_id` on pre-existing records lacking one.
  - `unitContainer.mjs` — `attempts/<gen>/` staging-path helpers + `assertGeneration` + a pure
    `selectPromotableAttempt` fenced-promote selector (only the current generation is promotable;
    a stale-generation zombie attempt is never promoted to canonical).

### Changed
- **`qa-browser-test` `commitUnit` (`atomicUnitCommit.mjs`)** — the whole commit now runs under the
  shared `.commit.lock` (append end-event, reconcile, aggregate usage, screenshots, findings merge,
  fenced promote); internal `appendEvent`/`reconcileFromDisk` calls pass `{ locked: true }` to avoid
  the non-reentrant deadlock. Promotes the current generation's `attempts/<gen>/result.json` to
  canonical; `findings_captured` now counts the **per-scenario** findings file (committer-stamped
  `finding_id`, written atomically), never a shared before/after delta.
- **`qa-browser-test` `eventsLogger.appendEvent` / `reconciler.reconcileFromDisk`** — take the shared
  commit lock (the racy read-modify-write is now single-writer); `{ locked }` threads through.
- **`strategy-test` findings identity re-keyed `captured_at` → `finding_id` in lockstep**
  (`findingSchema` stops stripping unknown fields and carries `finding_id`/`severity`;
  `consolidator` `promotedFindings`/`skippedFindings` return contract; `findingsSync`
  `markSynced`/`markPromoted`/`buildSyncReport`/`syncFindings` matchers). `captured_at` **remains the
  chronological sort key** in `consolidator.groupAndSort` — re-keying identity does not change
  ordering. Two findings sharing a `captured_at` now get distinct ids and are both retained.

## [0.15.14.0] - 2026-06-10

### Added
- **`qa-browser-test`: Phase-1 defect-detection core (Plan A)** — five pure, unit-tested ESM
  modules under `skills/qa-browser-test/scripts/lib/` that form the C3 error channel's detection
  foundation, with no browser or parallelism dependency:
  - `errorSignal.mjs` — the normalized `ErrorSignal` shape + `signalKey()` cross-channel identity
    (a console "Failed to load …/api/x 500" and a network 500 to `/api/x` collapse to one key;
    query-order and trailing-slash normalized; console-only errors keyed by normalized message).
  - `productDefect.mjs` — first-class product-defect schema + `validateProductDefect()` (required
    fields, severity enum, non-empty fingerprint, `triage_state` defaulting to `new`).
  - `defectFingerprint.mjs` — deterministic `computeFingerprint()` (excludes `ts`/free-text wording
    so re-observation doesn't fork identity) + `redactEvidence()` (strips password params, internal
    lab hostnames, and bearer/basic/session tokens before persistence).
  - `errorChannel.mjs` — `dedupeSignals()` (cross-channel collapse, earliest-`ts` representative,
    occurrences + channel tally), `applyAllowlist()` (conservative per-entry-scoped suppression with
    an auditable log; unknown → kept; a malformed rule regex never crashes the batch), and
    `classifyIntermittency()` (transients retained as intermittent candidates with a confidence
    ratio, not dropped).
  - `productDefectStore.mjs` — the single I/O edge: validate-before-write `appendDefect()` +
    `readDefects()` JSONL store.
  - 30 unit tests across 5 files. A pre-landing review hardened three latent issues over the source
    plan: Basic-auth credential redaction, an allowlist invalid-regex crash guard, and an immutable
    intermittency tally. Deferred design nits (status-0 dedup, relative-URL fallback, structured-
    evidence redaction) are tracked in TODOS.md for the Plan C live adapter.

## [0.15.13.2] - 2026-06-09

### Changed
- **`strategy-test`: split `domain-skills/library/selector-catalog.md` (286 → 164 lines)**
  into an entry-point file plus a `selector-catalog/` sub-folder, mirroring the existing
  `dashboard-authoring/` pattern so every file stays within the ~200-line guideline. The parent
  keeps the 5-subtype map, source-bind, Style picker, the canonical 3-step target-bind, FilterBox
  deletion, and the 26.07 product gaps; three deep-dive topics were promoted: `vis-as-filter.md`
  (a regular viz as a filter source + the `ut521` LAYERS signal), `advanced-subtypes.md`
  (Attribute/Metric · Panel · Parameter bind-with-data), and `relocation.md` (Duplicate / Copy
  To / Move + format/target preservation). Added a `selector-catalog/README.md` index and rewired
  every inbound link (`dashboard-authoring/panel-stack.md`, the `information-window.md`
  target-binding anchor, `library/README.md`, `SKILL.md`). Content relocated 1:1 — no findings
  reworded or dropped; all file + anchor links verified.

## [0.15.13.1] - 2026-06-01

### Changed
- **`strategy-test`: Webstation app slug renamed `admin-modeling` → `workstation`** (verified
  on current 26.x build, tec-l-1183620). The old `/MicroStrategyLibrary/apps/admin-modeling`
  path now returns HTTP 404 once authenticated. Replaced the slug across all 15 webstation /
  interaction / workflow / library docs plus `env.json` and `.env.example`; added a rename
  note + the new-metric editor URL pattern to `domain-skills/webstation/README.md` (incl. the
  "authenticated 404 vs. unauthenticated 303-to-login" diagnosis gotcha).

### Added
- **`strategy-test`: `domain-skills/webstation/metric-editor.md`** — drives the Workstation
  metric editor: `metricEditorNew` iframe, the Formula → Validate → OK gate that unlocks the
  Breakdown/Formatting/**Options** tabs, the "Allow smart metric" toggle (not formula-validated
  — BCSM-6924), insert-fact-to-disambiguate-name, and the Save As folder picker. Wired into the
  webstation README and the SKILL.md topic map. Source: BCSM-6924 validity check.

## [0.15.13.0] - 2026-06-01

### Added
- **`qa-browser-test` now consumes the `sub-object-v1` matrix `objects_to_create.json`**
  (BCED-4819). New pure adapter `skills/qa-browser-test/scripts/lib/subObjectV1.mjs`
  (detect, `parseMatrix` with structural validation, per-page build units topo-sorted
  by `parent`, scenario derivation, chapter-ascending gate, id-keyed status update,
  status rollup, recipe-status reconciliation lint). Schema-aware routing added behind
  `isSubObjectV1()` in seed ingestion, Stage 5 object creation (one build subagent per
  page into a single dashboard `DB1`, honoring containment order), and Stage 6 execution
  (chapter-gated single `test_progress.md`). 28 new tests.
- The 3 pipeline agents learned matrix mode: `qa-dep-classifier` (emit/audit sub-object-v1
  + reconcile stale `creation_recipe_unverified` status), `qa-object-creator` ("build a
  page into DB1"), `qa-scenario-executor` (chapter-gate), `qa-test-planner` (chapter→page
  →operation awareness).

### Changed
- Stage 1 seed ingestion accepts a `sub-object-v1` seed via `--objects-to-create` and
  passes it through losslessly (no flatten); legacy `strategy_objects[]` path unchanged.

### Docs
- `SKILL.md` Stage 5 per-page note; `templates/objects_to_create.md` + `templates/test_progress.md`
  document the matrix shape; `TODOS.md` BCED-4819 section reconciled (matrix canonical,
  single-file chapter-gate supersedes atomic/composite; recipes mostly verified, 3 partials noted).

## [0.15.12.0] - 2026-05-27

### Added
- **`eks-env` — `change-pv-owner` OOMKilled coverage** for stuck library /
  mobile bootstrap. Same downstream symptom as the cp-a hang case
  (`library-*` pod at `Init:5/6` on `init-job-check`) but a completely
  different root cause: the bootstrap runs
  `find /tmp/library ... | xargs -0 -n1 -P0 chown` and `-P0` spawns
  unlimited concurrent chown processes, blowing the container's
  256 MiB cgroup limit on a populated PVC. New section in
  `references/debug.md` documents the 5-step manual recovery (debug
  pod with 2 GiB mem, stash `/tmp/library`, delete failed Job, restore,
  write `init_job_finished` marker extracted verbatim from the
  deployment pod's `init-job-check` args). `eks-doctor` and
  `eks-init-status` now inspect init pods owned by not-Complete Jobs
  and emit a distinct red signal when they see `Init:OOMKilled` on
  `change-pv-owner`, pointing at the new debug.md section instead of
  the cp-a-hang playbook (which cannot recover this case because there
  is no cp process to sample). Discovered on 3mfe8 (2026-05-27).
- **`eks-env` — `resume-monitoring.sh` / `eks-resume`** wrapper for
  CR-side recovery from the operator's in-memory unrecoverable cache.
  Wraps the safe two-step sequence (status-patch to `ERROR` with
  `--field-manager=fabric8-kubernetes-client` so no stale
  `kubectl-patch` manager is left behind, then apply
  `cloud.microstrategy.com/env-resume-monitoring=""`) and verifies for
  up to 90s that the `NoUpdate ... can not be recovered` events stop
  firing. Preferred over the cluster-admin `mstr-operator` pod restart
  fallback (which affects all envs). After it clears, the env usually
  surfaces a different underlying failure (e.g. `OPERATOR_ERROR` from
  a helm flake) — re-run `eks-doctor` to see the new top signal.
  `eks-doctor` now points at this wrapper when it detects the cache
  pattern.

## [0.15.11.0] - 2026-05-27

### Added
- **`eks-env` — `eks-init-status` script** for diagnosing stuck library /
  mobile bootstrap Jobs after upgrades. Common failure mode: the
  `persistent-files-processor` runs `cp -a images/.` onto the NFS PVC
  while NFS is still saturated from a preceding
  `iserver-post-upgrade-work` recursive fsGroup chown. The `cp` crawls
  at <100 KB/s with `wchan` showing `rpc_wait_bit_killable` /
  `nfs_wait_bit_killable`, and dependent library / mobile deployment
  pods stay at `Init:5/6` waiting on `init-job-check`. The new script
  samples `/proc/<cp>/io` twice over 5s to compute real throughput,
  reads kernel wait channel, compares src vs dst byte totals to detect
  the "data fully copied, stuck on attribute SETATTRs" case, and emits
  a verdict (`PROGRESSING` / `SLOW` / `HUNG_ON_METADATA` / `HUNG`).
  When `HUNG`, it prompts before deleting the Job pod (supports
  `--yes` / `--no-prompt` for non-interactive runs). Includes the
  "deleting wastes work" gotcha — `migrate-web-applications` wipes the
  target dir on every Job retry so cp always restarts from byte 0.

### Changed
- **`eks-env` — `eks-doctor` extended** with an "Init Jobs" section that
  flags non-Complete library / mobile init Jobs and routes the user to
  `eks-init-status` for the deep diagnostic.
- **`eks-env` — `references/debug.md`** adds "library / mobile stuck on
  `init-job-check`" section documenting symptoms, root cause, the
  manual `/proc` probe, remediation table per verdict, and the
  delete-and-retry gotcha.
- **`eks-env` — `SKILL.md`** adds the `eks-init-status` function to the
  shell-setup block, daily-usage examples, a Reference table row, and
  a Notes bullet describing the failure mode and the "don't kill a
  SLOW cp" gotcha.

## [0.15.10.0] - 2026-05-26

### Added
- **`qa-plan-orchestrator` design vocabulary enforcement** — closes the
  model-state attrition gap where backticked identifiers from
  `design_contracts_<feature-id>.md` (e.g. `layoutMode`, `box.m`,
  `VirtualGroup`, `onPanelCreated`, `defn.gi`) were stripped at leaf depth
  by the camelCase / acronym / implementation-token bans. New module
  `scripts/lib/designVocabulary.mjs` extracts every backticked identifier
  from the design contracts file into a per-feature vocabulary; the
  validator now exempts those tokens at leaf depth (cascading through
  `validateExecutableSteps` and a new `validateInternalStateInvariants`
  check that warns on any vocab token missing from the draft). Phase 4a
  prompt adds a `DESIGN-VOCABULARY EXEMPTION` section telling the drafter
  the tokens are PERMITTED and MANDATORY at leaf depth. Phase 5a rubric
  mechanically enforces `INTERNAL_MODEL_PARITY = pass` only when every
  vocab token grep-matches in the draft. Generic: features without
  `design_contracts_<feature-id>.md` get an empty vocab and the existing
  bans remain in force — no regression for older runs.
- **Two new Phase 5a completeness lenses**:
  - `NEGATIVE_OF_POSITIVE` — for every positive rule "X applies in context
    Y", require an explicit negative scenario "X does NOT apply outside Y".
    Catches the regression where the only place a rule is observable is
    its positive context, so an always-on / never-on bug silently passes.
  - `CROSS_REF_FAMILY_ENUMERATION` — when the feature touches an entity
    that holds multiple cross-reference families (selector→viz targets,
    Global Legend associations, Vis-as-Filter bindings, formula
    dependencies), require enumeration of every family on the surface,
    not just the one most prominently named in the design.
  Both are registered in `COVERAGE_COMPLETENESS_LENSES`; the lens audit
  table now has 9 rows (was 7).
- **Mandatory `## Internal State Invariants` section in the coverage
  ledger** (Phase 3): one row per `design_contracts` category-C row,
  citing the state variable verbatim and the originating CT row. Acts as
  an unambiguous coverage manifest for the drafter and a mechanical
  checklist for the Phase 5a reviewer's INTERNAL_MODEL_PARITY lens.

### Changed
- **`validateExecutableSteps` accepts `{ designVocab }`** — the camelCase
  ban exempts tokens that match the per-feature vocabulary (whole word,
  edge-stripped, dotted-prefix, or sub-token inside a compound word).
  Implementation-token substring bans (e.g. "service") are sheltered when
  every matching whitespace-bounded word is a vocab match. Added a
  kebab-segment exception so product-facing tag names (Pendo tags,
  analytics event names, CSS classes) that contain an embedded camelCase
  run no longer trip the ban — internal JS/TS identifiers never contain
  hyphens.
- **Phase 4a / 4b / 5a / 5b / 6 post-validators** now load the design
  vocabulary once per phase and thread it through `validateExecutableSteps`
  plus the new `validateInternalStateInvariants` check. Missing-token
  warnings surface in the per-phase advisory log and the lens audit
  cannot mark `INTERNAL_MODEL_PARITY = pass` while warnings exist.
- **Phase 4a prompt** drops the contradiction between "treat every CT row
  as a testable assertion" and "do not use camelCase identifiers at leaf
  depth". `collectFeatureScopedTokens` subtracts the design vocabulary
  from the auto-generated "do not use verbatim" list so the prompt no
  longer tells the drafter to translate a backticked CT-row identifier
  into prose.
- **`references/phase3-contract.md`, `references/phase4a-contract.md`,
  `references/review-rubric-phase5a.md`, `references/coverage-completeness-lenses.md`**
  updated to describe the design-vocabulary mechanism, the new mandatory
  ledger section, the two new lenses, and the mechanical INTERNAL_MODEL_PARITY
  enforcement.

### Why
A plan-vs-plan audit of the BCED-4819 QA plan against a reference
copy-group plan surfaced 23 gaps (12 missing + 11 partially covered)
dominated by lost model-state assertions: the design doc named explicit
internal contracts (`layoutMode === 1`, `box.m === 'm'`, float-tree init
ordering, `VirtualGroup` registration) that the Phase 4a drafter
translated into UI-behavioral language ("the new panel is in free-form
layout mode") under instruction from the camelCase ban — and the Phase 5a
reviewer accepted the behavioral evidence as model-state coverage,
hallucinating a `INTERNAL_MODEL_PARITY = pass`. After applying the fixes,
the same plan-vs-plan audit drops to **0 missing + 0 partial** (62
covered, 4 intentionally skipped). The mechanism is keyed off
`design_contracts_<feature-id>.md` so it generalizes to every feature
without per-feature hardcoding; a sample of 5 other features showed 0%
survival of design-named identifiers in the final plan today, so the
same fix lifts coverage across the suite going forward.

## [0.15.9.0] - 2026-05-26

### Added
- **`qa-plan-orchestrator` Coverage Completeness Lens Audit** (Phase 5a):
  Phase 5a now emits a new required `## Coverage Completeness Lens Audit`
  section in `review_notes_<feature-id>.md` covering seven feature-agnostic
  completeness lenses — `SET_MEMBERSHIP`, `NEGATIVE_VISIBILITY`,
  `INTERNAL_MODEL_PARITY`, `COMPOSITION_MATRIX`, `PATH_PARITY`,
  `UNIT_VS_CONTAINER`, `CROSS_BOUNDARY_REF_CLEARING`. Each lens row carries
  `lens_id | lens_name | applicable | evidence | gap_summary | status`. New
  validator `validateCoverageCompletenessLensAudit` enforces presence,
  schema, and a strict pairing rule: every `status=fail` row MUST be paired
  with a `BF-LENS-<lens_id>` row in `## Blocking Findings` so the existing
  acceptance-gate logic blocks `accept` until the matching rewrite request
  lands. Catches recurring planner blind spots: partial set-membership
  variants, negative menu-visibility matrices, internal-model assertions
  paired with visual outcomes, composition-matrix completeness, path
  parity (undo/redo/save-reload/regression), unit-vs-container
  negative-collision, and cross-boundary reference clearing.
- **`design_contracts_<feature-id>.md` artifact** (Phase 1): The Confluence
  source-family sub-agent now writes a second artifact that extracts
  testable contracts verbatim from the design doc across five categories —
  (A) normative clauses (MUST / MUST NOT / should / should not),
  (B) Key Risk Area tags, (C) internal-state contracts (registries, mode
  flags, structural invariants, lifecycle ordering), (D) negative
  requirements (where the new affordance MUST NOT appear), and
  (E) permutation matrices (numbered enumerations of member types, modes,
  surfaces, association types). Each row is shaped as
  `contract_id | category | source_section | verbatim_text | testable_assertion`.
  Phase 4a now reads contracts to ground the draft in testable assertions;
  Phase 5a now reads contracts to cite as evidence in the lens audit
  (Category A → `PATH_PARITY` / `NEGATIVE_VISIBILITY`; B → flagged lenses;
  C → `INTERNAL_MODEL_PARITY`; D → `NEGATIVE_VISIBILITY`;
  E → `SET_MEMBERSHIP` / `COMPOSITION_MATRIX` / `CROSS_BOUNDARY_REF_CLEARING`).
- **`references/coverage-completeness-lenses.md`**: New reference document
  defining each lens with applicability heuristic, feature-agnostic worked
  example, and anti-pattern table the lens catches. Cited from
  `references/review-rubric-phase5a.md` and from the Phase 5a description
  prompt.
- **XF article `xf_association_type_parity_across_remapping_on_copy_or_move.md`**:
  New cross-functional pattern in `knowledge/cross_functional/` covering
  the one genuinely cross-functional shape from the plan-vs-plan analysis
  — when a feature copies / moves / duplicates an entity that holds multiple
  association types, parity coverage is required across every association
  type (all-targets-co-copied, no-targets-co-copied, partial-overlap).
  Catalog count: 35 XF articles (was 34).

### Changed
- `references/review-rubric-phase5a.md`: New required section
  `## Coverage Completeness Lens Audit` added to the Phase 5a
  `review_notes_<feature-id>.md` section list, with full format
  specification and pairing rules.
- `scripts/lib/phaseDescriptions/phase4a.mjs`: Phase 4a now reads
  `design_contracts_<feature-id>.md` (when present) and is instructed to
  cover every `CT<N>` row with at least one scenario observing the
  `testable_assertion`.
- `scripts/lib/phaseDescriptions/phase5a.mjs`: Phase 5a now reads
  `design_contracts_<feature-id>.md` for lens-audit evidence and includes
  the BLOCKING instruction to emit the lens audit section with paired
  `BF-LENS-<lens_id>` Blocking Findings + Rewrite Requests for every
  `status=fail` row.
- `scripts/lib/promptBuilders.mjs` (confluence sub-agent): Required-artifact
  block now lists both `confluence_design_<feature-id>.md` (prose summary)
  and `design_contracts_<feature-id>.md` (testable-contracts catalogue)
  with full extraction rules and a feature-agnostic worked example.
- `scripts/lib/qaPlanValidators.mjs`: New `validateCoverageCompletenessLensAudit`
  + exported `COVERAGE_COMPLETENESS_LENSES` constant.
- `scripts/lib/runPhase.mjs`: Phase 5a validation pipeline now includes
  `phase5a coverage completeness lens audit` as a blocking check.
- `scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap`:
  Snapshot updated for phase4a and phase5a prompt changes (intentional).

### Tests
- New: `scripts/test/qaPlanValidators.completenessLensAudit.test.mjs` (14
  cases — missing-section / missing-row / invalid-id / invalid-status /
  applicable-no/yes / fail-without-gap-summary / fail-without-BF-LENS
  pairing).
- New: `scripts/test/promptBuilders.confluenceDesignContracts.test.mjs`
  (6 cases — verifies the confluence prompt names the 5 extraction
  categories, mentions MUST / MUST NOT, includes the schema columns, and
  is suppressed when confluence source family is not requested).
- All 1074 tests pass. `noFeatureCoupling` guard passes (lenses are
  feature-agnostic).

## [0.15.8.1] - 2026-05-26

### Fixed
- **`defects-analysis` symlink main guard** (`scripts/lib/*.mjs`): 13 lib scripts
  (`auto_fix_report_format`, `build_feature_summary`, `build_report_spawn_manifest`,
  `classify_input`, `collect_feature_summaries`, `compute_feature_run_plan`,
  `extract_feature_metadata`, `feature_summary_recovery_plan`,
  `generate_feature_report`, `generate_release_report`, `generate_report`,
  `materialize_release_packets`, `report_bundle_validator`) had a broken CLI entry
  guard — `fileURLToPath(import.meta.url) === process.argv[1]` silently fails when the
  skill is invoked via the `.claude/skills/` symlink directory because Node.js resolves
  `import.meta.url` through the symlink target while `process.argv[1]` retains the
  original path. Scripts exited 0 with no output instead of running their `main()`.
  Fixed by computing `_realArgv1 = realpathSync(process.argv[1])` and comparing
  against that, matching the pattern already in `validate_report_review.mjs`.

## [0.15.8.0] - 2026-05-26

### Added
- **`qa-plan-gap-miner` plan-vs-plan mode**: New `--compare-plans <plan_a> <plan_b>`
  CLI mode that compares two QA plan markdown files (plan A under test vs plan B
  reference) and emits a per-feature markdown report listing scenarios missing or
  partially-covered in plan A. Output lands at
  `output/qa-plan-gap-miner/compare/<labelA>__vs__<labelB>/plan_vs_plan_report.md`.
  Labels are derived from the plan paths — `output/qa-plan-orchestrator/<KEY>/...`
  resolves to `<KEY>`, otherwise basename-without-extension.
- **`qa-plan-comparator` subagent** (`.claude/agents/`, `.github/agents/`): New
  subagent definition for plan-vs-plan comparison. Compares on mechanism (not
  surface wording); classifies every plan-B scenario into exactly one of
  `missing_scenarios`, `already_covered`, or `skipped_in_reference`; emits
  `plan_comparison.json` matching the documented schema.
- **`resolvePlanPair.mjs`**, **`validateComparePlans.mjs`**,
  **`buildPlanComparatorPrompt.mjs`**, **`buildPlanComparatorManifest.mjs`**,
  **`dispatchPlanComparator.mjs`**, **`buildPlanComparisonReport.mjs`**,
  **`applyPlanComparisonToFs.mjs`**: Seven new pure / I/O-edge modules implementing
  the plan-vs-plan pipeline. 23 new vitest cases (131 total — 0 regressions).

### Changed
- **`qa-plan-gap-miner` SKILL.md**: Documented both modes (plan-vs-defects and
  plan-vs-plan) with separate output tables and phase summaries; version bumped
  to 0.2.0.
- **`runPhase.mjs`** (`qa-plan-gap-miner`): Added `--compare-plans` argv parsing
  (mutually exclusive with positional ISSUE_KEY and `--backfill`) and
  `runComparePlans()` runner mirroring the single-feature pipeline shape.
- **`run.sh`** (`qa-plan-gap-miner`): Usage text updated for the new mode.

## [0.15.7.0] - 2026-05-24

### Added
- **`qa-plan-orchestrator` Phase 4.5 default-on**: Cross-functional audit now runs by
  default (was disabled-by-default since Stage A). Operators opt out per-run with
  `--no-xf-audit` or globally with `FQPO_XF_AUDIT_ENABLED=false`. Documented in
  `skills/qa-plan-orchestrator/SKILL.md` → Phase 4.5 XF Audit Defaults.
- **`xfArticleFrontmatter.mjs`** (`strategy-knowledge`): Shared pure helper for XF
  article frontmatter parsing + canonical/alias normalization. Single source of truth
  consumed by catalog build, reservoir projection, and corpus health.
- **`xfReservoirProjection.mjs`** (`strategy-knowledge`): Pure helper that projects
  retrieved cross_functional articles into auditor-ready reservoir entries with
  required fields (`pattern_id`, `target_category`, `scenario_template`, normalized
  `applies_to_keywords`, tier defaults, cross-cut AC validation).
- **`xfCatalogPreflight.mjs`** (`qa-plan-orchestrator`): I/O edge wrapper that
  runs `strategy-knowledge reindex` before Phase 4.5 retrieval (ADR-0008). Reindex
  failure is fail-visible and not downgraded by `FQPO_XF_RESERVOIR_OPTIONAL`.
- **`xf_feature_keyword_bag.json` debug artifact**: Written per Phase 4.5 run with
  per-source `char_count` + `token_count_before_dedupe` so operators can audit why
  a pattern did/did not match.
- **XF corpus health test** (`strategy-knowledge`): Validates every active XF
  article has `type: cross_functional`, `pattern_id`, usable retrieval keyword
  source, and known `target_category` (canonical or alias).

### Changed
- **`featureKeywordBag.mjs`** (`qa-plan-orchestrator`): Enriched bag now includes
  `featureSummary`, `featureDescription`, `draftMarkdown`, `coverageLedgerText` in
  addition to Jira labels/components/Phase 1. Per-source character caps applied
  before tokenization; sorted final bag capped at 400 tokens. Back-compat: legacy
  `buildFeatureKeywordBag(ctx)` still returns `Set<string>`.
- **`catalogBuilder.mjs`** (`strategy-knowledge`): For `type: cross_functional`
  entries, derives canonical `applies_to_keywords` from `applies_to_feature_keywords`
  when canonical is absent; persists normalized field in `knowledge/_catalog.json`.
  Canonical wins when both fields are present.
- **`runPhase4_5.mjs`** (`qa-plan-orchestrator`): Wires reindex preflight, enriched
  feature keyword bag, reservoir projection, and keyword-bag artifact emission.
  Projection-invalid selected articles emit `reservoir_status: failed` with named
  slug + reason (not downgraded by `FQPO_XF_RESERVOIR_OPTIONAL`).

### Fixed
- **`isXfAuditEnabled` default semantics** (`qa-plan-orchestrator`): Unset env
  now returns true (was returning false, masking Stage A → Stage D rollout).
- **XF articles using split-keyword frontmatter** (`applies_to_feature_keywords`
  with no canonical `applies_to_keywords`) are now retrievable via the
  catalog-normalization layer — previously silently invisible to token-bag retrieval.

## [0.15.6.0] - 2026-05-15

### Added
- **`qa-browser-test` seed mode** (`--objects-to-create <path>`): Accept a hand-authored
  `objects_to_create.json` from `qa-plan-orchestrator` output (rich schema with `dashboards[]`,
  `personal_views[]`, `documents[]`, `users[]`) and normalize it to the canonical flat schema.
  Stage 2's `qa-dep-classifier` switches to audit-and-enrich mode when a seed is present —
  keeping every seed entry and appending any plan-required objects as `audit_inferred`.
  Writes `objects_to_create.seed.json`, `objects_to_create.seed.normalized.json`, and
  `objects_audit_report.md` sidecar. Stage 4.5 manifest gains `audit_summary` block.
  Audit-inferred rows in `test_progress.md` are prefixed with 🆕. `--resume` with a
  different seed file is rejected as `seed already locked`.
- **`seedNormalizer.mjs`**: Pure normalizer (`normalizeSeed(raw, issueKey)`) for
  rich→flat schema conversion; deduplication, cross-category collision checks, full
  `typed_index` and `seed_metadata` pass-through.
- **`auditReportBuilder.mjs`**: Pure markdown builder (`buildAuditReport(seed, final, issueKey)`)
  generating kept/enriched/audit_inferred tallies with scenario → objects cross-reference.
- **`extractPlanHeader` helper** (`qa-summary`): Pure function that extracts the prose block between the plan H1 and the first `---` separator or `## ` section heading. Used as a new metadata source for the Feature Overview table when the structured `### 1. Feature Overview` section is absent.
- **`extractFeatureName` helper** (`qa-summary`): Parses `**Feature:** <name>` from the plan header block to populate the Feature row with `[KEY](url) — Feature Name` display format.

### Changed
- **Feature Overview table** (`qa-summary`): Now reads plan header metadata (`Confluence Link`, `Conflunce Link`, `design_link`, `design` aliases all map to SE Design) when the structured Feature Overview section is absent. `source` field now reports `planner_header` instead of `planner_metadata` for this case. Pending messages use a hyphen (`-`) instead of an em-dash (`—`).
- **Feature Overview row format** (`qa-summary`): The Feature row now renders as `[KEY](url) — Feature Name` when a feature name is available, instead of just `[KEY](url)`.
- **Phase 1 Jira null fallback** (`qa-summary`): When `fetchJiraFeatureMeta` returns `summary: null`, phase 1 now falls back to the QA plan H1 title (`# Feature QA Plan — KEY: Feature Name`), then to `featureOverview.featureName`, and caches the resolved value into `jira_feature_meta.json`.
- **Phase 2 post-filter** (`qa-summary`): The `--post` step now deterministically strips the feature key from `defect_summary.json` before the existence gate, recomputing `totalDefects`, `openDefects`, and `resolvedDefects`. If all defects are removed, promotes to `no_defects.json` and deletes `defect_summary.json`.
- **Defect summary subagent prompt** (`qa-summary`): Explicitly instructs the LLM to exclude the feature key ticket from the `defects[]` array.
- **`buildDefectSummary`** (`qa-summary`): `extractDefectsFromJira` and `extractPrsFromDefectSources` now filter out the feature key issue before mapping, preventing the feature ticket from appearing in its own defect count.
- **Phase 5 Confluence page title** (`qa-summary`): Format changed from `KEY Summary` to `KEY: Summary` (colon separator).

## [0.15.5.0] - 2026-05-14

### Added
- **`bin/qa-cleanup-strays`** (`qa-browser-test`): New bash script to manually sweep allow-listed screenshot strays from the repo root. Supports `--dir <path>` and `--dry-run` flags. Removes `001-*.png`, `s<n>-*.png`, `scenario*.png` loose files and `.shots-*`, `.tmp-screenshots*`, `.screenshots` directories.
- **Screenshot Hygiene section** in `qa-browser-test` SKILL.md: Documents the three-layer system — prevention (cd instruction), automatic post-unit sweep (auditor), and manual cleanup script.

### Changed
- **`screenshotAuditor`** (`qa-browser-test`): After sweeping run-dir strays, now also sweeps allow-listed files and directories from the repo root. Matched files are moved into the current unit's screenshot folder; matched directories are flattened and removed.
- **`screenshotBlock()` instruction** (`qa-browser-test`): Subagents are now instructed to `cd "$QA_BROWSER_SCREENSHOT_DIR"` as the first bash step before taking screenshots, so relative filenames resolve inside the screenshot dir rather than the worktree root.
- **`.gitignore`**: Root-anchored patterns added for all allow-listed stray shapes (`/.shots-*/`, `/.tmp-screenshots*/`, `/.screenshots/`, `/[0-9][0-9][0-9]-*.png`, `/s[0-9]*-*.png`, `/scenario*.png`).

## [0.15.4.0] - 2026-05-15

### Added
- **`bi-web/dashboard-viz.md`** (`strategy-test`): Dedicated file for BI Web viz gallery operations — widget types, insertion flow, data-binding mechanics, and the double-click-then-re-find pattern between binds.
- **`bi-web/derived-attribute-editor.md`** (`strategy-test`): Dedicated file for the 26.06 inline Attribute Editor — type-into-formula mechanic, `@` form-picker, Save flow, and AddDerivedElement framework event capture.
- **`bi-web/personal-views.md`** (`strategy-test`): Cross-link to `derived-attribute-editor.md` added; deprecation callout added to the discredited "dblclick Objects panel" recipe (superseded by type-into-formula on 26.06).
- **`bi-web/report-authoring.md`** (`strategy-test`): Cross-links to `report-save.md`, `report-fixture-limits.md`, and `tutorial-i18n-fixtures.md` added in Purpose line.
- **`bi-web/report-fixture-limits.md`** (`strategy-test`): Dedicated file for report fixture row-count limits and workarounds.
- **`bi-web/report-save.md`** (`strategy-test`): Dedicated file for BI Web report Save / Save As mechanics.
- **`bi-web/tutorial-i18n-fixtures.md`** (`strategy-test`): Dedicated file for i18n tutorial fixture quirks and locale-aware patterns.

### Changed
- **`bi-web/dashboard-authoring.md`** Purpose line updated to cross-link `dashboard-viz.md` and `derived-attribute-editor.md`.
- **`bi-web/README.md`** and SKILL.md topic map updated with 5 new bi-web entries.

## [0.15.3.0] - 2026-05-13

### Added
- **`_shared/visualization-catalog.md`** (`strategy-test`): Cross-surface viz-type taxonomy — all gallery types, per-type data slots (Grid/Bar/KPI/Time Series/Map), and the "double-click + re-find between binds" rule. Agents can now look up what data to supply before touching the viz picker.
- **`bi-web/dashboard-save.md`** (`strategy-test`): Dedicated file for BI Web Save mechanics — clearing the VIDND mask after selector commits, and driving the 26.06 HTML Save As form (`oeFolderID` select, `saveAsReportName`, dynamic submit-button name, duplicate-option hang fix).
- **`eks-env` v2 AI config flow**: `set-aiconfig-v2.sh` and updated `references/aiconfig.md` support the 26.05+ `spec.aiConfigSecret` operator pattern. Agents can now configure the user-owned secret (`ai-config-<alias>`) with both `aiConfig` and `llm_cloud_config` keys without risking `FieldManagerConflict` on operator-owned secrets.

### Changed
- **`bi-web/dashboard-authoring.md`** slimmed: save section replaced by a cross-link to `dashboard-save.md`; viz inventory replaced by a cross-link to `_shared/visualization-catalog.md`. File is now lifecycle-only (create, add/remove datasets, add viz, bind data).
- **`library/dashboard-authoring.md`** slimmed: viz type inventory and data-slot tables moved to the shared catalog; file retains Library-specific bind mechanics and Save As flow.
- **Topic auto-promotion disabled** (`strategy-test`): `shouldPromoteToFolder` now unconditionally returns `false`. Files remain authoritative at `<topic>.md` regardless of size; folder splits are editorial decisions, not automatic.
- **`relatedLinks.mjs`** supports both `Related:` (plain) and `**Related:**` (bold-markdown) header formats. Format is detected per-file and preserved on update; new files default to bold-markdown.

## [0.15.2.0] - 2026-05-10

### Added
- **Cross-surface rule system** (`strategy-test`): New `domain-skills/_shared/` directory holds rules that apply across BI Web and Library surfaces. Agents now read `_shared/` entries first for any authoring scenario, avoiding duplicated guidance across per-surface files.
- **`bi-web/object-browser.md`**: Dedicated knowledge file for the BI Web ObjectBrowser dialog — covers widget map, search vs browse mode, and 50-item pagination. Carved out from the monolithic `dashboard-authoring.md`.
- **`bi-web/filter-panel.md`**: Dedicated knowledge file for BI Web canvas Insert-toolbar selector widgets — covers the 4-step Insert/Bind/Link-Target/Verify flow for Element/Value Filter, Attribute/Metric Selector, and Panel Selector widgets. Carved out from `dashboard-authoring.md`.
- **`By cross-surface rule` topic map section**: `topicMap.mjs` now classifies `domain-skills/_shared/*` fragments into a new section so the strategy-test SKILL.md topic map stays organized as the `_shared/` library grows.

### Changed
- **`bi-web/dashboard-authoring.md`**: Slimmed to dashboard lifecycle — dataset add/remove, visualization insertion/binding, and Save/Save As flows. Object browser and filter panel sections moved to their own dedicated files.
- **`library/dashboard-authoring.md`**: Widget authoring and drag-drop rules now reference `_shared/drag-drop-failure.md` and other shared entries instead of duplicating guidance.
- **`library/search-box-selector.md`**: Links to `_shared/drag-drop-failure.md` for drag failure handling.
- **Topic maps and READMEs**: Updated across strategy-test docs to reflect the new file layout and cross-surface section.

### Fixed
- **Stale ObjectBrowser section refs** in bi-web docs updated to point at `bi-web/object-browser.md`.

## [0.15.1.0] - 2026-05-09

### Added
- **Phase 3 WDIO live-replay** (`fix-script-failure`): New default debugging path lets agents pause a failing spec mid-run in a live browser, diagnose the exact state, and resume — replacing the previous screenshot-only analysis. Four new scripts: `inject_pause.mjs` (inserts a `[fsf-pause]` marker + 1-hour await into a spec), `remove_pause.mjs` (removes it), `find_chrome_cdp.sh` (discovers the Chrome CDP port opened by the paused WDIO session), `kill_wdio.sh` (cleans up the paused runner and browser after diagnosis).
- **`lint_run_dir.sh` pause guard**: Blocks a `completed` outcome when a `[fsf-pause]` marker is still present in the spec file, preventing `fix-batch` from treating an unfinished replay session as done.
- **Phase 3 reference doc** (`phase3-wdio-replay.md`): Step-by-step replay protocol; previous phase3a/b/c references marked as fallback/deprecated.

## [0.15.0.0] - 2026-05-08

### Added
- **Learnings store** (`fix-script-failure`): New `skills/fix-script-failure/lib/learnings/` module system provides pattern-based experience retrieval for fix decisions. Includes `scorePattern` (signature overlap + spec-glob bonus), `findDuplicatePattern`, YAML-subset frontmatter parser/serializer, glob-to-regex compiler (`** / *`), pattern read/write/list helpers, case writer with deterministic ID, and a lazy-rebuild index.
- **`bin/learnings-save`**: CLI to persist fix outcomes as reusable patterns with four triggers: `pass-iter-gt-0`, `pass-iter-0-trivial`, `fail-manual-review`, `verify-upgrade-hit`. Auto-drafts new patterns from fix context; deduplicates against existing patterns.
- **`bin/learnings-search`**: CLI to search patterns by error signature and spec glob; outputs three modes: `plan`, `verify`, `short-circuit`.
- **`bin/learnings-stats`**: Aggregates hit-rate-vs-success metric across the pattern corpus.
- **`bin/learnings-compact`**: Generates merge-suggestion report for near-duplicate patterns.
- **`bin/learnings-replay`**: Regression eval — replays saved cases against current scoring to detect drift.
- **`bin/learnings-reindex`**: Rebuilds the pattern index on demand.
- **Seed corpus**: 9 patterns from real fix-batch sessions added to `skills/fix-script-failure/learnings/patterns/`.
- **Learnings wired into orchestrate/phase4** (`fix-script-failure`): `orchestrate.sh` now calls `learnings-search` pre-planning to inject relevant patterns into `context/relevant_patterns.json`; `phase4.sh` calls `learnings-save` post-verify to accumulate experience across fix-batch runs.
- **`scripts/lib/validate-plan.mjs`** (`fix-script-failure`): Defensive JSON control-character sanitizer. State-machine cleans raw 0x00–0x1F control chars inside JSON string literals (preserving `\t` and standard escape sequences), validates required contract fields, then atomically rewrites the file with `renameSync`.

### Fixed
- **`phase2.sh` — JSON encoding hardening**: `validate-plan.mjs` is now called before any JSON parsing; redundant `jq empty` removed. Prevents `jq` from rejecting LLM-generated plans containing raw newlines inside string literals.
- **Atomic writes** (`learnings/pattern.mjs`, `learnings/index.mjs`): Both now use temp-file + `renameSync` to prevent partial-write corruption on crash.
- **Index rebuild error surfaced** (`bin/learnings-save`): `writeIndex` errors are now caught and included in the JSON output under `index_rebuild_error` instead of crashing the process.
- **YAML quote escaping round-trip** (`yaml-frontmatter.mjs`): `parseScalar` now unescapes `\"` and `\\` after stripping surrounding quotes, fixing silent data corruption when pattern fields contained embedded double-quotes or backslashes.

## [0.14.3.0] - 2026-05-07

### Added
- **`fix-batch` skill — single-session loop**: New skill at `.claude/skills/fix-batch/` that processes every "pending" failure in a `ci-batch-report` `progress.json` sequentially within a single session. Invokes `fix-script-failure` per TC, runs `lint_run_dir.sh` after each iteration as an artifact guard, and pauses on `CONFIRM_*` / `POSSIBLE_PROD_ISSUE` / `ESCALATION_CHOICE` signals for user confirmation.
- **`lint_run_dir.sh` artifact guard**: New script at `.claude/skills/fix-batch/scripts/lint_run_dir.sh` that validates a completed fix-batch TC run directory has all required artifacts (`init.json`, `fix_plan.json`, iteration history with `commitSha`, `wdio_raw.txt` without a Failed Summary). Exits non-zero on missing or malformed artifacts to block under-completed runs.
- **Config-driven `SPEC_REPO` and `baseBranch`** (`fix-batch`): Both values are now read from `.env` / environment rather than hard-coded. `SPEC_REPO` defaults to the current repository root; `baseBranch` defaults to `m2021`.
- **Auto-PR creation** (`fix-batch`): On batch completion the skill automatically creates a pull request via `gh pr create` using the feature branch and committed fixes.

### Fixed
- **`fix-script-failure` phase1 — context directory handling**: Phase 1 now correctly initializes `context/` under the run directory before writing `init.json`, preventing a race condition where downstream phases could not find the context directory.
- **`fix-script-failure` phase4 — branch name propagation**: Phase 4 now reads `baseBranch` from `init.json` when pushing fix commits, eliminating hard-coded `main` references in multi-repo setups.
- **Pre-existing: `journeySync.findStaleChainTitles`** (`qa-plan-orchestrator`): Fixed a logic error where `findStaleChainTitles(content)` called with a single argument (before === after) always produced no stale entries, making the stale-chain detector a no-op. Function now correctly detects chain segment titles absent in the after-content. `validateJourneySynthesisTablePreservation` updated to pass `(beforeContent, afterContent)`.
- **Test cleanup traps** (`fix-batch`, `fix-script-failure`): All bash test files now register a `trap _cleanup EXIT INT TERM` handler to remove temp directories on completion.

## [0.14.2.0] - 2026-05-07

### Fixed
- **Cluster C — Phase 3 5-column Scenario Mapping** (`qa-plan-orchestrator`): Phase 3 now explicitly pins the 5-column `## Scenario Mapping Table` header in the prompt. Rows with the wrong cell count are detected by `detectScenarioTableColumnMismatch` (exported from `journeySync.mjs`) and surfaced as validator failures with a clear diagnostic message. `extractScenarioTitles` now requires the `<P\d+>` priority tag so subcategory labels are not mistaken for scenario titles in stale-JST detection.
- **Cluster D — Phase 0/2/7 token accounting** (`cost-tracker`): Phases 0, 2, and 7 (orchestration phases with no LLM calls) no longer inflate `totals.tokens_missing_stages`. Each phase now emits a `nonllm` sentinel event via `recordNonLlmUsage()`, which `aggregateEvents` translates to `tokens_source: 'n/a'`. Previously these phases showed as "missing" despite having no LLM usage to report.
- **Cluster E — Worktree `.env` fallback** (`jira-cli`): The `jira_env_file` resolver now validates the resolved repo root is inside a git work tree before loading its `.env`, preventing credential leaks in nested-git or submodule layouts.
- **Cluster E — Pre-flight simplification** (`qa-plan-orchestrator`): Pre-flight UX evidence check now uses `playwright-cli` CDP attach only; the Figma sub-agent fallback step has been removed from SKILL.md and `ux-evidence-preflight.md`. On `playwright-cli` failure, `BROWSER_CAPTURE_UNAVAILABLE` is logged and Phase 1 continues without browser screenshots.
- **Cluster F — Journey synthesis stale chain escalation** (`qa-plan-orchestrator`): Stale JST chain titles (chain segments referencing a scenario title that no longer exists) are now validator **failures**, not warnings. Phase 4b/5a/6 prompts include explicit `JOURNEY SYNTHESIS TABLE SYNC` instructions requiring same-edit updates.

### Added
- **Cluster G — Phase 4a per-subcategory timing breakdown** (`qa-plan-orchestrator`): After Phase 4a completes, `writePhase4aBreakdown` post-processes the output draft to compute `{ subcategory, scenario_count, line_count, byte_count, estimated_duration_ms }` per subcategory and writes `phase4a_subcategory_breakdown.json`. The cost report now surfaces this breakdown under `stages[phase4a].subcategory_breakdown`, enabling identification of dominant subcategories before investing in parallel split work.
- **`lib/cost-tracker/recordNonLlmUsage.mjs`**: new helper for emitting non-LLM phase sentinel events.



### Fixed
- **Orchestrator resume-loop fix** (`qa-plan-orchestrator`): `--resume` no longer diverges — runs now correctly pick up from the last unvalidated draft on disk instead of skipping ahead and re-spawning the same phase manifest on every resume. Root cause: `phaseX_round` (post-validation counter) and `phaseX_disk_round` (on-disk draft index) are now tracked as separate fields so `getNextPhaseRound` always targets the right file.
- **Cost-report round tracking** (`qa-plan-orchestrator`): Cost reports now include drafts that are on disk but not yet post-validated, so usage is tracked for in-progress rounds. Previously, `completedRounds` only counted fully-validated rounds, silently missing agent work between spawn and post-validation.

### Added
- **Per-phase max-attempts guardrail** (`qa-plan-orchestrator`): Each phase now stops after 5 spawn attempts if progress stalls, instead of running indefinitely. Override the ceiling with `FQPO_PHASE_MAX_ATTEMPTS`. When the limit is hit, diagnostics are written to `output/qa-plan-orchestrator/<issue>/problems_log.md`. The counter resets automatically when the phase advances.

## [0.14.0.0] - 2026-05-05

### Added
- **Per-unit container layout** (`scenarios/<id>/`, `objects/<name>/`): each subagent now writes results, meta, usage, and screenshots into its own isolated directory, enabling parallel dispatch without file conflicts and deterministic state recovery after kill/resume.
- **`reconcileFromDisk`**: on every CLI entry, reconcile state from disk rather than trusting in-memory snapshots — kills and retries now pick up where the previous run left off.
- **`atomicUnitCommit`**: a single "commit unit" operation writes meta.json, appends a unit-end event, syncs findings, and updates both the objects manifest and run_usage.json atomically per unit.
- **`mark-object-dispatched` / `mark-scenario-dispatched`** CLI subcommands: orchestrators mark a unit dispatched before spawning, enabling resume logic to detect in-flight units.
- **`reconcile`** CLI subcommand: explicit reconcile from disk on demand.
- **`screenshotAuditor`**: sweeps stray root-level PNGs into the owning unit's `screenshots/` directory at commit time.
- **`findingsSyncRunner`**: orchestrator-side wrapper for `sync-findings --json`, surfaces `applied_files` and `already_promoted` per unit.
- **`objectsManifest`**: typed status enum + `summarize()` for `objects_to_create.json` — replaces raw JSON reads scattered across the codebase.
- **`eventsLogger` extensions**: `object_start`, `object_end`, `spawn` events added alongside existing stage events.
- **`unitContainer`**: pure path helpers (`objectContainerDir`, `scenarioContainerDir`, `unitResultPath`, `unitMetaPath`, `unitUsagePath`, `unitScreenshotsDir`) with `assertSafeUnitName` guard.
- **Per-unit usage.json sidecars**: subagents write `usage.json` alongside results; `runUsageAggregator` sums them into `run_usage.json`.
- **`sync-findings --json` mode**: exposes `applied_files` and `already_promoted` for per-unit findings promotion tracking.
- **Agent files updated** (`qa-object-creator`, `qa-scenario-executor`, `qa-standalone-file-creator`): document new per-unit layout, errors[] shape, usage sidecar, and screenshot env vars. Mirrored to `.github/agents/`.
- **AGENTS.md**: new Copilot agent configuration file.
- **50+ new tests** across all new modules; all 21 deferred `it.skip` markers re-enabled after Phase 4 rewiring.

### Changed
- **`workflowState.mjs`**: run schema narrowed — removed `spawn_history`, `*_completed_at` fields from `defaultRun()`; `beginStage`/`finishStage` return run unchanged (no side-effects on run).
- **`showStatus`**: reconciles state from disk before rendering; surfaces objects table with per-unit status, errors, and usage.
- **`finalReportBuilder`**: points at per-unit container layout for Per-Object Outcomes section; reads `cost_report.json` from `strategyTestRunDir`.
- **`suggestionAgent`**: cost report check uses `strategyTestRunDir` path; references per-unit layout in spawn prompt.
- **SKILL.md**: Stage 5 protocol rewritten for per-unit dispatch; Cost Tracking section updated; pipeline table extended.
- **Templates**: `objects_to_create.md` updated with status enum and errors[]; `test_progress.md` updated with per-unit scenario container.

### Fixed
- **Status cross-contamination**: `commitUnit` now rejects scenario statuses (`pass/fail/blocked`) for object commits and object/manifest statuses for scenario commits, preventing silent misclassification in final reports.
- **Non-fatal findings sync**: `runFindingsSync` throw paths (spawn error, timeout, bad JSON) are caught and demoted to `console.warn`, so a sync failure no longer aborts the unit commit.
- **Screenshot atomicity**: `rewriteErrorScreenshots` uses `writeJsonAtomic` to prevent stale `result.json` paths after a crash between rename and write.
- **`assertSafeUnitName` in reconciler**: directory entries from `readdir` are now validated before path join to prevent traversal.
- **LEGACY_LAYOUT regex**: added `object_meta_` prefix to detect pre-rework root-level meta files.

## [0.13.6.0] - 2026-04-27

### Added
- **`migrate-from-tanzu.sh`**: New operator script for end-to-end Tanzu→EKS environment migration. Supports `--mode full` (phases 0–6: discovery, config pull, snapshot, config merge, push, smoke validation) and `--mode dry-run`. Reads environment coordinates from `migration-config.json`. Emits a structured `migration-report.md` with per-phase progress and rollback guidance.
- **`migrate-discover.sh`**: Discovery library — resolves alias→env mapping, validates source and destination namespaces, writes `migration-stages.json` skeleton.
- **`migrate-full.sh`**: Full migration orchestration — phases 1a/1b (pull), 4a/4b/4c (merge), 5a (push + rollout), with rollback hooks.
- **`migrate-progress.sh`**: Progress renderer — reads `migration-stages.json` and emits a human-readable `migration-report.md` with stage status table.
- **`migrate-stages.sh`**: Stage record helpers — `record_stage_start`, `record_stage_complete`, `record_stage_failed` write typed JSON records into `migration-stages.json`.
- **`migrate-report.sh`**: Report assembly module — builds the final Markdown migration report from stage records.
- **`migration-config.json`**: Canonical environment coordinates for `jlonq` and `pkb3f` migrations.
- **`manifest-canonical.tsv`**: TSV manifest mapping Tanzu service aliases to EKS destination namespaces.
- **Test suite**: 8 test files covering argparse, discover, stages, progress (with gap coverage), header rendering, and integration dry-run for `migrate-from-tanzu.sh`.
- **References**: `docs/eks-env/references/migrate-from-tanzu.md` operator runbook and `references/scripts.md` inventory wired into `SKILL.md`.

## [0.13.5.0] - 2026-04-27

### Added
- **`xmindmarkConverter.mjs`**: Pure helper that converts `qa_plan_final.md` (standard Markdown) into XMindMark text suitable for <https://markxmind.js.org/>. Phase 7 of `qa-plan-orchestrator` now writes a `qa_plan_final.xmindmark` companion next to `qa_plan_final.md` on every successful finalization, and emits a `PHASE_7_COMPLETE_XMINDMARK: <path>` log line. A `## XMindMark companion` trailer is appended to `finalization_record_<id>.md`. Conversion failure logs `XMINDMARK_CONVERT_FAILED:` and does not block notifications or completion.
- **`writeXmindmarkCompanion`** (exported helper in `runPhase.mjs`): Extracted from Phase 7 for testability. Handles archive-on-rerun (same timestamp as the `.md` archive), conversion, and finalization record append. Returns a boolean so callers can gate the `PHASE_7_COMPLETE_XMINDMARK` log. Covered by 3 integration tests (first-run, re-run archive, error path).

### Removed
- **`skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py`**: Replaced by `xmindmarkConverter.mjs`. The Node port is byte-identical on the BCIN-7624 fixture (locked in by `xmindmarkConverter.golden.test.mjs`).

## [0.13.4.0] - 2026-04-26

### Added
- **`findingsTracker.mjs`**: Pure helpers (`countFindings`, `deltaFindings`, `buildFindingsAnnotation`) for tracking how many strategy-test findings a subagent captured during a scenario or object-creation run. Used by `write-meta`, `write-object-meta`, and Stage 5/6 prompt manifests.
- **`write-meta --findings-count`**: Orchestrators can now pass `--findings-count N` when calling `write-meta` to record how many findings a scenario subagent captured. Emits a `FINDINGS_COUNT_MISSING` warning to stderr when omitted (Phase 1: advisory).
- **`write-object-meta` subcommand**: Stage 5 analogue of `write-meta`. Records per-object metadata (`created`, `findings_captured`, `object_result_path`, `agent_name`, `fallback_used`) into `object_meta_<name>.json`.
- **`update-meta` subcommand**: Lets the orchestrator set `nothing_durable: true` on an existing `scenario_meta_*.json` or `object_meta_*.json` file after the user confirms there are genuinely no durable findings.
- **Stage 6 zero-findings prompt manifest**: When `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=1`, Stage 6 emits `spawn_manifest_findings_prompt_<scenario-id>.json` after each zero-capture scenario. Includes idempotency guard (skips if manifest already exists from a prior resume).
- **Stage 5 batched zero-findings prompt manifest**: When `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=1`, Stage 5 emits `spawn_manifest_findings_prompt_objects.json` listing every created object whose `findings_captured` is 0 and `nothing_durable` is not set.
- **"Findings captured" table in final report**: Stage 8 now renders a markdown table listing per-scenario and per-object findings counts from `scenario_meta_*.json` / `object_meta_*.json` into the summarizer prompt. The summarizer can include it in the report's Cost/Observability section.
- **Orchestrator documentation**: `SKILL.md` documents the findings-capture loop pattern (snapshot before dispatch, delta after), all new CLI flags, and the `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS` env var.

### Fixed
- **Terminal scenario progress preserved on `test_progress.md` re-parse**: When Stage 6 re-enters and rebuilds `updatedTask.scenarios` from `test_progress.md`, scenarios that had already completed (pass/fail/blocked) previously had their `steps_pass`, `lessons_captured`, and `screenshots` reset to zero. These fields are now carried forward from the existing `task.json` entry for terminal scenarios.

## [0.13.3.0] - 2026-04-26

### Added
- **`parseTestProgress.mjs`**: Pure parser that converts `test_progress.md` (produced by `qa-test-planner`) into structured `{ scenarios, status_summary }`. Replaces the brittle 4-space-indent `parseQaPlan` path for Stage 6 execution.
- **`reconcileScenariosWithTask`**: Helper that merges freshly-parsed scenarios with `task.json` terminal statuses so already-completed/failed scenarios survive a re-parse.
- **BCFR-3695 fixture** (`test_progress_BCFR-3695.md`): Committed snapshot of the real 54-scenario test_progress.md from the reference run, used as a regression fixture.

### Changed
- **Stage 6 (`runExecution`) now reads `test_progress.md` as the canonical scenario source** instead of `context/qa_plan_input.md`. This eliminates silent step truncation caused by strict 4-space-indent parsing. All 7+ steps per scenario are now passed to `buildScenarioPrompt`.
- **Legacy-resume escape hatch**: If `test_progress.md` is absent (runs created before this release), `runExecution` falls back to `task.json`'s existing `scenarios` array with a `LEGACY_RESUME_NO_TEST_PROGRESS` warning.

### For contributors
- `parseQaPlan.mjs` header updated to document it is now planner-only; it is no longer called by `runExecution`.
- Full status-glyph map tested: ⏳ ✅ ❌ ⛔ ⏭️ ⚠️ 📝 and edge cases (reference-only → skipped, unknown glyph → pending).
- Subprocess test (`runStageExecutionUsesTestProgress.test.mjs`) verifies real `spawnSync` execution reads from `test_progress.md`.

## [0.13.1.1] - 2026-04-26

### Fixed (BCFR-3695 Plan 1 — cost tracking D0–D4)
- **D0 — stage timing preserved across resumes**: `started_at` is no longer overwritten when a stage re-enters; `skipped_at` terminal timestamp added to `finishStage` so skipped stages have accurate wall-clock times.
- **D1 — real terminal timestamp for skipped end events**: skipped stage `end` events now record the actual clock time instead of carrying over the begin timestamp.
- **D2 — re-entered Stage 5 correctly terminates**: when Stage 5 re-enters with all items already done it is now marked `completed` instead of looping indefinitely.
- **D3 — per-scenario progress events in execution stage**: `runExecution` emits `begin`/`end` events per scenario (with optional idempotency `id`) so the events log reflects real execution progress.
- **D4-a — `run_usage.json` derived from subagent aggregate at Stage 8**: the final-report stage now reads the subagent-aggregate `run_usage.json` written by `runUsageAggregator` instead of re-computing from scratch.
- **D4-b — canonical `run_usage.json` reader with legacy migration**: new `lib/cost-tracker/runUsageReader.mjs` provides a single entry point for reading `run_usage.json`, upgrading legacy single-entry files on the fly; `costRecordingCli` updated to use it.

### Added
- **`runUsageAggregator`** (`skills/qa-browser-test/scripts/lib/runUsageAggregator.mjs`): aggregates per-subagent `run_usage.json` entries into a single canonical file at Stage 8 (D4-a).
- **`runUsageReader`** (`lib/cost-tracker/runUsageReader.mjs`): canonical reader for `run_usage.json` with backward-compatible migration from the single-entry legacy format (D4-b).

## [0.13.1.0] - 2026-04-26

### Added
- **Phase lifecycle tracking**: `run.sh` now emits `open`/`close`/`fail` lifecycle events per phase attempt via `costTrackerHook.mjs`. Cost reports can now distinguish phases that ran to completion, failed, or were skipped — previously all phases were reported as complete regardless of outcome.
- **Round-versioned output files**: Phase output files (`phase4a_output.md`, `phase4b_output.md`, etc.) are now versioned per round (`phase4a_output_r1.md`, `phase4a_output_r2.md`) so each retry round keeps its own artifact. The cost tracker aggregates usage across all rounds.
- **Draft seed copy**: When a review phase (`phase5a`, `phase5b`) runs a fresh round, the previous draft is automatically seeded into the new output draft path so the reviewer agent starts from the correct checkpoint rather than an empty file.
- **Draft `## Usage` validator**: All draft phases (phase4a–phase6) now validate that the agent did not write a `## Usage` section inside the draft. Usage blocks belong only in the phase output summary — this prevents cost tracker mismatches and double-counting.
- **`phaseLifecycle.mjs`**: New module that reads `task.json` and `cost_events.jsonl` to decide whether a phase should `open`, `skip` (already complete), or `resume` (open attempt exists). Replaces the ad-hoc `current_round_for_phase` bash function in `run.sh`.
- **`lifecycle.mjs` (cost-tracker)**: Pure lifecycle event builders (`buildOpenEvent`, `buildCloseEvent`, `buildFailEvent`, `buildSkippedEvent`) and query helpers (`findOpenAttempt`, `isAttemptOpen`, `shouldSkipStageRow`). Used by both the hook CLI and the aggregator.
- **Journey Synthesis Table preservation prompt**: Phase4b prompt now explicitly instructs the agent to copy the Journey Synthesis Table from the input draft verbatim. Row-count preservation is validator-enforced.

### Changed
- **`costHookBridge.mjs` stage map**: All phase entries now include a `stage` field. Round-tracked phases generate one entry per completed round (`phase4a::attempt::1`, `phase4a::attempt::2`, etc.) so usage is aggregated per attempt, not just the latest.
- **`usageParser.mjs` normalization**: `normalizeStageFileEntry` now accepts a `stageKey` fallback and propagates `stage` through normalized entries. Candidates can now carry `estimate: false` to suppress fallback estimation.
- **`aggregateEvents` (cost-tracker)**: Skipped stages are now filtered out of the final rows (via `shouldSkipStageRow`). Stage rows include `status` and `error` fields when present. `effectiveTotal` hoisted to module scope (was accidentally shadowed by a same-named parameter).
- **`run.sh` `run_phase` function**: Replaced `current_round_for_phase` bash logic with `phaseLifecycle.mjs` for skip/resume decisions. Fail output truncated to 2048 chars to prevent oversized CLI args. `PHASE_ALREADY_COMPLETE` now emits a `close` event.
- **Phase prompt `outputFile` resolution**: `buildSinglePhaseAgent` and `buildSinglePhaseReviewAgent` now call `resolvePhaseOutputFile` which picks the round-versioned path for round-tracked phases.

### Fixed
- `costHookBridge.mjs` `phase1Entry` was missing `stage` field — lifecycle events for phase1 had no stage context.
- `aggregateEvents` had a shadowed `effectiveTotal` parameter that silently used the parameter instead of the module-level function.
- `isObjectCandidate` check in `usageParser.mjs` was being evaluated inside the candidates loop on every iteration; hoisted before the loop.
- `run.sh` did not call the close hook when a phase returned `PHASE_ALREADY_COMPLETE` — lifecycle attempts for skipped phases remained permanently open in `cost_events.jsonl`.
- Integration test timeouts: `runShLifecycle.test.mjs` spawnSync and vitest timeouts increased to 60s/70s to accommodate multi-phase node startup latency.

## [0.13.0.0] - 2026-04-26

### Added
- **Per-object cost tracking**: Stage 5 now spawns one `qa-object-creator` subagent per object (was a single batched call). You can now see per-object cost in the final report alongside stage-level cost from the existing `lib/cost-tracker/` pipeline.
- **Full cost visibility in the final report**: `events.jsonl`, `run_usage.json`, and `strategy-test/cost_report.json` are threaded into the final report prompt — the summarizer now has everything it needs to produce a Cost Summary section.

### Fixed
- **Retried stages no longer carry phantom timestamps**: `resetStage` now zeroes `started_at`/`completed_at` so a resumed run shows accurate stage timing.

### For contributors
- **`eventsLogger`**: idempotent stage event JSONL writer — records `begin`/`end` events per stage/attempt to `events.jsonl`, enabling phase-level cost reconstruction without re-parsing scenario results.
- **`objectCreatorBuilder`**: pure builder for `qa-object-creator` subagent requests, including the `USAGE_REPORTING_INSTRUCTION` clause so every object-creation agent logs its own cost.
- **`run_usage.json` seeded at Stage 1 init**: canonical shape written at workflow start so downstream stages and the final report always have a consistent aggregation target.
- **`SKILL.md` is now the single source of truth**: `stages.md` content absorbed into `SKILL.md`; Cost Tracking section added covering the full events → run_usage → cost_report pipeline.
- **`qa-object-creator` agent**: Usage clause added (usage reporting format and sentinel-file final action); target path documentation clarified.
- **`qa-run-summarizer` agent**: Cost Summary section now required; cost input paths and aggregation instructions documented.
- **`beginStageWithEvent`/`finishStageWithEvent`** wired into all stage call sites for consistent event recording.
- Pre-existing vitest flakiness fixed: added explicit 120 s test timeouts to bash-heavy integration tests (`iteration-loop`, `orchestrate.integration`) and capped vitest `maxThreads` at 6 to prevent CPU saturation from concurrent `spawnSync` calls.

## [0.12.1.0] - 2026-04-25

### Changed
- **`--run-id` flag now documents its full default behavior**: defaults to the Jira key extracted from the plan filename (e.g. `BCFR-3695-qa-plan.md` → `BCFR-3695`), falling back to the parent directory name when no key is present in the filename.

### For contributors
- **Regression tests for run ID extraction from filename**: two new tests in `runShDryRun.test.mjs` cover both code paths — filename-key extraction takes precedence, and the parent-directory fallback still fires when the filename contains no Jira key.

## [0.12.0.0] - 2026-04-25

### Added
- **Strategy-test delegation for all subagent prompts**: new `strategyTestPreamble.mjs` module injects a `## Preflight` block into every subagent prompt, pointing agents at the live strategy-test run directory for context. All stage builders (dep-classifier, test-planner, reviewer, standalone-file-creator, scenario executor, final-report, suggestions) now receive and propagate `strategyTestRunDir`.
- **`knowledge_save` stage** replaces `knowledge_injection`: Stage 1 calls `strategy-test-run begin` to open a strategy-test session and write the run directory into `run.json`. After all scenarios complete, `knowledge_save` calls `strategy-test-run finalize` to consolidate findings into skill documentation. The skill pipeline now delegates knowledge management entirely to the strategy-test skill.
- **Resume guard for pre-migration runs**: any run.json created before this release (missing `strategy_test_run_dir`) is rejected immediately with a clear message and exit 2 rather than silently breaking mid-pipeline.
- **30-minute spawnSync timeout** for `strategy-test-run begin` and `finalize`. On timeout, `begin` throws with a status-check command; `finalize` degrades to a skip (same path as other finalize failures) so the pipeline continues.

### Changed
- **`run.sh` pipeline simplified**: drops `knowledge_retrieval`, `learning`, and `knowledge_injection` stage calls; adds `knowledge_save` after execution. The `costTrackerHook` and `captureLesson` calls are removed.
- **Final report and improvement suggestions conditionally reference `cost_report.json`**: prompts include the cost report path only when the file actually exists, preventing phantom-path hallucinations when `knowledge_save` was skipped.
- **`knowledge_save` idempotency**: the stage also short-circuits on a prior `skipped` status, avoiding redundant `finalize` calls on resume.

### Removed
- Dead modules: `wikiQueryBuilder.mjs`, `wikiPromptHelpers.mjs`, `costHookBridge.mjs`, `costTrackerHook.mjs`, `learningCapture.mjs`, `capture-lesson.sh`.
- All tests for the removed modules (12 test files).
- Per-scenario wiki refresh from `runExecution`.

## [0.11.1.0] - 2026-04-24

### Changed
- **qa-plan-v2 eval benchmark simplified**: phase6 evaluator now produces one structural validator (`draft_phase6_exists`) plus an observability-only `quantitative` coverage score, replacing four rigid structural validators (`xmind_hierarchy`, `executable_steps`, `final_layering`, `e2e_minimum`) that were encoding implementation detail rather than outcome quality.
- **Heading coverage matching uses default aliases**: `computeCoverageMatch` now ships with `DEFAULT_ALIASES` — a built-in table that normalises common heading synonyms (`e2e` → `endtoend`, `acc` / `fun` → `core functional flows`, etc.) before comparing golden and generated plans. Fixture-level `label_map.json` entries are applied first (project-specific aliases), then `DEFAULT_ALIASES` normalises to the canonical form, preventing user entries from corrupting global alias destinations.
- **Guardrails load `label_map.json` from `expectedDir`**: `coverage_match_top` and `coverage_match_sub` guardrails in phase6 now read a `label_map.json` next to the golden plan and pass it to `computeCoverageMatch`, making fixture-level alias customisation possible without touching source code.
- **`getEvaluator` exported from `perPhase/index.mjs`**: adapters that need to dispatch phase evaluators now call `getEvaluator(phaseId)` — which throws a clear error for unknown phases and validates the module has an `evaluate` export — rather than reaching into `PHASE_EVALUATORS` directly.
- **Fixture `expected/` dir read directly by evaluators**: the adapter no longer copies `expected/` contents into `runDir/expected/` (`hydrateExpectedArtifacts` removed). Evaluators receive `expectedDir` via `caseCtx` and read from it in place, removing a redundant file-copy step and simplifying the fixture contract.

### Removed
- Retired benchmark files: `aggregate.mjs`, `dashboard.mjs`, `lib/comprehensiveAnalyzer.mjs`, `lib/interactiveDebugger.mjs` and their tests, plus stale fixtures `EDGE-0001`, `NEG-0001`, `NUF-0001`.

### Fixed
- `getEvaluator` now throws immediately if the phase module exists but has no `evaluate` export, preventing a silent `undefined` from propagating to the call site.
- Evaluator invocation in `adapter.runStage` is now wrapped in its own `try/catch`; errors from the evaluator return a structured `buildFailureStage` result instead of escaping to the harness's opaque error path.

## [0.11.0.0] - 2026-04-24

### Added
- **`strategy-test-run` CLI**: new `bin/strategy-test-run` entry point with four subcommands — `begin`, `capture-finding`, `record-usage`, and `finalize`. Operators can now drive a complete knowledge-capture session end-to-end from the command line without writing any agent scaffolding.
- **Session lifecycle (`sessionRunner.mjs`)**: `beginRun` creates the run directory and seeds state, `captureFinding` appends validated findings as JSONL with state-gating, `recordUsage` captures per-run token usage blocks, `runChildTask` augments an AI prompt and records usage, and `finalizeRun` consolidates findings into skill documentation with conflict detection and idempotent retry via checkpoint hashes.
- **Conflict detection**: `finalizeRun` emits `DOC_CONFLICT` when a target file has uncommitted edits and `TOPIC_GROWTH_CONFLICT` when a promoted skill doc would exceed the 200-line threshold, blocking unsafe writes and preserving manual edits.
- **Consolidation engine**: `consolidator.mjs` reads candidates, deduplicates within-run duplicates, gates not-durable findings, renders snippet/scaffold fragments, updates `Related:` links on parent READMEs, and plans Topic Growth folder promotions.
- **Topic Growth Rule (`topicGrowth.mjs`)**: skill docs that grow past 200 lines are automatically promoted to a per-topic folder, keeping individual skill files focused.
- **Topic Map support (`topicMap.mjs`)**: `SKILL.md` topic-map entries are kept in sync as new fragments are added or promoted.
- **Git staging helpers (`gitStaging.mjs`)**: safe `git add` / `git rm` wrappers scoped to `skills/strategy-test/`, with pre-existing modified-file detection for conflict gating.
- **Related links management (`relatedLinks.mjs`)**: `Related:` header lines in skill docs are parsed, merged, and re-rendered automatically so cross-references stay current.
- **Insertion anchor (`insertionAnchor.mjs`)**: snippet sections are inserted at the correct position in existing skill docs, after the last existing snippet or at the scaffold location.
- **Usage capture (`usageCapture.mjs`)**: parses structured `<usage> ... </usage>` blocks from AI output, writes a canonical `run_usage.json` with coverage status, and seeds the usage file at run start.
- **Run state store (`runStateStore.mjs`)**: atomic run lifecycle state with checkpoint hashes for partial-write resume; `hashFile`/`hashString` helpers enable idempotent finalize retries.
- **Companion runner documented**: `skills/strategy-test/SKILL.md` and `interaction-skills/cost-recording.md` updated to describe the companion runner as the default lifecycle for agent-driven sessions.

### Fixed
- `readCanonicalRunUsage` now validates that `captured_keys` and `missing_keys` are arrays before spreading, preventing crashes from malformed usage files.
- Removed unused `writeFile` import and dynamic `readdir` import from `sessionRunner.mjs`.
- `exitCodeFor` test table now covers `RUN_FINALIZE_FAILED` and `TOPIC_GROWTH_CONFLICT` exit-code mappings.

## [0.10.1.0] - 2026-04-24

### Added
- **`qa-plan-orchestrator` eval harness redesign**: full rewrite of the benchmark eval system with a canonical phase matrix, single-case phase runner, outer orchestrator (`run-eval-orchestrator.mjs`), phase-aware metrics and reporting, repo-local golden fixtures, and a fixture generation toolchain. Evals now run per-phase (phase3, phase6) rather than full-plan-only, enabling finer-grained regression detection.
- **Phase-aware guardrails**: new `guardrails.mjs` exports `GUARDRAILS.phase3` (`no_defect_issues_in_context`) and `GUARDRAILS.phase6` (`xmind_hierarchy`, `executable_steps`, `final_layering`, `e2e_minimum`, `coverage_match_top`, `coverage_match_sub`). Each guardrail receives structured context from the runner — no more ad-hoc file scans inside phase scripts.
- **Coverage-match guardrails**: `coverage_match_top` and `coverage_match_sub` compare top-level and sub-level headings of generated QA plans against repo-local golden plans using fuzzy word-overlap scoring, enabling automated regression detection when the model drops required coverage areas.
- **Eval fixture toolchain** (`generateFixture.mjs`, `generate-fixture.sh`): snapshots a live eval run into a canonical `fixtures/<ISSUE>/<phase>/` directory tree with input context, expected output, and a golden QA plan. Fixtures are committed to the repo so CI can compare future runs without re-executing agents.
- **Phase-pack format**: a compact JSON snapshot (`phase_pack.json`) captures all context files a phase needs, enabling deterministic replay without re-fetching Jira or running upstream phases.
- **`EVAL_USAGE_TRACKING` sidecar**: opt-in usage and cost recording for eval runs. When `EVAL_USAGE_TRACKING=1`, each agent call writes a per-call sidecar to `{runDir}/.agent_usage/` and aggregates into `cost_report.json`.
- **Eval provenance filter** (`evalFixtureProvenance`): classifies each eval run as `fixture` (deterministic, from committed fixture), `live` (real agent), or `mixed`, and writes the classification to `task.json` for auditing.
- **SPAWN_BRIDGE hard guard** in `run-eval-orchestrator.mjs`: refuses to start without `SPAWN_BRIDGE=orchestrator` or `SUBAGENT_RUNTIME=copilot`, preventing accidental silent no-ops from wrong environment config.

### Changed
- **`readGoldenPlan` path correction**: the coverage-match guardrails now read from `expectedDir/golden_qa_plan.md` (the path the fixture generator actually writes) instead of `expectedDir/drafts/qa_plan_phase6_r1.md` (which never exists in `expectedDir`). Previously both `coverage_match_top` and `coverage_match_sub` silently always passed.
- **Defect regex tightened**: the `no_defect_issues_in_context` table regex now matches `\bDefect\b` (word boundary) instead of `Defect` substring, avoiding false positives on issue summaries that contain "Defective", "Defects" as part of other words.

### Fixed
- **Stale comment in `runSourceFamilyAgents`**: removed outdated reference to `Promise.all` serialization and `SPAWN_BRIDGE=api/copilot` parallelism; replaced with accurate description of the orchestrator manifest pattern.

### For contributors
- **291 test files, 3022 tests**: eval harness has comprehensive unit coverage across `lib/eval-harness` (runBatch, runCase, metrics, reporter), the adapter layer, guardrails, coverage-match logic, phase matrix helpers, and the outer orchestrator dispatch paths.
- **Spec-first development**: 30+ spec-iteration commits refined the eval redesign spec before any implementation began; the final spec lives at `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/EVAL_REDESIGN.md`.

## [0.10.0.0] - 2026-04-23

### Added
- **`strategy-test-cost` shared helper**: new `bin/strategy-test-cost` CLI and `lib/strategy-test/*` support for `init`, `start`, `end`, and `aggregate` flows. Operators can now record manual browser-run timings into `stage_index.json`, `cost_events.jsonl`, `cost_report.json`, and `cost_report.md` without adding runtime code under `skills/strategy-test/`.
- **Run-level usage support in `lib/cost-tracker`**: strict `run_usage.json` / `run_usage.md` parsing, optional run-level totals, and markdown rendering that makes the “run totals only, no per-stage token attribution” contract explicit.

### Changed
- **`skills/strategy-test` documentation**: updated `SKILL.md` and added `interaction-skills/cost-recording.md` so the docs-first skill now points operators at the shared helper and its file contracts.
- **Cost report resilience**: aggregate writes `cost_report.json` and `cost_report.md` atomically, escapes markdown table cells safely, and keeps run-level token messaging aligned with per-stage coverage.

### Fixed
- **`strategy-test-cost` recovery and validation edge cases**: hardened malformed `stage_index.json`, duplicate entries, corrupt `cost_events.jsonl`, missing-primary `.bak` recovery, `--run-id` override warnings, negative usage-token rejection, and end-before-start / multi-attempt coverage.

### For contributors
- **`lib/eval-harness` test reliability**: stabilized the judge concurrency assertion so full-suite timing noise no longer produces a false failure.

## [0.9.0.0] - 2026-04-22

### Added
- **`skills/strategy-test`**: new documentation-only knowledge skill for driving `playwright-cli` against MicroStrategy Library, Webstation, and BI Web surfaces. Ships with:
  - `SKILL.md` — entry point with Topic Map, credential contract (`QA_<ROLE>_<SLOT>_*`), Capture & Consolidate loop, and escalation rules.
  - **11 interaction skills**: `cdp-attach`, `login`, `waits`, `dialogs`, `dropdowns`, `iframes`, `screenshots`, `session-handling`, `tabs`, `uploads`, `downloads` — covering virtualized-list polling, progress-indicator bash loops, iframe boundary isolation, HttpOnly cookie retrieval, tab lifecycle, and file upload via DataTransfer injection.
  - **Domain skills** for three surfaces: Library (`api-patterns`, `report-editor`, `preferences`, `system-status-banner`), Webstation (`custom-application-banner`, `application-url-pattern`), BI Web (README stub).
  - **Cross-surface workflow** `workflows/custom-application-banner.md` — 5-step BCIN-2681 recipe: edit custom app in Webstation → navigate to Library → verify banner selector, locale, timezone, and schedule.
  - **`.env.example`** — full credential slot template for all three surfaces (LIBRARY, WEBSTATION, BI) with DEFAULT and ADMIN slots.
  - **`benchmarks/README.md`** — TODO stub for future eval-harness adapter integration.

### Fixed
- **`tabs.md`**: corrected `playwright-cli` subcommand names to match installed CLI (`tab-list`, `tab-new "<url>"`, `tab-select <index>` — replacing non-existent `tabs list`, `tabs create`, `tabs activate`).
- **`iframes.md`**: fixed coordinate-click syntax (`playwright-cli click <ref>` — no `x y` positional form exists in playwright-cli).
- **`session-handling.md`**: replaced false CDP suggestion with correct `playwright-cli cookie-get JSESSIONID` / `cookie-list` for HttpOnly cookie inspection.
- **`downloads.md`**: removed false subcommand hint; replaced with accurate guidance (`playwright-cli network` / `run-code` for download monitoring).
- **`waits.md`**: bounded virtualized-list polling to explicit 10-iteration / 5s limit; added complete bash `for` loop for progress-indicator waits (was undefined prose).
- **`api-patterns.md`**: replaced hardcoded credentials in login snippet with env-var references (`$QA_LIBRARY_DEFAULT_USER` / `$QA_LIBRARY_DEFAULT_PASS`).
- **`application-url-pattern.md`**: redacted real lab hostname from inline example; moved to `Evidence` section only.
- **`custom-application-banner.md`**: removed inline URL pattern from Step 3 body; replaced with cross-link to `application-url-pattern.md` per DRY rule.
- **`SKILL.md`**: added `command:` frontmatter (required by skill loader); fixed entry-check path to use `git rev-parse --show-toplevel` for CWD-safe resolution.

## [0.8.0.0] - 2026-04-19

### Added
- **`qa-browser-test`: cost tracker** — `costHookBridge.mjs` builds a dynamic 13-stage file map from `task.json` (7 base stages + conditional `knowledge_injection` + one entry per scenario). `costTrackerHook.mjs` rewritten to call `collectUsageReportsWithFallback` with `estimateTokensFromText` fallback, replacing the static 4-stage map that left all per-scenario and most stage rows at zero.
- **`USAGE_REPORTING_INSTRUCTION` shared constant** — extracted to `lib/cost-tracker/usageReportingInstruction.mjs` and appended to every subagent prompt builder (`testPlanBuilder`, `scenarioRunner`, `standaloneFileCreatorBuilder`, `suggestionAgent`, `reviewPromptBuilder`, `compilePromptBuilder`) and all 8 agent definition files. Eliminates duplicate local declarations in `depClassifierBuilder`, `finalReportBuilder`, and `qa-plan-orchestrator/promptBuilders`.
- **`reviewPromptBuilder.mjs`** — new pure builder extracted from `runStage.mjs` inline, keeping the prompt-construction logic testable and separate from I/O.
- **`strategy-knowledge`: wiki dedup/fuse system** — `mergeDetector.mjs` (pure: same-source lock + tag+title Jaccard ≥ 0.4 with ≥ 2 shared tags), `fusePromptBuilder.mjs`, `fuseManifestBuilder.mjs`, and `cmd-fuse.mjs` (one-shot consolidation CLI). `articleCompiler.mjs` extended with `loadCatalogEntries`, fuse-signal return path, and `writeFusedArticle` (atomic `.tmp` rename + `.archived-YYYYMMDD` archival). `cmd-compile.mjs` extended with `SPAWN_MANIFEST_FUSE:` emission and `--fuse-output` resume path. `run.sh` exposes the new `fuse` subcommand.
- **`strategy-knowledge`: `source_history` frontmatter field** — added to `ALLOWED_FM_FIELDS` in `compilePromptBuilder.mjs` for cross-run article provenance tracking.
- **BCIN-2681 wiki migration** — fused two same-source draft duplicates (`system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681` + `status-message-schedule-editor-and-timezone-api-behaviors-bcin-2681-smoke-subset-BCIN-2681`) into a single consolidated article; duplicate archived as `.archived-20260419`.

### Fixed
- **`qa-browser-test` cost report all-zeros bug** — root cause was static `STAGE_USAGE_FILES` mapping 4 stages; dynamic map now covers all 13 stages including per-scenario entries.
- **`cmd-fuse.mjs`: pure arg parser** — replaced mutable `let`/for-loop arg parsing with a pure `parseArgs` helper returning `const` bindings.
- **`cmd-fuse.mjs`: manifest existence guard** — `--fuse-output` resume path now validates that `spawn_manifest_fuse.json` exists before parsing, emitting a clear error instead of an unhandled ENOENT.
- **`cmd-fuse.mjs`: reviewed-article filter** — same-source fuse candidate filter now excludes `status: reviewed` articles, preventing pre-existing reviewed knowledge from being folded into draft duplicates.
- **`qa-scenario-executor.agent.md`**: `## Usage` rule was inside a code fence (rendered as code, not instructions); moved after closing fence.

## [0.7.34.0] - 2026-04-18

### Added
- **`qa-browser-test`: multi-env, multi-user CLI** — callers can now declare any number of named environments per role (`library`, `webstation`, `bi_web`) and any number of named users per environment. New repeatable flags: `--library-url`, `--library-user`, `--webstation-url`, `--webstation-user`, `--bi-url`, `--bi-user`, and `--shared-user` (fans one credential across every role that doesn't already define that slot). Shorthand form (e.g. `--library-url https://...`) auto-synthesizes the `default` slot.
- **`qa-browser-test/envParser.mjs`** — pure parser that converts CLI flags + `QA_<ROLE>_<SLOT>_{URL,USER,PASS}` env vars into the canonical `envs` structure. Enforces slot-name regex `[a-z][a-z0-9_]*`, reserves `default` for shorthand, rejects mixing shorthand and named flags within a role, and keeps passwords out of the persisted `envs` via `pass_env` references.
- **`qa-browser-test/envParserCli.mjs`** — thin CLI wrapper that writes shell `export` statements (with single-quote escaping and defensive slot-name re-validation) to a mode-0600 temp file the shell sources and deletes.
- **`qa-browser-test` tests** — `envParser.test.mjs`, `envParserCli.test.mjs`, `initEnvsSchema.test.mjs` cover slot parsing, shared-user fan-out, env-var precedence, shell escaping, and the canonical envs schema.
- **`qa-browser-test`: Stage 10 final_report** — 10th stage emits a run-summary spawn manifest, resumes via `llm_compile_output.md`, and persists the final report manifest for the `qa-run-summarizer` agent.
- **`qa-browser-test`: progress reconciler + `--reconcile-progress`** — after-the-fact step ticker that lifts skipped stages to pending, updates per-step checkboxes, and maintains the Status Summary block.
- **`agents/qa-run-summarizer`** — new final_report stage agent synthesizing per-scenario results into the run-level summary.
- **`agents/qa-wiki-compiler`** — new orchestrator-mode wiki compiler agent for the strategy-knowledge compile flow.
- **`strategy-knowledge`: orchestrator-mode compile** — `compile` command emits a `SPAWN_MANIFEST:` line under `SPAWN_BRIDGE=orchestrator` and resumes via `llm_compile_output.md`. New helpers: `compilePromptBuilder`, `compileManifestBuilder`, `compileFromLlmOutput`.
- **`knowledge/operational/admin-modeling-application-url.md`** — documents the default-home rendering trap (built-in Strategy app shadowing the custom app) and the two supported paths to reach a rendered custom application.

### Changed
- **`qa-browser-test`: scenario prompts now enumerate slots** — `buildPlaywrightSkillRef` emits a `role.slot` URL/user table and tells executors to read passwords from `$QA_<ROLE>_<SLOT>_PASS`. Legacy single-env callers are still supported via the pre-existing fallback branch.
- **`qa-browser-test`: `environment.json` schema** — replaced `{ url, user, project, headless }` with `{ envs, project, headless }` where `envs = { library, webstation, bi_web }` each containing `{ urls, users }`. The persisted file never contains passwords.
- **`qa-browser-test/run.sh`** — rewritten argument parser collects `ENV_ARGS` in order, delegates parsing to `envParserCli.mjs`, rejects the legacy flags (`--env-url`, `--credentials`) with a pointer to the new flags, exports `QA_BROWSER_ENVS_JSON` for the Node pipeline, and extends the stage loop to include Stage 10 (`final_report`).
- **`qa-browser-test` lib modules** — `testPlanBuilder`, `scenarioRunner`, `depClassifierBuilder`, `reviewRubrics`, `runStage`, `progressBuilder`, `workflowState`, `debugLog` updated to consume the new `envs` shape and route per-scenario slot references through `resolveSlotRef` / `interpolateSlotRefs`.
- **`qa-browser-test`: per-step checkbox ticking + Status Summary block** — `runExecution` now ticks per-step checkboxes as work lands and maintains the Status Summary section in `test_progress.md`.
- **`strategy-knowledge`: `inject` manifest emit** — `inject` command now emits a spawn manifest under `SPAWN_BRIDGE=orchestrator`, aligning with the new compile flow.
- **`qa-plan-orchestrator` fixture baseline** — `.fixture-baseline.json` rolled forward to `b265601` (post-0.7.33.0 branch HEAD).

### Fixed
- **`qa-browser-test`: bash 3.x empty-array safety** — `--reconcile-progress` path hardened against `set -u` + empty array expansion on macOS bash 3.x.
- **`strategy-knowledge`: `injectKnowledge` tests + resume-mode error** — hardened tests and produced a friendlier error when resume-mode encounters missing input.

### Removed
- **`qa-browser-test`: legacy single-env flags and env vars** — `--env-url`, `--credentials`, `QA_BROWSER_TEST_USER`, and `QA_BROWSER_TEST_PASS` are gone. `run.sh` prints a targeted error pointing callers at the replacement flags. Old runs cannot be resumed against the new release.
- **`qa-browser-test/scripts/lib/common.sh`: `check_credentials`** — replaced by `envParserCli.mjs`.
- **`jenkins`: `cancel-queue` command** — removed from the CLI and the `COMMANDS` list. Callers should cancel via the Jenkins UI or use the build-level `stop` command.

## [0.7.33.0] - 2026-04-17

### Added
- **`qa-plan-orchestrator` benchmark: per-phase observability pipeline** — the qa-plan-v2 harness now emits structured pass/fail, quantitative counts, wall-clock timing, and (optionally) LLM-judged quality scores after every phase (3, 4a, 4b, 5a, 5b, 6, 7), persisted as `runDir/eval/<phase>.json`. Behavior of the existing four end-to-end validators is unchanged — they remain the merge gate; per-phase signal is observability-first.
- **`qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/`** — seven pure evaluator modules with `evaluate({ runDir, featureId, task, run })` contracts. `phase3.mjs` checks the 12 required ledger sections and candidate counts; `phase4a.mjs` scans for banned placeholder phrases and the journey-synthesis table on user-facing features; `phase4b.mjs` validates the canonical top-layer subset; `phase5a.mjs` and `phase5b.mjs` parse verdicts and measure citation density / checkpoint coverage; `phase6.mjs` wraps the four production validators under the per-phase namespace; `phase7.mjs` covers finalization artifacts.
- **`qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/perPhaseEval.mjs`** — dispatcher that reads `task.json`/`run.json` and routes to the right evaluator. Evaluator crashes are surfaced as a single `evaluator_error` validator row rather than aborting the run. Reads optional `eval/spawn_meta_<phase>.json` side-car for per-phase token/model metadata (degrades cleanly when bridges don't emit it).
- **`qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/llmGrader.mjs`** — optional LLM quality grader gated behind `ENABLE_LLM_GRADER=true`. Two modes: `manifest` (default, emits `SPAWN_MANIFEST:` line for the outer orchestrator to dispatch a general-purpose subagent, polls result JSON up to 5 min) and `stub` (writes the rendered prompt only, safe for headless CI). Seven grader prompt templates under `perPhase/graderPrompts/`.
- **`qa-plan-orchestrator/benchmarks/qa-plan-v2/aggregate.mjs`** — reads the eval JSON report and per-`runDir` `eval/*.json` files, emits a skill-creator-compatible `benchmark.json` extended with a `per_phase` block (matrix of pass_rate / duration_ms / validators per case×phase, plus `artifact_links` for click-through).
- **`qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs`** — renders a self-contained ~16 KB HTML dashboard: pass-rate heatmap, stacked per-phase timing bars, click-through detail panels with quantitative tables and optional LLM grades. All user-derived strings escaped; no external assets.
- **`qa-plan-orchestrator`: `npm run eval:aggregate` / `eval:dashboard`** — package scripts for the aggregation and dashboard steps.
- **`qa-plan-orchestrator/benchmarks/qa-plan-v2/PLAN_PER_PHASE_EVAL.md`** — design doc covering soundness assessment of the pre-existing benchmark, architecture, phase-by-phase validator rationale, LLM grader design, and a 7-step rollout roadmap.

### Changed
- **`qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs`** — `runCase()` now measures wall-clock per phase, calls `evaluatePhase()` after each phase that has a registered evaluator, and finalizes in-flight LLM grader promises before returning (including on the early-exit failure path). `--validators-only` mode and exit codes are unchanged.
- **`qa-plan-orchestrator/benchmarks/qa-plan-v2/README.md`** — adds a "Per-phase observability" section documenting the new pipeline, the token/cost side-car contract, grader modes, and the dashboard generation command; points at the plan doc.
- **`qa-plan-orchestrator/benchmarks/qa-plan-v2/.fixture-baseline.json`** — refresh `baseline_commit` to the current `main` HEAD (`07fa4db`) so `checkFixtureStaleness` treats the existing BCIN-7289 fixture as in-sync.

## [0.7.32.0] - 2026-04-16

### Added
- **`qa-browser-test`: `showStatus.mjs`** — fixes the latent `--status` crash (`run.sh:67` referenced a missing module). Now prints a stage table + per-scenario wiki article counts, lesson in/out counts, agent identity, and fallback flag. `--json` emits a projection schema for tooling.
- **`qa-browser-test`: per-scenario wiki refresh** — Stage 7 re-runs `loadRelevantKnowledge` before each scenario dispatch; writes `context/wiki_knowledge_<scenarioId>.md`. The `WIKI_INJECTED: N articles` marker in each prompt reflects the fresh count, not the Stage-2 snapshot.
- **`qa-browser-test/capture-lesson.sh`** — mid-run lesson helper. Appends a dated section to `output/qa-browser-test/<run-id>/lessons_learned.md`. Stage 8 handles authoritative wiki compilation.
- **`qa-browser-test`: `wikiPromptHelpers.mjs`** — shared module exporting `countWikiArticles`, `wikiMarker`, `simplePreflight`. Eliminates duplication across scenarioRunner, testPlanBuilder, depClassifierBuilder.
- **`qa-browser-test`: `writeScenarioMeta` / `verifyScenarioMeta`** — exported helpers in `runStage.mjs`. Orchestrator writes `scenario_meta_<id>.json` after each dispatch; `verifyScenarioMeta` marks scenario `degraded` when `fallback_used:true` and `ALLOW_FALLBACK` is unset.

### Changed
- **`qa-browser-test`: self-verifying wiki marker** — all three prompt builders (`buildScenarioPrompt`, `buildTestPlanPrompt`, `buildDepClassifierPrompt`) embed `<!-- WIKI_INJECTED: N articles -->`. Subagents grep for the marker during Preflight and abort if missing (detects paraphrased prompts).
- **`qa-browser-test`: agent preflight stanzas** — `qa-test-planner`, `qa-scenario-executor`, and `qa-test-reviewer` agent bodies prepend a standing `## Preflight (always run)` block.
- **`qa-browser-test/SKILL.md`: MANDATORY manifest forwarding contract** — new section documents the no-paraphrase requirement and post-dispatch `write-meta` CLI usage.
- **`qa-browser-test`: upgrade planner and executor to `claude-opus-4-6`** — both `qa-test-planner.agent.md` and `qa-scenario-executor.agent.md` upgraded from `claude-sonnet-4-6`.

### Fixed
- **`qa-test-reviewer.agent.md`: model typo** — `gpt-5.4` → `gpt-5`.
- **`qa-browser-test/workflowState.mjs`: schema comment** — documents the `meta` subfield load-at-display-time pattern (not persisted inline in `task.json`).

## [0.7.31.0] - 2026-04-16

### Added
- **`qa-plan-orchestrator`: journey synthesis table contract (C.2)** — new `## Journey Synthesis Table` section required in phase 4a output for `user_facing` features; preserved verbatim through phases 4b→6. New validators: `validateJourneySynthesisTablePresent` (phase 4a chain), `validateJourneySynthesisTablePreservation` (phases 4b, 5a, 5b, 6 chains). New helper `parseJourneySynthesisTableRows` is shared by both validators and reuses existing `getSection`.
- **`qa-plan-orchestrator`: artifact inventory enforcement (C.1/phase5a)** — phase 5a prompt now instructs agents to open `review_notes` with a `## Artifact Inventory` block; new `validateArtifactInventoryCoverage` validator wired into phase 5a chain ensures inventory sub-bullet count matches coverage-row count.
- **`qa-plan-orchestrator`: `--validators-only` eval mode (C.3)** — `npm run eval -- --validators-only --run-dir <path>` runs all `FINAL_VALIDATORS` against the highest-numbered `drafts/qa_plan_phase6_r<N>.md` without dispatching any agent. Exit 0 on pass, non-zero on any failure.
- **`qa-plan-orchestrator`: fixture staleness guard (C.5)** — `scripts/checkFixtureStaleness.mjs` + `npm run check:fixtures` detect when `qaPlanValidators.mjs` changes without a matching fixture update. `.fixture-baseline.json` seeded at this commit; `npm test` includes the staleness check.
- **`qa-plan-orchestrator`: BCIN-7289 eval fixtures committed (Step 1)** — input context artifacts and known-good `expected/drafts/qa_plan_phase6_r1.md` committed under `benchmarks/qa-plan-v2/fixtures/BCIN-7289/`. All 4 `FINAL_VALIDATORS` pass on the expected fixture.
- **`qa-plan-orchestrator`: eval orchestration docs (C.4)** — `benchmarks/qa-plan-v2/README.md` documents the interactive-orchestration constraint (SPAWN_MANIFEST requires attached AI orchestrator), the `--validators-only` headless mode, and known calibration limits.

### Changed
- **`qa-browser-test`: browser automation now uses `playwright-cli` skill** — subagent prompts reference the `playwright-cli` skill instead of the gstack HTTP browser daemon. Stages 6 and 7 no longer need a running browse daemon or scoped tokens. Install with `npm install -g @playwright/cli@latest && playwright-cli install --skills && playwright-cli install-browser`.
- **`setup`: installs `@playwright/cli` automatically** — fresh `bash setup` runs now include `playwright-cli install --skills` and `playwright-cli install-browser` after `npm install`.
- **`qa-browser-test`: env var renamed** — `GSTACK_BROWSE_HEADLESS=false` is now `QA_BROWSER_HEADLESS=false` (or `--no-headless` flag).
- **`qa-plan-orchestrator`: phase 4a prompt** — adds Journey Synthesis Table contract (user_facing only) with inline example row. +~400 chars.
- **`qa-plan-orchestrator`: phase 4b prompt** — adds canonical layer list (all 10 layers, explicit omission-is-failure rule), scenario-level plain-prose rule, and negative few-shot for bare `iOS`/`Android` tokens. +~500 chars.
- **`qa-plan-orchestrator`: phase 5a prompt** — adds completeness audit rule and `## Artifact Inventory` structural enforcement instruction. +~400 chars.
- **`qa-plan-orchestrator`: phase 6 prompt** — adds analog-gate indent-8 placement rule and negative few-shot. +~300 chars.
- **`qa-plan-orchestrator`: `validateJourneyTypeDiversity` flag** — `validateE2EMinimum` now accepts `requireJourneySynthesisTable: true` option (set by phase 6 validator chain for `user_facing` features). When flag is on and diversity <3 AND no table present → hard fail. When table present with N/A justifications → advisory warning.

### Fixed
- **`qa-plan-orchestrator`: journey-type regex false positives (C.2)** — `validateE2EMinimum` journey diversity check tightened from body-text scan to descriptor-line scan. Only lines whose leading text (before `:`) contains `Happy Path`, `Interruption`, or `Error Recovery` count as journey type signals. Eliminates false positives from scenario body text (e.g. "scenario where save completes successfully" no longer counts as a happy-path journey).
- **`qa-plan-orchestrator`: case-sensitivity bypass in rerun guard** — `syncTaskDraftState` normalizes `rerun_active_for_phase` to lowercase before comparison, closing a bypass where a mixed-case phase key could skip the guard.
- **`qa-plan-orchestrator`: path traversal in evidence_manifest.json** — `assertSafePath` guard added to `validateManifest` and `copyFixtures`; absolute paths and `..` traversal sequences are now rejected before any file copy.
- **`qa-plan-orchestrator`: `computeCodeHash` path traversal guard** — `evalFixtures.mjs` now calls `assertSafePath` for each entry in `source_files_hashed` before reading, preventing crafted manifests from reading arbitrary files outside the fixture directory.
- **`qa-plan-orchestrator`: null-field guard in `validateManifest`** — manifest entries with null, undefined, or empty `path` or missing `sha256` now produce structured failure messages instead of an opaque `TypeError` crash.
- **`qa-plan-orchestrator`: duplicate analog gate candidates** — `extractAnalogGateCandidates` now deduplicates by issue key; a defect mentioned in multiple Jira related-issues sections no longer creates multiple `analog_gate` rows that falsely block finalization.
- **`qa-plan-orchestrator`: `validateArtifactInventoryCoverage` zero-indent regex** — sub-bullet regex changed from `\s+` to `\s*` so inventory section headers at column 0 are counted correctly.
- **`qa-plan-orchestrator`: Jira-key parser missed digit-prefix projects** — `HEADING_RE` in `extractAnalogGateCandidates` now matches `[A-Z][A-Z0-9]+-\d+` to pick up keys like `QA2-123` and `CI12-45`. Aligns with the repo's canonical Jira-key regex used in `workflowState.mjs`.
- **`qa-plan-orchestrator`: `DEFECT_SECTION_RE` matched "Debug"** — section-heading regex now uses word boundaries (`\bopen defects?\b|\bdefects?\b|\bbugs?\b`). A section titled "Debug Log" no longer collects unrelated issues as defect candidates.
- **`qa-plan-orchestrator`: `assertSafePath` not Windows-safe and over-broad** — replaced `startsWith(base + '/')` + `includes('..')` with `path.relative()` containment check. Separator-safe on Windows; stops false-rejecting filenames that legitimately contain `..` as literal text (e.g. `archive..v2.mjs`).
- **`qa-plan-orchestrator`: eval harness drifted from production phase6** — `run-eval.mjs` now calls `validateFinalLayering(content, { minScenariosPerCanonical: 2, coverageLedger })` matching `runPhase.mjs:665`. Loads `context/coverage_ledger_<featureId>.json` when present. A "pass" in eval now matches a "pass" in production.

### Removed
- **`qa-browser-test/browseConnection.mjs`** — deleted (151 lines). Browse daemon lifecycle, token minting, and HTTP API reference are no longer needed.
- **`common.sh::check_browser_binary`** — removed. No binary to validate when using the playwright-cli skill.

## [0.7.30.0] - 2026-04-16

### Added
- **`qa-plan-orchestrator`: analog gate auto-population (Gap #1)** — `extractAnalogGateCandidates` in `coverageLedger.mjs` now parses `jira_related_issues_*.md` prose files for open defects (To Do, In Progress, Reopened) and populates the coverage ledger automatically. Previously the ledger shipped empty, making all analog-gate checks no-ops.
- **`qa-plan-orchestrator`: scenario density + coverage-ledger join (Gap #5)** — `validateFinalLayering` accepts `{ minScenariosPerCanonical, coverageLedger }` options. Enforces a minimum scenario count per canonical top layer and joins coverage-ledger rows against indent-8 (scenario-layer) bullets only, preventing name-drops in Out of Scope or prose notes from satisfying the gate.
- **`qa-plan-orchestrator`: journey-type diversity advisory (ARCH-2/ARCH-3)** — `validateE2EMinimum` emits an advisory warning when fewer than 3 of 3 journey types (happy path, interruption, error-recovery) are detected. All 23 validators now return `{ ok, failures, warnings }` and warnings are persisted to `run.advisories` (capped at 100) via new `appendAdvisory` helper.
- **`qa-plan-orchestrator`: eval harness** — `benchmarks/qa-plan-v2/run-eval.mjs` + `evalFixtures.mjs` + `generate-fixture.sh` provide a two-tier regression safety net: unit tests (< 5s, deterministic) + live-LLM eval against frozen evidence fixtures (< 10 min). `npm run eval` executes the full pipeline end-to-end.
- **`strategy-knowledge`: new wiki retrieval lib modules** — `wikiRetrieval.mjs`, `catalogBuilder.mjs`, `articleFrontmatter.mjs`, `indexRenderer.mjs`, `tagRegistry.mjs`, `wikilinkResolver.mjs`, `cmd-init.mjs`, `cmd-list.mjs`, `cmd-retrieve.mjs`, `cmd-scan.mjs`. Enables keyword search over `_catalog.json`, YAML frontmatter parsing/serialization with CRLF safety, inline array quoting, and catalog staleness detection.
- **`qa-browser-test`: wiki catalog bootstrap on first run** — `runStage.mjs` auto-runs `reindex` if `knowledge/_catalog.json` is missing during the `knowledge_retrieval` stage. Non-fatal try/catch with 30s timeout.

### Fixed
- **`qa-plan-orchestrator`: executable steps not validated on review phases (Gap #2)** — `validateExecutableSteps` now runs in `postValidatePhase5a` and `postValidatePhase5b`, catching camelCase token leakage through the review loop.
- **`qa-plan-orchestrator`: round counter inflation on rerun (Gap #3)** — `syncTaskDraftState` no longer applies `Math.max` elevation for the active rerun phase when `task.rerun_active_for_phase` is set. `task.latest_draft_path` is also frozen during rerun to prevent the orchestrator from being pointed at a stale filesystem draft.
- **`qa-plan-orchestrator`: honor-system quality delta (Gap #4)** — `validateQualityDelta` hard-fails when verdict is `accept` but before/after drafts are identical. Quoted rewrite claims that appear unchanged in both drafts emit advisory warnings.
- **`qa-plan-orchestrator`: partial Jira-key match in ledger join** — coverage ledger join now uses a suffix-guarded regex (`(?![0-9])`) instead of `String.includes`, preventing `PROJ-7` from falsely satisfying a check for `PROJ-77`.
- **`qa-plan-orchestrator`: overbroad defect title detection** — `DEFECT_TITLE_RE` changed from `/defect|bug/i` to `/\bdefect\b|\bbug\b/i`, preventing false-positive matches on words like "Debug" or "Buggy".
- **vitest: duplicate test discovery via `.claude/skills/` symlinks** — added `.claude/skills/**` to vitest exclude list, preventing symlinked test files from running twice (causing race conditions, false failures, and CJS/ESM conflicts).
- **confluence: REPO_ROOT resolution** — `run-confluence-publish.sh` now uses `git rev-parse --show-toplevel` instead of fragile relative path traversal that broke when invoked through symlinks.
- **daily-update: CLI entry-point guard** — `build_spawn_manifest.mjs` now uses `realpathSync` for symlink-safe path comparison, fixing silent no-op when invoked via `.claude/skills/` symlink path.
- **defects-analysis: CLI entry-point guard** — `notify_teams.mjs` now uses `realpathSync` for the same symlink-safe guard pattern.
- **`qa-browser-test` / `strategy-knowledge`: stage numbering corrected** — SKILL.md, `run.sh` log messages, and `--dry-run` docs now reflect the actual 9-stage pipeline (Stages 1–9, including knowledge retrieval and injection) after the deletion of the old Stage 2 (Prerequisite Analysis) in v0.7.29.
- **`strategy-knowledge`: path traversal in `cmd-compile.mjs`** — added `JIRA_KEY_REGEX` validation on `--run` argument before calling `compile()`, matching the guard already present in `rawCollector.mjs`.
- **`strategy-knowledge`: CRLF-safe frontmatter body extraction** — `articleFrontmatter.parse()` now skips a stray `\r` at the body boundary when files use Windows line endings.
- **`strategy-knowledge`: array element quoting in `serializeValue`** — elements containing commas are now double-quoted to prevent silent split on round-trip parse.
- **`knowledge/_retrieval.log.jsonl` gitignored** — runtime retrieval telemetry log is no longer committed; added to `.gitignore`.

### Changed
- **`strategy-knowledge`: article template dates are now dynamic** — `cmd-init.mjs` generates `created_at`/`updated_at` from `new Date().toISOString()` at scaffold time instead of a hardcoded date.
- **`strategy-knowledge`: staleness check error now surfaces as warning** — `wikiRetrieval.retrieve()` emits a `[catalog:stale-check-failed]` warning instead of silently ignoring errors during the staleness check.

### Removed
- **ppt-agent skill** — removed entirely (CJS test suite incompatible with repo ESM tooling, unused).

## [0.7.29.0] - 2026-04-16

### Added
- **`qa-browser-test`: LLM-driven dependency classifier** — new `depClassifierBuilder.mjs` + `qa-dep-classifier` agent (Read/Write only) replaces regex-based `dependencyClassifier.mjs`. Produces exact `standalone_files[]` + `strategy_objects[]` arrays with precise filenames and object names for downstream object creation.
- **`qa-browser-test`: standalone file creator** — new `standaloneFileCreatorBuilder.mjs` + `qa-standalone-file-creator` agent (Write only) generates actual test data files referenced in QA plans (e.g. test_5values.txt, sample.csv).
- **`qa-browser-test`: Markdown progress tracking** — new `progressMdWriter.mjs` emits `test_progress.md` (replaces `test_progress.json`). Review and Retry stages now read/update the Markdown file; execution stage reads from `context/qa_plan_input.md` via `parseQaPlan`.

### Fixed
- **`qa-browser-test`: Stage 4 subagent hang** — `outputDirInstruction.mjs` was injecting `mkdir -p` bash commands into test-planner and dep-classifier agent prompts. Those agents have Write-only tool access so Bash permission prompts caused indefinite hangs. Removed the helper; `mkdir -p` instruction now appears only in scenario executor prompts where Bash is available.
- **`qa-browser-test`: scenarios never dispatched in execution stage** — `parseQaPlan` output never sets `testable: true`, so `filterTestable()` always returned an empty array. Added explicit `.map(s => ({ ...s, testable: true }))` after parsing so all plan scenarios are eligible for dispatch.

### Changed
- **`qa-browser-test`: pipeline restructured to 7 stages** — init → test_plan → review → dependency_classification → object_creation → execution → learning. Dependency classification routes via 4 types: none / files_only / objects_only / files_and_objects.
- **`qa-browser-test`: qa-test-planner agent** — restricted to Read/Write tools only (no Bash) to prevent permission prompts from leaked mkdir instructions.
- **Removed**: `dependencyClassifier.mjs`, `objectManifest.mjs`, `outputDirInstruction.mjs`, `prerequisiteAnalyzer.mjs` and all corresponding tests (replaced by new LLM-driven builders).

## [0.7.28.0] - 2026-04-16

### Added
- **`qa-browser-test`: dependency classification layer** — new `dependencyClassifier.mjs` detects platform objects (dossiers, dashboards, reports, prompts) in QA plans using phrase-based regex patterns and classifies dependencies into 4 types: `none`, `files_only`, `objects_only`, `files_and_objects`. Pipeline automatically skips object creation when no platform objects are needed.
- **`qa-browser-test`: BCED-4945 format progress builder** — new `progressBuilder.mjs` generates test_progress.md with objects section at top, test data files, and test execution matrix. Supports in-place result updates during execution.
- **`qa-browser-test`: user prompting for missing platform config** — when dependency classification detects platform objects but no `--platform-config` is supplied, the pipeline writes `needs_user_input.json` and halts, prompting the user for object configuration.

### Changed
- **`qa-browser-test`: 8-stage pipeline** — added `dependency_classification` stage between `prerequisite_analysis` and `test_plan`. Object creation stage is now auto-triggered by classification (no `--create-objects` flag required).
- **`qa-browser-test`: test_plan.md deprecated** — subagent now produces test_plan.json only. test_progress.md (via progressTracker) is the single human-readable document.
- **`qa-browser-test`: progressTracker options object** — `initProgressFile` now accepts an options object `{ envInfo, dependencyType, prerequisites, scenarios }` for BCED-4945 format. Legacy positional call still works.

## [0.7.27.0] - 2026-04-16

### Fixed
- **`qa-browser-test`: subagent file writes now work in worktree mode** — prompt builders (`testPlanBuilder`, `scenarioRunner`, object creation) now receive the absolute output directory path and include `mkdir -p` instructions, so subagents write files directly instead of relying on vague "write to the output directory" instructions. New shared `outputDirInstruction.mjs` helper keeps the template DRY across 4 call sites.

### Changed
- **`qa-browser-test`: orchestrator contract updated** — SKILL.md now documents that subagents write output files directly to absolute paths. The orchestrator verifies files exist after spawn (retry guard still active). Error messages updated to match the new pattern.

## [0.7.26.0] - 2026-04-16

### Fixed
- **Upgrade check always skipped** — when a new version was available, the update prompt was silently bypassed and the task proceeded without asking. Preamble instruction across all 25 skill SKILL.md files now uses **BLOCKING REQUIREMENT** language that forces a user prompt before continuing.
- **False "up-to-date" after skipping upgrade** — `bin/qa-skills-update-check` wrote the throttle cache timestamp before the API call, so skipping an upgrade cached the result for 1 hour, making subsequent checks report "up-to-date" incorrectly. Cache is now written only when the version is confirmed up-to-date or the network is unavailable, never when an upgrade is available.
- **Injection script template updated** — `scripts/inject-telemetry-blocks.sh` now generates the stronger BLOCKING REQUIREMENT wording for newly injected skills.

## [0.7.25.0] - 2026-04-16

### Added
- **`qa-plan-orchestrator`: feature-scoped banned-token injection in Phase 4a/4b prompts** — `promptBuilders.mjs` now scans on-disk context artifacts (`confluence_design_*`, `jira_issue_*`, `jira_related_issues_*`) and `task.request_requirements` for camelCase identifiers and all-caps acronyms, then injects a "Do not use these verbatim" list into the subagent prompt. Subagents see the concrete list up front instead of discovering it through repeated validator rejections.
- **`qa-plan-orchestrator`: inline 3-level Out-of-Scope / Assumptions example in Phase 4b prompt** — the required structure (top-layer → subcategory → scenario → action steps) is now shown inline in the prompt, not just referenced in `phase4b-contract.md`.
- **`qa-plan-orchestrator`: explicit table schemas in subagent-quick-checklist.md** — Phase 5a "Review-notes" section now lists the 6-column Context Artifact Coverage Audit row format, 5-column Section Review Checklist, and 5-column Blocking Findings Resolution (with "none" marker and status-in-last-cell rule), plus a row-count self-check that counts `##` headings per source file. Phase 5b "Checkpoint checks" now shows the 5-column Checkpoint Summary row format with worked examples and the Advisory Checkpoint Resolution status-is-last-cell requirement.
- **`qa-plan-orchestrator`: Checkpoint Summary template in `references/checkpoints.md`** — filled-in example rows covering Checkpoint 1 through Checkpoint 17 plus the `supporting_context_and_gap_readiness` row so Phase 5b subagents have a concrete format to copy.
- **`strategy-knowledge`: `knowledgeInjector.mjs`** — programmatic wrapper around `collect` + `compile` with lazy default imports. `qa-plan-orchestrator` Phase 7 already dynamically imports this module; now the import resolves and the wiki auto-injection pipeline actually runs. Accepts `collectFn`/`compileFn` overrides for test isolation. Bundled with 5 unit tests covering empty-collect, successful compile, compile error propagation, thrown errors, and argument plumbing.

### Fixed
- **`qa-plan-orchestrator`: Phase 7 wiki auto-injection silently skipped** — `runPhase.mjs` imported `strategy-knowledge/scripts/lib/knowledgeInjector.mjs` which did not exist, so every Phase 7 run fell through to the advisory fallback (printing the manual `run.sh collect && compile` command) without ever updating the wiki. Creating the missing module restores the bidirectional wiki integration documented in SKILL.md. No change to `runPhase.mjs` required — the existing `{ compiled, error }` contract is preserved.

## [0.7.24.0] - 2026-04-15

### Added
- **`qa-browser-test`: prerequisite analysis layer** — new Stage 2 between Init and Test Plan that discovers test data files and platform objects referenced by QA plans. Scans step text for file patterns (e.g., "Prepare .xlsx file with 10,000 values"), copies pre-existing files from `qa-plan-orchestrator` output, generates missing .txt/.csv files, and writes a `prerequisites.json` inventory. Test plans now reference concrete file names instead of vague "Prepare file" steps.
- **`qa-browser-test`: 7-stage pipeline** — pipeline expanded from 6 to 7 stages: init → prerequisite_analysis → test_plan → review → object_creation → execution → learning. All stage numbering updated across SKILL.md, run.sh, and runStage.mjs.
- **`qa-browser-test`: `--platform-config` flag** — supply a JSON file with pre-resolved platform object info (URLs, accounts, object IDs) to skip interactive prompts during prerequisite analysis.
- **`qa-browser-test`: prerequisite-aware downstream stages** — test plan prompt injects prerequisite context so subagents reference files by name. Review rubric checks prerequisite references. Object manifest excludes standalone files. Progress file includes prerequisite status tables.
- **`qa-browser-test`: path traversal guard** — `writeTestDataFile` validates resolved paths with `startsWith()` check. `copyExistingFiles` handles ENOENT gracefully (missing source directory returns all files as failed, no throw).

## [0.7.23.2] - 2026-04-15

### Fixed
- **telemetry: 401 "Missing authorization header" on every remote POST** — Supabase Edge Functions reject requests without an `apikey`/`Authorization: Bearer` header, and both telemetry callers (`bin/qa-skills` `_record_telemetry` and standalone `bin/qa-skills-telemetry`) were POSTing with no auth header at all. Every event 401'd at the gateway before reaching the function. Both scripts now read `SUPABASE_ANON_KEY` and send it as both `apikey:` and `Authorization: Bearer` headers. When the var is unset, the previous no-auth POST is preserved for non-Supabase endpoints.
- **`.env.example`: commit the upstream `SUPABASE_ANON_KEY`** — the anon key is public by design (Supabase ships them in clients), so committing it means new setups work out of the box.
- **`README.md`: update telemetry setup** — the configuration example now shows the required auth env var alongside `QA_SKILLS_TELEMETRY_URL`.

## [0.7.23.1] - 2026-04-15

### Fixed
- **`qa-browser-test`: spawn retry guard** — when a subagent fails to write output files (test_plan.md/test_plan.json for test_plan stage, review_result.md for review stage), the pipeline now detects the missing output on resume, logs a debug entry to `debug.md`, and re-emits the spawn manifest. After 3 failed attempts, throws a clear error instead of looping forever. Prevents silent infinite retry loops when subagents lack write permissions.
- **`qa-browser-test`: SKILL.md orchestrator write responsibility** — clarified that the orchestrator (not the subagent) is responsible for writing output files, and documented the retry guard behavior and debug.md logging for failed spawns.

## [0.7.23] - 2026-04-15

### Added
- **`qa-plan-orchestrator`: `validateCanonicalLayerCompleteness`** — new Phase 4b post-validator that requires all 10 canonical top-layers to be present in the draft. For `feature_classification === 'non_user_facing'`, skips `EndToEnd` (matching `validateE2EMinimum`'s existing policy for justified omission), `i18n`, and `Accessibility`. The Phase 4b/6 `validateE2EMinimum` call now also reads `task.feature_classification` instead of hardcoding `user_facing`, so the non-user-facing justification branch actually fires. Left-shifts coverage gaps from the expensive Phase 5a review agent (~70% of BCED-4570's 170-min cost) to instant machine validation.
- **`qa-plan-orchestrator`: all-caps acronym detection** — `validateExecutableSteps` now flags `DOM`, `API`, `CSS`, `SDK`, `XSS` as implementation-heavy wording via word-boundary regex. Catches the BCED-4570 BF-4 class of "Inspect the DOM for..." steps. Case-sensitive so natural-language words (domain, capital, assess) don't false-match.
- **`qa-plan-orchestrator`: Wiki Knowledge Integration section in SKILL.md** — documents both the automatic read path (Phase 0 `loadRelevantKnowledge` → `context/wiki_knowledge_<FEATURE_ID>.md`) and the advisory write path (Phase 7 prints collect + compile commands). Surfaces the existing bidirectional integration that was previously invisible to Claude.
- **`qa-plan-orchestrator`: Phase 7 wiki ingest advisory log** — after `qa_plan_final.md` promotion, prints the `strategy-knowledge` collect + compile command to feed lessons back into the wiki.

### Removed
- **`qa-plan-orchestrator`: legacy knowledge-pack subsystem** — deleted `knowledge-packs/` directory, `knowledgePack{Loader,Resolver,Retrieval,RowNormalizer,Summarizer}.mjs`, the `knowledgePackResolver.test.mjs` suite, the `--feature-family` CLI flag, and the `@tobilu/qmd` dependency (fixes the P0 vitest resolution failure tracked in TODOS.md). Coverage ledger now writes empty skeletons since retrieval candidates are no longer sourced from packs. `task.feature_family`, `task.knowledge_pack_*`, and `run.knowledge_pack_*` state fields removed from `workflowState.mjs`; associated runtime-setup metadata and Phase 1 prompt notes stripped.
- **`@tobilu/qmd` dependency** — removed from `skills/qa-plan-orchestrator/package.json`; lockfile regenerated.

## [0.7.22] - 2026-04-15

### Added
- **`qa-browser-test`: browse daemon HTTP mode** — `runInit` now starts the gstack browse daemon at stage init and writes `context/browse_connection.json` with a scoped token. When the connection file exists, `runExecution` injects the HTTP API reference into scenario prompts instead of `$B` fallback commands. Daemon unavailability is non-fatal (falls back gracefully to `$B`).
- **`qa-browser-test`: SCENARIO_FILTER support** — `--scenario <ids>` CLI flag and `SCENARIO_FILTER` env var now filter execution to a comma-separated subset of scenario IDs. Previously parsed but never applied.
- **`qa-browser-test`: wiki knowledge integration** — `runInit` retrieves relevant operational articles from the local wiki knowledge base and writes `context/wiki_knowledge.md`. Both test plan builder and scenario executor consume this as an `UNTRUSTED` reference section.
- **`qa-browser-test`: NLG test plan steps** — `buildTestPlanPrompt` instructs the test plan subagent to write natural-language steps with selector hints rather than raw `$B` commands. Produces plans that read like human-written test cases.
- **`qa-browser-test`: review loop** — `runReview` now parses reviewer scores and resets `test_plan` + `review` stages to `pending` on FAIL (up to 3 iterations) before writing `review_feedback.md`. Previously all reviews passed unconditionally.
- **`qa-browser-test`: debug mode** — `--debug` flag and `DEBUG_MODE=true` env var enable structured `debug.md` output in the run directory covering init, wiki, browse daemon, review loop, and execution events.
- **`browseConnection.mjs`** — pure + I/O module for browse daemon lifecycle: `ensureBrowseDaemon`, `mintScopedToken`, `writeConnectionFile`, `readConnectionFile`, `buildBrowseApiReference`, `reconnectIfDead`.
- **`runStageReviewLoop.test.mjs`** — 3 subprocess integration tests covering FAIL→reset, max-iterations→proceed, and PASS→complete paths through `runReview`.

### Changed
- **`browseConnection.mjs`: shell injection fix** — `ensureBrowseDaemon` now uses `spawnSync` array form instead of `execSync` template string. Eliminates shell injection risk from `GSTACK_BROWSE_BINARY` values with spaces or metacharacters. ENOENT detection updated to use `result.error.code`.
- **`reviewRubrics.mjs`**: removed dead `testPlanText` parameter from `buildRewriteFeedback` signature and all call sites.
- **`debugLog.mjs`**: `sanitizeValue` now uses `includes()` instead of exact equality, preventing partial-match password leakage in debug output.
- **`learningCapture.mjs`**: internal cleanup only — `truncateLessons` is now a private function (not exported); `buildTestReport` and `buildKnowledgeArticle` removed (no production callers).
- **Removed unused exports**: `buildBatchPlan`, `buildBatchSummary` from `scenarioRunner.mjs`; `buildTestReport`, `buildKnowledgeArticle` from `learningCapture.mjs`. Corresponding unit tests removed.

### Fixed
- **`runStage.mjs`: symlink main guard** — `import.meta.url` is now compared against `realpathSync(process.argv[1])` instead of raw `process.argv[1]`. Fixes the main guard failing to fire when the script is invoked via a symlink (e.g., `.claude/skills/` mirror), causing all subprocess tests to silently produce no output.

## [0.7.21.1] - 2026-04-14

### Added
- **`strategy-knowledge` design plan** — complete architecture and implementation plan for a local wiki / vectorless RAG knowledge base. Captures domain and operational knowledge from qa-plan-orchestrator, qa-browser-test, and defects-analysis runs. Follows the Karpathy "LLM Knowledge Bases" pattern: raw output → LLM compile → wiki articles with `[[wikilinks]]` → keyword search retrieval. Zero new dependencies for retrieval.
- **Design detail document** — full technical specification covering module boundaries, data flow, article format, catalog schema, and consumer integration points.
- **Test plan** — 46 test scenarios covering CLI commands, edge cases, security (tar.gz path traversal, symlink rejection, LLM frontmatter injection), and the full collect → compile → reindex → retrieve pipeline.

## [0.7.21] - 2026-04-13

### Fixed
- **Telemetry edge function** — now accepts and stores optional `invocation_source` field (e.g., "skill-tool", "cli", "copilot"). Previously the edge function silently dropped this field even though `bin/qa-skills-telemetry` was sending it.
- **`.gitignore`** — added `telemetry.jsonl` as safety entry (file lives at `~/.qa-skills/telemetry.jsonl` outside the repo, but prevents accidental commits).

### Added
- **Universal telemetry hook in CLAUDE.md** — instructs AI agents (Claude Code and Copilot) to call `qa-skills-telemetry` after completing any skill invocation, including gstack skills. Bridges the coverage gap where only qa-skills-native SKILL.md epilogues were recording to the qa-skills Supabase.
- **Reference SQL migration** — `supabase/migrations/001_add_invocation_source.sql` documents the `ALTER TABLE` needed before deploying the updated edge function. Apply via Supabase dashboard SQL editor.
- **2 new Deno tests** — backward compatibility (POST without `invocation_source` → 204) and pass-through verification (`invocation_source` reaches the insert layer).

## [0.7.20] - 2026-04-13

### Changed
- **`setup`** — now links agents from `.github/agents/` into `~/.claude/agents/` as individual symlinks (mirrors existing skill linking). Includes idempotency, collision detection, and dead symlink pruning.
- **`install.sh`** — adds agent symlink creation to `~/.claude/agents/` during fresh installs.
- **`qa-skills link`** — replaced `~/.copilot/` bulk-directory symlinks with individual per-skill and per-agent symlinks into `~/.claude/skills/` and `~/.claude/agents/`. All linking now targets Claude Code exclusively.
- **`tests/qa-skills-link.sh`** — rewritten for `~/.claude/` targets with 14 assertions covering skills, agents, idempotency, correct symlink targets, and no `~/.copilot/` creation.

### Removed
- All `~/.copilot/` symlink creation. Linking targets `~/.claude/` only.

## [0.7.19] - 2026-04-13

### Added
- **`qa-browser-test` skill** — 6-stage pipeline that takes a QA plan (from `qa-plan-orchestrator`) and executes browser-based test scenarios using gstack's headless browser. Stages: init → test plan creation (subagent) → review (mandatory, 6 rubrics) → object creation (opt-in) → per-scenario execution with lesson propagation → learning capture. Supports `--resume` for interrupted runs, `--create-objects` for test data setup, and `--no-headless` for debugging.
- **Shared JSON I/O utilities** — Extracted `readJson`, `writeJson`, `fileExists`, `nowIso` from `qa-plan-orchestrator` into `lib/json-io.mjs` for reuse across skills. Backward-compatible re-exports in `qa-plan-orchestrator`.
- **4 subagent definitions** — `qa-test-planner` (converts QA plan to browser-executable steps), `qa-test-reviewer` (scores test plans against 6 weighted rubrics), `qa-object-creator` (creates test objects via browser), `qa-scenario-executor` (executes individual scenarios with recovery and lesson capture).
- **89 new tests** — Full TDD coverage across 9 modules: parseQaPlan, reviewRubrics, objectManifest, testPlanBuilder, learningCapture, progressTracker, workflowState, scenarioRunner, and json-io.

## [0.7.18] - 2026-04-13

### Added
- **Claude Code telemetry** — skills invoked via Claude Code's Skill tool now record telemetry events (duration, status, invocation source) to the same `~/.qa-skills/telemetry.jsonl` and Supabase endpoint as the CLI path. New `bin/qa-skills-telemetry` standalone script handles recording; every SKILL.md now has preamble (timestamp) and epilogue (telemetry call) blocks. Events include an `invocation_source` field (`"skill-tool"` vs `"cli"`) for analytics segmentation.
- **Telemetry injection script** — `scripts/inject-telemetry-blocks.sh` idempotently adds telemetry preamble/epilogue to all SKILL.md files. Detects existing preambles and injects the timestamp line without duplicating the update-check block.
- **Telemetry test suites** — 16 standalone unit tests (`tests/qa-skills-telemetry-standalone.sh`) and 7 E2E tests (`tests/qa-skills-telemetry-e2e.sh`) covering the full preamble-to-epilogue flow, schema sync with `_record_telemetry()`, graceful degradation, and log rotation.

## [0.7.17] - 2026-04-13

### Removed
- **`setup` no longer installs or runs uv** — Sections 4-5 (uv install + uv sync for Python skills) removed entirely. Setup is now Node-only. Python skills with `pyproject.toml` (e.g. `pptx`) require manual dependency management.
- **`qa-skills doctor` no longer checks for uv** — The uv dependency check that flagged `[MISSING]` is removed. Doctor now checks: nvm, node, quarto (optional), config/settings.json, and credentials.
- **`skills/ai-ppt-generator/` skill deleted** — Baidu AI PPT generator skill removed (9 files, ~88KB). No other skills depended on it.

### Added
- **Dead-symlink pruning in `setup`** — After linking skills into `~/.claude/skills/`, setup now prunes symlinks that point to nonexistent targets. Automatically cleans up removed skills on all machines after `git pull` + `bash setup`.

## [0.7.16] - 2026-04-13

### Changed
- **`fix-script-failure` browser support** — Phase 3 browser interactions now use gstack browse (`$B`) as the primary tool in Claude Code, with automatic fallback to VS Code MCP tools (`open_browser_page`, `read_page`, etc.) when `$B` is unavailable. Added a Browser Tool Detection section to SKILL.md with a full command mapping table. Updated all Phase 3 reference docs (login, navigation, step actions, playwright snippets) with dual-mode syntax.

## [0.7.15] - 2026-04-11

### Fixed
- **`setup` uv PATH bug** — uv installs to `~/.local/bin` but setup only added `~/.cargo/bin` to PATH, so `uv sync` would fail on fresh installs. Now adds both `~/.local/bin` and `~/.cargo/bin` to cover all uv versions.
- **`setup` crash on missing uv** — if uv is still not in PATH after install (e.g. corporate proxy, non-standard location), `uv sync` crashed the entire setup under `set -euo pipefail`, preventing `install.sh` from completing (including adding `qa-skills` to shell PATH). Now gracefully skips `uv sync` with a warning instead of aborting.

## [0.7.14] - 2026-04-11

### Added
- **Smart Node version detection in `setup`** — skips `nvm install` if a compatible Node (>=22) is already installed. Falls back to the compatible version found rather than repeating a failing `nvm use` call. Saves 30-90 seconds on every `bash setup` run when Node is already present.
- **Skill auto-linking in `setup`** — idempotently symlinks every `skills/<name>/` directory (that contains a `SKILL.md`) into `~/.claude/skills/` so Claude Code discovers them automatically. Reports linked / updated / skipped (real dir collision) counts. Safe to re-run.
- **`tests/setup.sh`** — 7 bash unit/integration tests covering Node version detection, `.nvmrc` floor guard, skill linking happy path, real-dir collision skip, idempotent re-run (no nesting), and SKILL.md filter. Single consolidated EXIT trap prevents temp dir leaks.

### Changed
- **`.nvmrc`** — pinned version lowered from `25` to `22` to match the Node floor (`>=22`), so developers on Node 22/23/24 benefit from the skip-install optimization without `.nvmrc` triggering a redundant install.
- **`package.json` + `skills/qa-plan-orchestrator/package.json`** — `engines.node` updated from `>=25` to `>=22` to match the new floor.
- **`CLAUDE.md`** — Node.js Environment section updated: minimum 22, prefer 25+, EOL dates clarified.
- **`README.md`** — install section notes that `setup` links skills into `~/.claude/skills/` for Claude Code discovery.

## [0.7.13] - 2026-04-10

### Added
- **`daily-update` skill** — generate a stats-driven daily activity update from Jira, Confluence, and GitHub in one command. Run `bash skills/daily-update/scripts/run.sh [YYYY-MM-DD] [--repo owner/repo]... [--materials /path] [--dry-run]`. Defaults to today (Asia/Shanghai timezone) with repos from `skills/daily-update/config/sources.json`.
- **Parallel data fetch** — Jira issues (with changelog transitions), Confluence pages (CQL-scoped to run date, not wall clock), and GitHub commits/PRs/reviews/comments fetched concurrently. Confluence failure is non-fatal; the GitHub fetch uses a resilient `gh_run()` helper with `if type == "array"` jq guards to prevent error payloads from corrupting output.
- **User-provided materials** — pass `--materials /path` to embed notes, meeting docs, or any text files into the LLM synthesis prompt (40 KB aggregate cap, 4 KB per file; binary files and symlinks excluded).
- **`daily-update-writer` agent** — `claude-sonnet-4-6` agent produces a Markdown report with a Key Metrics table, Highlights (with impact framing), Detailed Activity grouped by category, In Progress carry-forwards, and a Notes section from user materials.
- **Idempotent phases** — setup, fetch, build context, generate, and finalize are each tracked in `task.json`; re-running safely resumes from the last incomplete phase and guards against duplicate LLM spawns.
- **Configurable pagination** — override `GH_COMMITS_LIMIT`, `GH_PRS_LIMIT`, `GH_REVIEWS_LIMIT`, `GH_COMMENTS_LIMIT` per run.
- **`--repo` validation** — ad-hoc repos passed via `--repo` must match `owner/repo` format; invalid values exit immediately with a clear error.

## [0.7.12] - 2026-04-09

### Added
- **`qa-plan-orchestrator` CLI smoke tests** — two subprocess tests (`runPhaseCli.smoke.test.mjs`) guard against the silent-exit-0 regression: an unsupported phase triggers the error path (non-zero exit, no `task.json` written), and missing args test the arg guard directly. Both tests catch the stub regression without mocking anything.
- **CLAUDE.md minimum-mock guidance** — new `### Mocking` section under Test-Driven Development: mock only at system boundaries, never mock the module under test, prefer `spawnSync` subprocess smoke tests for CLI entry points over `vi.mock` on the entry module.

## [0.7.11] - 2026-04-09

### Fixed
- **`qa-plan-orchestrator` runPhase.mjs regression** — restored full phase runner from commit `05af8bd`. A prior commit had gutted the file to a 21-line stub that exported `runPhaseCli` but never invoked it when executed as a script, causing every phase to exit 0 silently with no state written and no SPAWN_MANIFEST emitted.

### Added
- **`qa-plan-orchestrator` run.sh `--confluence-url <url>` flag** — pass a seed Confluence page URL from the CLI. The URL is exported as `FQPO_SEED_CONFLUENCE_URL`, picked up by Phase 0, and written to `task.seed_confluence_url`, which triggers the confluence source-family agent in Phase 1. URL must be a valid `http/https` address; invalid values are rejected at startup.

## [0.7.10] - 2026-04-08

### Added
- **`qa-plan-orchestrator` Phase 4b** — subcategory cohesion rule: Phase 4b now keeps entire subcategories under one canonical top layer instead of splitting them. For example, "File Upload States" (WAITING, SUCCESS, ERROR, TIMEOUT, CANCELLED) stays under `Core Functional Flows` rather than having error states moved to `Error Handling / Recovery`. Em-dash variant subcategories (e.g., "File Type Validation — Supported Types" vs "— Unsupported Extensions") are treated as distinct and may still go to different top layers.
- **`qa-plan-orchestrator` Phase 4b** — standard QA checklist injection: Phase 4b now appends `Platform`, `Upgrade`, `UI Responsive`, and `Pendo` stub sections to every `user_facing` QA plan if not already covered by evidence-derived content. These sections ensure the QA team always tests platform compatibility, upgrade paths, responsive UI, and analytics tracking regardless of what source evidence mentions.
- **`qa-plan-orchestrator` Phase 5b Checkpoint 17** — new shipment-readiness checkpoint validates that all required standard QA checklist sections are present for `user_facing` features. Missing sections are treated as release blockers.
- **`references/standard-qa-checklist.md`** — new reference file defining required stub sections, applicability rules, and injection point for the standard QA checklist.

### Changed
- **`qaPlanValidators.mjs`** — `validatePhase4bCategoryLayering` and `validateFinalLayering` now accept `Platform`, `Upgrade`, `Pendo`, and `UI Responsive` as valid top-layer labels without requiring exception comments. These sections use stub format and are exempt from the subcategory+scenario structure requirement.
- **`qaPlanValidators.mjs`** — `REQUIRED_CHECKPOINTS` now includes Checkpoint 16 (i18n Dialog Coverage) and Checkpoint 17 (Standard QA Checklist Coverage).
- **`phase4b-contract.md`** — added Subcategory Cohesion Rule and Standard QA Checklist Sections guidance.

## [0.7.9] - 2026-04-08

### Changed
- **`qa-plan-orchestrator` phase 5a/5b** — advisory findings (AF-*) from phase 5a reviews and advisory checkpoints from phase 5b reviews are now **blocking**. Previously, only blocking findings (BF-*) gated the `accept` verdict; advisory findings were documented but never enforced, and reviews like BCED-4945 shipped with 4 unresolved advisory findings. Now `accept` is forbidden until every advisory finding has a terminal-status entry (`resolved`, `acknowledged`, or `accepted-risk`) in the delta artifact.
  - `qaPlanValidators.mjs` — `validateReviewDelta()` now requires `## Advisory Findings Resolution` to be present and all rows to carry terminal statuses. `validatePhase5aAcceptanceGate()` cross-references every AF-* id from `review_notes` against the delta to catch gaps. `validateCheckpointDelta()` adds the same gate for advisory checkpoints via `## Advisory Checkpoint Resolution`.
  - `review-rubric-phase5a.md` — renamed `## Non-Blocking Findings Resolution` → `## Advisory Findings Resolution`, added acceptance gate rule, and added table schema (columns, terminal/failing statuses). Old heading accepted by the validator for backward compatibility.
  - `review-rubric-phase5b.md` — added acceptance gate rule for advisory checkpoints (section already existed); rubric wording now matches what the validator enforces.

### Fixed
- **`qa-plan-orchestrator`** — validators now accept standard markdown `| cell | cell |` table rows in addition to the existing `- cell | cell` list-row format. Header rows (the row immediately before a `|---|---|` separator) are now correctly skipped — previously they were parsed as data rows, causing downstream status-value failures. Affects all audit tables: Context Artifact Coverage Audit, Section Review Checklist, Checkpoint Summary, Coverage Preservation Audit, Blocking Findings Resolution, Blocking Checkpoint Resolution.
- **`qa-plan-orchestrator`** — `hasContradictoryTokens()` no longer fires false positives on structurally identical scenario blocks. When token overlap between two blocks exceeds 80%, contradiction detection is skipped. Previously this caused 7 spurious Phase 4b re-validation rounds for blocks containing `enabled/disabled` or `open/close` in the same context.
- **`qa-plan-orchestrator`** — `validateReviewDelta` and `validateCheckpointDelta` now treat only the first `- ` bullet in `## Verdict After Refactor` / `## Final Disposition` as the disposition value. Narrative context bullets after the first line no longer fail validation as invalid dispositions.
- **`qa-plan-orchestrator`** — advisory finding rows now require a non-empty `resolution-summary` column (schema: `finding-id | resolution-summary | status`). Rows with only 2 cells are rejected. Advisory gate failure message now mentions both the current and legacy heading names.
- **`qa-plan-orchestrator`** — Phase 4a/4b prompt builders now include an explicit camelCase avoidance rule for leaf-level test steps (indent ≥ 8 spaces). Phase 4b prompt additionally enforces ≥50% token overlap when retitling scenarios from Phase 4a to preserve coverage traceability.
- **`qa-plan-orchestrator`** — `review-rubric-phase5a.md` and `review-rubric-phase5b.md` now document the required `output_file` completion step. Without writing to this path, the orchestrator re-spawns the review subagent on every resume cycle.
- **`bin/qa-skills-update-check` tests** — TC-01 and TC-04 were silently skipped by the 1-hour throttle cache when run after a real update check in the same session. Each test invocation now uses an isolated `QA_SKILLS_HOME` temp directory.
- **`qa-plan-orchestrator` `runPhase.mjs`** — created missing `runPhaseCli` CLI stub and proxy module (`scripts/test/runPhase.mjs`) required by a pre-existing committed test (`runPhase.test.mjs`).
- **`qaPlanValidators.mjs` blocking status validation** — latent double-error bug where a single bad blocking-finding status produced two failure messages (overlapping `badStatuses` + `allowedStatuses` checks). Replaced with a single `BLOCKING_TERMINAL` set check.

## [0.7.8] - 2026-04-08

### Fixed
- **`analyze-job-report` / `ci-batch-report`** — test failures with both an assertion error and a screenshot comparison error in the same run are now correctly classified as **Script error** instead of Image comparison. Previously, when a test failed an assertion check *and* triggered a Spectre screenshot diff in the same run, the assertion message was discarded and the failure was misclassified as an image comparison — leading to wrong verdicts, wrong actions, and misleading report justifications (e.g. TC76714 showing toolbar icon analysis instead of the real assertion failure message).
  - `parse-console.mjs` (`extractErrorMsg`) now scans all `- Failed:` lines in a run and returns the first non-screenshot error, falling back to the screenshot error only when no assertion error exists.
  - `report-columns.mjs` (`isImageComparisonFailure`) now requires both a `spectreUrl` **and** a screenshot-format `errorMsg` before classifying a failure as Image comparison — a `spectreUrl` alone is insufficient when the error message is an assertion failure.
  - `SCREENSHOT_ERROR_RE` is now a single shared export from `lib/report-columns.mjs` used by both the parser and classifier for consistent pattern matching.

## [0.7.7] - 2026-04-07

### Fixed
- **`android-jobs-analyze`** — image comparison analysis now correctly handles Jenkins HTML Publisher mismatch composite images. Previously the agent received `Baseline: (none)` and classified every comparison failure as `unknown`. Now the agent receives a `Mismatch image:` prompt explaining that the single image is a side-by-side composite — left side is the baseline (with red outline marking the mismatch region), right side is the actual test result — and produces a meaningful verdict.

## [0.7.6] - 2026-04-07

### Added
- **`android-jobs-analyze`** — `task.json` progress file written incrementally to the run directory alongside `run.json`. Tracks per-job download status (`pending` → `downloaded` / `no_images`) so a mid-phase-2 crash leaves a readable trail of what completed. After phase 3 the status flips to `awaiting_agents` with a `verdicts_expected` count. After `--resume` consolidation the status is set to `done` with a `completed_at` timestamp.
- **`android-jobs-analyze`** — `task-tracker.mjs` pure module with `createTask`, `updateJob`, and `computeSummary` — all functions are deterministic with no I/O, fully covered by 16 unit tests.

## [0.7.5] - 2026-04-07

### Fixed
- **`android-jobs-analyze`** — image downloads now use the Jenkins HTML Publisher report (`HTML_20Report/result.html`) instead of the Jenkins artifacts API, which was never correct since mismatch screenshots are not stored as Jenkins artifacts. Images are fetched from `HTML_20Report/mismatch/{testName}/{imageIndex}.png` by parsing the report HTML with `parseHtmlMismatchImages`.
- **`android-jobs-analyze`** — `testName` values from the HTML report are sanitized before use in both filenames and URLs to prevent path traversal and URL injection.
- **`android-jobs-analyze`** — duplicate `(testName, imageIndex)` entries from the HTML report are deduplicated before download to prevent silent file overwrites.
- **`android-jobs-analyze`** — all fetch calls now include a 30-second timeout via `AbortSignal.timeout(30_000)`.

## [0.7.4] - 2026-04-07

### Added
- **`android-jobs-analyze` skill** — fetches all failing jobs from a Jenkins view, downloads PNG screenshots (baseline/actual), spawns one `android-image-comparison-reviewer` agent per image pair in parallel, then consolidates verdicts into a structured Markdown report with six sections: Real Failures, Intentional Changes, Needs Human Review, False Alarms, No Images Captured, and an Overview table.
- **`android-image-comparison-reviewer` agent** — Android-specific image comparison agent (claude-haiku-4-5) with rubrics for real failures (crash dialogs, missing UI elements, blank screens), false alarms (timestamps, system UI, anti-aliasing), intentional changes (brand updates, deliberate layout shifts), and unknown verdicts.
- **`lib/validate-report.mjs`** — shared markdown table validation and auto-fix module, moved from `skills/ci-batch-report/` to `lib/` so both `ci-batch-report` and `android-jobs-analyze` can reuse it.

### Changed
- **`ci-batch-report` validate-report import** — updated import path to `../../../lib/validate-report.mjs` after the module was promoted to shared lib.

## [0.7.3] - 2026-04-07

### Added
- **Notification banner** — every `qa-skills` command now shows an update-available banner when a newer version is on `main`. Suppressed in CI (`CI=true`) and with `QA_SKILLS_QUIET=1`. Check is throttled via a 1-hour cache at `~/.qa-skills/.update-check-ts` to avoid hitting the GitHub API on every keystroke.
- **`qa-skills telemetry`** — new command to manage opt-in anonymous usage telemetry. Subcommands: `on`, `off`, `status`, `show` (last 20 events), `preview` (what the next event would look like), `stats` (top skills, status breakdown, total count).
- **`qa-skills stats`** — shorthand for `qa-skills telemetry stats`.
- **Supabase edge function** (`supabase/functions/telemetry/index.ts`) — Deno edge function that receives telemetry events via HTTP POST and writes them to a Supabase `telemetry` table. Validates required fields; returns 204 on success, 405 for non-POST, 400 for bad JSON or missing fields.
- **Telemetry consent in `qa-skills setup`** — interactive prompt asks whether to enable telemetry; writes `QA_SKILLS_TELEMETRY` and `QA_SKILLS_TELEMETRY_URL` to `.env`. Skipped in CI.

### Changed
- **`.env` sourced at top level** — `bin/qa-skills` now sources `.env` at the top of the script so `QA_SKILLS_TELEMETRY` and other vars are visible to all subcommands, not just `doctor`.
- **`base64 --decode` portability** — `bin/qa-skills-update-check` now uses `base64 --decode` (works on both macOS BSD and GNU/Linux). The previous `-d` flag caused the update banner to silently never fire on macOS.
- **`_run()` skill name validation** — rejects skill names that don't match `^[a-zA-Z0-9_-]+$` to prevent JSON injection into telemetry events.
- **`curl` uses stdin** — telemetry remote push uses `printf '%s' "$event" | curl --data-binary @-` instead of `-d`, avoiding process list exposure of the JSON payload.

### Fixed
- **`date +%s%3N` macOS crash** — replaced with a `python3` millisecond fallback (`_ms()` helper) that works correctly on both BSD and GNU date.
- **`set -e` propagation** — `_record_telemetry` uses `|| true` on all write operations so a disk-full or permission error never aborts the parent `_run()`.
- **Log rotation** — `telemetry.jsonl` is capped at 10,000 lines via atomic `mktemp`+`mv` rotation to prevent unbounded growth.
- **Background curl `disown`** — telemetry remote push uses `& disown` so the background job isn't killed by SIGHUP when the terminal closes in CI.

## [0.7.2] - 2026-04-03

### Added
- **`employee-review` skill** — new Claude Code skill at `.claude/skills/employee-review/SKILL.md`. Automates annual Workday performance review workflow: imports browser cookies, navigates to the review URL, discovers form structure, gathers evidence from GitHub PRs and Jira tickets, drafts comments per question, waits for user approval, then fills the form field by field. Output saved to `output/employee-review/<date>/`.
- **`.claude/skills/` tracked in git** — updated `.gitignore` to track `.claude/skills/` while keeping `settings.local.json` private, so project-level Claude Code skills can be synced to GitHub.

## [0.7.1] - 2026-04-03

### Added
- **`validate-report.mjs`** — new Phase 5 for `ci-batch-report`: validates consolidated report markdown table formatting after generation. Auto-fixes missing blank lines before tables (validate → fix → recheck loop, up to 3 iterations). Non-blocking: unfixable issues are logged as warnings, not failures.

### Fixed
- **`ci-batch-report` table rendering** — failure tables were generated with only one newline after the Base URL list item, causing them to render as plain text in some markdown viewers. Fixed `buildFailuresTable()` to emit `\n\n` (blank line) before the table header.

## [0.7.0] - 2026-04-02

### Added
- **`qa-skills link`** — new CLI command that creates `~/.copilot/skills` → `skills/` and `~/.copilot/agents` → `.github/agents/` symlinks, registering all skills globally for GitHub Copilot Chat. Uses `ln -sfn` to prevent macOS symlink-dereference on re-run. Creates `~/.copilot/` with mode 700 if absent.
- **`skills/qa-skills-upgrade/SKILL.md`** — new inline upgrade skill invoked by the update preamble; prompts user to upgrade now (A) or skip (B) when `UPGRADE_AVAILABLE` is detected.
- **Update preamble** added to 5 primary skills (`qa-plan-orchestrator`, `fix-script-failure`, `analyze-job-report`, `ci-batch-report`, `fix-batch`) — runs `qa-skills-update-check` and routes to `qa-skills-upgrade` if a new version is available.
- **`tests/qa-skills-link.sh`** — 12 bash unit tests for `qa-skills link` (symlink creation, agents symlink, directory creation, re-run idempotency, no spurious nested symlinks, mode 700).
- **`tests/qa-skills-update-check.sh`** — 5 bash unit tests for `qa-skills-update-check` (gh not installed, gh auth expired, URL escape hatch).

### Changed
- **`jira-env.sh` `load_jira_env()`** — skips `.env` file loading when both `JIRA_API_TOKEN` and `JIRA_BASE_URL` are already exported, avoiding credential clobbering in shared environments.
- **`jira-env.sh` `jira_env_file()`** — added `${QA_SKILLS_HOME:-$HOME/.qa-skills}/.env` as 3rd fallback, so credentials in `~/.qa-skills/.env` are found even when the skill is invoked from an unrelated repo.
- **`lib/env.mjs` `loadDotenv()`** — falls back to `${QA_SKILLS_HOME:-$HOME/.qa-skills}/.env` when the local `.env` is absent, matching `jira-env.sh` resolution order.
- **`bin/qa-skills-update-check`** — uses `gh api` by default to fetch `VERSION` from the private GitHub repo; falls back silently when `gh` is absent or unauthenticated. `QA_SKILLS_REMOTE_VERSION_URL` env var remains as an escape hatch for forks.
- **`README.md`** — documents `jira-cli` and `confluence-cli` prerequisites (items 4–5 in quickstart), replaces the 10-line manual symlink block with `qa-skills link`, and documents `QA_SKILLS_REMOTE_VERSION_URL`.

## [0.6.2] - 2026-04-03

### Fixed
- **`fix-script-failure` iteration counter** — `phase4.sh` and `phase2.sh` now derive the current iteration from `history | length` instead of the `.current` field. Previously, `phase4.sh` incremented `.current` on every FAIL path even without a new fix plan, causing false ESCALATION and incorrect CONFIRM_REVERT targeting (e.g., TC99505_02 showed `current:3` with only 1 history entry). The `.current` field is now semantically inert and no longer mutated.
- **`fix-script-failure` WDIO_CMD** — The wdio-verify command now sources NVM, uses `./node_modules/.bin/wdio run` directly (instead of `npm run wdio`), and passes `--tcList` and `--grep` using the sanitized `safeTc` field. `NODE_VERSION` and `SPEC_KIND` are configurable via env var or `~/.qa-skills-config.json`.
- **`fix-script-failure` product issue "no" path** — When a user denies a `POSSIBLE_PROD_ISSUE`, the skill now continues to Phase 3 step 6 (apply fix) → Phase 4 verification, instead of dead-ending. The product issue rubric now covers both element-absent and behavior-mismatch cases.
- **`fix-script-failure` CONFIRM_REVERT display** — The attempt counter now uses `${iter_max}` instead of the hardcoded `/3`, matching the actual configured max.

### Changed
- **`fix-script-failure` fix-learnings.jsonl** — On PASS, `phase4.sh` now writes a minimal tombstone entry (`{ts, tcId, errorType, _enriched: false}`) instead of a 5-field shell-generated record. The agent enriches it post-PASS with full rationale, rootCause, recognitionTip, and generalizability fields.
- **`fix-script-failure` SKILL.md** — Added `## Configuration` section documenting `~/.qa-skills-config.json` schema (`wdioRoot`, `nodeVersion`, `specKind`).

## [0.6.1] - 2026-04-02

### Changed
- **`fix-script-failure` SKILL.md** — restructured into explicit Phase 1/2/3/4 sections for readability. Phase 3 now documents a direct wdio run (reading `WDIO_ROOT` from `~/.qa-skills-config.json`) alongside MCP browser verify, giving two independent signals on actual UI state. Fixes wdio snippet to use conditional `--baseUrl`, no `specs/regression/` prefix on `--spec`, and error guards for missing config and failed `nvm use 20` (aligns with phase4.sh). Signal Handling moved to a reference appendix at the bottom.
- **`fix-script-failure/scripts/spawn_from_manifest.mjs`** — deleted. No test files imported it; `runSubagent()` is called directly in SKILL.md.

## [0.6.0] - 2026-04-02

### Added
- **`fix-script-failure` — script-driven refactor** — converted from a monolithic SKILL.md to the `defects-analysis` script-driver pattern with 4 bash phases + orchestrate.sh + spawn manifests.
  - `scripts/orchestrate.sh` — drives phase1→phase2, handles all signals (SPAWN_MANIFEST, CONFIRM_SPEC_CHANGE, CONFIRM_REVERT, SERVICE_UNAVAILABLE, ESCALATION_CHOICE); supports `--batch` and `--iteration N` re-entry flag for retry cycles.
  - `scripts/phase1.sh` — init.json + iteration.json + branch setup; single mode reads report.md; batch mode uses TC_ID/SPEC_FILE/ERROR_MSG/BASE_URL env vars; SAFE_TC sanitization.
  - `scripts/phase2.sh` — builds SPAWN_MANIFEST for `wdio-fix-planner`; post-spawn validates all 8 required fields (errorType, strategy, targetFile, locatorSnippet, oldValue, newValue, rationale, confidence); handles sentinels (`<VERIFY_IN_BROWSER>`, `<INSPECT_IN_BROWSER: ...>`); appends to iteration.json history.
  - `scripts/phase4.sh` — builds SPAWN_MANIFEST for `wdio-verify`; pre-parse global keywords (TIMEOUT/ECONNREFUSED before sectional parse); routes PASS/FAIL/LOGIN_ERROR/SERVICE_UNAVAILABLE/TIMEOUT; writes `references/fix-learnings.jsonl` on PASS; ESCALATION_CHOICE after 3 failed iterations with full attempt history.
  - `scripts/update_progress.sh` — atomic progress.json updates; no-op if PROGRESS_JSON unset; injection-safe via `jq --arg`/`--argjson`.
  - `scripts/spawn_from_manifest.mjs` — thin wrapper over `lib/spawn-from-manifest.mjs` with fix-specific test stubs.
- **`wdio-fix-planner` agent** (`.github/agents/wdio-fix-planner.agent.md`) — new Sonnet subagent that diagnoses WDIO failure root cause and outputs structured fix plan with `locatorSnippet` for robust edit targeting; 3 few-shot examples.
- **`references/fix-rubrics.md`** — heuristic error-pattern → diagnosis table for `wdio-fix-planner`; DOM-absent → POSSIBLE_PROD_ISSUE decision path; confidence thresholds; sentinel usage guidance.
- **`references/fix-learnings.jsonl`** — runtime log of successful fixes (errorType, strategy, targetFile, ts); populated by phase4.sh on PASS.
- **40 tests** — full TDD coverage: bash unit tests for update_progress.sh (9) and phase1.sh (16); vitest tests for phase2.sh (6), phase4.sh (7), and end-to-end iteration loop (2).

### Changed
- **`wdio-verify` agent** — added pre-parse global keyword scan before sectional parse; LOGIN_ERROR and SERVICE_UNAVAILABLE detection patterns; sectional parse writes only `--- Failed Summary ---` / `--- Failed Detail ---` sections; 4 few-shot examples.
- **`fix-script-failure` SKILL.md** — simplified to: invoke orchestrate.sh, handle 6 signal types, Phase 3 browser+apply instructions with reference table; all phase logic moved to scripts.

## [0.5.0] - 2026-04-01

### Added
- **`fix-batch` skill** — new batch orchestrator that reads a `ci-batch-report`
  `progress.json`, picks the first pending failure, creates or reuses a shared
  git worktree in the `web-dossier` repo, runs `fix-script-failure` for that TC,
  updates `progress.json`, and outputs a ready-to-paste next-session handoff prompt.
  Supports stale `in_progress` recovery (entries stuck >30 min are re-queued),
  zero-pending early exit, and three-way worktree creation (handles existing
  worktree, branch-only, and neither cases).
- **`wdio-verify` agent** — lightweight Haiku subagent that runs a single WDIO test
  case and reports exactly one of PASS / FAIL (with last 20 lines) / TIMEOUT.
  Spawned by `fix-script-failure` Phase 6 with a fully-resolved command (no
  template variables in the agent definition itself).

### Changed
- **`fix-script-failure` skill** — broadened from element-not-found only to all
  WDIO failure types: label/element changed, text mismatch, assertion failure, and
  regex mismatch. Added Phase 6 (verify fix via WDIO replay with up to 3 retry
  cycles, reverting the spec before each retry) and Phase 7 (commit + push in batch
  mode, skipped in single-report mode). Phase 2 now resolves `mstrUser` before
  Phase 3 runs so verification works even when Phase 3 is skipped. Reference
  sections consolidate browser action mappings, API curl setup, Playwright snippets,
  and credentials lookup at the bottom of the file.

## [0.4.3] - 2026-04-01

### Fixed
- **`ci-batch-report` — Base URL now appears in consolidated report** — each failed job section in the report now shows the app URL under test. Previously `metadata.json` (written by `analyze-job-report`) contained `baseUrl` but `consolidate-reports.mjs` never read it, so the field was always blank.
- **`ci-batch-report` — Script Fixes counter no longer always 0** — the stat previously filtered for the literal verdict string `'fix_script'`, which no failure ever has. It now uses `resolveAction()` from `lib/report-columns.mjs`, matching the real derived action.
- **`ci-batch-report` — `progress.json` no longer always empty** — same wrong filter caused the `jobs` array to always be empty. The output now uses per-failure entries (renamed to `failures`) and `schema_version: 2`, with each entry containing `base_url`, `tc_id`, `job`, `spec_file`, `justification`, and `status: 'pending'`.

## [0.4.2] - 2026-04-01

### Added
- **`lib/report-columns.mjs`** — shared column resolvers (`resolveVerdict`, `resolveAction`, `resolveSpectreLink`, `buildFailureRow`, `TABLE_HEADER`) now live in one place, used by both `analyze-job-report` and `ci-batch-report`.
- **`regenerate-report.mjs`** (`analyze-job-report`) — you can now regenerate `report.md` from `metadata.json` + `final-failures.json` after the orchestrator updates verdicts. Reports show real verdicts instead of "Unknown".
- **`--skip-not-found` flag** (`ci-batch-report`) — pass `--skip-not-found` to continue even when some jobs weren't found for the requested version. Without it, the run stops and lists missing jobs so you can verify the version string first.

### Fixed
- **`ci-batch-report` — missing `--version` now shows clear usage** — instead of a generic error, you get usage text, an example command, and next steps.
- **`ci-batch-report` — missing `jobs.json` fails fast with a clear message** — no more crash deep inside a Jenkins call. The script exits immediately and points you to `jobs.example.json`.
- **`ci-batch-report` — placeholder Jenkins URLs caught at startup** — if any URL in `jobs.json` still has `your-jenkins-host` or `example.com`, the run stops before touching Jenkins. No more silent failures from a forgotten config.
- **`ci-batch-report` — not-found jobs stop the run by default** — after resolving builds, any job not found for the requested version causes a stop with a list of what's missing. Use `--skip-not-found` to override.
- **`ci-batch-report` — consolidated report failure table now shows all 7 columns** — TC ID, Spec File, Failure Type, Verdict, Action, Justification, Spectre Link. Previously only TC ID and verdict appeared.
- **`analyze-job-report` — report now reflects real verdicts after orchestrator runs** — `metadata.json` written at run start, orchestrator calls `regenerate-report.mjs` after updating verdicts, so the final report has real classifications instead of placeholder text.
- **`update-spectre-baselines` — `uid` preserved in error entries** — previously `uid: null` for any failed POST. Now `uid` is extracted before the request so audit entries are always traceable, even when the update fails.

### For contributors
- **`orchestrate.mjs` — now testable via exports** — `parseArgs` and `shouldStopForNotFoundJobs` are exported pure functions; `main()` is guarded with `import.meta.url` to prevent it running on import during tests.

## [0.4.1] - 2026-04-01

### Added
- **README: CI failure analysis pipeline** — documented the `/ci-batch-report` → `/analyze-job-report` → `/fix-script-failure` pipeline with usage examples, required args, and jobs.json bootstrap instructions.
- **README: Cross-repo symlink setup** — added "Using CI skills in another repo" section with a guarded `ln -sf` script that links `skills/` and `.github/agents/` into a target repo.
- **Release notes: Available Skills list** — `release.yml` now appends a `## Available Skills` section to every GitHub release body, auto-generated from each skill's `SKILL.md` front matter.

### Changed
- **`ci-batch-report` SKILL.md** — corrected version format example (`11.6.0400.0117`) and added `/jenkins update jobs.json` bootstrap prompt for generating `jobs.json`.

## [0.4.0] - 2026-04-01

### Added
- **`ci-batch-report` skill** — run `analyze-job-report` for every job in a `jobs.json` config in parallel, then consolidate all results into a single `consolidated-report.md` and a `progress.json` tracking file for fix-script-verdict jobs. Invoke with `bash skills/ci-batch-report/scripts/run.sh --version 11.60400.0106`.
- **`--dry-run` mode** — resolve all Jenkins builds and print their status without spawning any subagents.
- **`--resume <dir>` mode** — skip phases 1-2 and consolidate from an existing run directory, useful after subagents complete.
- **`ci-batch-report-analyzer` subagent** — dedicated agent definition (`.github/agents/ci-batch-report-analyzer.agent.md`) that handles `ORCHESTRATOR_ACTION` vision analysis and updates `final-failures.json` with real verdicts.
- **`lib/jenkins-auth.mjs`** — shared pure functions for Jenkins URL parsing (`parseJenkinsJobUrl`) and credential resolution (`resolveJenkinsAuth`), extracted from `analyze-job-report` and reused across skills.

### Fixed
- **`analyze-job-report` — jenkins-auth functions now live in shared lib** — `parseJenkinsJobUrl` and `resolveJenkinsAuth` extracted to `lib/jenkins-auth.mjs`; build number NaN guard uses `Number.isNaN` (not falsiness) so build #0 is handled correctly; URL comparison in auth resolution moved out of catch block to avoid fragile error-message matching.
- **defects-analysis integration test timeout** — release coordinator flow test now has a 120s per-test timeout (was using the global 30s default and flaking).

## [0.3.7] - 2026-03-31

### Fixed
- **`generate-report` — Spectre link now includes numeric fragment anchor** — `resolveSpectreLink` previously stripped the URL fragment entirely, showing `[view](http://...runs/887)`. It now preserves the numeric ID as a fragment anchor: `[view](http://...runs/887#6382336)`. The `test_` prefix is stripped so the anchor matches what Spectre renders in its HTML while producing a cleaner URL.
- **`spawnAgents` test — regression guard no longer hangs in CI** — the non-orchestrator mode test was unintentionally invoking the real `claude` CLI (because `detectBridge()` finds `claude` on `PATH`) causing a 30-second timeout. Changed `beforeEach` to `SPAWN_BRIDGE=stub` so the test completes instantly.

## [0.3.6] - 2026-03-31

### Added
- **`analyze-job-report` — auto-update Spectre baselines for intentional UI changes** — when the vision AI determines a visual regression is an intentional product change (new feature, redesign), the report now shows verdict "Intentional change" / action "update baseline". The orchestrator is instructed to run `update-spectre-baselines.mjs <run-dir>` which POSTs to `POST /tests/:uid` on the Spectre service to update each affected baseline image, then writes `baselines-updated.json` as an audit trail.
- **`update-spectre-baselines.mjs`** — new CLI module: reads `final-failures.json`, POSTs to Spectre for every `update_baseline` verdict, retries once on 5xx, supports `SPECTRE_API_TOKEN` Bearer auth, and enforces an SSRF guard via `SPECTRE_BASE_URL`.
- **`final-failures.json` artifact** — `analyze-job-report.mjs` now writes this file after the vision step so the CLI can read verdicts from disk.
- **`update_baseline` verdict** — added to the agent contract (`image-comparison-reviewer.agent.md`), verdict schema in `generate-manifest.mjs`, freetext regex in `spawn-bridge.mjs`, and report resolvers in `generate-report.mjs`. Mixed-case variants (e.g. `Update_Baseline`) are normalized.
- **`extractSpectreTestUid`** exported from `fetch-spectre.mjs` — pure function extracting numeric UID from Spectre URL fragment; includes path-traversal guard (digits-only validation).

## [0.3.5] - 2026-03-31

### Fixed
- **`analyze-job-report` — image failures no longer hidden by script errors** — when a TC has multiple retry runs and an earlier run failed with an image comparison (Spectre URL), but the final run failed with a plain script error (no URL), the Spectre URL was silently dropped. `extractRunDetails()` now reverse-scans failing run sub-blocks so the most recent run with a Spectre URL is always captured, while `errorMsg` still comes from the last run.

## [0.3.4] - 2026-03-31

### Added
- **`lib/spawn-from-manifest.mjs`** — unified spawn entry point extracted from three per-skill copies; single source of truth for `buildSpawnTask`, `parseCliArgs`, `stubContentFor`, `runFromManifest`, `runCli`
- **`buildImagePairRequest`** in `skills/jenkins/scripts/analyze-image.mjs` — pure function building an orchestrator manifest entry for image comparison; replaces I/O-heavy `analyzeImagePair`

### Changed
- **`lib/spawn-bridge.mjs`** — removed `api`, `copilot` bridges and all vision helpers (`callBridgeVision`, `callAnthropicAPIVision`, `callOpenAICompatVision`, `resolveGitHubToken`); `detectBridge` now returns `claude | codex | stub` only; explicit error thrown when `api` or `copilot` is requested
- **`skills/jenkins/scripts/analyze.mjs`** — replaced direct vision API calls with manifest-based spawn via `runFromManifest`; emits `SPAWN_ORCHESTRATOR:` signal and exits when `SPAWN_BRIDGE=orchestrator` so the agent handles subagent dispatch natively
- **`skills/analyze-job-report/scripts/analyze-job-report.mjs`** — removed non-orchestrator fallback branch; only orchestrator path remains
- **Per-skill `spawn_from_manifest.mjs`** wrappers (`defects-analysis`, `single-defects-analysis`, `qa-summary`) now re-export from `lib/spawn-from-manifest.mjs`; `defects-analysis` keeps a custom `stubContentFor` for report-path-specific stub content
- **Agent definition** `.github/agents/image-comparison-reviewer.agent.md` — schema aligned to `parseClassification` expectations (`classification`/`confidence` float/`reasoning`/`diffDetails` instead of `verdict`/`reason`/`confidence` string)
- **`CLAUDE.md`** — Spawn Bridge and Spawn Subagent Pattern sections updated: orchestrator is the only production bridge; `lib/spawn-from-manifest.mjs` is the unified entry
- **SKILL.md files** (jenkins, single-defects-analysis, rca, defects-analysis, qa-plan-orchestrator, analyze-job-report) — replaced `SPAWN_BRIDGE=api/copilot` examples with `SPAWN_BRIDGE=orchestrator`

### Removed
- Per-skill bridge detection logic and api/copilot bridge variants
- `analyzeImagePair` from `skills/jenkins/scripts/analyze-image.mjs`
- Vision bridge tests from `lib/tests/spawn-bridge.test.mjs` (~50 tests removed; 16 new spawn-from-manifest tests added)

## [0.3.3] - 2026-03-31

### Added
- **`analyze-job-report` skill** — new end-to-end CI failure analysis workflow
  - Given a single Jenkins job URL, fetches the console log and parses TC failures from `Failed Summary` / `Failed Detail` sections (always uses the last occurrence, safe for retried builds)
  - Downloads Spectre image comparison screenshots (baseline, actual, diff) for visual failures
  - Runs vision analysis to classify each image failure as `false_alarm` or `real_failure`
  - Produces a markdown report table with TC ID, spec file, failure type, verdict, recommended action, justification, and Spectre link
  - `parseJenkinsJobUrl`: handles nested folder paths, `/view/<name>` prefixes, percent-encoded segments
  - `resolveJenkinsAuth`: two-pass lookup — URL origin match first, then `JENKINS_DEFAULT_CI` catch-all fallback
  - Safety: console log capped at 50 MB, Spectre fetches limited to 5 concurrent, TC block boundaries use exact `[TC<N>_/-<name>]` regex to prevent false cuts
  - `fetchSpectreImages`: non-network errors re-thrown so programmer bugs surface; network/timeout errors return unavailable gracefully

### Changed
- `single-defects-analysis`: PR analysis now uses `spawn_from_manifest.mjs` + `lib/spawn-bridge.mjs` instead of a local stub, enabling real LLM analysis via claude/codex modes
- `single-defects-analysis`: `SPAWN_BRIDGE=orchestrator` is now the canonical agent-session mode; `SPAWN_BRIDGE=stub` removed from all usage examples

### Removed
- `skills/single-defects-analysis/scripts/lib/spawn-stub.mjs` — replaced by shared `lib/spawn-bridge.mjs`
- `SPAWN_BRIDGE=stub` examples from `skills/jenkins/SKILL.md` and `skills/single-defects-analysis/SKILL.md`

## [0.3.2] - 2026-03-30

### Added
- `parseHtmlMismatchImages` and `fetchHtmlReportImages` in `analyze-job.mjs` — extracts screenshot comparison failures from Jenkins HTML Publisher reports, downloading mismatch PNGs as artifacts
- `parseVerdictResponse` and `runManifest` in `spawn-bridge.mjs` — parses LLM verdict JSON (with markdown fence and freetext fallback) and runs all entries in a spawn manifest, writing `verdict.json` per entry
- Tests for `parseHtmlMismatchImages`, `fetchHtmlReportImages`, `parseVerdictResponse`, `runManifest`, and `analyze-view.sh` retry logic (2 new test files, 27 new test cases)

### Changed
- `analyze-view.sh` now retries `analyze-job.mjs` up to 3 times (5s sleep between attempts) before skipping a job, improving resilience to transient Jenkins API failures
- `mergeConfluenceMarkdown` simplifies `update_existing` mode to return the QA summary directly, avoiding garbled output when the Confluence update API replaces the full page body
- `phase5.mjs` Confluence page lookup now tries the REST content search API before falling back to the `confluence find` CLI
- `phase5.mjs` no longer passes `--title` when updating an existing page (page ID already uniquely identifies the target)
- `run-confluence-publish.sh` now captures and returns the created page ID from `create` and `create-child` commands

### Fixed
- `analyze-job.mjs` CLI: `const args = parseArgs(...)` was accidentally removed from `main()`, causing `ReferenceError` on CLI invocation — restored
- `spawn-bridge.mjs` `runManifest`: malformed manifest entries now count as `failed` instead of aborting the entire batch
- `needsVisualInspection` flag in `analyze-job.mjs` now reflects any image artifacts (previously required `verdict === 'unknown'`, missing visual failures with known verdict)

## [0.3.1] - 2026-03-30

### Changed
- `defects-analysis` Phase 5 review subagent now spawns via `agentName: "qa-reviewer"` so `.github/agents/qa-reviewer.agent.md` is always used — consistent report-only review contract across skills
- `qa-plan-orchestrator` phases 5a and 5b rearchitected to two-pass split pattern: qa-reviewer subagent writes findings only (review notes + delta artifacts), orchestrator applies fixes directly to the draft and loops up to 3 rounds per phase
- `qa-plan-orchestrator` SKILL.md orchestrator loop updated with explicit `agentName`/`runSubagent` instructions and a full Phase 5a/5b review loop section
- Accept-verdict bypass condition strengthened from substring match to exact line match `/^accept\s*$/mi` — prevents "unacceptable" or "not accept" prose from bypassing the draft-change requirement
- Manifest `output_draft_path` field added alongside `output_file` so orchestrator writes phase drafts to the correct path rather than clobbering review artifacts

### Added
- `buildSinglePhaseReviewAgent()` in `promptBuilders.mjs` — builds review-only agent descriptors for phase5a/5b with report-only prompts and `agentName: "qa-reviewer"` on the descriptor
- 12 new tests across `spawnAgents.test.mjs`, `promptBuilders.test.mjs`, and `postValidatePhase5Accept.test.mjs` covering agentName manifest contract, review agent descriptor shape, and accept-verdict logic including "unacceptable" false-positive regression cases
### Added
- `image-comparison-reviewer` subagent — Jenkins image comparison failures are now routed to `claude-haiku-4-5` via a dedicated agent definition (`.github/agents/image-comparison-reviewer.agent.md`). Jobs with visual diff failures get classified by a model optimized for that task; console-only jobs continue to use the default model.

## [0.3.0] - 2026-03-30

### Added
- `qa-skills setup` — interactive credential wizard; walks through Jira, LLM, Feishu, Teams, RCA Orchestrator, and Jenkins credential groups; skips already-set values; detects placeholder patterns (`xxx`, `your_`, `your-`, `...`); masks secret inputs with `read -rs`; runs `qa-skills doctor` at the end to validate
- `_write_env_var` — pure bash helper for atomic `.env` writes: `mktemp` in same dir for same-filesystem rename, `printf %q` for safe sourcing of values with spaces/pipes/backticks, `chmod 600` on temp file before write
- `_prompt_var` — interactive wrapper with explicit `env_file` parameter, `stty echo` SIGINT restore trap, `sed`-based value parser (handles `=` in values), `|| true` guards against `grep` exit codes under `set -euo pipefail`
- `tests/write_env_var.sh` — 6 bash unit tests (create, update, special-chars round-trip, `[SET]` skip, `your-` placeholder, single-var regression)
- Install one-liner in README: `[ -d ~/.qa-skills ] && git -C ~/.qa-skills pull || gh repo clone xuyin_mstr/qa-skills ~/.qa-skills` with `gh auth status` prereq guard
- bash 5 prerequisite documented (macOS ships bash 3.2; `printf %q` requires bash 5+)

### Changed
- README Prerequisites section replaced with `gh`-based install flow; `Manual Prerequisites` removed
- `install.sh` post-install "Next steps" now says `qa-skills setup` instead of `cp .env.example`

### Fixed
- `_write_env_var`: `grep -v ... > "$tmp" || true` prevents `set -e` abort when updating a single-var `.env` file (grep exits 1 when all lines match)
- `_prompt_var`: `current="..." || current=""` prevents abort when var is absent from `.env`
- `_setup`: `chmod 600 "$env_file"` applied to pre-existing `.env` files (not only on first create)

## [0.2.25] - 2026-03-30

### Added
- `.github/agents/qa-reviewer.agent.md` — Copilot agent definition for Phase 4 QA Summary review; model selection now lives in the agent file (`model: gpt-5.4`) and is resolved by `runSubagent({ agentName: "qa-reviewer" })` rather than a manifest field
- `CLAUDE.md`: "Spawn Subagent Pattern (Copilot way)" guideline — documents `agentName`-based dispatch, `.agent.md` model resolution, and why passing `model` directly in manifests is silently ignored

### Changed
- `build_summary_review_spawn_manifest.mjs`: replaced `openclaw.model` with `openclaw.agentName: 'qa-reviewer'` — model is now resolved from `.github/agents/qa-reviewer.agent.md` by the Copilot runtime; `QA_SUMMARY_REVIEW_MODEL` env var no longer has any effect
- `SKILL.md`: orchestrator loop now uses `runSubagent({ agentName, prompt })` pattern; `agentName` is optional (phases without it spawn a general-purpose agent); `QA_SUMMARY_REVIEW_MODEL` removed from inputs table
- `CLAUDE.md` test structure rule: tests must live in a dedicated subfolder (`skills/<name>/scripts/test/`, `lib/tests/`) — colocating test files with source is no longer allowed

### Removed
- `MODEL_MAP` and `resolveReviewModel()` from `build_summary_review_spawn_manifest.mjs` — model selection is now purely via `.agent.md`; `QA_SUMMARY_REVIEW_MODEL` env var is removed

### Fixed
- Test files colocated with source in `skills/qa-summary/scripts/lib/` and `lib/` — moved to `skills/qa-summary/scripts/test/` and `lib/tests/` respectively; import paths updated (`./foo.mjs` → `../lib/foo.mjs` or `../foo.mjs`)
- `build_summary_review_spawn_manifest.test.mjs`: replaced stale model-env-var assertions with `agentName` contract tests; added round > 1 prior-review-notes block coverage

## [0.2.24] - 2026-03-30

### Added
- `ready-defects` skill — orchestrates analysis of all ready defects assigned to or reported by the current user; 4-phase bash orchestrator (resume detection, Jira fetch + spawn, aggregate report, Feishu notification); state machine via `task.json` resumes within-day runs without re-fetching; risk-sorted aggregate report (Critical first) with exact test steps and exploratory areas per defect
- `lib/feishu/templates/ready-defects-card.mjs` — new Feishu interactive card template for multi-defect aggregate summaries; distinct from `defect-alert.mjs` which handles single-priority push notifications
- 7 new test files (70 test cases) covering `normalizeIssue`, `buildSearchBody`, `riskRank`, `extractSection`, `computeRiskCounts`, `topRisk`, `buildTextSummary`, `computeAction`, `readExistingRisk`, `buildReadyDefectsCard`, all 5 `check_resume.sh` states, and 4 orchestrator E2E scenarios
- `buildFeatureOverviewTable`: `jiraBaseUrl` parameter — Feature row now renders as a Jira hyperlink `[KEY](JIRA_BASE_URL/browse/KEY)` when `JIRA_BASE_URL` env var is set
- `phase1.mjs`: extracts `se_design` and `ux_design` fields from Jira (`customfield_se_design`, `customfield_ux_design`, and human-name aliases with `displayName`/`name` fallbacks); passes `JIRA_BASE_URL` to `buildFeatureOverviewTable`
- `build_summary_review_spawn_manifest.mjs`: `QA_SUMMARY_REVIEW_MODEL` env var — controls Phase 4 review subagent model (`haiku` default, `sonnet`, `opus`); model ID embedded in spawn manifest at `entry.openclaw.model`; emits stderr warning for unrecognised values
- `spawn_from_manifest.mjs`: reads `entry.openclaw.model` from manifest and forwards to `callBridge` opts
- `buildFeatureOverviewTable.test.mjs` and `build_summary_review_spawn_manifest.test.mjs` — 11 new unit tests covering hyperlink generation, se/ux design PENDING placeholders, model env var resolution, and report-only prompt validation

### Fixed
- `send_feishu_card.mjs` — replaced `execSync` with template-literal shell command (shell injection risk) with `spawnSync` array args
- `phase1.mjs`: added missing `fields['SE Design']?.name` and `fields['UX Design']?.name` fallback aliases for Jira instances that return human-name aliases without `displayName`
- `buildFeatureOverviewTable.mjs`: dead-code fallback paths now respect `jiraBaseUrl` to preserve hyperlink invariant if ever reached
- `build_summary_draft_spawn_manifest.mjs`: stale "Section 12" comment updated to "Section 11" after renumber

### Changed
- `phase5.mjs`: `update_existing` mode now passes `--title` to the Confluence publish script when `publishTitle` is set (was omitted, leaving pages with stale titles after updates)
- `qa-summary` Phase 4 review loop redesigned: review subagent is now **report-only** (writes findings to `phase4_review_notes.md`, no inline edits); orchestrator reads notes and applies fixes directly to the draft between rounds; max 3 rounds
- `summary-formatting.md`, `summary-generation-rubric.md`, `summary-review-rubric.md`: Section 6 (Resolved Defects Detail) removed; sections 7–12 renumbered to 6–11; Section 4 restructured (Test Status + Open Defects replaces Risk Level); Section 5 adds priority mapping blockquote; Section 6 (Test Coverage) organized by QA plan sections; Section 7 (Performance) changed to table format; Section 8 (Security) refocused on coverage gaps



## [0.2.23] - 2026-03-29

### Added
- `qa-skills clean --older-than <duration> [--force]` — new command to prune old `output/` run directories; dry-run by default, `--force` to delete; supports `d` (days) and `w` (weeks) units; resolves paths from repo root regardless of CWD
- `qa-skills doctor` credential checks — verifies gh CLI auth, Jira API token, Feishu app credentials, Confluence access via lightweight real API calls; `--offline` flag skips all network checks
- `.github/workflows/release.yml` — auto-release CI workflow triggered on `v*` tag push; extracts CHANGELOG section, guards against duplicate releases, requires `contents: write` permission
- `bin/qa-skills-update-check.test.mjs` and `bin/qa-skills.test.mjs` — vitest test suites (16 cases total) covering update-check format/v-prefix/network-failure, clean dry-run/force/REPO_ROOT/duration-parsing, doctor --offline, and update dirty-tree guard

### Changed
- `bin/qa-skills-update-check` output format changed to machine-readable `UPGRADE_AVAILABLE <local> <remote>` (exit 1); silent exit 0 on match or network failure; strips leading `v` from remote version; `QA_SKILLS_REMOTE_VERSION_URL` is now required — silently skips if empty
- `qa-skills update` now guards against dirty working tree (exits 1 with message), captures rollback hash before pull, shows before/after version, wraps git pull and setup in error handlers with recovery instructions
- `qa-skills doctor` loads `.env` from repo root before credential checks; adds curl availability guard; all dispatch cases now forward args so `--offline` and `--older-than` reach their handlers

### Fixed
- `.github/workflows/release.yml` duplicate release guard merged into create step so `exit 0` actually prevents double-release
- `.github/workflows/release.yml` awk regex injection — tag metacharacters now safely passed via `-v ver=` flag; `/tmp` collision fixed with `mktemp`; empty semver validation added
- `bin/qa-skills _clean()` symlink safety — skip symlinks before `rm -rf` to prevent attacker-controlled symlink deletion

## [0.2.22] - 2026-03-29

### Added
- `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs`: `OrchestratorSpawnSignal` error class; `runSourceFamilyAgents()` and `runSingleAgent()` now write an openclaw-format manifest and throw the signal when `SPAWN_BRIDGE=orchestrator`, enabling Claude to handle subagent spawning natively
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`: Outer catch imports and handles `OrchestratorSpawnSignal` — emits `SPAWN_MANIFEST: <path>` to stdout and exits 0
- `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.test.mjs`: 4 unit tests (TDD) covering orchestrator signal, phaseId manifest prefix, and non-orchestrator regression guard
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.test.mjs`: Unit test for `OrchestratorSpawnSignal` propagation through `runPhaseCli` outer catch
- `skills/qa-plan-orchestrator/scripts/run.sh`: `run_phase()` helper captures node output, detects `SPAWN_MANIFEST:` signal, and exits 0 for the orchestrator
- `skills/qa-plan-orchestrator/SKILL.md`: `## Orchestrator Loop` section documenting `SPAWN_BRIDGE=orchestrator` invocation and spawn/resume cycle
- `skills/qa-summary/scripts/orchestrate.sh`: `handle_phase_completion()` now emits `SPAWN_MANIFEST: <path>` and exits 0 when `SPAWN_BRIDGE=orchestrator`, bypassing `spawn_from_manifest.mjs`
- `skills/qa-summary/SKILL.md`: `## Orchestrator Loop` section
- `skills/rca-orchestrator/scripts/phase3_generate_rcas.sh`: Extracted `run_state_machine()` helper; added `--post` handler (synthesizes `spawn-results.json` from file existence, no in_progress re-stamp); added orchestrator manifest emission path; E-2 fix — 0-issue case writes empty spawn-results before the SPAWN_BRIDGE gate
- `skills/rca-orchestrator/scripts/run.sh`: Captures phase3 output, detects `SPAWN_MANIFEST:`, exits 0 for orchestrator
- `skills/rca-orchestrator/SKILL.md`: `## Orchestrator Loop` section with 5-step resume flow
- `skills/single-defects-analysis/SKILL.md`: Renamed `## Orchestrator Instructions` to `## Orchestrator Loop`; opening now states mandatory `SPAWN_BRIDGE=orchestrator` usage

## [0.2.21] - 2026-03-29

### Changed
- `README.md`: Rewrote Quick Start section with GitHub Copilot slash command examples for all 6 primary skills (`/qa-plan-orchestrator`, `/qa-summary`, `/defects-analysis`, `/rca`, `/explain-defect`, `/single-defects-analysis`)
- `README.md`: Install section now shows plain `git clone` without `~/.qa-skills` home-dir convention
- `README.md`: Added per-skill setup table (Jira/GitHub/Confluence requirements) and Jenkins pipeline example matching the existing `Jenkinsfile` pattern

### Added
- `README.md`: TODO section noting planned CI results analysis skill (JUnit XML / GitHub Actions test summary parsing)

## [0.2.20] - 2026-03-29

### Fixed
- `skills/qa-summary/scripts/lib/phase5.mjs`: Confluence page title now always derives from Jira feature ID + summary (`<key> <summary>`) regardless of publish mode or `PUBLISH_TITLE` override — previously `update_existing` mode skipped the lookup entirely, and an explicit `PUBLISH_TITLE` could override the Jira-derived format
- `skills/qa-summary/scripts/lib/phase5.mjs`: Removed unused `publishTitle` variable left over from the conditional title resolution logic
- `skills/qa-plan-orchestrator/scripts/test/knowledgePackResolver.test.mjs`: Replaced hardcoded `friendly-liskov` worktree path with a dynamic `REPO_ROOT` derived from `import.meta.url` — test was failing in all worktrees except the one it was written in

### Added
- `skills/qa-summary/scripts/lib/phase5.test.mjs`: 4 unit tests covering title resolution for `create_new` mode, `update_existing` mode, override-ignored behavior, and Jira-unavailable fallback

## [0.2.19] - 2026-03-29

### Added
- `skills/qa-plan-orchestrator/scripts/run.sh`: `--feature-family <key>` CLI flag — sets the knowledge pack key for the run; exported as `FEATURE_FAMILY` env var for child phase scripts
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`: `runPhase0()` reads `FEATURE_FAMILY` env var and sets `task.feature_family` when not already populated — persisted to `task.json` so subsequent phases and `--resume` pick it up without re-passing the flag
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/cases.json`: auto-resolution table mapping `BCIN-7289` → `report-editor` knowledge pack; resolver already supported this path via `loadQaPlanCases()`, just needed the file
- `skills/qa-plan-orchestrator/scripts/test/knowledgePackResolver.test.mjs`: 12 unit tests covering `featureFamily` resolution, `cases.json` lookup, `default_general` fallback, normalization, and the real BCIN-7289 → report-editor mapping

### Fixed
- `skills/qa-plan-orchestrator`: BCIN-7289 (and any report-editor feature) silently ran in null-pack mode because `task.feature_family` was never set and `benchmarks/qa-plan-v2/` didn't exist — resolver defaulted to `general` pack which also doesn't exist, producing `null_pack` in `knowledge_pack_summary_BCIN-7289.json`
- `skills/qa-plan-orchestrator/scripts/lib/knowledgePackResolver.mjs`: conflicting `cases.json` entries for the same feature ID now emit a `warning` field instead of silently falling to `default_general`
- `skills/qa-plan-orchestrator/scripts/run.sh`: `--feature-family` with no value now exits with an error instead of silently no-oping

### Changed
- `skills/qa-plan-orchestrator/SKILL.md`: documented `--feature-family` flag in usage line, arguments section, and examples
- `TODOS.md`: added `## qa-plan-orchestrator` section documenting the CLI flag fix (done) and `knowledgePackResolver.mjs` unit tests (P2 follow-up)

## [0.2.18] - 2026-03-29

### Fixed
- `lib/spawn-bridge.mjs`: removed `GITHUB_TOKEN` from `detectBridge()` auto-selection — VS Code Copilot sessions inject `GITHUB_TOKEN` for general GitHub API access, not for GitHub Models, causing false-positive routing to the GitHub Models REST API
- `lib/spawn-bridge.mjs`: added `orchestrator` bridge implementation that throws a clear error directing callers to use `runSubagent` in agent context instead of `callBridge`

### Changed
- `skills/defects-analysis/SKILL.md`: Orchestrator Loop now uses the Agent tool (runSubagent) for spawn manifest processing; standardized invocation with `SPAWN_BRIDGE=orchestrator`
- `skills/defects-analysis/scripts/orchestrate.sh`: added `SPAWN_BRIDGE=orchestrator` guard — exits after emitting `SPAWN_MANIFEST:` so the parent agent handles subagent spawning natively

## [0.2.17] - 2026-03-29

### Added
- `skills/qa-summary/scripts/lib/phase0.mjs`: early validation in FRESH runs — BLOCKED with actionable message if QA plan file or Confluence target is missing, so pipeline fails fast instead of crashing deep in phase 1/5
- `skills/qa-summary/scripts/lib/phase0.mjs`: `publish_mode` auto-inferred from which Confluence input type is supplied (`CONFLUENCE_PAGE_URL`/`CONFLUENCE_PAGE_ID` → `update_existing`; `CONFLUENCE_PARENT_URL`/`PARENT_PAGE_ID` → `create_new`) and stored in `task.json` for downstream phases
- `skills/qa-summary/scripts/lib/phase0.mjs`: defects-analysis preview log at phase 0 — informs user whether phase 2 will auto-generate or ask to reuse/regenerate
- `skills/qa-summary/scripts/lib/phase0.mjs`: `planner_plan_resolved_path` now populated in `task.json` when plan is found, so downstream phases don't re-derive the path
- `skills/qa-summary/scripts/lib/phase0.test.mjs`: 13 tests covering all new validation, inference, and informational log behaviors

## [0.2.16] - 2026-03-29

### Changed
- `skills/defects-analysis/scripts/phase0.sh`: remove dead `REGISTRAR_SH` declaration and legacy registrar `elif` fallback block; fix `delegated_skill` and `delegated_run_dir` paths to `skills/single-defects-analysis`
- `skills/defects-analysis/scripts/phase1.sh`: remove `REGISTRAR_SH` declaration, legacy home jira-cli `.env` fallback, and dead registrar block from `resolve_jira_runner()`; update stale comment
- `skills/defects-analysis/scripts/phase2.sh`: same three removals as phase1 — `REGISTRAR_SH`, home `.env` fallback, registrar block; update stale comment
- `skills/defects-analysis/scripts/phase5.sh`: remove legacy home jira-cli `.env` block from `load_jira_server()`
- `skills/defects-analysis/scripts/lib/classify_input.mjs`: fix `delegatesTo` to `skills/single-defects-analysis`; fix stale `reason` string to match
- `skills/defects-analysis/reference.md`: update route classification table to reference `skills/single-defects-analysis`
- `skills/qa-plan-orchestrator/scripts/lib/runtimeEnv.mjs`: fix jira-cli candidate path under `repoRoot` to `skills/jira-cli/...`; remove legacy home candidate; replace legacy directory marker in `hasRepoMarkers()` with `.git` and `package.json`
- `skills/qa-plan-orchestrator/references/qa-plan-benchmark-spec.md`: fix `qa-plan-evolution` run root to `output/qa-plan-evolution/runs/`
- `skills/qa-summary/references/publish-and-notification.md`: remove stale legacy registrar path entries from path resolution fallback order
- `CHANGELOG.md`: update historical entries to remove stale legacy path vocabulary

## [0.2.15] - 2026-03-29

### Added
- `lib/spawn-bridge.mjs`: `callBridgeVision()` for LLM image analysis — supports Anthropic and OpenAI-compatible vision APIs via `api` and `copilot` bridges; `resolveBridge()` extracted as shared helper
- `skills/jenkins/scripts/jenkins.mjs`: `artifacts` command — list and download build artifacts with `--pattern` filtering and `--download <dir>` mode; `requestBinary()` for binary file downloads; `sanitizeFilename()` to prevent path traversal; `buildRequestHeaders()` — fixes Content-Type on GET requests; `--fail-on-failures` flag exits code 3 when `summary.failing > 0`
- `skills/jenkins/scripts/extract-failures.mjs`: parse Jenkins console output for failed tests using provisional pattern matching
- `skills/jenkins/scripts/analyze-image.mjs`: LLM vision analysis of baseline vs actual screenshot pairs — classifies as real_regression, environment_flake, false_alarm, or needs_human_review
- `skills/jenkins/scripts/build-report.mjs`: structured markdown report generator — Overview → Needs Human Review → Real Regressions → Environment/False Alarms, all with Jenkins URLs
- `skills/jenkins/scripts/analyze.mjs`: orchestrator pipeline — fetches failing jobs, downloads artifacts, pairs images, dispatches LLM vision in batches of 5, generates report, sends Feishu notification
- `lib/feishu/templates/jenkins-analysis.mjs`: Feishu interactive card for analysis results — red/green header based on regression count
- `skills/jenkins/scripts/run.sh`: routes `analyze` subcommand to `analyze.mjs`

### Changed
- `skills/jenkins/SKILL.md`: documented artifacts command, --fail-on-failures flag, and analyze workflow
- `TODOS.md`: marked --fail-on-failures as completed, added mock LLM server TODO

### Tests
- 7 new test files, 102+ new tests covering all new modules (spawn-bridge vision, artifacts, extract-failures, analyze-image, build-report, analyze orchestrator, Feishu template)

## [0.2.14] - 2026-03-29

### Added
- `skills/qa-plan-orchestrator/scripts/lib/buildQaPlanFeishuCard.mjs`: new pure Feishu card builder with green header, feature info block, artifact table, and coverage area table; I/O extraction helpers for feature title, parent key, artifact list, coverage areas, and scenario count from run directory artifacts
- `skills/qa-plan-orchestrator/scripts/lib/notify.mjs`: `notifyFeishu()` — sends interactive Feishu card notification at phase 7 completion; Feishu is now the default channel, Teams becomes opt-in via `NOTIFY_TEAMS=true`
- `skills/qa-summary`: full 7-phase QA summary report orchestrator migrated from openclaw-qa-workspace — orchestrates planner artifact lookup, defect analysis, LLM draft generation, internal review, Confluence publish, and Feishu notification; output goes to `output/qa-summary/<ISSUE_KEY>/` at repo root
- `skills/qa-summary/scripts/orchestrate.sh`: main orchestrator — resolves REPO_ROOT via `git rev-parse`, runs phases 0–6 with SPAWN_MANIFEST delegation loop, handles BLOCKED markers and exit-code propagation
- `skills/qa-summary/scripts/lib/phase0.mjs` through `phase6.mjs`: phase implementations — phase0 resolves QA plan from `output/qa-plan-orchestrator/`, phase2 auto-invokes defects-analysis via `spawnSync` when no defect artifacts found, phase5 propagates Confluence publish failures as exit 2, phase6 sends Feishu notification via `notify_feishu.mjs`
- `skills/qa-summary/scripts/lib/resolveQaSummaryRepoRoot.mjs`: repo root resolver — finds root via `/output/qa-summary` marker in runDir path (4 levels up from `lib/`), with git fallback
- `skills/qa-summary/scripts/lib/sharedSkillPaths.mjs`: cross-skill path resolver — resolves skills from `skills/<name>/` in this repo (replaces legacy `skills/` registrar)
- `skills/qa-summary/scripts/spawn_from_manifest.mjs`: LLM spawn loop using `callBridge()` from `lib/spawn-bridge.mjs`, replacing openclaw CLI spawning; supports `output_format` hint and test materialize mode
- `skills/qa-summary/scripts/notify_feishu.mjs`: Feishu notification script replacing `notify_feishu.sh` — reads `FEISHU_*` env vars, sends `buildFeishuQaSummaryPublishedCard` interactive card, updates `run.json` with notification state
- `skills/qa-summary/references/`: 6 markdown reference docs for planner artifacts, defect context, summary formatting, generation rubric, review rubric, and publish/notification
- `skills/qa-summary/config/runtime-sources.json`: points `planner_run_root` and `defects_run_root` to repo-root `output/` layout
- `lib/feishu/templates/qa-summary.mjs`: added `buildFeishuQaSummaryPublishedCard` export — green card with feature key, status, and optional Confluence URL
- `lib/feishu/templates/qa-summary.test.mjs`: added 7 unit tests for `buildFeishuQaSummaryPublishedCard` (URL present/absent/none, header template, purity)

### Changed
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` Phase 7: switched from Teams-default to Feishu-default notification; Teams notification only fires when `NOTIFY_TEAMS=true`; Feishu failure stored in `notification_pending` with `channel: feishu`
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` Phase 0: emit `COVERAGE_WARNING` when `task.json` has no `supporting_issue_keys` and no `deep_research_topics` — warns operator that coverage will be limited to primary source artifacts only
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` Phase 1: after agents complete, check expected artifact paths and emit `PHASE_1_ARTIFACT_WARNING` with list of missing files; stores `missing_phase1_artifacts` in `run.json` for downstream visibility
- `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` Phase 1 Jira prompt: mandate jira-cli (not browser), require ALL child issues with QA-relevance notes, require ALL customer and internal defects, require post-write file verification
- `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` Phase 4a prompt: added explicit source artifact list, coverage mandate requiring exhaustive extraction from all source evidence (not just coverage ledger), i18n/privilege/version-gate coverage requirements
- `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` Phase 5a prompt: added source evidence artifact count step before section-by-section audit — agent must add missing scenarios if draft has fewer than evidence-backed behaviors

### Tests
- `skills/qa-plan-orchestrator/scripts/test/buildQaPlanFeishuCard.test.mjs`: 15 unit tests for `buildQaPlanFeishuCard` pure function (header, fields, artifacts, coverage areas, edge cases)

## [0.2.13] - 2026-03-29

### Fixed
- `skills/defects-analysis/scripts/check_runtime_env.mjs`: fix REPO_ROOT depth (`../../..` instead of `../../../..`) after workspace migration to `skills/`; fix jira script path to `skills/jira-cli/scripts/jira-run.sh`; add `existsSync` pre-flight so "script not found" gives a clear message instead of a ENOENT crash; github auth failure no longer hard-blocks jira-only workflows (`blocked` now excludes `source === 'github'`); add `TEST_GITHUB_BLOCKED` env var for independent github test fixture control
- `skills/defects-analysis/scripts/phase0.sh`: fix REPO_ROOT using `git rev-parse --show-toplevel` (depth-independent); add direct `skills/jira-cli/scripts/jira-run.sh` fallback as primary jira resolver (registrar becomes secondary)
- `skills/defects-analysis/scripts/phase1.sh`: same REPO_ROOT fix; change `RUNS_ROOT` from `workspace-reporter/skills/defects-analysis/runs` to `output/defects-analysis`; fix `load_jira_env` to source workspace-relative `.env` files before home fallback; fix `resolve_jira_runner` to try direct path first
- `skills/defects-analysis/scripts/phase2.sh`: same REPO_ROOT, `load_jira_env`, and `resolve_jira_runner` fixes as phase1
- `skills/defects-analysis/scripts/phase3.sh`: remove dead `node --input-type=module` invocation of missing `skills/lib/artifactRoots.mjs`; use `RUNS_ROOT` directly for `ARTIFACT_FEATURE_RUNS_ROOT`
- `skills/defects-analysis/scripts/phase5.sh`: fix `load_jira_server` to check workspace-relative `.env` files (`skills/jira-cli/.env`, `.env`) before home fallback; switch `cut -d=` to `sed 's/^[^=]*//'` for env value extraction (handles `=` in values)

### Tests
- `skills/defects-analysis/scripts/test/check_runtime_env_mjs.test.mjs`: add test verifying github-only failure does not set `blocked: true`
- `skills/defects-analysis/scripts/test/phase1.test.mjs`: update two tests to use `output/defects-analysis` directory structure matching the new `RUNS_ROOT`

## [0.2.12] - 2026-03-29

### Added
- `skills/jenkins/scripts/analyze-view.sh`: shell orchestrator for Jenkins failed-job analysis — lists failing jobs in a view, fetches console log + image artifacts per job, generates spawn manifest, runs `lib/spawn-bridge.mjs` for LLM classification, assembles report; supports `SPAWN_BRIDGE=orchestrator` mode for parallel Claude sub-agents
- `skills/jenkins/scripts/analyze-job.mjs`: data fetcher — downloads console log, lists and downloads image comparison artifacts (PNG/JPG/JPEG) to `output/`, applies rubrics, writes `analysis.json`; path-traversal guard, auth-failure recovery (401/403 → partial analysis, exit 0)
- `skills/jenkins/scripts/rubrics.mjs`: configurable false-alarm rubric engine with `extractPixelCount`, `evaluateImageComparison`, `mergeRubrics`, and `DEFAULT_RUBRICS` (100px threshold)
- `skills/jenkins/scripts/generate-manifest.mjs`: reads per-job `analysis.json` files, builds spawn manifest with inline analysis prompts including `needsVisualInspection` flag for image-based jobs
- `skills/jenkins/scripts/generate-report.mjs`: aggregates per-job `verdict.json` + `analysis.json` verdicts into `report.json`; sends Feishu interactive card and Teams Adaptive Card when env vars are set
- `lib/feishu/templates/jenkins-report.mjs`: Feishu card for Jenkins analysis report — red/orange/green header by verdict, stats row, per-category job lists with reasons
- `lib/teams/templates/jenkins-report.mjs`: Teams Adaptive Card for Jenkins analysis report with matching structure
- `skills/jenkins/scripts/rubrics.test.mjs`: 18 unit tests for rubric engine
- `skills/jenkins/scripts/analyze-job.test.mjs`: 27 unit tests for pure functions (encodeJobPath, buildArtifactUrl, filterImageArtifacts, sanitizeArtifactPath, parseConsoleFailures, computeVerdict)
- `skills/jenkins/scripts/generate-report.test.mjs`: 9 unit tests for parseVerdictFile and aggregateVerdicts

### Changed
- `skills/jenkins/SKILL.md`: added `## Analyze Failed Jobs` section documenting `analyze-view.sh` usage, rubric format, and `SPAWN_ORCHESTRATOR` handling instructions for Claude sub-agent parallel execution
- `lib/spawn-bridge.mjs`: added `'orchestrator'` to `KNOWN_BRIDGES` set (prevents custom binary delegation when orchestrator mode is used)

## [0.2.11] - 2026-03-29

### Added
- `skills/defects-analysis`: full 6-phase defect analysis orchestrator migrated from openclaw-qa-workspace — analyzes QA defects for a Jira issue, feature, or release and generates a risk/defect report with PR impact, gap analysis, and Teams notification
- `skills/defects-analysis/scripts/spawn_from_manifest.mjs`: sub-agent spawning rewritten to use `callBridge()` from `lib/spawn-bridge.mjs`, replacing openclaw/codex spawning; supports `output_format` hint, per-request error accumulation, and test materialize mode
- `skills/defects-analysis/scripts/notify_teams.mjs`: Teams notification for Phase 5 finalization, replacing Feishu notification from source workspace
- `lib/teams/templates/defects-report.mjs`: Teams Adaptive Card template for defects analysis completion — shows Run Key, Feature title, and report file path
- `skills/defects-analysis/scripts/test/`: 29 vitest test files (unit + integration) covering all phases, lib modules, and the full orchestration flow; 453 tests pass
- `lib/spawn-bridge.test.mjs`: 11 unit tests covering the full `detectBridge()` priority chain

### Changed
- `skills/defects-analysis/scripts/orchestrate.sh`: REPO_ROOT now resolved via `git rev-parse --show-toplevel` (was old-workspace-specific `artifactRoots.mjs` helper); output goes to `output/defects-analysis/<RUN_KEY>` at repo root
- `skills/defects-analysis/scripts/phase5.sh`: notification block replaced — Feishu → Teams with `TEAMS_WEBHOOK_URL` guard; hardened jq reads with `|| true` guards; removed stale workspace-reporter path lookup
- `skills/defects-analysis/SKILL.md`: `FEISHU_CHAT_ID`/`FEISHU_APP_ID`/`FEISHU_APP_SECRET` replaced with `TEAMS_WEBHOOK_URL`
- `vitest.config.js`: added `testTimeout: 30000` for integration test stability under parallel load
- `skills/qa-plan-orchestrator/SKILL.md`: updated `SPAWN_BRIDGE` docs to document auto-detect priority order explicitly

### Fixed
- `lib/spawn-bridge.mjs`: `detectBridge()` now prioritises `copilot` (GITHUB_TOKEN) first, then `api` (API keys), then `claude` CLI, then `codex` CLI — matching the `single-defects-analysis` auto-detect order and ensuring Copilot is always preferred over claude/codex
- `lib/spawn-bridge.mjs`: `detectBridge()` accepts injectable `(env, hasCmd)` parameters for deterministic unit testing

## [0.2.10] - 2026-03-29

### Added
- `skills/qa-plan-orchestrator`: new 7-phase QA test plan generator for Jira feature tickets — source-family evidence gathering (Jira, Confluence, GitHub, Figma), coverage ledger, subcategory/top-category drafting, multi-round review, and Teams notification
- `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs`: inline `callBridge()` wrapper replacing external spawn-manifest protocol — phases run agents directly without writing JSON manifest files or awaiting `--post` callbacks
- `skills/qa-plan-orchestrator/scripts/lib/buildQaPlanCard.mjs`: pure Teams Adaptive Card builder for QA plan finalization notification
- `skills/qa-plan-orchestrator/scripts/lib/notify.mjs`: Teams notification for Phase 7 finalization, replacing Feishu notification from source workspace
- `skills/qa-plan-orchestrator/scripts/test/buildQaPlanCard.test.mjs`: 7 tests for `buildQaPlanCard` (heading, truncation, actions, scenario count)

### Changed
- `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs`: REPO_ROOT resolved 2 levels up from skill root (was 3 in source workspace); output path uses `output/qa-plan-orchestrator/<issueKey>`
- `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`: adapted from `spawnManifestBuilders.mjs` — removed manifest write/emit, added `buildPhase1Agents()`, `buildSinglePhaseAgent()`, `getSourceFamilyArtifactPaths()`, `getApprovedSkillForFamily()`, `getDisallowedToolsForFamily()`

### Fixed
- `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`: phase1 reference path corrected from non-existent `reference.md` to `SKILL.md`
- `skills/qa-plan-orchestrator/scripts/lib/common.sh`: removed dead shell functions (`timestamp_utc`, `log_error`, `phase_not_done`) that were never called after phase shell scripts were replaced by direct `node runPhase.mjs` invocations

## [0.2.9] - 2026-03-29

### Added
- `skills/jenkins`: `--view <viewName>` flag on `jobs` command — scopes job listing to a named Jenkins view (e.g., `--view SNOW_JOBS`)
- `skills/jenkins`: `summary` field in `jobs` output — `{ failing, passing, building, disabled, never_run }` counts; no JSON parsing needed to check failing count
- `skills/jenkins/SKILL.md`: "Execution Rules (for Claude)" section — prohibits curl/wget/heredoc workarounds, documents that all HTTP must go through `jenkins.mjs`
- `TODOS.md`: P3 item for `--fail-on-failures` flag (CI pipeline consumption)

### Changed
- `skills/jenkins/scripts/jenkins.mjs`: `buildJobsPath(view)` exported pure function for view-scoped URL path construction
- `skills/jenkins/scripts/jenkins.mjs`: `summarizeJobs(jobs)` exported pure function; uses `color.endsWith('_anime')` for in-progress detection (not `result`, which is `null` while running)

### Tests
- 13 new tests in `skills/jenkins/scripts/jenkins.test.mjs`: `buildJobsPath` (4), `summarizeJobs` (5), `parseArgs --view` (4) — 25 total passing

## [0.2.8] - 2026-03-29

### Added
- `skills/jenkins`: new skill for querying Jenkins CI — multi-instance support via `JENKINS_<LABEL>_URL/USER/TOKEN` env vars, commands: `jobs`, `build`, `status`, `console`, `stop`, `queue`, `nodes`
- `skills/rca-orchestrator`: new skill for automated daily RCA generation — 5-phase pipeline (fetch candidates, fetch issues, generate RCAs via LLM, publish to Jira, finalize + notify Feishu), supports `--dry-run` and `--reuse` flags
- `lib/env.mjs`: `getJenkinsConfig(config, ciLabel)` — pure function for multi-CI Jenkins config resolution with uppercase normalization and hyphen-to-underscore conversion
- `.env.example`: Jenkins multi-CI section and RCA Orchestrator section

### Tests
- 6 new tests for `getJenkinsConfig` in `lib/env.test.mjs`
- 12 new tests for `skills/jenkins` (`buildAuthHeader`, `resolveConfig`, `parseArgs`)
- 5 new tests for `skills/rca-orchestrator` `notify.mjs` (`buildNotificationText`)
- 3 new tests for `skills/rca-orchestrator` `generate-rcas.mjs` (`shouldReuse`, `normalizeResult`)
- `skills/rca-orchestrator/scripts/lib/publish-jira.mjs`: `buildExecutiveSummary` covered by unit tests

## [0.2.7] - 2026-03-29

### Fixed
- `skills/single-defects-analysis/scripts/orchestrate.sh`: output path migrated from `skills/single-defects-analysis/runs/<issue_key>/` to `output/single-defects-analysis/<issue_key>/` at repo root — matches `rca` and `explain-defect` output convention
- `skills/single-defects-analysis/scripts/orchestrate.sh`: `SPAWN_RESUME_CMD` now uses absolute `$SCRIPT_DIR`-based paths for `phase2.sh`, `phase3.sh`, `phase4.sh` — prevents breakage when caller's cwd is not the repo root
- `skills/single-defects-analysis/scripts/check_runtime_env.mjs`: `resolveDefaultOutputDir` now anchors to `import.meta.url` instead of `process.cwd()` — output path is stable regardless of invocation directory

### Added
- `skills/single-defects-analysis/scripts/test/check_runtime_env_mjs.test.mjs`: new unit tests for `resolveDefaultOutputDir` (path anchoring) and `buildRuntimeSetup` (writes to provided outputDir)

### Changed
- `skills/single-defects-analysis/reference.md`: Runtime Root Convention updated from `<skill-root>/runs/<issue_key>/` to `<repo-root>/output/single-defects-analysis/<issue_key>/`; Validation Commands updated from stale legacy paths to `npm test --` with correct paths
- `skills/single-defects-analysis/SKILL.md`: Outputs section and resume cmd example updated to reflect new `output/` path
- `skills/single-defects-analysis/evals/evals.json`: all `runs/` path references updated to `output/single-defects-analysis/`
- `.gitignore`: removed `**/runs/` entry (existed solely for `single-defects-analysis/runs/`; `output/*` already covers new location)
- `CLAUDE.md`: added Per-issue shell skills output convention under Skill Design Principles

## [0.2.6] - 2026-03-29

### Added
- `skills/single-defects-analysis`: native orchestrator spawning via `SPAWN_BRIDGE=orchestrator` — bash script emits `SPAWN_ORCHESTRATOR: <manifest_path>` and `SPAWN_RESUME_CMD:` signals and exits; orchestrator (e.g. Claude Code Agent tool) handles Phase 2 natively then resumes phases 3–4
- `skills/single-defects-analysis/SKILL.md`: new `## Orchestrator Instructions` section documenting native spawning flow, manifest schema, and environment override table

### Changed
- `spawn-stub.mjs`: `detectBridge()` priority reordered — `GITHUB_TOKEN` (copilot) first, then API keys, then CLI detection; auto-detect now routes to GitHub Models in Copilot/VS Code without any explicit `SPAWN_BRIDGE` setting
- `spawn-stub.mjs`: `orchestrator` added to `KNOWN_BRIDGES`; explicit error thrown if orchestrator bridge reaches `processManifest` (defense-in-depth)
- `phase2.sh`: idempotency guard — skips manifest re-emission if `affected_domains.json` already exists (unless `SELECTED_MODE=smart_refresh` or `full_regenerate`)
- `SKILL.md` auto-detect row and Copilot env docs updated to reflect new priority (no explicit `SPAWN_BRIDGE` needed in Copilot/VS Code)

### Fixed
- `lib/jira/client.mjs`: reverted Jira auth back to HTTP Basic (`Authorization: Basic base64(email:token)`); `buildAuthHeader` now takes `(email, token)` — Bearer tokens are rejected by Jira Cloud REST API v3 with "Failed to parse Connect Session Auth Token"
- `lib/env.mjs`: `getJiraConfig` now requires and returns `JIRA_EMAIL`; add `JIRA_EMAIL=<your-atlassian-account-email>` to `.env`
- `.env.example`: added `JIRA_EMAIL` field with documentation

### Tests
- `detect-bridge.test.mjs`: 3 new regression tests for `detectBridge()` priority order (GITHUB_TOKEN beats claude CLI, GITHUB_TOKEN beats ANTHROPIC_API_KEY, ANTHROPIC_API_KEY beats claude CLI when no token set)
- Renamed: "prefers claude over codex" → "falls back to claude before codex when no API key or GITHUB_TOKEN"

## [0.2.5] - 2026-03-29

### Changed
- `lib/jira/client.mjs`: switched Jira auth from HTTP Basic (`base64(email:token)`) to Bearer token (`Authorization: Bearer <token>`); `buildAuthHeader` now takes a single `token` argument
- `lib/env.mjs`: `getJiraConfig` no longer requires or returns `userEmail` — `.env` now only needs `JIRA_BASE_URL` and `JIRA_API_TOKEN`
- `skills/rca/SKILL.md`, `skills/explain-defect/SKILL.md`: removed `JIRA_USER_EMAIL` from required env vars table

### Tests
- `lib/jira/tests/client.test.mjs`: updated `buildAuthHeader` test to expect Bearer format; removed `userEmail` from all config fixtures
- `lib/env.test.mjs`: removed `JIRA_USER_EMAIL` from all `getJiraConfig` tests; deleted the "throws when JIRA_USER_EMAIL is missing" test

## [0.2.4] - 2026-03-28

### Changed
- `lib/output.mjs`: added `buildSkillRunPath` (pure) and `resolveSkillRunDir` (I/O) exports for per-issue skills; added inline comments distinguishing date-based vs issue-key-based output strategies
- `skills/rca/scripts/run.mjs`: output now written to `output/rca/<ISSUE_KEY>/` via `resolveSkillRunDir`; removed `mkdir` import and `SKILL_ROOT` constant
- `skills/explain-defect/scripts/run.mjs`: output now written to `output/explain-defect/<ISSUE_KEY>/` via `resolveSkillRunDir`; removed `mkdir` import and `SKILL_ROOT` constant
- `skills/rca/SKILL.md`: updated output path docs from `skills/rca/runs/` to `output/rca/`
- `skills/explain-defect/SKILL.md`: updated output path docs from `skills/explain-defect/runs/` to `output/explain-defect/`

### Tests
- `lib/output.test.mjs`: 3 new tests for `buildSkillRunPath` (correct path structure, hyphenated skill names, determinism)

## [0.2.3] - 2026-03-28

### Added
- `.github/skills`: symlink to `skills/` so GitHub Copilot Chat and Claude Code VS Code extension discover skills as `/` slash commands
- `README.md`: IDE Integration section documenting the `.github/skills` symlink and manual `~/.claude/skills/` linking for global access

### Fixed
- `install.sh`: global Claude Code symlink now links each skill directory individually into `~/.claude/skills/<name>/` instead of symlinking the whole repo
- `vitest.config.js`: added `.github/**` to test exclusions to prevent duplicate test discovery via the new symlink

## [0.2.2] - 2026-03-28

### Fixed
- `bin/qa-skills`: dispatcher now `cd`s to repo root before running skill commands — previously cd'd into the skill directory, which broke all repo-root-relative command paths in `SKILL.md` `command:` fields
- `single-defects-analysis/scripts/*.sh`: replaced `$0` with `${BASH_SOURCE[0]}` in `SCRIPT_DIR` resolution across all 7 scripts (`orchestrate.sh`, `phase0-4.sh`, `check_runtime_env.sh`, `notify_feishu.sh`) — prevents SKILL_ROOT from resolving to the caller's working directory instead of the script's actual location
- `notify_feishu.sh`: removed unused `REPO_ROOT` computation (dead code)

## [0.2.1] - 2026-03-28

### Added
- `spawn-stub.mjs`: multi-backend spawn bridge — `copilot` (GitHub Models API via GITHUB_TOKEN), `api` (Anthropic Messages API or any OpenAI-compat endpoint via LLM_API_KEY/LLM_BASE_URL/LLM_MODEL), and `auto` (auto-detects best available backend from environment)
- `spawn-stub.mjs`: exported `callAnthropicAPI` and `callOpenAICompat` helpers for direct API calls with native fetch
- `spawn-stub.mjs`: `detectBridge()` — auto-detects available bridge: claude CLI → codex CLI → API keys → GitHub token → stub
- `detect-bridge.test.mjs`: full unit test coverage for `detectBridge()` auto-detection (all 5 branches, mocking `spawnSync`)

### Changed
- `env.mjs`: `getTeamsConfig`, `getFeishuConfig`, `getJiraConfig` now accept optional injectable `config` parameter (default: `loadConfig()`) — enables test isolation without environment mutation
- `env.test.mjs`: updated error-path tests to use injectable config instead of mutating `process.env`
- `spawn-stub.mjs`: `processManifest` is now `async`, `runTask` extracted as private async helper, `mkdirSync` creates parent directories for output files
- `setup`: per-skill `uv sync` — each Python skill gets its own `uv sync` in its own directory instead of a single monorepo-level sync
- `vitest.config.js`: excluded `.claude/worktrees/**` from Vitest test run to prevent worktree test noise
- `SKILL.md`: expanded SPAWN_BRIDGE documentation with full option table, copilot/api usage examples, and environment variable reference

## [0.2.0] - 2026-03-28

### Added
- Phase 2 skills migration: 9 skills ported from openclaw-qa-workspace, all openclaw runtime dependencies removed
- `lib/jira/adf.mjs` — pure ADF (Atlassian Document Format) builders: `markdownToAdf`, `buildCommentPayload`, `normalizeMentions`
- `lib/jira/client.mjs` — Jira REST client using native fetch: `getIssue`, `addComment`, `searchIssues`
- `lib/confluence/markdown.mjs` — pure Markdown → Confluence storage format converter
- `lib/env.mjs` — extended with `getJiraConfig()` (JIRA_BASE_URL, JIRA_API_TOKEN, JIRA_USER_EMAIL)
- `skills/agent-idempotency/` — agent idempotency patterns doc-skill
- `skills/github/` — GitHub workflow doc-skill
- `skills/markxmind/` — XMindMark validator with CLI and tests
- `skills/tavily-search/` — Tavily search wrapper (hardcoded API key removed, reads TAVILY_API_KEY from env)
- `skills/jira-cli/` — Jira CLI wrapper with ADF comment builder and pure user-cache module
- `skills/confluence/` — Confluence publish skill wired to `lib/confluence/markdown.mjs`
- `skills/ai-ppt-generator/` — AI PPT generator (Python/uv, X-Appbuilder-From openclaw header removed)
- `skills/pptx/` — PPTX toolkit (Python/uv, pyproject.toml)
- `skills/ppt-agent/` — presentation agent (CJS, isolated from root vitest via vitest.config.js)
- `skills/single-defects-analysis/` — defect analysis skill with SPAWN_BRIDGE escape-hatch stub and Feishu notification wiring
- `vitest.config.js` — root vitest config excluding CJS skills/ppt-agent from ESM test run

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
## [0.15.93.0] - 2026-08-02

### Added

- **Manual evidence gates support typed v3 schemas and validated closure records.** Route-specific fields, artifacts, assertions, redaction proofs, and operator instructions remain traceable through execution-contract promotion.

### Changed

- **New execution contracts enforce typed-only manual evidence.** Frozen v1/v2 contracts remain readable, while v3 rejects legacy strings and unresolved or mismatched evidence references.

### Security

- **Manual gate closure fails closed.** Optional-only requirements, fabricated template identifiers, self-attested redaction proofs, mismatched artifact kinds, and unresolved evidence references cannot produce a passing closure.
## [0.16.43.0] - 2026-08-10

### Added

- **Frozen-evidence plan-quality campaign.** Added deterministic `prepare`, `verify`, `run`, `resume`, `evaluate`, and `report` workflows with attempt-qualified identities, immutable input materialization, exact-before-semantic evaluation, and canonical report eligibility.
- **Production recovery gates.** Added no-live boundary probes and controlled process-interruption coverage for workspace preparation, operator authorization, binding, disposal, relay ownership, and retry recovery.

### Changed

- **Durable campaign trust boundaries.** Campaign journals, projections, workspaces, bindings, relay claims, semantic archives, and materialization receipts now carry synchronized same-attempt provenance and fail closed on drift, partial publication, or unsafe filesystem aliases.

### Fixed

- **Materialization-to-QPO provenance.** Derived manifests now include the issued materialization receipt digest, producing the complete frozen-runtime tuple required by binding and Phase 0 validation.
- **Crash-safe ownership and retry.** Owner reclamation, authorized resume, workspace orphan adoption, and relay retry ordinals preserve live successors and exact durable identities across interruption windows.
