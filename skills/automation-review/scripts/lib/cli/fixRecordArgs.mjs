// Pure argv parsing for `run.sh fix-record` (SPEC-actions F5), three forms on one case:
//   --pr <url> --plan <fix_plan.json> [--ci-build <url>]   the draft PR session D opened → fix-opened
//   --status proposal-only|failed --reason "<words>" [--plan <fix_plan.json>]   an attempt without a PR
//                                                          (the result file only, no outcome event)
//   --check                                                read-only: exit 0 only when the case may be fixed
//                                                          unattended now (qa-wdio-fix-jobs publish asks it)
import { requiredErrors, walk } from './approveArgs.mjs'

export const FIX_RECORD_USAGE = 'run.sh fix-record --run <run folder> --case <caseId> (--pr <url> --plan <fix_plan.json> [--ci-build <url>] | --status proposal-only|failed --reason "<words>" [--plan <fix_plan.json>] | --check)'
export const ATTEMPT_STATUSES = Object.freeze(['proposal-only', 'failed'])

const SPEC = Object.freeze({
  values: { '--run': 'run', '--case': 'case', '--pr': 'pr', '--plan': 'plan', '--ci-build': 'ciBuild', '--status': 'status', '--reason': 'reason' },
  flags: { '--check': 'check' },
  required: ['run', 'case'],
})
const EMPTY = Object.freeze({ run: null, case: null, pr: null, plan: null, ciBuild: null, status: null, reason: null, check: false })

const modeOf = (a) => ['pr', 'status', 'check'].filter((m) => (m === 'check' ? a.check : a[m] !== null))

const formErrors = (a) => {
  const modes = modeOf(a)
  if (modes.length === 0) return ['one of --pr, --status or --check is required']
  if (modes.length > 1) return ['only one of --pr, --status or --check']
  return [
    ...(a.pr !== null && a.plan === null ? ['--pr needs --plan <fix_plan.json>'] : []),
    ...(a.status !== null && !ATTEMPT_STATUSES.includes(a.status) ? ['--status must be proposal-only or failed'] : []),
    ...(a.status !== null && ATTEMPT_STATUSES.includes(a.status) && (a.reason ?? '').trim() === '' ? ['--status needs --reason "<words>"'] : []),
    ...(a.ciBuild !== null && a.pr === null ? ['--ci-build goes with --pr only'] : []),
  ]
}

/** @returns {{ ok: true, args } | { ok: false, errors }} args.mode = pr | status | check */
export const parseFixRecordArgs = (argv) => {
  const s = walk(SPEC, argv, { args: { ...EMPTY }, errors: [] })
  const missing = requiredErrors(SPEC, s.args)
  const errors = [...s.errors, ...missing, ...(s.errors.length === 0 && missing.length === 0 ? formErrors(s.args) : [])]
  if (errors.length > 0) return { ok: false, errors }
  const { check, ...rest } = s.args
  return { ok: true, args: { ...rest, mode: modeOf(s.args)[0] } }
}
