// Synthesis I/O edge: read what the pure synth input needs (the run's cases, the judge groups
// from the frozen judge inputs, the previous run's pattern notes, the synth agent file), write
// judgment/in/_synth.json and judgment/synth-manifest.json; on resume read and validate
// judgment/out/_synth.json. Nothing here dispatches an agent: the caller prints SPAWN_MANIFEST.
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { earlierRuns } from '../runstate/historyAssemble.mjs'
import { readCases, readJsonOrNull } from '../runstate/runFiles.mjs'
import { listNames, writeTextAtomic } from '../runstate/runFolder.mjs'
import { MANIFEST_FILE } from './manifest.mjs'
import { stubSynthOutput } from './materialize.mjs'
import { SYNTH_INPUT_FILE, SYNTH_MANIFEST_FILE, SYNTH_OUTPUT_FILE, buildSynthInput, buildSynthManifest, synthVersions } from './synth.mjs'
import { synthesisOf } from './synthValidate.mjs'
import { parseOutput } from './validate.mjs'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
export const SYNTH_AGENT_PATH = join(REPO_ROOT, '.github', 'agents', 'automation-review-synth.agent.md')

const jsonText = (value) => `${JSON.stringify(value, null, 2)}\n`
const readTextOrNull = (path) => readFile(path, 'utf8').catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)))
const readJsonQuiet = (path) => readJsonOrNull(path).catch(() => null)

/** The pattern notes of the latest earlier run of the profile that has a readable summary, or null. */
export const latestPatternNotes = async ({ profileDir, profileId, runId }) => {
  for (const run of earlierRuns(await listNames(profileDir), profileId, runId)) {
    const summary = await readJsonQuiet(join(profileDir, run.folder, 'review-summary.json'))
    if (Array.isArray(summary?.patternNotes)) return { runId: run.runId, patternNotes: summary.patternNotes }
  }
  return null
}

/** caseId → judge group id, from the judge manifest's frozen inputs (none = {}). */
export const judgeGroups = async (runDir) => {
  const manifest = await readJsonQuiet(join(runDir, MANIFEST_FILE))
  const inputs = await Promise.all((manifest?.requests ?? []).map((r) => readJsonQuiet(join(runDir, r.input))))
  return Object.fromEntries(inputs.flatMap((input) => (input?.cases ?? []).map((k) => [k.caseId, input.cluster])))
}

/**
 * Write the frozen synth input and the one-request manifest.
 * @param {{ runDir: string (absolute), runId, profileId, agentPath? }} args
 * @returns {Promise<{ manifestPath, versions, decisions: number, previousRunId: string|null }>}
 */
export const prepareSynthesis = async ({ runDir, runId, profileId, agentPath = SYNTH_AGENT_PATH }) => {
  const [cases, groups, previous, agentText] = await Promise.all([
    readCases(runDir), judgeGroups(runDir), latestPatternNotes({ profileDir: dirname(runDir), profileId, runId }), readFile(agentPath, 'utf8'),
  ])
  const versions = synthVersions(agentText)
  const input = buildSynthInput({ runId, cases, groups, previous, versions })
  await writeTextAtomic(join(runDir, SYNTH_INPUT_FILE), jsonText(input))
  const manifestPath = join(runDir, SYNTH_MANIFEST_FILE)
  await writeTextAtomic(manifestPath, jsonText(buildSynthManifest({ runId, runDir })))
  return { manifestPath, versions, decisions: input.decisions.length, previousRunId: previous?.runId ?? null }
}

/** Read and validate the synth output against the frozen input's caseIds; never throws on a bad output. */
export const readSynthesis = async (runDir) => {
  const input = await readJsonQuiet(join(runDir, SYNTH_INPUT_FILE))
  const caseIds = new Set((input?.decisions ?? []).map((d) => d.caseId))
  const text = await readTextOrNull(join(runDir, SYNTH_OUTPUT_FILE))
  if (text === null) return synthesisOf(null, caseIds, { missing: SYNTH_OUTPUT_FILE })
  const parsed = parseOutput(text)
  return parsed.ok ? synthesisOf(parsed.value, caseIds) : synthesisOf(null, caseIds, { parseError: parsed.errors[0] })
}

/** TEST SEAM (TEST_SPAWN_OUTPUT_MODE=materialize only): the stub synth output. @returns {number} requests written */
export const writeMaterializedSynth = async (runDir) => {
  const input = JSON.parse(await readFile(join(runDir, SYNTH_INPUT_FILE), 'utf8'))
  await writeTextAtomic(join(runDir, SYNTH_OUTPUT_FILE), jsonText(stubSynthOutput(input)))
  return 1
}
