# Capability map: `automation-review` skill — V1 (draft for approval)

Status: **approved 2026-11-18** with the owner decisions in §10 and two deferred items added to §9
(knowledge integration, eval pipeline). Module specs (`SPEC-<module-id>.md`) follow in
build order. Parent context: the Grok Review Bot workflow (pasted 2026-11-18), the harness scorecard
([`docs/2026-11-14-claim-ledger/`](../2026-11-14-claim-ledger/)).

## 1. Objective

A local, scheduled skill that reviews the latest results of automation report sources (V1: Jenkins
views of WDIO jobs), classifies every failed TC, writes the owner's review page, and prepares
handoffs to other bots under explicit gates. It **replaces the Grok Review Bot** (owner,
2026-11-18) and its per-run improvisation. Each run's helper scripts are rewritten by hand
(`aft1118-specs.py`, `extract-afternoon.py`, …), and its summary JSON shape drifts day to day:
11-16 uses `failures[].class = "KNOWN"`, 11-18 uses `"Possible prod failure"` and different keys.
This skill replaces that with:

- **Layers.** Deterministic code gathers, extracts, applies rules, validates and renders. The LLM is
  called only for the judgment rules cannot make, and its output is checked by rules afterwards.
- **One fixed contract** (`qa-review/v1`) for cases, run summaries and outcomes, so the scorecard
  reads one shape forever and a new report type is a new adapter, not a new parser.
- **Measured.** Every run leaves evidence, session receipts (cost, tokens, model), and phase
  timings. Every call can later be settled as right or wrong, and the scorecard shows how good
  the skill is.
- **Scheduled** every other day, unattended up to the point that needs an agent session.

User stories:
- As the owner, every other morning I open one HTML page per profile, the same layout as
  `afternoon-review-2026-10-26-ref.html`, with every failed TC classified, full repro details,
  and nothing invented (unresolved fields say `UNRESOLVED — need <what>`).
- As the owner, I never re-review a failure I already accepted: known issues and recent hand
  results decide those cases without an LLM call.
- As the owner, when a possible-prod call later turns out to be product or not a problem, that
  outcome reaches the scorecard: automatically where the evidence exists, or by one answer from me.
- As the owner, I add a new report type (Android Espresso, an Allure or Playwright HTML report) by
  writing an adapter, a rule pack and a profile, with no change to the core.

## 2. Pipeline and layers

```
 profile (views, adapter, rules, handoff policy, schedule)
   │
   ▼
 L0 GATHER (adapter, I/O)      jobs, builds, running vs last completed, consoles, env line,
   │                           commit, spec + helpers at that commit, Spectre baseline/test/diff
   ▼
 L1 EXTRACT (adapter, pure)    Case records: full TC id, spec, account, project+GUID,
   │                           object+GUID, exact open URL, actions, expected, actual, retries,
   │                           signals; anything not found → explicit `unresolved[]`
   ▼
 L2 RULES (core, pure)         ordered decision table over signals + registries + history:
   │                           NOT ASSESSED → KNOWN → carry-forward → ENV → priors
   │                           terminal decisions stop here (no LLM)
   ▼
 L3 JUDGE (core → agent)       SPAWN_MANIFEST, one subagent per failure cluster
   │                           (job + build + error signature), vision for Spectre;
   │                           structured JSON out, schema-validated
   ▼
 L4 GUARDRAILS (core, pure)    post-judgment checks that can only move a call *towards*
   │                           POSSIBLE PROD or NOT ASSESSED, each override recorded
   ▼
 L5 SYNTHESIZE (agent)         one small call: pattern notes A/B/C + headline
   ▼
 L6 RENDER + PUBLISH (pure + I/O)  qa-review/v1 summary JSON, HTML (ref layout), sha256,
   │                              prior versions kept
   ▼
 L7 HANDOFF (core, gated)      packets per bot + approval ledger; no file/fix in V1
   ▼
 L8 HAND CHECK (agent, browser) QA-Test packets run locally: repeat count, screenshots, verdict
                                (Test Bot format); re-render with the Hand check column filled
```

