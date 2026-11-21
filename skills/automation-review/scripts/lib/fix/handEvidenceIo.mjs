// The fix agent's hand evidence, I/O edge (fix/handEvidence.mjs is the pure part): the profile's run folders of the
// hand window around the case's run, newest first, each read through its run.json hand.results; the first whose hand
// result of the caseKey has its hand/<slug>.json on disk wins. REPRO.md is named only when it exists.
// Used by prepareFix (work/case.public.json), `run.sh fix` and scheduled session D (the prompt's "The case").
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { AREVIEW_OUTPUT_DIR } from '../../../../../lib/qa-review/dataRoot.mjs'
import { parseRunId, runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { handCandidate, handEvidenceLines, handEvidenceOf, handReadRules, inHandWindow, newestRunFirst } from './handEvidence.mjs'

const exists = (path) => access(path).then(() => true, () => false)

const windowRuns = async (dataRoot, own) => {
  const dir = join(dataRoot, AREVIEW_OUTPUT_DIR, own.profile)
  return (await listNames(dir))
    .map((folder) => ({ folder, id: parseRunId(`${own.profile}:${folder}`) }))
    .filter((r) => r.id && inHandWindow(own)(r.id))
    .toSorted((a, b) => newestRunFirst(a.id, b.id))
    .map((r) => ({ runId: `${own.profile}:${r.folder}`, runDir: join(dir, r.folder) }))
}

const candidateIn = async (run, caseKey) => {
  const json = await readJsonOrNull(join(run.runDir, 'run.json'))
  const candidate = handCandidate({ ...run, handResults: json?.hand?.results }, caseKey)
  if (!candidate) return null
  const evidence = handEvidenceOf(candidate)
  if (!(await exists(evidence.result))) return null
  return (await exists(evidence.repro)) ? evidence : { ...evidence, repro: null }
}

/** The newest hand evidence of the case's caseKey, or null (none, or a malformed caseId). */
export const readHandEvidence = async (dataRoot, caseId) => {
  const runId = runIdOfCaseId(String(caseId))
  const own = runId ? parseRunId(runId) : null
  if (!own) return null
  const caseKey = caseId.slice(runId.length + 1)
  const found = await Promise.all((await windowRuns(dataRoot, own)).map((run) => candidateIn(run, caseKey)))
  return found.find(Boolean) ?? null
}

/**
 * The fix prompt's hand values for the case (one source for `run.sh fix` and session D): HAND_EVIDENCE, the line of
 * "The case", and handReads, session D's extra Read rules when the evidence is outside runDir (the case's run folder).
 */
export const handPromptVars = async (dataRoot, caseId, runDir) => {
  const evidence = await readHandEvidence(dataRoot, caseId)
  return { HAND_EVIDENCE: handEvidenceLines(evidence), handReads: handReadRules(evidence, runDir) }
}
