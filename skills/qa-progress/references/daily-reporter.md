# Legacy daily artifact and replay reference

Specification #1146 retired the QA Progress Reporter identity, schedule,
announcements, two-message delivery, attachments and chat handoffs as the
dashboard workflow. No schedule, post, attachment, chat handoff or bot delivery
is active. AI Validation Metrics is the production review surface; see
[dashboard.md](dashboard.md).

This literal path remains for compatibility with the offline daily artifact
operation and already retained packages. It documents stable request identity,
read-only acquisition, preservation refusals, source units and package recovery.

## Offline artifact request

Create one request with runId, fixed now, actor, principal and sources. Save it at
output/qa-progress/daily/requests/<runId>.json. Capture the actual instant once
and reuse the exact request and stable runId on ordinary non-conflict artifact
failures. The CLI owns context/request.json and its request hash beneath the run
package.

```bash
bash skills/qa-progress/scripts/run.sh daily \
  --input "output/qa-progress/daily/requests/<runId>.json" \
  --main-root <primary-checkout> \
  [--source-package <sanitized-source-package.json>]
```

The operation writes beneath output/qa-progress/daily/runs/<runId>/:
ledger/manifest.json, ledger/status.json, reports/report.json,
reports/index.html, local assets, `reports/confirmation.json` and `reports.zip`.
These files are offline evidence; they are not calendar aggregates or an
instruction to publish them. Existing packages can be extracted and served from
loopback for local inspection.

## Preservation and recovery

For ordinary non-conflict artifact failures, retry the unchanged request and
runId. DAILY_CANDIDATE_CONFLICT and DAILY_BATCH_RECOVERY_CONFLICT are
preservation refusals. Preserve the old run and newer facts and answers; never
force the historical snapshot or rewrite facts. Inspect
output/qa-progress/daily/runs/<runId>/ledger/status.json. When a new capture is
appropriate, use current T and a new runId. There is no automatic retry loop or
migration.

Jira and GitHub reads remain read-only. Preserve existing batches, answers,
identities and correction history. Unavailable, denied, malformed, stale or
partial sources remain gaps rather than zeroes. A retained package is accepted
only after its hashes and local files read back successfully.

## Legacy source units

Feature testing uses TC Summary counts: handled = total minus notRun, with pass,
fail and blocked kept distinct. Running/paused evidence contributes known TC
counts while in-progress runs remain separately identified. Candidate quality
keeps true/false/awaiting separate from TC failures. Script-fix and RCA outcomes
remain unavailable without their source-specific producer/stage contracts.
