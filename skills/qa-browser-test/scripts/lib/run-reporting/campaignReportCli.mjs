// skills/qa-browser-test/scripts/lib/run-reporting/campaignReportCli.mjs
// The `campaign-report <featureRoot>` direct verb (S5.3, OD-S5-3).
//
// The positional cliArgs hands over as `opts.runDir` is the FEATURE ROOT here — this verb
// rolls up every run under `<featureRoot>/runs/` and resolves, mints and refuses none of
// them. Served from pipeline/directVerbs.mjs before refuseIfInvalidated, so a key whose
// latest run is invalidated (BCIN-9446 today) still gets its report, and no trace bracket
// is opened. run.sh reaches it through `--campaign-report <KEY>` via common.sh feature_dir.
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { generateCampaignReport } from './campaignReportIo.mjs'

// `throwIfNoEntry: false` answers a missing path with undefined instead of throwing, so
// the check needs no catch — and an EACCES on a path that exists still surfaces.
const isDirectory = (path) => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true

export async function runCampaignReportCli(opts) {
  const featureRoot = opts.runDir
  if (!isDirectory(join(featureRoot, 'runs'))) {
    console.error(`CAMPAIGN_REPORT_REFUSED (feature_root_not_found): ${featureRoot}`)
    process.exitCode = 3
    return
  }
  const { model, path } = await generateCampaignReport(featureRoot)
  console.log(
    `CAMPAIGN_REPORT_WRITTEN ${path} runs=${model.runs.length} scenarios=${model.scenarios.length} invalidated=${model.invalidated_runs.length}`,
  )
}