Every decision records `decidedBy`: `rule:<id>`, `llm:<cluster>`, `guardrail:<id>` or `owner`.
That field is how the scorecard separates the accuracy of rules from the accuracy of the LLM, and
how a rule earns or loses the right to be terminal (§5.3).

## 3. Modules

| Module id | Responsibility | Depends on |
|---|---|---|
| `review-contract` | `qa-review/v1` schemas: Case, Decision, RunSummary, Outcome, HandoffPacket; class taxonomy; adapter interface; validators | — |
| `wdio-jenkins-adapter` | L0 + L1 for Jenkins WDIO views: job snapshot, console parsers, env/commit, spec/constant resolution, URL builder, Spectre fetch | review-contract |
| `rule-engine` | L2 + L4: signal → decision table (rule packs as JSON data), known-issue registry, hand-result lookup, carry-forward, guardrails | review-contract |
| `judgment` | L3 + L5: clustering, bounded prompt context, spawn manifest, judge and synthesizer agent definitions (Claude, Copilot and Codex mirrors), output validation, resume | review-contract, rule-engine |
| `report-render` | L6: summary JSON, HTML matching the ref template, self-check quality block, versioning, checksum, optional publish copy | review-contract |
| `review-run` | CLI and run state machine (`run.json`), profiles, run dir layout, session stamps, phase timings (run-trace), single-flight lock, resume | all of the above |
| `handoff` | L7: per-bot packets, gate rules, `approvals.jsonl`, `handoff status` | review-contract, review-run |
| `hand-check` | L8: local executor for QA-Test packets (browser, scope-guarded), Test Bot-format report, re-render | handoff |
| `outcomes` | Ground truth: stable case identity across runs, outcome events, clearance attribution, known-registry promotion | review-contract, review-run |
| `scheduler` | launchd trigger, every-other-day gate, headless orchestrator sessions (ADR 0054) | review-run, hand-check |
| `scorecard-areview` | harness-scorecard reader, metrics and UI row for this skill (catalog additions need sign-off) | review-contract, outcomes |

Build order: `review-contract` → `wdio-jenkins-adapter`, `rule-engine` → `judgment`,
`report-render` → `review-run` (**first usable manual run**) → `handoff`, `outcomes` →
`hand-check` → `scorecard-areview` → `scheduler`.

Session stamps ship with `review-run`, the first runnable slice, so cost evidence starts on day
one. The scorecard has no backfill before `RECEIPTS_SINCE`.

## 4. Key design per module (detail goes in each module spec)

### 4.1 `review-contract`

- **Class taxonomy** (exact tokens, same as the Review Bot contract in `grok-bot-changes.md`):
  `POSSIBLE PROD`, `SCRIPT`, `IMAGE`, `ENV`, `KNOWN`, `NOT ASSESSED`. `KNOWN` always carries its
  reference: `KNOWN (BCIN-10526)` or `KNOWN (K-0007)` for a registry entry with no ticket.
- **Case identity:** `caseKey = <adapter>:<job>:<tcId>` (stable across runs);
  `caseId = <profile>:<YYYY-MM-DD>:<caseKey>` (one per run). TC ids are always full
  (`TC99187_04`, never `_04/_05` or `TC99187_*`).
- **Field state:** every Case field is `{ value, source }` or `{ unresolved: "<what is missing>" }`.
  A renderer never prints an unresolved field as anything other than `UNRESOLVED — need …`.
- **Adapter interface** (the expandability seam):

```js
// adapters/<id>/index.mjs — the only adapter-specific code the core sees
export const adapter = Object.freeze({
  id: 'wdio-jenkins',
  snapshot: (profile, io) => {/* → JobSnapshot[] (running, lastCompleted, result, version, commit) */},
  gather: (job, io) => {/* → RawFailure[] (console, spec sources, screenshots on disk) */},
  extract: (raw) => {/* pure → Case[] with signals and unresolved[] */},
  rulePack: 'rules/wdio-jenkins.json',
  judgeContext: (kase) => {/* pure → bounded prompt sections for this report type */},
});
```

### 4.2 `wdio-jenkins-adapter`

