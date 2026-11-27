// answerEffortOf: the qa-human-effort/v1 entry a resume with --human-minutes appends (SPEC-author-metrics).
import { describe, expect, it } from 'vitest'
import { validateEffortEntry } from '../../../../../lib/task-metrics/effort.mjs'
import { formatBindHalt } from '../../lib/halt/bindHalt.mjs'
import { formatCiJobHalt } from '../../lib/halt/ciJobHalt.mjs'
import { formatInputsHalt } from '../../lib/halt/inputsHalt.mjs'
import { formatPlanHalt } from '../../lib/halt/planHalt.mjs'
import { formatAnalyzeHalt } from '../../lib/halt/analyzeHalt.mjs'
import { answerEffortOf, answeredHaltOf } from '../../lib/metrics/answerEffort.mjs'
import { FEATURE, RUN_ID, T } from './fixtures.mjs'

const ids = { feature: FEATURE, runId: RUN_ID }
const halted = (stage, reason) => ({ stages: { init: { status: 'completed' }, [stage]: { status: 'halted', reason } } })
const AT = T('13:00:01')

describe('answeredHaltOf', () => {
  it.each([
    ['inputs', formatInputsHalt(ids), 'inputs-unconfirmed'],
    ['analyze', formatAnalyzeHalt(ids), 'analysis-unconfirmed'],
    ['plan', formatPlanHalt({ ...ids, digest: 'sha256:abc' }), 'plan-unconfirmed'],
    ['bind', formatBindHalt(ids), 'bind-unconfirmed'],
    ['ci_job', formatCiJobHalt(ids), 'ci-job-unconfirmed'],
  ])('reads the HALT_REASON of the halted %s stage', (stage, reason, token) => {
    expect(answeredHaltOf(halted(stage, reason), {})).toBe(token)
  })

  it.each([
    [{ approvePlan: true }, 'plan-unconfirmed'],
    [{ planFeedback: 'feedback.md' }, 'plan-unconfirmed'],
    [{ bindMap: 'bind.json' }, 'bind-unconfirmed'],
    [{ ciJob: 'leaf-job' }, 'ci-job-unconfirmed'],
    [{ qaPlan: 'plan.md' }, 'inputs-unconfirmed'],
    [{ qaRun: 'F/runs/r' }, 'inputs-unconfirmed'],
    [{ automationUser: 'eligible' }, 'inputs-unconfirmed'],
    [{ ineligibleUser: 'other' }, 'inputs-unconfirmed'],
  ])('falls back to the answering flag when no stage holds a halt reason: %j', (parsed, token) => {
    expect(answeredHaltOf({ stages: { plan: { status: 'halted' } } }, parsed)).toBe(token)
    expect(answeredHaltOf(null, parsed)).toBe(token)
  })

  it('is null when the run is not stopped and no answering flag is given', () => {
    expect(answeredHaltOf({ stages: { init: { status: 'completed' } } }, { resume: true })).toBeNull()
  })
})

describe('answerEffortOf', () => {
  const task = halted('plan', formatPlanHalt({ ...ids, digest: 'sha256:abc' }))

  it('is no entry when --human-minutes is absent', () => {
    expect(answerEffortOf({ parsed: { approvePlan: true }, task, ...ids, at: AT })).toEqual({ entry: null, errors: [] })
  })

  it('builds one valid entry: activity = the halt answered, round = <FEATURE>@author-<runId>', () => {
    const { entry, errors } = answerEffortOf({ parsed: { approvePlan: true, humanMinutes: 12 }, task, ...ids, at: AT })
    expect(errors).toEqual([])
    expect(entry).toEqual({
      schema: 'qa-human-effort/v1', at: AT, skill: 'qa-wdio-author', activity: 'plan-unconfirmed', minutes: 12,
      round: `${FEATURE}@author-${RUN_ID}`, note: null,
    })
    expect(validateEffortEntry(entry)).toEqual([])
  })

  it('is an error when the resume answers no stop', () => {
    const { entry, errors } = answerEffortOf({ parsed: { resume: true, humanMinutes: 3 }, task: { stages: {} }, ...ids, at: AT })
    expect(entry).toBeNull()
    expect(errors).toEqual([`--human-minutes answers a stop, but run ${RUN_ID} is not halted`])
  })
})
