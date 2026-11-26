// A data root with runs whose SCRIPT case (spec, build and error resolved) the owner may approve for a fix,
// for the fixReady tests (fix/readyIo.mjs, schedule due, scheduled.mjs session D, scheduled.sh).
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { approvalsPath } from '../../lib/handoff/io.mjs'

export const runFolder = (root, profile, date) => join(root, 'output', 'automation-review', profile, date)

const writeRun = (dir, runId, profile, date) => {
  const path = join(dir, 'run.json')
  try {
    readFileSync(path)
  } catch {
    writeFileSync(path, JSON.stringify({
      apiVersion: 'automation-review/v1', runId, profile, state: 'handed-off',
      history: [{ state: 'created', at: `${date}T05:31:00Z` }, { state: 'rendered', at: `${date}T06:00:00Z` }, { state: 'handed-off', at: `${date}T06:00:01Z` }],
    }))
  }
}

/** Plants run <profile>:<date> (once) with a fixable SCRIPT case of TC <tc>; returns its caseId. */
export const plantFixable = (root, { profile = 'customapp', date, tc = 'TC76714', job = 'LibraryHome', approvedAt = null }) => {
  const runId = `${profile}:${date}`
  const caseId = `${runId}:wdio-jenkins:${job}:${tc}`
  const dir = runFolder(root, profile, date)
  mkdirSync(join(dir, 'cases'), { recursive: true })
  writeRun(dir, runId, profile, date)
  writeFileSync(join(dir, 'cases', `${slug(caseId)}.json`), JSON.stringify({
    caseId, caseKey: `wdio-jenkins:${job}:${tc}`, tcId: tc, job, decision: { class: 'SCRIPT', couldBeProduct: false },
    spec: { value: 'tests/wdio/specs/library/home.spec.js' }, build: { number: 812, url: `https://ci.example/job/${job}/812/` },
    attempts: [{ outcome: 'failed', message: "element ('.old-close') still not displayed after 10000ms" }],
  }))
  if (approvedAt) {
    mkdirSync(dirname(approvalsPath(root)), { recursive: true })
    appendFileSync(approvalsPath(root), `${JSON.stringify({ apiVersion: 'qa-review/v1', kind: 'Approval', caseId, for: 'fix', note: 'fix it', approvedAt, by: 'owner' })}\n`)
  }
  return caseId
}