- All Jenkins HTTP goes through `skills/jenkins/scripts/jenkins.mjs` (jenkins skill rule). It is
  read-only: no build, stop or config calls.
- **Network (verified 2026-11-18):** this Mac reaches Jenkins and Spectre only through the lab proxy
  (`http://10.23.37.244:8888`; direct Jenkins returns no connection). `jenkins.mjs` works when run
  with `NODE_USE_ENV_PROXY=1 HTTP_PROXY=<proxy>`. The profile names the proxy, and `run.sh` exports
  it for the adapter's processes only.
- `jobs` returns `lastBuild` only. The adapter needs `lastCompletedBuild` and `building`, so it
  extends `jenkins.mjs` with one read-only `view-snapshot` verb (tested in the jenkins skill). It
  does not call curl. Spectre is not Jenkins, so it gets its own small proxied fetch module.
- **Snapshot:** for each job: `lastBuild` and `lastCompletedBuild`. A building `lastBuild` is
  recorded as **running**, and the result comes from the last completed build, labelled
  `older completed result (#n, <date>)`. A job that is `notbuilt` or `disabled` with no build is
  `NOT ASSESSED`. Timestamps are converted to the profile's zone (Asia/Shanghai).
- **Console parsers** (pure, one per pattern, each with real sanitized fixtures):
  `FAILED in chrome - file:///specs/…`, the `Failed Spec Files` / Failed Detail block, retries per
  TC, `is not a valid selector`, `Unexpected error dialogue`, DiagTrace status codes, MultiJob
  `Failed to trigger build`, the `npm run regression-CI` env line (`--baseUrl`, CI and web-server
  users; the artifact-repo login is ignored), git repo + commit, Library and iServer versions.
- **Spec source:** `git show <commit>:<path>` from the local web-dossier clone
  (`~/Documents/Repository/web-dossier`, branch `m2021`, specs under `tests/wdio/specs/`; path
  overridable as `WEB_DOSSIER_REPO`). A missing commit triggers `git fetch origin m2021`. Never
  checkout. The spec, its page objects and its
  constants resolve the login user/password, project name+GUID, object name+GUID, actions and
  assertions. A GUID not found in the source is `unresolved`, never guessed.
