#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# --help is answered by bash alone (no node runtime needed).
if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  cat <<'USAGE'
automation-review: review a Jenkins view's failed WDIO jobs.

  bash skills/automation-review/scripts/run.sh run --profile <id> [--date YYYY-MM-DD] [--dry-run] [--no-judge]
  bash skills/automation-review/scripts/run.sh resume --run <run folder> [--finalize]
  bash skills/automation-review/scripts/run.sh hand --run <run folder> [--include-cleared]     # hand check of a handed-off run
  bash skills/automation-review/scripts/run.sh hand-resume --run <run folder> [--finalize]
  bash skills/automation-review/scripts/run.sh metrics backfill [--pipeline <id>] [--since YYYY-MM-DD] [--dry-run]  # write qa-task-metrics/v1 files for existing runs and logs/sessions/*.json
  bash skills/automation-review/scripts/run.sh metrics session --file <session json> --letter A|B|C|D --run-id <id> [--case <caseKey>]  # a scheduled session's reported cost as an attempt (B without --case: the run's review_run)
  bash skills/automation-review/scripts/run.sh pending --run <run folder>  # read-only: outputs the awaited manifest still needs
  bash skills/automation-review/scripts/run.sh known list
  bash skills/automation-review/scripts/run.sh known seed --from <grok summary.json>
  bash skills/automation-review/scripts/run.sh known activate <K-dddd> [--from-case <caseId> | --any-failure]
  bash skills/automation-review/scripts/run.sh known retire <K-dddd>
  bash skills/automation-review/scripts/run.sh known add --from-case <caseId> --reason jira|wont-fix|acceptable|baseline-refresh-suite \
      [--jira KEY] [--review-by YYYY-MM-DD] [--note "<text>"]
  bash skills/automation-review/scripts/run.sh credentials list                   # saved test-account keys (no values)
  bash skills/automation-review/scripts/run.sh credentials forget --key <KEY>      # drop one key from .env and the index
  bash skills/automation-review/scripts/run.sh status [--profile <id>]     # latest run per profile + next step
  bash skills/automation-review/scripts/run.sh list [--profile <id>]       # runs per profile, newest first
  bash skills/automation-review/scripts/run.sh show --case <caseId>        # one case, public view (no secrets)
  bash skills/automation-review/scripts/run.sh handoff status --run <run folder>   # handoff/QUEUE.md (read-only)
  bash skills/automation-review/scripts/run.sh approve --run <run folder> --case <caseId> --for diagnose|jira|hand-action|fix \
      --note "<owner words>" [--cluster]                                   # owner only, in the owner's words
  bash skills/automation-review/scripts/run.sh outcome add --case <caseId> --event hand-verdict --verdict "<Test Bot verdict>" \
      --when YYYY-MM-DD [--jira KEY] [--note "<words>"]                    # a hand check done by a person, as reported
  bash skills/automation-review/scripts/run.sh outcome list [--tc <tcId>]  # outcomes.jsonl (read-only)
  bash skills/automation-review/scripts/run.sh file --run <run folder> --case <caseId>   # session C: file an approved ticket
  bash skills/automation-review/scripts/run.sh fix --run <run folder> --case <caseId>   # an approved fix, any session, any time
  bash skills/automation-review/scripts/run.sh fix-resume --run <run folder> --case <caseId> [--finalize]
  bash skills/automation-review/scripts/run.sh fix-record --run <run folder> --case <caseId> (--pr <url> --plan <fix_plan.json> [--ci-build <url>] | --status proposal-only|failed --reason "<words>" [--plan <fix_plan.json>] | --check)   # records a fix ending
  bash skills/automation-review/scripts/run.sh schedule status --profile <id>   # settings, trigger (Grok bot), last fire, next slot
  bash skills/automation-review/scripts/run.sh schedule set --profile <id> [--days mon,wed,fri] [--at HH:MM] [--enable|--disable] [--by cli|scorecard]
  bash skills/automation-review/scripts/run.sh schedule due --profile <id> [--force]   # the scheduler gate (read-only)
  bash skills/automation-review/scripts/run.sh --self-test                 # materialized run on fixtures, temp root
  bash skills/automation-review/scripts/run.sh --help

