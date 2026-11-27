// The owner-effort entry a resume with --human-minutes appends (SPEC-author-metrics "Human effort") — PURE.
// activity = the halt the resume answers: the HALT_REASON token of the stage task.json holds as halted
// (haltStage stores the structured halt text as the stage reason), else the stop the answering flag
// resolves (--approve-plan / --plan-feedback → plan, --bind-map → bind, --ci-job → ci_job, an input flag →
// inputs). round = <FEATURE>@author-<runId>, the record's round_id. A resume that answers no stop is an error.
import { buildEffortEntry } from '../../../../../lib/task-metrics/effort.mjs'
import { haltReasonOf } from './halts.mjs'

const SKILL = 'qa-wdio-author'
const FLAG_HALTS = Object.freeze([
  [['approvePlan', 'planFeedback'], 'plan-unconfirmed'],
  [['bindMap'], 'bind-unconfirmed'],
  [['ciJob'], 'ci-job-unconfirmed'],
  [['qaPlan', 'qaRun', 'automationUser', 'ineligibleUser'], 'inputs-unconfirmed'],
])

const given = (v) => v === true || (typeof v === 'string' && v.trim() !== '')

const taskHaltOf = (task) => Object.values(task?.stages ?? {})
  .filter((s) => s?.status === 'halted').map((s) => haltReasonOf(s.reason)).find(Boolean) ?? null

const flagHaltOf = (parsed) => FLAG_HALTS.find(([keys]) => keys.some((k) => given(parsed?.[k])))?.[1] ?? null

/** task (task.json or null), parsed (parseArgs) → the halt reason token the resume answers, or null. */
export const answeredHaltOf = (task, parsed) => taskHaltOf(task) ?? flagHaltOf(parsed)

/** → { entry, errors }: entry null with no errors when --human-minutes is absent. */
export const answerEffortOf = ({ parsed, task, feature, runId, at }) => {
  if (parsed?.humanMinutes === undefined) return { entry: null, errors: [] }
  const activity = answeredHaltOf(task, parsed)
  if (!activity) return { entry: null, errors: [`--human-minutes answers a stop, but run ${runId} is not halted`] }
  return buildEffortEntry({ at, skill: SKILL, activity, minutes: parsed.humanMinutes, round: `${feature}@author-${runId}` })
}