- **Exact open URL** is built only from resolved parts (`baseUrl` + `app/<projectGuid>/<objectGuid>`
  + the spec's path suffix). A validator rejects any `<…>` placeholder and any GUID that isn't
  32 hex characters.
- **Spectre:** run-page `<tr id="test_<id>">`: the first three `/media/` hrefs = baseline, test,
  diff. They are downloaded into the run's evidence folder (untrusted-download rules apply).

### 4.3 `rule-engine`

Rules are **data** (`rules/<adapter>.json`), evaluated in this order:

| Order | Rule family | Example | Terminal? |
|---|---|---|---|
| 1 | Not assessed | job notbuilt/disabled, no completed build, console unreadable | yes |
| 2 | Known issue | registry entry matches TC + signature, not expired | yes |
| 3 | Recent hand result | hand `FAIL PRODUCT` on the same TC within 3 days → `KNOWN (<key>)`; any other hand result is shown in the **Hand check** column only | product → yes; else no |
| 4 | Carry-forward | same TC, same signature, same product version and spec unchanged since an owner-confirmed decision → reuse it | yes |
| 5 | Environment | trigger failure, agent offline, `ECONNREFUSED` to baseUrl, npm install failure | yes |
| 6 | Priors | invalid selector → prior `SCRIPT`; error dialog / API 5xx → prior `POSSIBLE PROD`; element not found → **no prior** ("missing elements aren't automatically script bugs"); Spectre mismatch → judge always | no |

**Registries** (data root, not the repo; back them up like `corrections.jsonl`):
`registry/known-issues.json` holds the owner's accepted exceptions: matcher, reason
(`jira` | `wont-fix` | `acceptable` | `baseline-refresh-suite`), added-by, added-at and a
`reviewBy` date. An expired entry stops matching and is listed in the report.

**Guardrails (L4)**, applied after judgment. They never move a call away from POSSIBLE PROD:
- G1 `IMAGE` needs baseline, test and diff on disk and a judge statement that product behavior is
  correct. Otherwise the call becomes `POSSIBLE PROD`, with the doubt noted.
- G2 low confidence, or "unsure between IMAGE and prod" → `POSSIBLE PROD` (the standing rule).
- G3 `SCRIPT` on an element-not-found signal needs a cited script reason (selector changed in the
  commit range, flaky across retries, element visible in the screenshot, hand PASS). Otherwise
  `POSSIBLE PROD`.
- G4 judge output that fails the schema is repaired once, then becomes `NOT ASSESSED (judge
  output invalid)`. Never a silent default class.

### 4.4 `judgment`

- **Clusters:** cases sharing (job, build, normalized error signature) go to one judge call, so 5
  BCIN-9416 TCs failing the same way cost one call.
- **Bounded context per cluster:** case records, console excerpt, spec + helper snippets, rule
  signals and prior, the last 5 runs' history of those TCs (class, hand, clearance), registry
  near-misses, image paths for vision.
- **Agents:** `automation-review-judge` (per cluster) and `automation-review-synth` (pattern
  notes). Mirrored to `.github/agents`, `.claude/agents` and `.codex/agents`. Dispatch is
  orchestrator-only: `SPAWN_MANIFEST: <path>`, then `run.sh resume`. The judge writes all prose:
  notes, numbered steps, Expect/Actual, and the Jira-STR-shaped repro for POSSIBLE PROD. Scripts
  never write prose. This keeps CLAUDE.md's "agents generate documents" rule: the renderer only
  places agent- or rule-authored fields into a fixed template.

### 4.5 `report-render`

- Same `<style>`, class names, section order and card skeleton as the ref. Badge text = the
  class token; badge colors from the ref (POSSIBLE PROD `#b3261e`, SCRIPT `#1f5fbf`, IMAGE
  `#b26a00`, ENV `#555`), plus two new colors to approve: KNOWN `#2e7d32`/`#e8f5e9`, NOT ASSESSED
  `#777`/`#f3f3f3`.
- Summary table columns: **Class | Job | Test IDs | Hand check | Notes** (scorecard bot contract;
  the parser finds columns by header name). Notes links to the card `#cN`.
- Cards: `kv` (job/build + console links, spec, test IDs, login), excerpt, Manual verification
  (environment table with `baseUrl`, `project`, `object`, `exact open URL`, `Library/server`; steps;
  Actual), and `.shots` (Spectre label + base64 thumbs + lightbox) for IMAGE and visual POSSIBLE
  PROD cases.
- **Self-check block** in the summary JSON: placeholder count (must be 0), cases with every
  required field resolved, visual cases with all three screenshots. Render fails if placeholders
  exist.
- **Versions:** a re-render that differs from the existing file moves the old one to
  `versions/report-<sha8>.html`. `report.sha256` is written and verified after the copy.

### 4.6 `review-run`

- `bash skills/automation-review/scripts/run.sh run --profile afternoon` runs L0–L2, writes the
  manifest and stops. `run.sh resume --run <dir>` runs L4–L7 after dispatch.
  `run.sh status|list|show --case <caseId>`. Exit codes follow the scorecard's: 0, 1 usage, 2 env.
- Run dir: `<primary>/output/automation-review/<profile>/<YYYY-MM-DD>[-n]/` → `run.json` (state:
  gathered → decided-by-rules → awaiting-judgment → judged → rendered → handed-off), `snapshot.json`,
  `cases/*.json`, `evidence/<caseId>/…`, `judgment/{manifest.json,out/}`, `review-summary.json`,
  `report.html`, `receipts/` (session stamps at start and at resume), run-trace stage events.
- Profiles are committed: `skills/automation-review/profiles/{afternoon,reporteditor}.json` (views,
  CI label, zone, adapter, rule pack, handoff policy, schedule). No secrets in profiles.

### 4.7 `handoff`

| Target | Gets | Gate (V1) |
|---|---|---|
| QA-Test | POSSIBLE PROD cases with full repro (Jira STR shape), evidence, hand-check ask (repeat count, screenshots, verdict) | Packet written automatically and run by `hand-check` (§4.8a). Steps that save, subscribe, share, delete or send are marked `needs-permission` |
| Diagnose | hand-confirmed product cases: mechanism, last-good/first-bad, code changes, uncertainties | hand verdict = product **and** an owner approval record |
| Fix | SCRIPT cases with exact IDs, spec, build, error | `fix.mode` in the profile: `plan-only` (the current ReportEditor STOP) or `implement`. ENV and unresolved POSSIBLE PROD are never fix assignments |
| Jira | confirmed steps, evidence, diagnosis limits | a separate owner filing approval. Never rewrites an existing ticket |

`run.sh approve --case <id> --for diagnose|jira|hand-action --note "<owner words>"` appends to
`approvals.jsonl`. Apart from the hand check, V1 writes packets and queue status only. It dispatches
no Diagnose, Fix or Jira work.

### 4.8a `hand-check` (owner, 2026-11-18: local executor in V1)

- **Input:** this run's QA-Test packets. One check per cluster: the representative TC is checked,
  and siblings inherit its verdict with `inherited: true`. Each run is capped at `handCheck.maxCases`
  (default 6), ordered new failures first, then the oldest unchecked POSSIBLE PROD from earlier runs,
  so the 2-day rule (`unchecked-prod`) is met.
- **Executor:** an `automation-review-hand` agent using the `strategy-test` knowledge skill and
  `playwright-cli`. It opens the exact open URL as the spec's account, follows the numbered steps,
  stops at the first attempt that reproduces the failure, else tries again up to
  `handCheck.maxAttempts` (default 1), and saves a screenshot per attempt. Browser sessions run
  one at a time.
- **Scope guard:** before acting, the agent compares each step with the packet's allowed actions.
  A step marked `needs-permission` without a matching `hand-action` approval is not performed, and
  the verdict is `BLOCKED (owner stop)`. A packet with an UNRESOLVED account is
  `BLOCKED (unresolved account)` without a browser run; an UNRESOLVED open URL is dispatched with a
  warning (SPEC-hand-check, owner decision B, 2026-11-19).
- **Amended at Checkpoint F (2026-11-21):** the scope guard above is superseded by owner decision C
  (SPEC-hand-check "Owner decision C", 2026-11-19; `lib/hand/audit.mjs`). The hand agent may perform every
  action of the script's Actions list, the data-changing (`needsPermission`) ones included, with or without a
  `hand-action` approval; an approval is still recorded but widens nothing. An action outside the script's
  list is never performed: the hand-resume audit voids that verdict (red notice). `BLOCKED (owner stop)` is
  no longer a hand verdict.
- **Output:** `hand/HAND-REPORT.md` in the Test Bot contract format (`| Case | IDs | Verdict | Class |
  Notes |`, `**When:**`), so existing parsers read it, plus `hand/<caseId>.json` and screenshots.
  The report is then re-rendered with the Hand check column filled. The pre-hand version is kept,
  and the first call stays the scored triage.

### 4.8 `outcomes` (how a call later becomes "genuine prod" or "not an issue")

Each case has a lifecycle. Outcome events append to `<data root>/automation-review/outcomes.jsonl`
with source and date:

| Event | Source | Automatic? | Settles |
|---|---|---|---|
| hand verdict (product / pass / blocked / inconclusive) | QA-Test results; Grok `HAND-REPORT.md` for the same TC | yes | POSSIBLE PROD true/false |
| Jira defect names the TC; later resolved real / not real | scorecard Jira reader (genuineness §6) | yes | true product / false |
| script fix merged and green 14 days | scorecard fix rows | yes | SCRIPT true; POSSIBLE PROD false |
| **clearance attribution**: the TC passes on a later run | next review run: `git log <failCommit>..<passCommit> -- <spec + imported helpers>` and the product version change between the two builds | yes | see below |
| owner answer | scorecard "Needs your input" queue (existing corrections store) | no | anything |
| promoted to known issue | `run.sh known add --from-case <id> --reason …` | no (owner) | prospective only: stops future raises |

Clearance attribution classes: `test-changed-only` (strong: the earlier POSSIBLE PROD was false,
or the SCRIPT call was true), `product-changed-only` (supports product or env; shown, not
settling), `both`, `neither` (flaky or env). **Owner 2026-11-18:** `test-changed-only` settles
automatically, for this skill's calls **and** for Grok `review.*` rows of the same TC. A Grok call
can be settled only by a clearance an `automation-review` run observes from now on; a TC that
already cleared before the skill existed stays as it is. **Retrospective truth** (was the call right?) stays in
the scorecard's corrections store, the single owner-answer store. **Prospective policy** (stop
raising this) lives in the known registry. The two are never merged.

