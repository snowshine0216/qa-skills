#!/usr/bin/env bash
# defect-verify: Ready For Validation verify queue (list, apply, comment) and run recording (start, step, end, report).
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../../../lib/freshness/minVersionGate.sh"
qa_skills_min_version_gate || exit 3

usage() {
  cat <<'EOF'
Usage: bash skills/defect-verify/scripts/run.sh <verb> [options]

  list    [--mine] [--json]                               Ready For Validation defects, oldest update first: the
                                                          consumption QA owners' queue (QA Owner or assignee on
                                                          lib/qa-owners/consumption.json); --mine: your own queue.
                                                          Defects labelled ai-verify-not-testable are left out
  owner   <KEY> [--json]                                  Read-only: the QA Owner (else the assignee) to greet and
                                                          mention: {accountId, displayName, source: qa-owner|assignee|none}
  apply   <KEY> --verdict pass|failed|blocked|not-testable [--run-dir <RUN_DIR>] [--confirmed]
          Manual apply previews the plan (exit 4). Use --confirmed to label and close on pass.
          Auto-mode runs imply --confirmed and leave passes open by default.
          Set DEFECT_VERIFY_AUTO_CLOSE=true to close passed defects automatically; a pass assigned to xuyin
          (DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES) is always closed directly.
          A confirmed apply with --run-dir records an apply step in <RUN_DIR>/trace.jsonl.
          Interactive runs: refused (exit 2) until approve-verdict closed ok.
          not-testable labels ai-verify-not-testable and never transitions; in auto mode it needs
          results.json not_testable { category, reason } (exit 2 otherwise)
  comment <KEY> --run-dir <RUN_DIR> --posted <commentId> [--url <url>] [--payload <file>] [--dry-run]
          Record-only, after posting through the MCP HTML path inside an open comment step: no Jira call.
          Writes comment-receipt.json (and comment.json from --payload, never sent) and closes the step ok.
          Refused (exit 2) unless the comment step is open. commentId is digits; --url must be https
  comment <KEY> --run-dir <RUN_DIR> --payload <file> [--dry-run]
          Alternative: post the comment ({"body": <ADF>}) through jira-cli comment-jira.sh inside a comment
          step and save comment.json and comment-receipt.json. Interactive runs: refused (exit 2) until approve-verdict closed
          ok. --dry-run (either mode) checks the inputs and the gate, prints what would happen, writes nothing
  start   <KEY> [--mode auto|interactive]                 Create <MAIN>/output/defect-verify/<KEY>/<ts>-<runtime>/,
                                                          write mode.json (default auto), stamp the start and
                                                          print RUN_DIR=<path>
  step    <RUN_DIR> <name> open|close [--status ok|failed|skipped] [--note <text>] [--edit <commentId>]
          Record a step in <RUN_DIR>/trace.jsonl. Names: read-ticket, build-inclusion, case-list,
          approve-cases, browser-confirm, verdict, approve-verdict, comment, apply, batch-dispatch.
          Interactive runs: opening comment or apply needs approve-verdict closed ok; browser-confirm needs
          approve-cases (exit 2). An auto-mode run has no gate (no approve-cases / approve-verdict), but its
          comment open is refused (exit 2) while today's defect-verify comment exists, or when a blocked verdict
          lacks results.json blocked { reason, workarounds }, or a not-testable verdict lacks not_testable
          { category, reason }. --edit <commentId> (comment open only) allows one
          of today's ids: edit that comment in place instead of adding a second one
  comment-today <KEY> [--json] [--run-dir <RUN_DIR>]      Read-only: today's defect-verify comments on the key (every run's
                                                          comment-receipt.json plus your Jira comments of today naming
                                                          defect-verify); today is the day in DEFECT_VERIFY_TZ, else the
                                                          machine time zone. Prints <id> <createdAt> <source> <RUN_DIR|->, or none
  triage  <RUN_DIR>... [--json]                           Read-only: bucket runs by inclusion.json into verify, install,
                                                          fallback, wait, unknown (fallback only with DEFECT_VERIFY_FALLBACK=true)
  fallback [--json]                                       Read-only: the fallback toggle (DEFECT_VERIFY_FALLBACK, env and .env)
                                                          as {enabled, slot}; slot is null when off. Read before dispatch
  notify-owners <RUN_DIR>... [--dry-run]                  After end: one Teams card (TEAMS_WEBHOOK_URL from the env) for the
                                                          runs whose apply.json has awaiting_owner (a pass left open for its
                                                          owner); writes <RUN_DIR>/notify.json. --dry-run prints the payload.
                                                          No webhook: a warning, exit 0. DEFECT_VERIFY_TEAMS_NOTIFY=true: on (default off)
  end     <RUN_DIR>                                       Close any open step as failed (not closed), stamp the end,
                                                          write the cost report and print its totals line;
                                                          warn about each artifact whose step was never recorded
  report  <RUN_DIR> [--json]                              Rebuild <RUN_DIR>/cost_report.json and cost_report.md from
                                                          trace.jsonl and the session log; print the markdown (or JSON)

  migrate [--apply]                                       One-off: move today's verify output and output/rtt-verify
                                                          into <MAIN>/output/defect-verify/ (dry-run unless --apply; exit 2 on conflict)
  pilot   sample [--count N] [--seed S] [--json]           Read-only pilot: seeded random sample (default 5) of the RTT
                                                          Ready For Validation queue (filter 30581) into
                                                          <MAIN>/output/defect-verify/_pilot/<ts>-<runtime>/sample.json
  pilot   check <PILOT_DIR>                               Validate assessments.json against the sample, write summary.json
  envs    [<KEY>] [--json]                                Supported/unsupported repro envs and their QA_ENV_<SLOT> status;
                                                          with a key, the ticket's repro hosts and the --env to pass
  accounts <KEY> [--slot S] [--save] [--json]             Library logins the ticket's description/comments name
                                                          ("login with user/pass"); --save stores the first as
                                                          QA_LIBRARY_<SLOT>_* in the main .env (never overwrites)

<MAIN> is QA_SKILLS_MAIN_ROOT or the primary checkout, never a worktree or managed clone.
Claude Code session logs are read from CLAUDE_PROJECTS_DIR (default ~/.claude/projects);
other runtimes report tokens and cost as not measured.
Exit: 0 ok, 1 usage/config, 2 migrate conflict or copy error, 3 Jira failure, 4 plan printed and not applied.
Exit 2 also means refused: a gate step is not closed (step open, comment, apply --confirmed --run-dir).
Recording problems (stamp, trace, cost report) print a warning and never change the exit code.
EOF
}

case "${1:-}" in
  -h | --help | help) usage; exit 0 ;;
  "") usage >&2; exit 1 ;;
esac

verb="$1"; shift
case "$verb" in
  list | apply | comment | comment-today | owner | start | step | end | report | triage | fallback | notify-owners | migrate | pilot | envs | accounts)
    source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
    load_node_runtime
    exec node "${SCRIPT_DIR}/verify.mjs" "$verb" "$@" ;;
  *) usage >&2; exit 1 ;;
esac
