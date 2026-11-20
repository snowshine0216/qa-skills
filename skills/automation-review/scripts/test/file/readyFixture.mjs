// A data root with runs whose POSSIBLE PROD case the hand check found FAIL PRODUCT, for the fileReady tests
// (file/readyIo.mjs, schedule due, scheduled.mjs session C). Minimal files: run.json with hand results,
// one case file, hand/<slug>/REPRO.md, and optionally the owner's jira Approval.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { approvalsPath } from '../../lib/handoff/io.mjs'

export const runFolder = (root, profile, date) => join(root, 'output', 'automation-review', profile, date)

/** Plants run <profile>:<date> with case TC <tc>; returns its caseId. */
export const plantFailProduct = (root, { profile = 'afternoon', date, tc = 'TC85654', approved = true, repro = true }) => {
  const runId = `${profile}:${date}`
  const caseId = `${runId}:wdio-jenkins:Menubar:${tc}`
  const dir = runFolder(root, profile, date)
  const handSlug = slug(caseId)
  mkdirSync(join(dir, 'cases'), { recursive: true })
  const result = { caseId, tcId: tc, slug: handSlug, siblings: [], status: 'checked', verdict: 'FAIL PRODUCT', when: date }
  writeFileSync(join(dir, 'run.json'), JSON.stringify({
    apiVersion: 'automation-review/v1', runId, profile, state: 're-rendered',
    history: [{ state: 'created', at: `${date}T05:31:00Z` }, { state: 'rendered', at: `${date}T06:00:00Z` }, { state: 're-rendered', at: `${date}T08:00:00Z` }],
    hand: { results: [result] },
  }))
  writeFileSync(join(dir, 'cases', `${slug(caseId)}.json`), JSON.stringify({ caseId, caseKey: `wdio-jenkins:Menubar:${tc}`, tcId: tc, job: 'Menubar', decision: { class: 'POSSIBLE PROD' } }))
  if (repro) {
    mkdirSync(join(dir, 'hand', handSlug), { recursive: true })
    writeFileSync(join(dir, 'hand', handSlug, 'REPRO.md'), 'Actual: Close is missing\n')
  }
  if (approved) {
    mkdirSync(dirname(approvalsPath(root)), { recursive: true })
    appendFileSync(approvalsPath(root), `${JSON.stringify({ apiVersion: 'qa-review/v1', kind: 'Approval', caseId, for: 'jira', note: 'file it', approvedAt: `${date}T09:00:00Z`, by: 'owner' })}\n`)
  }
  return caseId
}

/** A profiles folder whose <id>.json is the committed one with handoff.jira replaced (null: none at all). */
export const profilesWithJira = (root, committedDir, id, jira) => {
  const dir = join(root, 'profiles')
  mkdirSync(dir, { recursive: true })
  const profile = JSON.parse(readFileSync(join(committedDir, `${id}.json`), 'utf8'))
  const { jira: committed, ...handoff } = profile.handoff
  writeFileSync(join(dir, `${id}.json`), JSON.stringify({ ...profile, handoff: { ...handoff, ...(jira ? { jira } : {}) } }))
  return dir
}
