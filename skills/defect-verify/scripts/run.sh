#!/usr/bin/env bash
# defect-verify: Ready For Validation verify queue (list, apply) and run recording (start, step, end, report).
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  cat <<'EOF'
Usage: bash skills/defect-verify/scripts/run.sh <verb> [options]

  list    [--json]                                        Ready For Validation defects, oldest update first
  apply   <KEY> --verdict pass|failed|blocked [--run-dir <RUN_DIR>] [--confirmed]
          Print the plan (exit 4) or, with --confirmed, add the ai-verify label (pass also closes).
          With --run-dir and --confirmed, records an apply step in <RUN_DIR>/trace.jsonl
  start   <KEY>                                           Create <MAIN>/output/defect-verify/<KEY>/<ts>-<runtime>/,
                                                          stamp the start and print RUN_DIR=<path>
  step    <RUN_DIR> <name> open|close [--status ok|failed|skipped] [--note <text>]
          Record a step in <RUN_DIR>/trace.jsonl. Names: read-ticket, build-inclusion, case-list,
          approve-cases, browser-confirm, verdict, approve-verdict, comment, apply, batch-dispatch
  end     <RUN_DIR>                                       Close any open step as failed (not closed), stamp the end,
                                                          write the cost report and print its totals line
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

<MAIN> is QA_SKILLS_MAIN_ROOT or the primary checkout, never a worktree or managed clone.
Claude Code session logs are read from CLAUDE_PROJECTS_DIR (default ~/.claude/projects);
other runtimes report tokens and cost as not measured.
Exit: 0 ok, 1 usage/config, 2 migrate conflict or copy error, 3 Jira failure, 4 plan printed and not applied.
Recording problems (stamp, trace, cost report) print a warning and never change the exit code.
EOF
}

case "${1:-}" in
  -h | --help | help) usage; exit 0 ;;
  "") usage >&2; exit 1 ;;
esac

verb="$1"; shift
case "$verb" in
  list | apply | start | step | end | report | migrate | pilot | envs)
    source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
    load_node_runtime
    exec node "${SCRIPT_DIR}/verify.mjs" "$verb" "$@" ;;
  *) usage >&2; exit 1 ;;
esac
