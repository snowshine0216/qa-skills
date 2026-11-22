// Evidence for one automation-review row (SPEC-scorecard-areview §5, T22). The row's source.ref
// (`output/automation-review/<profile>/<run>/cases/<file>.json#cN`, from the areview reader) names its
// case file and its card in the run's report.html. cases/ is never a served path (a raw case holds the
// account password), so the case reaches the page only as the reader's public form: publicCase
// validates the full case (a password not marked secret is refused) and returns toPublic(case). The
// raw text never leaves readAreviewCase. areviewRefs and areviewBundle are pure; readAreviewCase is
// the I/O boundary (no symlinked file, a real folder inside output/automation-review/).
import { realpathSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { readCandidate } from '../readers/shared/files.mjs'
import { publicCase } from '../readers/areview/validate.mjs'

const SEGMENT = '[A-Za-z0-9_][A-Za-z0-9_.-]*'
const REF = new RegExp(`^output/(automation-review/${SEGMENT}/${SEGMENT})/cases/(${SEGMENT}\\.json)#(c\\d+)$`)

/** row → { caseRef, card, report } (paths relative to output/), or null when the ref is not a run case. */
export const areviewRefs = (row) => {
  const match = REF.exec(String(row?.source?.ref ?? ''))
  if (!match || match[0].includes('..')) return null
  const [, run, file, card] = match
  return { caseRef: `${run}/cases/${file}`, card, report: `${run}/report.html` }
}

const problem = (reason, detail = null) => ({ problem: { reason, detail } })

const insideRoot = (outputDir, abs) => {
  const root = realpathSync(join(outputDir, 'automation-review'))
  return realpathSync(dirname(abs)).startsWith(root + sep)
}

const readFailure = (error) => {
  if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return problem('CASE_FILE_MISSING')
  return problem(/^CANDIDATE_/.test(error.message) ? error.message : 'UNREADABLE')
}

const parsed = (text) => {
  try {
    return { value: JSON.parse(text) }
  } catch {
    return problem('NOT_JSON')
  }
}

/** → { kase (public), unresolved } | { problem } | null (the row names no case file). Never throws. */
export const readAreviewCase = ({ outputDir, row }) => {
  const refs = areviewRefs(row)
  if (!refs) return null
  const abs = join(outputDir, ...refs.caseRef.split('/'))
  try {
    if (!insideRoot(outputDir, abs)) return problem('OUTSIDE_ROOT')
    const json = parsed(readCandidate(abs).text)
    if (json.problem) return json
    const checked = publicCase(json.value, row.facts.caseId)
    return checked.error ? problem('INVALID_CASE', checked.error) : { kase: checked.kase, unresolved: checked.unresolved }
  } catch (error) {
    return readFailure(error)
  }
}

const header = (row) => {
  const f = row.facts
  return {
    tc: f.tc, job: row.job, runId: f.runId, card: f.card, date: row.date, triage: f.triage, hand: f.hand ?? null, handBy: f.handBy ?? null,
    decidedBy: f.decidedBy ?? null, rule: f.rule ?? null, fieldsComplete: f.fieldsComplete ?? null, unresolvedFields: f.unresolvedFields ?? null,
    clearance: f.clearance ?? null,
  }
}

const caseView = (refs, read) => {
  if (!refs) return null
  if (!read || read.problem) return { ref: refs.caseRef, value: null, problem: read?.problem ?? { reason: 'CASE_FILE_MISSING', detail: null } }
  return { ref: refs.caseRef, value: read.kase, problem: null }
}

/** row: an areview pipeline-tc row; read: readAreviewCase(...) → the /api/evidence-bundle body. */
export const areviewBundle = (row, read) => {
  const refs = areviewRefs(row)
  return {
    id: row.id, kind: 'areview', header: header(row),
    report: refs ? { path: refs.report, anchor: refs.card } : null,
    case: caseView(refs, read),
  }
}