Profiles: skills/automation-review/profiles/<id>.json (reporteditor, grid, customapp, libraryhome, subscription).
With cases pending after the rules, `run` writes judgment/manifest.json, stops at awaiting-judgment
and prints SPAWN_MANIFEST: <path> and RESUME: <command> after the JSON line; dispatch the manifest,
then run the RESUME command. resume validates the outputs: a missing or invalid one gets one repair
round (SPAWN_MANIFEST: + RESUME: again), then guardrails and decisions. resume then writes
judgment/synth-manifest.json (one synthesizer request) and stops at awaiting-synthesis; dispatch it
and resume again to render. A missing or invalid synth output gets one repair round
(judgment/repair/synth-manifest.json); still invalid renders "Pattern notes unavailable". --finalize closes an unfinished repair or synthesis round without dispatch.
--no-judge renders at once, pending cases as NOT ASSESSED, with no synthesis.
pending (read-only, any time): the manifest the run awaits outputs for (judge, repair, synth, synth repair, the
hand batch or its retry round), when it was dispatched (dispatchedAtSource: the time run.json records, else the
manifest mtime) and per request output_file + status missing | written-since-dispatch | stale (older than the
dispatch, e.g. an invalid first output); a missing or stale judge output also names its input bytes and images.
summary.ready is true when nothing is missing or stale: run RESUME then, or once every dispatched agent has
returned (resume turns missing judge / synth outputs into their repair round; hand-resume --finalize dispatches
a missing hand output once more, then closes the batch).
resume also continues a run that stopped (crash) at gathered, extracted or decided-by-rules from
its saved files (checked first; a changed file or rule pack is exit 1, never silently redone).
After the render and the publish copy every run hands off (state handed-off): handoff/<target>/<slug>.json + .md
per eligible case (qa-test: POSSIBLE PROD not hand-checked; fix: SCRIPT with spec, build and error, plan-only unless
the profile says implement; diagnose / jira: hand FAIL PRODUCT, each waiting for its own owner approval) and
handoff/QUEUE.md. Only qa-test markdown holds the password (files 0600). The handoff itself sends, files and fixes nothing.
approve appends to <primary checkout>/output/automation-review/registry/approvals.jsonl (--cluster: every case of
the case's cluster) and regenerates the run's packets; resume on a rendered run hands it off.
Clearance: every run reads the open calls (this profile's earlier calls and, read-only, Grok's from the
scorecard ledger; ≤ 30 days, unsettled), fetches green consoles only for jobs with open calls, and appends one
clearance event per (open call, first passing run) to outcomes.jsonl (attribution test-changed-only |
product-changed-only | both | neither; run.json clearance). Ledger missing or locked: GROK_OPEN_CALLS_UNAVAILABLE.
known add also appends a known-promoted event. An invalid outcomes.jsonl stops run and resume (exit 1).
Hand check: hand selects one check per cluster (this run's qa-test packets, then the oldest open POSSIBLE PROD call
of an earlier run, one check per TC; a call with a clearance is not checked, listed in run.json, the JSON line and
HAND-REPORT as cleared by CI pass (<passRun>, <attribution>); --include-cleared checks it unless the spec changed
(both); every runnable check, in batches of profile handCheck.maxCases (alias batchSize):
hand prints batch 1, each hand-resume records a batch and prints the next hand/manifest-batch-<n>.json until all
are recorded; hand-resume --finalize closes only the current batch, nothing is deferred); an unresolved account is
BLOCKED (unresolved account) at once; an unresolved open URL is dispatched with a warning. It writes hand/secrets/<slug>.json (0600, the password) and hand/manifest.json
(no password; "sequential": true) and stops at awaiting-hand with SPAWN_MANIFEST: + RESUME:. Dispatch the
automation-review-hand requests one request at a time, then run hand-resume: it validates and audits each output
(an action outside the script's Actions list voids the verdict: INCONCLUSIVE (scope violation), red
notice), writes hand/<slug>.json, hand/HAND-REPORT.md and one hand-verdict outcome per TC, deletes hand/secrets
(also on failure), and re-renders (state re-rendered; the earlier report.html kept in versions/). A missing output:
hand-resume exits 1 OUTPUTS_MISSING (secrets kept); --finalize records INCONCLUSIVE (no output). A check ends
PASS / FAIL PRODUCT / FAIL SCRIPT with evidence in hand/<slug>/ (attempt-<n>.png, attempt-<n>.json step logs, REPRO.md;
else INCONCLUSIVE (invalid output: missing evidence)); INCONCLUSIVE only for host unreachable, login rejected,
setup failed: <status> or unresolved <field> (a tool gap, "hand-check gap: <field>" in HAND-REPORT); never BLOCKED.
No output, invalid output or a noted browser crash is dispatched once more per batch: hand-resume writes
hand/manifest-retry.json (batch n: hand/manifest-batch-<n>-retry.json) and prints SPAWN_MANIFEST: + RESUME: again (secrets kept); the second result stands. Nothing to dispatch:
hand goes to re-rendered at once. Every scripted action (save, share, delete… included) is allowed for the hand check:
approve --for hand-action (recorded before hand) unlocks nothing for scripted actions (owner decision C); it takes
this run's caseId or an open POSSIBLE PROD call of an earlier run (it then covers that TC's check for 30 days). The hand agent logs in
only through skills/automation-review/scripts/hand-login.sh <secrets file> <ref>, which types the password. A check
whose script creates its object over REST first (a custom app: createCustomApp + openCustomAppById) gets
hand/<slug>/setup.json; the agent runs skills/automation-review/scripts/hand-setup.sh <secrets file> <setup.json>
[--cleanup] (closed recipe registry: custom-app.create / custom-app.delete), which prints only { id, openUrl }.
Session stamps: <run folder>/receipts/ (start at run, end at handed-off; the hand stage as automation-review-hand);
phase trace: <run folder>/trace/.
--self-test: one materialized run of the reporteditor profile on committed fixtures (fake Jenkins,
no network) in a temp data root; prints { ok, checks }, exit 0 / 1.
Publish copy (profile publish.copy: true): areview-<profile>-<reviewDate>.html in
AUTOMATION_REVIEW_PUBLISH_DIR, else profile publish.dir, else ~/Work/qa-runs/review-html
(a differing earlier file kept as …-<sha8>.prior.html; --dry-run never publishes).
Output: one JSON line (apiVersion automation-review/v1). Run folder:
  <primary checkout>/output/automation-review/<profile>/<reviewDate>[-n]/  (QA_SKILLS_MAIN_ROOT overrides)