### 4.9 `scheduler`

- launchd fires daily at the profile's time. A gate runs the profile only if its last complete run
  is ≥ 40 h old (`--force` overrides), so a sleeping Mac catches up instead of skipping a cycle.
  Single-flight lock per profile.
- **Headless orchestrator (owner 2026-11-18; ADR 0054):** after the gate, the scheduler starts
  a top-level, non-interactive Claude Code session with a pinned model, a fixed tool allow-list and
  the prompt `/automation-review scheduled --profile <p>`. That session is the orchestrator. It
  dispatches the judge, synth and hand agents natively through the Agent tool and stamps its own
  session id. No script ever stands in for a subagent, so the Spawn Bridge rule holds.
- **Two sessions per run, for clean cost:** session A runs review (L0–L7) and session B runs
  hand-check (L8). They stamp skill names `automation-review` and `automation-review-hand`, so
  neither is a cross-skill shared session (Stage 2 §4.3), and cost per triaged TC and cost per hand
  verdict stay separate.
- A failed session leaves `run.json` at its last state. The next trigger resumes it, never
  restarts it.

### 4.10 `scorecard-areview`

- Reader `readers/areview/` reads `review-summary.json` (`qa-review/v1`), `cases/`, `outcomes.jsonl`,
  `approvals.jsonl` and receipts. One shape, so no shape detection.
