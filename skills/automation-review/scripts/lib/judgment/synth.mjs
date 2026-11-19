// Synthesis (SPEC-judgment "Synthesis (L5)"): the frozen input judgment/in/_synth.json and the
// ONE-request manifest judgment/synth-manifest.json. Pure; synthIo.mjs writes and reads.
// Input = every final decision of the run in public form (caseId, tcId, job, build, class,
// knownRef, decidedBy, signature, judge group, rulesFired, the decision note) plus the previous
// run's pattern notes. No secret: only these fields are copied, and any secret value of a
// case that leaked into a note is scrubbed (scrub.mjs).
import { join } from 'node:path'
import { API_VERSION, sha8, toPublic } from '../../../../../lib/qa-review/index.mjs'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { resumeCommand } from './manifest.mjs'
import { scrubStrings, secretValues } from './scrub.mjs'
import { SYNTH_LIMITS } from './synthValidate.mjs'

export const SYNTH_AGENT = 'automation-review-synth'
export const SYNTH_INPUT_FILE = 'judgment/in/_synth.json'
export const SYNTH_OUTPUT_FILE = 'judgment/out/_synth.json'
export const SYNTH_MANIFEST_FILE = 'judgment/synth-manifest.json'

/** versions.synth = sha8 of the synth agent file at dispatch time. */
export const synthVersions = (agentText) => Object.freeze({ synth: sha8(agentText) })

const decisionEntry = (groups) => (kase) => ({
  caseId: kase.caseId,
  tcId: kase.tcId,
  job: kase.job,
  build: kase.build.number,
  class: kase.decision.class,
  knownRef: kase.decision.knownRef ?? null,
  decidedBy: kase.decision.decidedBy,
  signature: kase.signature ?? null,
  group: groups[kase.caseId] ?? null,
  rulesFired: kase.decision.rulesFired ?? [],
  note: kase.prose?.notes ?? '',
})

/**
 * @param {{ runId, cases, groups?: Record<string, string>, previous: { runId, patternNotes }|null, versions: { synth } }} args
 *   cases = the run's full-form cases (undecided ones are left out); groups = caseId → judge group id
 */
export const buildSynthInput = ({ runId, cases, groups = {}, previous = null, versions }) => {
  const decided = cases.filter((k) => k.decision)
  const input = {
    apiVersion: API_VERSION, kind: 'SynthInput', runId, versions,
    decisions: decided.map(decisionEntry(groups)),
    previous,
    limits: { noteChars: SYNTH_LIMITS.note, headlineChars: SYNTH_LIMITS.headline, maxNotes: SYNTH_LIMITS.notes },
  }
  return scrubStrings(toPublic(input), cases.flatMap(secretValues))
}

/** The short task: the rules live in the agent file. */
export const synthTask = (runDir) => [
  'Write the pattern notes and headline for this automation-review run under your automation-review-synth instructions.',
  `Input: ${join(runDir, SYNTH_INPUT_FILE)}`,
  `Output: write the result JSON to ${join(runDir, SYNTH_OUTPUT_FILE)}`,
  'Write only the output file.',
].join('\n')

/** @param {{ runId, runDir: string (absolute) }} args */
export const buildSynthManifest = ({ runId, runDir }) => {
  const request = buildDispatchRequest({
    agentName: SYNTH_AGENT,
    args: { label: 'synth', task: synthTask(runDir), output_file: join(runDir, SYNTH_OUTPUT_FILE) },
  })
  return Object.freeze({
    apiVersion: 'automation-review/v1', kind: 'SynthManifest', stage: 'synth', runId, runDir,
    resume: resumeCommand(runDir),
    requests: [{ ...request, input: SYNTH_INPUT_FILE, output: SYNTH_OUTPUT_FILE }],
  })
}
