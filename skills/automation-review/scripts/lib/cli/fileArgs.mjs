// Pure argv parsing for `run.sh file --run <dir> --case <caseId>` (SPEC-actions F4).
import { requiredErrors, walk } from './approveArgs.mjs'

export const FILE_USAGE = 'run.sh file --run <run folder> --case <caseId>'

const FILE_SPEC = Object.freeze({ values: { '--run': 'run', '--case': 'case' }, flags: {}, required: ['run', 'case'] })

/** @returns {{ ok: true, args: { run, case } } | { ok: false, errors }} */
export const parseFileArgs = (argv) => {
  const s = walk(FILE_SPEC, argv, { args: { run: null, case: null }, errors: [] })
  const errors = [...s.errors, ...requiredErrors(FILE_SPEC, s.args)]
  return errors.length > 0 ? { ok: false, errors } : { ok: true, args: s.args }
}
