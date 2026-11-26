// Pure: Jenkins view snapshot (`jenkins.mjs view-snapshot` output or the raw view
// api/json body) → JobSnapshot[] per SPEC-review-contract. Timestamps stay epoch ms;
// time-zone conversion belongs to rendering. lastBuild.causes, inQueue and buildable feed round.mjs.
import { upstreamCauses } from '../../../../../jenkins/scripts/lib/view-snapshot/viewSnapshot.mjs'

const RESULT_STATES = Object.freeze({
  SUCCESS: 'passed',
  FAILURE: 'failed',
  UNSTABLE: 'unstable',
  ABORTED: 'aborted',
})

/** Pure: a Jenkins build result → the JobSnapshot state word ('not-built' when unknown). */
export const resultState = (result) => RESULT_STATES[result] ?? 'not-built'

function orNull(value) {
  return value === undefined ? null : value
}

// view-snapshot output carries `causes`; a raw api body carries `actions[].causes`.
function causesOf(build) {
  const causes = Array.isArray(build.causes) ? upstreamCauses([{ causes: build.causes }]) : upstreamCauses(build.actions)
  return Object.freeze(causes.map((c) => Object.freeze(c)))
}

function toLastBuild(build) {
  if (!build) return null
  return Object.freeze({
    number: orNull(build.number),
    url: orNull(build.url),
    timestamp: orNull(build.timestamp),
    building: build.building === true,
    result: orNull(build.result),
    causes: causesOf(build),
  })
}

function toAssessedBuild(build) {
  if (!build) return null
  return Object.freeze({
    number: orNull(build.number),
    url: orNull(build.url),
    timestamp: orNull(build.timestamp),
    result: orNull(build.result),
  })
}

function baseColor(color) {
  return typeof color === 'string' ? color.replace(/_anime$/, '') : null
}

function noCompletedBuild(color) {
  if (color === 'notbuilt') return { state: 'not-built', notAssessedReason: 'notbuilt' }
  if (color === 'disabled') return { state: 'disabled', notAssessedReason: 'disabled' }
  return { state: 'not-built', notAssessedReason: 'no completed build' }
}

// Decision order: running, then disabled, then no completed build, then the assessed result.
function classify({ color, lastBuild, assessedBuild }) {
  if (lastBuild?.building) {
    return { state: 'running', notAssessedReason: assessedBuild ? null : 'no completed build' }
  }
  if (color === 'disabled') return { state: 'disabled', notAssessedReason: 'disabled' }
  if (!assessedBuild) return noCompletedBuild(color)
  const state = RESULT_STATES[assessedBuild.result]
  if (state) return { state, notAssessedReason: null }
  return { state: 'not-built', notAssessedReason: 'notbuilt' }
}

function toJobSnapshot(job, source) {
  const lastBuild = toLastBuild(job.lastBuild)
  const assessedBuild = toAssessedBuild(job.lastCompletedBuild)
  const { state, notAssessedReason } = classify({ color: baseColor(job.color), lastBuild, assessedBuild })
  return Object.freeze({
    kind: 'JobSnapshot',
    source,
    job: orNull(job.name),
    url: orNull(job.url),
    state,
    lastBuild,
    assessedBuild,
    olderCompleted: lastBuild?.building === true && assessedBuild !== null,
    notAssessedReason,
    inQueue: job.inQueue === true,
    buildable: orNull(job.buildable),
  })
}

export function snapshotFromJenkins(viewJson, { source } = {}) {
  const jobs = Array.isArray(viewJson?.jobs) ? viewJson.jobs : []
  const view = source ?? orNull(viewJson?.view)
  return Object.freeze(jobs.map(job => toJobSnapshot(job, view)))
}
