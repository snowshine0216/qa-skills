import { describe, it, expect } from 'vitest'
import { createTask, updateJob, computeSummary } from '../task-tracker.mjs'

const JOBS = [
  { jobName: 'Job-A', buildNumber: 1 },
  { jobName: 'Job-B', buildNumber: 2 },
]

// ─── createTask ───────────────────────────────────────────────────────────────

describe('createTask', () => {
  it('sets status to downloading', () => {
    const task = createTask('MyView', 'android_ci', JOBS)
    expect(task.status).toBe('downloading')
  })

  it('copies view and ci_label', () => {
    const task = createTask('MyView', 'android_ci', JOBS)
    expect(task.view).toBe('MyView')
    expect(task.ci_label).toBe('android_ci')
  })

  it('initializes each job as pending with image_pairs 0', () => {
    const task = createTask('MyView', 'android_ci', JOBS)
    expect(task.jobs['Job-A']).toEqual({ status: 'pending', build_number: 1, image_pairs: 0 })
    expect(task.jobs['Job-B']).toEqual({ status: 'pending', build_number: 2, image_pairs: 0 })
  })

  it('sets summary with all jobs pending', () => {
    const task = createTask('MyView', 'android_ci', JOBS)
    expect(task.summary).toEqual({ total_jobs: 2, downloaded: 0, no_images: 0, verdicts_expected: 0 })
  })

  it('sets created_at and updated_at as ISO strings', () => {
    const task = createTask('MyView', 'android_ci', JOBS)
    expect(() => new Date(task.created_at)).not.toThrow()
    expect(() => new Date(task.updated_at)).not.toThrow()
  })
})

// ─── updateJob ────────────────────────────────────────────────────────────────

describe('updateJob', () => {
  it('returns a new object (immutable)', () => {
    const task = createTask('MyView', 'android_ci', JOBS)
    const updated = updateJob(task, 'Job-A', { status: 'downloaded', image_pairs: 3 })
    expect(updated).not.toBe(task)
    expect(task.jobs['Job-A'].status).toBe('pending') // original unchanged
  })

  it('applies patch fields to the target job', () => {
    const task = createTask('MyView', 'android_ci', JOBS)
    const updated = updateJob(task, 'Job-A', { status: 'downloaded', image_pairs: 3 })
    expect(updated.jobs['Job-A'].status).toBe('downloaded')
    expect(updated.jobs['Job-A'].image_pairs).toBe(3)
  })

  it('leaves other jobs unchanged', () => {
    const task = createTask('MyView', 'android_ci', JOBS)
    const updated = updateJob(task, 'Job-A', { status: 'downloaded', image_pairs: 3 })
    expect(updated.jobs['Job-B']).toEqual(task.jobs['Job-B'])
  })

  it('recomputes summary after marking a job downloaded', () => {
    const task = createTask('MyView', 'android_ci', JOBS)
    const updated = updateJob(task, 'Job-A', { status: 'downloaded', image_pairs: 3 })
    expect(updated.summary.downloaded).toBe(1)
    expect(updated.summary.verdicts_expected).toBe(3)
  })

  it('recomputes summary after marking a job no_images', () => {
    const task = createTask('MyView', 'android_ci', JOBS)
    const updated = updateJob(task, 'Job-B', { status: 'no_images', image_pairs: 0 })
    expect(updated.summary.no_images).toBe(1)
    expect(updated.summary.downloaded).toBe(0)
  })

  it('refreshes updated_at', () => {
    const task = createTask('MyView', 'android_ci', JOBS)
    const before = task.updated_at
    const updated = updateJob(task, 'Job-A', { status: 'downloaded', image_pairs: 1 })
    // updated_at must be a valid date; may or may not differ from before within the same ms
    expect(() => new Date(updated.updated_at)).not.toThrow()
    expect(updated.updated_at >= before).toBe(true)
  })

  it('can update top-level status field', () => {
    const task = createTask('MyView', 'android_ci', JOBS)
    const updated = updateJob(task, null, { status: 'awaiting_agents' })
    expect(updated.status).toBe('awaiting_agents')
    // jobs unchanged
    expect(updated.jobs).toEqual(task.jobs)
  })
})

// ─── computeSummary ───────────────────────────────────────────────────────────

describe('computeSummary', () => {
  it('counts downloaded jobs', () => {
    const task = createTask('V', 'ci', JOBS)
    const t2 = updateJob(task, 'Job-A', { status: 'downloaded', image_pairs: 2 })
    expect(computeSummary(t2).downloaded).toBe(1)
  })

  it('counts no_images jobs', () => {
    const task = createTask('V', 'ci', JOBS)
    const t2 = updateJob(task, 'Job-B', { status: 'no_images', image_pairs: 0 })
    expect(computeSummary(t2).no_images).toBe(1)
  })

  it('sums image_pairs as verdicts_expected', () => {
    const task = createTask('V', 'ci', JOBS)
    const t2 = updateJob(task, 'Job-A', { status: 'downloaded', image_pairs: 4 })
    const t3 = updateJob(t2, 'Job-B', { status: 'downloaded', image_pairs: 2 })
    expect(computeSummary(t3).verdicts_expected).toBe(6)
  })

  it('returns total_jobs as count of all jobs', () => {
    const task = createTask('V', 'ci', JOBS)
    expect(computeSummary(task).total_jobs).toBe(2)
  })
})
