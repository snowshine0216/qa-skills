#!/usr/bin/env bash
# Phase 4 used to overwrite each Jira description with the generated RCA and add
# a comment tagging managers, with no owner review in between. T13 retired it
# (ADR-0047): the RCA bot drafts, the owner approves, and Jira Bot posts the RCA
# as a comment; the description is never modified. This phase now refuses before
# it reads any run state, so no path through this skill can write to Jira.
set -Eeuo pipefail

printf '%s\n' \
  'RETIRED: rca-orchestrator phase 4 (publish to Jira) was removed by T13 (ADR-0047).' \
  'Customer RCAs are drafted by the RCA bot, approved by the owner, and posted by Jira Bot as a Jira comment; the description is never modified.' \
  >&2
exit 1