Registries: <primary checkout>/output/automation-review/registry/{known-issues.json,approvals.jsonl,outcomes.jsonl}
Scheduled runs: skills/automation-review/scripts/scheduled.sh <profile> [--force] [--trigger grok-bot|terminal]
(fired hourly by the automation-review Grok bot, scheduled/grok-bot.md; ADR 0054 + amendment): lock, schedule due,
then session A (review, to handed-off) and session B (hand check); registry/schedule-log.jsonl (not-due fires:
logs/sessions/<profile>-fires.jsonl).
file (session C, SPEC-actions F4): only for a case whose ticket state is approved and a profile with handoff.jira
project + issueType. It checks handoff/jira/<slug>.ticket.json (written by the session's agent: summary, description,
steps, expected, actual, environment, comment; no placeholder, password or secret), searches the profile project for an
open ticket naming the TC id (skills/jira-cli search-jira.sh) and adds ONE evidence comment to it (linked), else creates
the ticket with the profile fields and label ai-discovered and attaches hand/<slug>/attempt-*.png (filed); then appends
a jira-linked outcome, writes handoff/jira/<slug>.result.json { status filed|linked|failed, reason?, at } and re-renders
the report in place. A failed attempt writes the result file only (ticket: failed; approve again to retry).
fix (owner decision 2026-11-21: any session, any time; scheduled.sh session D is one trigger of the same steps, never the
only one): only for a case whose fix state is approved in a profile with handoff.fix.mode approved-draft (the fix-record
--check gate; else exit 1, nothing written). It runs qa-wdio-fix-jobs worktree --mode approved-draft --case (a fresh
worktree; failed → recorded failed), writes handoff/fix/<slug>/manifest.json (one automation-review-fix request; its task
is the fix prompt shared with session D, its output work/fix_plan.json) and handoff/fix/<slug>/fix-session.json (the start),
and stops with SPAWN_MANIFEST: + RESUME:. fix-resume after the dispatch: a plan written since the start → validate →
candidate → local-run → publish (a draft PR only), then fix-record, the report re-rendered and the publish copy refreshed;
prints status draft-pr (pr) | proposal-only | failed (reason). No plan: exit 1 OUTPUTS_MISSING; --finalize records failed
(no fix output). The agent writes; the CLI acts; nothing is ever merged or marked ready.
Exit codes: 0 ok, 1 usage or validation, 2 environment (network, lock held, publish checksum mismatch).
USAGE
  exit 0
fi

source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
if ! load_node_runtime; then
  printf '%s\n' '{"apiVersion":"automation-review/v1","exitCode":2,"error":"NODE_DEPENDENCY_MISSING"}'
  exit 2
fi
exec node "$SCRIPT_DIR/run.mjs" "$@"
