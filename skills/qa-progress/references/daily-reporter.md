# Daily QA progress Reporter

Use this routine when running the daily `qa-progress daily` operation or updating
the QA Progress Reporter instructions. The daily artifact is a rolling 24-hour
view over saved evidence; it does not change the weekly report contract.

## Schedule and identity

- Run daily at 18:00 Asia/Shanghai, allowing the existing ±15 minute scheduler
  flexibility. Preserve reviewer `xuyin_mstr`. Use xue-yin's existing personal
  principal: Jira account ID `5c6689ca27daf22edc5dc5be`, GitHub login
  `xuyin_mstr`.
- Select exactly these daily sources: `automation-prs`, `ai-closes`,
  `ai-close-candidates`, `ai-labels`, `ai-label-candidates`, `ai-verify-pass`,
  `ai-verify-failed`, `ai-verify-blocked`, and `qa-plans`. Set
  `QA_PLANS_ROOT=/Users/xuyin/Documents/Repository/qa-plans` for the local
  feature-run source. Keep broad `customer-rca` and `feature-obligations` on
  their existing general/weekly paths; do not add them to the daily request.
- Capture the actual execution instant `T` once. The window is `[T − 24 hours,
  T)`, with both bounds displayed in Asia/Shanghai. A late run uses its actual
  execution instant and follows the single catch-up behavior; do not widen the
  interval to cover missed schedules.
- On Monday 2026-10-26 at 09:00 Asia/Shanghai, post the notice-only weekly
  transition. Do not collect or report that morning. The PR-based weekly begins
  Monday 2026-11-02 only after its existing shipment and dry-run gates are met.

## Daily run

1. Build one request containing `runId`, fixed `now: T`, optional `scheduledAt`,
   `actor: "QA Progress Reporter"`, and the existing `principal` and `sources`.
   Save the invocation JSON at `output/qa-progress/daily/requests/<runId>.json`.
   Capture `T` once and reuse the exact request and stable `runId` on ordinary
   non-conflict artifact retries.
   The CLI owns internal `context/request.json` and its request hash beneath
   the run package; keep the invocation file outside that package.
2. Run the daily operation from the primary checkout. The current CLI contract
   is:

   ```bash
   bash skills/qa-progress/scripts/run.sh daily \
     --input "output/qa-progress/daily/requests/<runId>.json" \
     --main-root <primary-checkout> \
     [--source-package <sanitized-source-package.json>]
   ```

   Use `--source-package` only for a retained sanitized replay. Keep broader
   historical collection behavior on the existing `collect` operation.
3. Wait for the operation to finish persisting the complete run package. Check
   `output/qa-progress/daily/runs/<runId>/ledger/manifest.json`,
   `reports/report.json`, `reports/index.html`, the local `reports/assets/`,
   `reports/confirmation.json`, and `reports.zip` (the complete HTML folder). Report the saved
   status and any gaps from the model; never replace unknown values with zero.
4. Extract the report ZIP. For a reliable local preview, serve only the
   extracted reports directory:

   ```bash
   python3 -m http.server 8765 --bind 127.0.0.1 \
     --directory <extracted-run>/reports
   ```

   Open `http://127.0.0.1:8765/index.html` and verify the exact window, source
   states, and package assets. For delivery, attach the ZIP so its relative CSS
   and JavaScript travel with the page, and include the verified local
   `index.html` path. A standalone HTML attachment is incomplete.
5. Send the report/package as the first message. Send the saved confirmation
   `lines` as the second message. Keep historical backlog count/reference
   separate from daily confirmation lines. Use the saved IDs and lines without
   recomputing figures in prose.

## Troubleshooting

For ordinary non-conflict artifact failures, retry the same runId with the
unchanged request to resume its saved package without recollection.

`DAILY_CANDIDATE_CONFLICT` and `DAILY_BATCH_RECOVERY_CONFLICT` are intentional
preservation refusals (exit 3). An unverifiable intent or foreign canonical
advance must preserve the old run and newer facts and answers; never force the
historical snapshot or rewrite facts. Report the conflict and inspect
`output/qa-progress/daily/runs/<runId>/ledger/status.json`. The public response
keeps `save.status: unknown` because earlier writes may already exist; retain
the saved failed ledger status and all evidence. When appropriate, start a
fresh run at current T with a new runId, saved at
`output/qa-progress/daily/requests/<runId>.json`. There is no automatic retry
loop or migration for these conflicts. Do not modify the old request or
canonical facts to make a conflicted run complete.

## Safety and incomplete sources

Jira and GitHub reads remain read-only. Do not write labels, post comments,
change tickets, or hand off pending label writes. Preserve existing batches,
answers, IDs, and correction history. Do not turn an unavailable, denied,
malformed, stale, or partial source into a zero count. Preserve gaps and source
reasons in the report and delivery. Script-fix and RCA outcomes stay unavailable
until their held source dependencies are shipped; do not infer them from PR or
AI-label counts. Feature Run:start controls window membership. TC Summary
counts supply handled = total − notRun (pass + fail + blocked), succeeded = pass,
failed = fail, and blocked = blocked; the row is labelled TC. Running/paused runs
contribute their known TC counts, while in-progress runs are counted separately
in runs. Quality uses defect-candidate true/false/awaiting counts separately from
the TC failure total. Missing or invalid summaries remain partial or unavailable.

Do not announce a successful report until the local package and ZIP have been
written and read back. A partial or failed run must be described with its saved
status and gaps; it must not be presented as complete.
