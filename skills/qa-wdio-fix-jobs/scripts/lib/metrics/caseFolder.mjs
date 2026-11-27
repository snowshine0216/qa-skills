// Is this run folder an approved-draft --case folder (ADR 0055)? PURE.
// The `--mode approved-draft --case <caseId>` verbs work in the case's automation-review
// output/automation-review/**/handoff/fix/<slug>/ folder (lib/qa-review/fixContextIo.mjs fixDir, the folder
// stamp.sh and record-pr accept), and that plan's approval is the approved-draft reference (planMode.mjs).
// automation-review's script_fix records already cover such a run, so the wdio_fix_run writer skips it.
import { APPROVED_DRAFT } from '../approved/planMode.mjs'

const segmentsOf = (path) => String(path ?? '').split(/[\\/]+/).filter(Boolean)

const isFixDir = (runDir) => {
  const segments = segmentsOf(runDir)
  return segments.length >= 3 && segments.at(-3) === 'handoff' && segments.at(-2) === 'fix'
}

/** runDir (path text), plan (parsed work/fix_plan.json or null) → true for a --case folder. */
export const isCaseFolder = ({ runDir, plan }) => isFixDir(runDir) || plan?.approval?.mode === APPROVED_DRAFT
