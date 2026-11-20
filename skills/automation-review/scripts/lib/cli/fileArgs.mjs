// Pure argv parsing for `run.sh file --run <dir> --case <caseId> [--status failed --reason "<words>"]` (SPEC-actions
// F4; the --status form is the scheduler's record of a session that ended without a result, F5).
import { requiredErrors, walk } from './approveArgs.mjs'

export const FILE_USAGE = 'run.sh file --run <run folder> --case <caseId> [--status failed --reason "<words>"]'

const FILE_SPEC = Object.freeze({ values: { '--run': 'run', '--case': 'case', '--status': 'status', '--reason': 'reason' }, flags: {}, required: ['run', 'case'] })

const statusErrors = (a) => [
  ...(a.status !== null && a.status !== 'failed' ? ['--status must be failed'] : []),
  ...(a.status !== null && (a.reason ?? '').trim() === '' ? ['--status needs --reason "<words>"'] : []),
  ...(a.status === null && a.reason !== null ? ['--reason goes with --status failed'] : []),
]

/** @returns {{ ok: true, args: { run, case, status, reason } } | { ok: false, errors }} */
export const parseFileArgs = (argv) => {
  const s = walk(FILE_SPEC, argv, { args: { run: null, case: null, status: null, reason: null }, errors: [] })
  const errors = [...s.errors, ...requiredErrors(FILE_SPEC, s.args), ...statusErrors(s.args)]
  return errors.length > 0 ? { ok: false, errors } : { ok: true, args: s.args }
}
