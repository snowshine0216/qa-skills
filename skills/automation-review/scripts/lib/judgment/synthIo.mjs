// Synthesis I/O edge: read what the pure synth input needs (the run's cases, the judge groups
// from the frozen judge inputs, the previous run's pattern notes, the synth agent file), write
// judgment/in/_synth.json and judgment/synth-manifest.json; on resume read and validate
// judgment/out/_synth.json; write the one repair round (judgment/repair/synth-manifest.json, the
// previous output kept under judgment/repair/). Nothing here dispatches an agent: the caller
// prints SPAWN_MANIFEST.
import { access, mkdir, readFile, rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listEarlierRuns } from '../runstate/historyRuns.mjs'
import { readCases, readJsonOrNull } from '../runstate/runFiles.mjs'
import { writeTextAtomic } from '../runstate/runFolder.mjs'
import { MANIFEST_FILE } from './manifest.mjs'
import { stubSynthOutput } from './materialize.mjs'
import { SYNTH_INPUT_FILE, SYNTH_MANIFEST_FILE, SYNTH_OUTPUT_FILE, buildSynthInput, buildSynthManifest, synthVersions } from './synth.mjs'
import { SYNTH_PREVIOUS_FILE, SYNTH_REPAIR_MANIFEST_FILE, buildSynthRepairManifest } from './synthRepair.mjs'
import { synthesisOf, validateSynthOutput } from './synthValidate.mjs'
import { parseOutput } from './validate.mjs'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
export const SYNTH_AGENT_PATH = join(REPO_ROOT, '.github', 'agents', 'automation-review-synth.agent.md')

const jsonText = (value) => `${JSON.stringify(value, null, 2)}\n`
const readTextOrNull = (path) => readFile(path, 'utf8').catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)))
const readJsonQuiet = (path) => readJsonOrNull(path).catch(() => null)
const exists = (path) => access(path).then(() => true, () => false)

/**
 * The pattern notes of the latest earlier run of the profile (or of its legacy profiles: `legacy` is
 * history.legacyProfiles; the notes are run-level, so a legacy run is not filtered by view) that has a readable summary, or null.
 */
export const latestPatternNotes = async ({ profileDir, profileId, runId, legacy = [] }) => {
  const profile = { id: profileId, history: { legacyProfiles: legacy } }
  for (const run of await listEarlierRuns({ dataRoot: null, profile, runId, dirOf: (_, id) => join(dirname(profileDir), id) })) {
    const summary = await readJsonQuiet(join(run.dir, 'review-summary.json'))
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
export const prepareSynthesis = async ({ runDir, runId, profileId, legacy = [], agentPath = SYNTH_AGENT_PATH }) => {
  const [cases, groups, previous, agentText] = await Promise.all([
    readCases(runDir), judgeGroups(runDir), latestPatternNotes({ profileDir: dirname(runDir), profileId, runId, legacy }), readFile(agentPath, 'utf8'),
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
  const caseIds = await inputCaseIds(runDir)
  const text = await readTextOrNull(join(runDir, SYNTH_OUTPUT_FILE))
  if (text === null) return synthesisOf(null, caseIds, { missing: SYNTH_OUTPUT_FILE })
  const parsed = parseOutput(text)
  return parsed.ok ? synthesisOf(parsed.value, caseIds) : synthesisOf(null, caseIds, { parseError: parsed.errors[0] })
}

const inputCaseIds = async (runDir) => {
  const input = await readJsonQuiet(join(runDir, SYNTH_INPUT_FILE))
  return new Set((input?.decisions ?? []).map((d) => d.caseId))
}

/** Every validation error of the synth output (missing counts as one). @returns {Promise<{ present, ok, errors: string[] }>} */
export const checkSynthOutput = async (runDir) => {
  const text = await readTextOrNull(join(runDir, SYNTH_OUTPUT_FILE))
  if (text === null) return { present: false, ok: false, errors: [`output: missing (${SYNTH_OUTPUT_FILE})`] }
  const parsed = parseOutput(text)
  if (!parsed.ok) return { present: true, ok: false, errors: parsed.errors }
  return { present: true, ...validateSynthOutput(parsed.value, await inputCaseIds(runDir)) }
}

/** Write judgment/repair/synth-manifest.json; moves nothing. @returns {Promise<string>} the manifest path */
export const writeSynthRepairManifest = async ({ runDir, runId, check }) => {
  const manifest = buildSynthRepairManifest({ runId, runDir, errors: check.errors, previous: check.present ? SYNTH_PREVIOUS_FILE : null })
  const manifestPath = join(runDir, SYNTH_REPAIR_MANIFEST_FILE)
  await writeTextAtomic(manifestPath, jsonText(manifest))
  return manifestPath
}

/** Move the present invalid first output to judgment/repair/_synth.previous.json. */
export const moveSynthAside = async (runDir) => {
  await mkdir(dirname(join(runDir, SYNTH_PREVIOUS_FILE)), { recursive: true })
  await rename(join(runDir, SYNTH_OUTPUT_FILE), join(runDir, SYNTH_PREVIOUS_FILE))
}

/**
 * Recovery on a resume inside the repair round: the manifest names a previous copy that is missing
 * while the output exists, so the run stopped before the move; move it now. @returns {Promise<boolean>} moved
 */
export const finishSynthMove = async (runDir) => {
  const manifest = await readJsonQuiet(join(runDir, SYNTH_REPAIR_MANIFEST_FILE))
  if (manifest?.requests?.[0]?.previous !== SYNTH_PREVIOUS_FILE) return false
  if (await exists(join(runDir, SYNTH_PREVIOUS_FILE)) || !(await exists(join(runDir, SYNTH_OUTPUT_FILE)))) return false
  await moveSynthAside(runDir)
  return true
}

/** TEST SEAM (TEST_SPAWN_OUTPUT_MODE=materialize only): the stub synth output. @returns {number} requests written */
export const writeMaterializedSynth = async (runDir) => {
  const input = JSON.parse(await readFile(join(runDir, SYNTH_INPUT_FILE), 'utf8'))
  await writeTextAtomic(join(runDir, SYNTH_OUTPUT_FILE), jsonText(stubSynthOutput(input)))
  return 1
}