- Rows reuse the `pipeline-tc` lane with `facts.origin: 'areview'`, the way `fix` separates `grok`
  and `direct`. Hand-verdict matching, Jira naming, fix-green and the queue are then shared, not
  copied. Existing `review.*` metrics gain an origin filter so Grok numbers do not move. Each row's
  facts also carry `decidedBy`, `rule`, `guardrail` and the field-completeness flags.
- Proposed metrics (skill key `areview`, catalog additions need your sign-off):

| id | Question | Kind |
|---|---|---|
| `areview.coverage` | every failed TC triaged (not NOT ASSESSED)? | rate |
| `areview.prod-precision` / `.prod-recall-observed` / `.misclassified` / `.unchecked-prod` | same definitions and settlement order as `review.*`, plus clearance attribution if approved | rate |
| `areview.script-precision` | SCRIPT calls that stayed script (fix green) vs later product evidence | rate |
| `areview.image-precision` | IMAGE calls not later proven product | rate |
| `areview.field-completeness` | POSSIBLE PROD cards with every STR field resolved (no truth wait) | rate |
| `areview.rule-share` | cases decided without the LLM | rate (efficiency, not quality) |
| breakdown `layer` | each rate split by `decidedBy` family: rule / llm / guardrail / owner | breakdown |
| breakdown `rule` | precision per rule id (drives §5.3) | breakdown |
| `areview.on-schedule` | due slots that produced a rendered report | rate |
| `areviewhand.conclusive` / `.product-precision` | same definitions as `hand.*`, over local hand checks | rate |
| `areviewhand.blocked-by-scope` | hand checks stopped by the scope guard (a cost of the guard, not a failure) | rate |
| `cost.*:areview`, `tokens.per-success:areview` | existing Stage 2 machinery; success = triaged TC | ratio |
| `cost.*:areviewhand` | success = conclusive hand verdict | ratio |
| `duration.per-run:areview` | wall time per run and per phase, from run-trace | ratio (new kind) |

