// authorFactsOf: the record facts from task.json, run.json and ci_trigger.json as the skill writes them.
import { describe, expect, it } from 'vitest'
import { authorFactsOf } from '../../lib/metrics/facts.mjs'
import { FEATURE, T, runA, runB, taskA, taskB, triggerA } from './fixtures.mjs'

describe('authorFactsOf', () => {
  it('reads a finalized run with a PR and a numbered CI build', () => {
    expect(authorFactsOf({ task: taskA, run: runA, ciTrigger: triggerA })).toEqual({
      feature: FEATURE, jiraKey: FEATURE, finalizedAt: T('10:55:15'), prNumber: 4321,
      ciJob: 'author-ci-leaf', planFeedbackRounds: 0, buildId: 'author-ci-leaf#512',
    })
  })

  it('counts plan feedback rounds and has no build without a trigger', () => {
    expect(authorFactsOf({ task: taskB, run: runB, ciTrigger: null })).toMatchObject({
      finalizedAt: null, prNumber: 99, ciJob: null, planFeedbackRounds: 1, buildId: null,
    })
  })

  it('has no build id for a trigger still queued (no build number)', () => {
    const queued = { queueUrl: triggerA.queueUrl, job: triggerA.job }
    expect(authorFactsOf({ task: taskA, run: runA, ciTrigger: queued }).buildId).toBeNull()
  })

  it('keeps unknown facts null when task.json is missing', () => {
    expect(authorFactsOf({ task: null, run: runB, ciTrigger: null })).toEqual({
      feature: FEATURE, jiraKey: FEATURE, finalizedAt: null, prNumber: null,
      ciJob: null, planFeedbackRounds: null, buildId: null,
    })
  })

  it('has no jira key for a feature that is not a Jira key', () => {
    expect(authorFactsOf({ task: null, run: { feature: 'adhoc-suite' }, ciTrigger: null }).jiraKey).toBeNull()
  })
})
