// Pure argv parsing for `run.sh fix --run <dir> --case <caseId>` and `run.sh fix-resume --run <dir> --case <caseId>
// [--finalize]` (SPEC-actions F5 as amended 2026-11-21: a fix runs from any session).
import { requiredErrors, walk } from './approveArgs.mjs'

export const FIX_USAGE = 'run.sh fix --run <run folder> --case <caseId>'
export const FIX_RESUME_USAGE = 'run.sh fix-resume --run <run folder> --case <caseId> [--finalize]'

const VALUES = Object.freeze({ '--run': 'run', '--case': 'case' })
const FIX_SPEC = Object.freeze({ values: VALUES, flags: {}, required: ['run', 'case'] })
const RESUME_SPEC = Object.freeze({ values: VALUES, flags: { '--finalize': 'finalize' }, required: ['run', 'case'] })

const parse = (spec, argv, empty) => {
  const s = walk(spec, argv, { args: { ...empty }, errors: [] })
  const errors = [...s.errors, ...requiredErrors(spec, s.args)]
  return errors.length > 0 ? { ok: false, errors } : { ok: true, args: s.args }
}

/** @returns {{ ok: true, args: { run, case } } | { ok: false, errors }} */
export const parseFixArgs = (argv) => parse(FIX_SPEC, argv, { run: null, case: null })

/** @returns {{ ok: true, args: { run, case, finalize } } | { ok: false, errors }} */
export const parseFixResumeArgs = (argv) => parse(RESUME_SPEC, argv, { run: null, case: null, finalize: false })