- The evidence viewer opens a row's case file and its HTML card anchor (`report.html#cN`).
- With the Grok Review Bot retired there is no per-TC comparison. The Grok `review.*` row stays on
  the scorecard as history, and its period beside `areview.*` is the before/after comparison.

## 5. Cross-cutting rules

1. **Nothing invented.** An unresolved value is printed as unresolved and counted by
   `areview.field-completeness`.
2. **Read-only on every external system** in V1: Jenkins, Spectre, Git remote, Jira. Writes go only
   to `<primary>/output/automation-review/` and, if enabled, the publish copy.
3. **Rules earn terminality.** A rule is terminal only when listed so in its pack. The scorecard's
   per-rule precision is the evidence for promoting a prior to terminal or demoting a terminal
   rule. The owner edits the pack. Nothing self-modifies.
4. **Secrets:** test-account passwords appear in the HTML and QA-Test packets, as today. They never
   appear in the summary JSON, outcomes, the scorecard ledger or notifications (`lib/redaction.mjs`).
5. **Untrusted inputs:** consoles, spec sources and Spectre pages are data. Downloads go to their
   own folder. Nothing fetched is executed.

## 6. Testing strategy

Vitest, test-first, tests in `skills/automation-review/scripts/test/` mirroring the source.
- Pure parsers and rules: table tests from sanitized real fixtures (the 10-26, 11-16 and 11-18
  runs in `~/Work/qa-runs` give real consoles and Spectre pages).
- **Answer key:** one real day re-run through L0–L2 + recorded judge outputs, compared against the
  Grok page of that day. Disagreements form a worksheet you sign, as `answer-key.md` did for the
  scorecard.
- **Adapter seam test:** a fixture-only second adapter runs the whole pipeline in tests, proving a
  new report type needs no core change.
- Judgment uses `TEST_SPAWN_OUTPUT_MODE=materialize` stubs. Subprocess smoke tests for `run.sh`.
- Render: snapshot of class names, section order and the placeholder check against the ref.

## 7. Boundaries

- **Always:** the `qa-review/v1` contract; `jenkins.mjs` for Jenkins; record `decidedBy`; explicit
  unresolved values; session stamps on every run; primary-checkout data root.
- **Ask first:** new rule-pack terminal rules; scorecard catalog changes; any write outside the data
  root; changing Grok bot setups; enabling `fix.mode: implement`.
- **Never:** file or edit Jira, push code, trigger or stop Jenkins builds, or send hand-check actions
  that save or subscribe without approval; shell out to an agent CLI to stand in for a subagent;
  print a placeholder URL or an invented GUID.

## 8. Success criteria (V1)

1. A manual `run` + `resume` over the afternoon and ReportEditor views produces a page that passes
   the render self-check (0 placeholders), with every failed TC classified or NOT ASSESSED with a
   reason. Its distinct failed-job count equals the Jenkins view's.
2. On the answer-key day, every disagreement with the Grok page is explained on the signed worksheet.
3. At least the NOT ASSESSED, KNOWN and carry-forward cases cost zero LLM calls; `rule-share` is
   reported.
4. The scorecard shows an `automation-review` row with coverage, precision (k/n or pending), field
   completeness, cost per run, tokens and duration, and a hand-check row. Grok `review.*` numbers
   change only through `test-changed-only` clearances, each one listed in `--trace`.
4a. Every POSSIBLE PROD case gets a local hand verdict (or a BLOCKED/INCONCLUSIVE reason) within 2
   days. No hand check performs a `needs-permission` step without an approval record.
5. Recording a hand result, a Jira link or a clearance on a later run settles the earlier call
   without editing the old run folder.
   *Amended at Checkpoint F (2026-11-21), to match the code:* 4a's second sentence reads "No hand check
   performs an action outside the script's Actions list; one that does has its verdict voided" (owner
   decision C, §4.8a). 5 holds for registry facts (hand verdicts, clearances, `jira-linked`, `fix-opened`
   live in `outcomes.jsonl` and settle by caseKey). The F4 / F5 action verbs do write into the run folder of
   the case they acted on: `run.sh file` writes `handoff/jira/<slug>.result.json` (and the pending marker
   `<slug>.attempt.json`), `run.sh fix-record` writes `handoff/fix/<slug>.result.json`, session D's
   qa-wdio-fix-jobs run lives under `handoff/fix/<slug>/`, and `approve`, `file` and `fix-record` re-render
   that run's report in place (earlier page kept in `versions/`; `run.json` is not written).
