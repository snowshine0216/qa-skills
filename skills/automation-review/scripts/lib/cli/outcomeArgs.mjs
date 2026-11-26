// Pure argv parsing for `outcome` (SPEC-outcomes "Who records what"):
//   outcome add --case <caseId> --event hand-verdict --verdict "<Test Bot verdict>" --when YYYY-MM-DD [--jira KEY] [--note "<words>"] [--minutes N]
//   outcome list [--tc <tcId>]
// Only hand-verdict is recorded by a person: clearance is written by review runs and
// known-promoted by `known add --from-case` (one writer per truth).
import { isHandVerdict, isKnownRef, isValidTcId, runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { isCalendarDate } from '../../../../../lib/qa-review/ids.mjs'
import { minutesErrors, requiredErrors, walk } from './approveArgs.mjs'

export const OUTCOME_USAGE = 'run.sh outcome add --case <caseId> --event hand-verdict --verdict "<Test Bot verdict>" --when YYYY-MM-DD [--jira KEY] [--note "<words>"] [--minutes N] | run.sh outcome list [--tc <tcId>]'

const ADD_SPEC = Object.freeze({
  values: { '--case': 'case', '--event': 'event', '--verdict': 'verdict', '--when': 'when', '--jira': 'jira', '--note': 'note', '--minutes': 'minutes' },
  flags: {},
  required: ['case', 'event', 'verdict', 'when'],
})
const LIST_SPEC = Object.freeze({ values: { '--tc': 'tc' }, flags: {}, required: [] })

const set = (v) => v !== null

const addValueErrors = (a) => [
  ...(set(a.case) && runIdOfCaseId(a.case) === null ? ['--case must be a caseId (<profile>:<date>[-n]:<adapter>:<job>:<tcId>)'] : []),
  ...(set(a.event) && a.event !== 'hand-verdict' ? ['--event must be hand-verdict (clearance is written by runs, known-promoted by known add)'] : []),
  ...(set(a.verdict) && !isHandVerdict(a.verdict) ? ['--verdict must be PASS, FAIL PRODUCT, FAIL SCRIPT, or BLOCKED / INCONCLUSIVE / SKIPPED_KNOWN (<reason>)'] : []),
  ...(set(a.when) && !isCalendarDate(a.when) ? ['--when must be YYYY-MM-DD'] : []),
  ...(set(a.jira) && !isKnownRef(a.jira) ? ['--jira must be a Jira key (BCIN-10526)'] : []),
  ...minutesErrors(a.minutes),
  ...(set(a.note) && a.note.trim() === '' ? ['--note must be the words of the person who did the check (not empty)'] : []),
]

const parseAdd = (rest) => {
  const s = walk(ADD_SPEC, rest, { args: { case: null, event: null, verdict: null, when: null, jira: null, note: null, minutes: null }, errors: [] })
  const errors = [...s.errors, ...requiredErrors(ADD_SPEC, s.args), ...addValueErrors(s.args)]
  return errors.length > 0 ? { ok: false, errors } : { ok: true, verb: 'add', args: s.args }
}

const parseList = (rest) => {
  const s = walk(LIST_SPEC, rest, { args: { tc: null }, errors: [] })
  const errors = [...s.errors, ...(set(s.args.tc) && !isValidTcId(s.args.tc) ? ['--tc must be a full TC id (TC85654, BCIN-152_04)'] : [])]
  return errors.length > 0 ? { ok: false, errors } : { ok: true, verb: 'list', args: s.args }
}

/** @returns {{ ok: true, verb: 'add'|'list', args } | { ok: false, errors }} */
export const parseOutcomeArgs = (argv) => {
  const [verb, ...rest] = argv
  if (verb === undefined) return { ok: false, errors: ['outcome needs a verb: add or list'] }
  if (verb === 'add') return parseAdd(rest)
  if (verb === 'list') return parseList(rest)
  return { ok: false, errors: [`unknown outcome verb ${verb} (add or list)`] }
}
