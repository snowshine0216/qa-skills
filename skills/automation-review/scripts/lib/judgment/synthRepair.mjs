// The one synth repair round (SPEC-judgment "Synthesis (L5)"). Pure.
// A missing or invalid synth output gets a second request: same agent, a task naming the frozen
// input, the previous output (kept under judgment/repair/) and the exact validation errors,
// writing to the same judgment/out/_synth.json. The I/O edge (synthIo.mjs) writes the manifest
// and moves the previous output aside; synthPhase.mjs orders the steps crash-safe.
import { join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { resumeCommand } from './manifest.mjs'
import { errorLines } from './repair.mjs'
import { SYNTH_AGENT, SYNTH_INPUT_FILE, SYNTH_OUTPUT_FILE } from './synth.mjs'

export const SYNTH_REPAIR_MANIFEST_FILE = 'judgment/repair/synth-manifest.json'
export const SYNTH_PREVIOUS_FILE = 'judgment/repair/_synth.previous.json'

export const synthRepairTask = ({ runDir, errors, previous }) => [
  'Repair the synthesis of this automation-review run: the previous output failed validation and this is its one repair round.',
  'Write the pattern notes and headline again under your automation-review-synth instructions and fix every error listed below.',
  `Input: ${join(runDir, SYNTH_INPUT_FILE)}`,
  previous ? `Previous output: ${join(runDir, previous)}` : 'Previous output: none (the output file was missing)',
  'Validation errors:',
  ...errorLines(errors),
  `Output: write the corrected result JSON to ${join(runDir, SYNTH_OUTPUT_FILE)}`,
  'Write only the output file.',
].join('\n')

/**
 * @param {{ runId, runDir: string (absolute), errors: string[], previous: string|null }} args
 *   previous = run-relative path of the kept first output, or null when there was none
 */
export const buildSynthRepairManifest = ({ runId, runDir, errors, previous }) => {
  const request = buildDispatchRequest({
    agentName: SYNTH_AGENT,
    args: { label: 'synth-repair', task: synthRepairTask({ runDir, errors, previous }), output_file: join(runDir, SYNTH_OUTPUT_FILE) },
  })
  return Object.freeze({
    apiVersion: 'automation-review/v1', kind: 'SynthRepairManifest', stage: 'synth-repair', runId, runDir,
    resume: resumeCommand(runDir),
    requests: [{ ...request, input: SYNTH_INPUT_FILE, output: SYNTH_OUTPUT_FILE, previous, errors: [...errors] }],
  })
}