6. The scheduler runs a profile every other day, catches up after sleep, never runs two at once,
   and `areview.on-schedule` reflects missed slots.

## 9. Out of scope (deferred to V2)

- Dispatching Diagnose, Fix or Jira skills automatically after approval: V1 records approvals and
  packets. **Moved into scope 2026-11-20 (owner) for Jira and Fix:** approved defects are filed and SCRIPT findings get
  unattended locator / step fixes as draft PRs (Phase 6 F3–F5, `SPEC-actions.md`). Diagnose stays deferred.
- Teams/Feishu notifications on finish.
- Rule promotion suggestions computed automatically: V1 shows per-rule precision; you decide.
- A real second adapter (Espresso, Allure, Playwright report): V1 proves the seam with a fixture
  adapter.
- Asking the Grok Review Bot to emit `qa-review/v1`.
- **Knowledge integration** (owner, 2026-11-18). Two directions through `strategy-knowledge`:
  - *Consume:* the judge and the hand-check agent get the matching wiki articles (feature
    behavior, known product quirks, environment notes) as bounded context, chosen by deterministic
    keyword retrieval (`lib/wiki-retrieval.mjs`).
  - *Produce:* settled outcomes (confirmed product issues, accepted exceptions, recurring script
    patterns) are compiled into wiki articles through `qa-wiki-compiler`, so the lessons outlive
    the registry.
  - Deferred because V1 must first show which judgments fail. Knowledge is added where the
    scorecard shows it is needed, and its effect is measured by the eval pipeline below.
- **Eval pipeline for rule and judge changes** (owner, 2026-11-18). Any change to a rule pack, a
  guardrail, the judge or synth agent prompt, or the judge model runs through an offline replay
  before it ships:
  - an `automation-review` adapter for `lib/eval-harness`;
  - cases = frozen judge inputs plus their settled truth (hand verdict, Jira genuineness,
    clearance, owner answer);
  - metrics = precision and recall per class, field completeness, guardrail fire rate, rule share
    and cost, each compared against the current version;
  - a gate: no regression on settled POSSIBLE PROD recall.
  - V1 provides the hooks this needs, at almost no cost: every Decision records
    `versions.pack/judge/synth` (sha8), and every judge call's exact input is frozen at
    `judgment/in/<cluster>.json` (see `SPEC-review-contract`, `SPEC-judgment`). Deferred because it
    needs settled truth, which V1 runs start producing.

## 10. Owner decisions (2026-11-18)

| # | Question | Answer |
|---|---|---|
| 1 | Replace the Grok Review Bot or run alongside? | **Replace now.** No per-TC comparison; Grok history stays on the scorecard |
| 2 | Unattended agent stage | **Headless orchestrator** started by the scheduler (ADR 0054) |
| 3 | Who runs QA-Test packets in V1? | **Local executor in V1** (`hand-check`, §4.8a) |
| 4 | Clearance attribution as settlement | **Yes, `test-changed-only` settles, for this skill and for Grok `review.*`** |

Standing assumptions (unchanged unless you correct them): skill name `automation-review`, keys
`areview` / `areviewhand`; profiles `afternoon` (CustomAppWebTest, LibraryHome,
SubscriptionWebTest) and `reporteditor` (ReportEditor); the Class cell uses the contract tokens,
not the friendly badge labels in the pasted Grok text; the publish copy, if enabled, goes to
`~/Work/qa-runs/review-html/areview-<profile>-<date>.html`, a name the Grok reader is taught to skip.

Verified facts (2026-11-18): Jenkins and Spectre are reachable only through the lab proxy;
`jenkins.mjs` lists the ReportEditor view through it with `NODE_USE_ENV_PROXY=1`; the web-dossier
clone is at `~/Documents/Repository/web-dossier` on `m2021`.
