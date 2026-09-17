// skills/qa-browser-test/scripts/lib/run-reporting/finalReportClose.mjs
// The final_report stage's close seam for the resume branch that just COMPLETED the stage.
//
// Three steps in a fixed order: rewrite the derived usage snapshots, regenerate the
// feature-level campaign rollup, close the shared browser session. The rollup receives the
// completed `{ task, run }` IN MEMORY (XS-1): finishStageWithEvent returns the completed
// state without persisting it — the dispatcher saves after the handler returns — and the
// completed short-circuit at the top of runFinalReport never re-enters this branch, so a
// rollup that re-read disk here would record this run as in_progress on its only write.
// The rollup is best-effort (writeCampaignReportBestEffort never throws); the other two
// steps keep their existing failure semantics.
import { maybeWriteDerivedRunUsage } from './derivedRunUsage.mjs'
import { writeCampaignReportBestEffort } from './campaignReportIo.mjs'
import { closeOnceIfNeeded } from '../browser-session/sharedSession.mjs'

export async function closeReportedRun(state, opts) {
  await maybeWriteDerivedRunUsage(opts.runDir)
  await writeCampaignReportBestEffort({ runDir: opts.runDir, current: { runDir: opts.runDir, task: state.task, run: state.run } })
  return await closeOnceIfNeeded(state, opts)
}
