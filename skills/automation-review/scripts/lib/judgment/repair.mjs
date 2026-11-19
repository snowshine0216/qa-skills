// The one repair round (SPEC-judgment "Validation on resume"). Pure.
// Requests whose output is missing or invalid get a second request: same agent, a task naming
// the original input, the previous output (kept under judgment/repair/) and the exact
// validation errors, writing to the same judgment/out/<slug>.json. The I/O edge (outputIo.mjs)
// moves the previous outputs and writes `judgment/repair/manifest.json`.
import { basename, join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { JUDGE_AGENT, resumeCommand } from './manifest.mjs'

export const REPAIR_MANIFEST_FILE = 'judgment/repair/manifest.json'
const MAX_ERRORS_IN_TASK = 40

export const slugOf = (request) => basename(request.output, '.json')
export const previousPath = (request) => `judgment/repair/${slugOf(request)}.previous.json`

/** The checked requests that need the repair round (missing or invalid output). */
export const failingRequests = (checked) => checked.filter((c) => !c.validation.ok)

export const errorLines = (errors) => {
  const shown = errors.slice(0, MAX_ERRORS_IN_TASK).map((e) => `- ${e}`)
  const more = errors.length - shown.length
  return more > 0 ? [...shown, `(+${more} more errors)`] : shown
}

export const repairTask = ({ request, errors, previous, runDir }) => [
  `Repair judge cluster ${request.cluster}: the previous output failed validation and this is its one repair round.`,
  'Re-classify every case in the input under your automation-review-judge instructions and fix every error listed below.',
  `Input: ${join(runDir, request.input)}`,
  previous ? `Previous output: ${join(runDir, previous)}` : 'Previous output: none (the output file was missing)',
  'Validation errors:',
  ...errorLines(errors),
  `Output: write the corrected result JSON to ${join(runDir, request.output)}`,
  `Image and evidence paths in the input are relative to the run folder ${runDir}.`,
  'Read every image listed under images before deciding. Write only the output file.',
].join('\n')

const repairRequest = (runDir) => ({ request, errors, previous }) => ({
  ...buildDispatchRequest({
    agentName: JUDGE_AGENT,
    args: { label: `judge-repair:${slugOf(request)}`, task: repairTask({ request, errors, previous, runDir }), output_file: join(runDir, request.output) },
  }),
  cluster: request.cluster, input: request.input, output: request.output, previous, errors,
})

/**
 * @param {{ runId, runDir: string (absolute), failures: { request, errors: string[], previous: string|null }[] }} args
 *   request = the original judge manifest request; previous = run-relative path of the kept output, or null
 */
export const buildRepairManifest = ({ runId, runDir, failures }) => Object.freeze({
  apiVersion: 'automation-review/v1',
  kind: 'JudgeRepairManifest',
  stage: 'judge-repair',
  runId,
  runDir,
  resume: resumeCommand(runDir),
  requests: failures.map(repairRequest(runDir)),
})
