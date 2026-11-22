// The fix spawn manifest `handoff/fix/<slug>/manifest.json` of `run.sh fix` (SPEC-actions F5 as amended 2026-11-21:
// a fix runs from any session). Pure. ONE automation-review-fix request: the task is the filled fix prompt (the
// rules shared with scheduled session D, fix/promptIo.mjs) and the output the case's own work/fix_plan.json, which
// `run.sh fix-resume` waits for before it runs the deterministic verbs (fix/chainIo.mjs finishFix).
import { join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'

export const FIX_AGENT = 'automation-review-fix'
const RUN_SH = 'bash skills/automation-review/scripts/run.sh'
const SAFE_WORD = /^[A-Za-z0-9_./:@%+=,-]+$/
const shellQuote = (s) => (SAFE_WORD.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`)

export const fixManifestPath = (fixDir) => join(fixDir, 'manifest.json')

export const fixPlanPath = (fixDir) => join(fixDir, 'work', 'fix_plan.json')

export const fixResumeLine = (runDir, caseId) => `${RUN_SH} fix-resume --run ${shellQuote(runDir)} --case ${shellQuote(caseId)}`

/** @param {{ runId, runDir, caseId, fixDir (absolute), slug, task }} args */
export const buildFixManifest = ({ runId, runDir, caseId, fixDir, slug, task }) => {
  const output = fixPlanPath(fixDir)
  const request = buildDispatchRequest({ agentName: FIX_AGENT, args: { label: `fix:${slug}`, task, output_file: output } })
  return Object.freeze({
    apiVersion: 'automation-review/v1',
    kind: 'FixManifest',
    stage: 'fix',
    runId,
    runDir,
    caseId,
    resume: fixResumeLine(runDir, caseId),
    requests: [{ ...request, caseId, output }],
  })
}
