import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { nativeFixture, settle } from '../../../dashboard/feature-execution/fixtures/native.mjs'
import { createEvidenceStore } from '../../../../../../../lib/q4-workflow/evidence/store.mjs'
import { createSyncExecutor } from '../../../../lib/dashboard/sync/executor.mjs'
import { readCalendarEvidence } from '../../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../../lib/dashboard/calendar/dates.mjs'
import { definitionsFor } from '../../../../lib/sources/definitions.mjs'
import { packageRequest } from '../../../../lib/sources/adapters.mjs'
import { projectAiLabel } from '../../../../lib/inventory/ai-label.mjs'
import { factsDigestOf } from '../../../../lib/ai-labels/sources.mjs'
function controlledRead(pkg) {
  let readFailure = false, empty = false
  const replay = packageRequest(pkg)
  const request = async (...args) => {
    if (readFailure) throw Object.assign(new Error('synthetic read failure'), { status: 503 })
    if (!empty) return replay(...args)
    const search = pkg.search.map(row => ({ ...row, pages: [{ token: null, response: { issues: [] } }] }))
    return packageRequest({ ...pkg, search })(...args)
  }
  return { request, setReadFailure: () => { readFailure = true }, setEmpty: value => { empty = value } }
}
function labelOnlyStory(raw, pkg) {
  raw.fields.labels = ['ai-discovered']
  raw.fields.issuetype.name = 'Story'
  raw.fields.reporter.accountId = 'other'
  pkg.search[0].pages[0].response.issues = [raw]
  pkg.search[1].pages[0].response.issues = []
}
export async function attributionFixture(cleanup) {
  const f = nativeFixture(); cleanup.push(f.dispose)
  const sourceRoot = join(f.root, 'owned-ledger'); mkdirSync(sourceRoot)
  const store = createEvidenceStore({ fixtureRoot: sourceRoot })
  const definitions = definitionsFor([{ sourceId: 'ai-labels' }, { sourceId: 'ai-label-candidates' }])
  const raw = { id: '1', key: 'BCIN-1', fields: { created: '2026-10-27T00:00:00.123+0800', labels: [], issuetype: { name: 'Defect' }, project: { key: 'BCIN' }, reporter: { accountId: '5c6689ca27daf22edc5dc5be' } } }
  const member = projectAiLabel(raw, definitions[1]), factsDigest = factsDigestOf({ ...member, presence: 'listed' })
  const append = async (id, kind, payload, at) => {
    const previous = await store.read(id)
    return store.append({ id, kind, payload, expectedRevision: previous?.revisionId ?? null,
      sourceKey: `${id}:${at}`, actor: 'QA Progress Reporter', recordedAt: at })
  }
  for (const family of ['ai-label-confirmations','ai-close-confirmations']) {
    await append(`qp-index-${family}`, 'qa-progress-index', { entries: [] }, '2026-10-27T01:00:00Z')
  }
  const answer = async (type, values, at) => {
    const id = type === 'ai-label-confirmation' ? 'qp-native-d' : 'qp-native-r'
    await append(id, `qa-progress-${type}`, { schema:'qa-progress/v1', type, issueKey: raw.key, reviewer:'owner', sourceRef:'synthetic-owner-reply', factsDigest,
      ...(type === 'ai-label-confirmation' ? { labels:['discovered'],labelWrite:{labels:['ai-discovered']} } : {aiClose:true}), ...values }, at)
    const index = `qp-index-${type === 'ai-label-confirmation' ? 'ai-label-confirmations' : 'ai-close-confirmations'}`
    const prior = await store.read(index)
    if (!prior.snapshot.entries.includes(id)) await append(index,'qa-progress-index',{ entries:[id] },at)
  }
  const pkg = {schema:'qa-progress-source-package/v1',search:definitions.map((definition,i)=>({jql:definition.query,pages:[{token:null,response:{issues:i ? [raw] : []}}]}))}
  const control = controlledRead(pkg)
  let observedAt = '2026-10-27T02:00:00Z'
  const executor = createSyncExecutor({ ...f,sync:{rtt:null,github:null,rca:null,feature:null,attribution:{sourceRoot,approvedReviewer:'owner',readerId:'native-history-fixture',request:control.request},clock:()=>observedAt} });cleanup.push(executor.close)
  const sync = async (id, at) => { observedAt=at;executor.start({ mutationId:id,syncStart:'2026-10-27',syncEnd:'2026-10-27',sourceIds:['jira-issue-attribution'] });return settle(executor) }
  const project = cutoff => projectCalendar({ ...readCalendarEvidence({dbPath:f.appDbPath}), range:calendarRange('2026-10-27','2026-10-27'),now:cutoff }).attribution.span
  const bytes = () => readdirSync(sourceRoot).filter(name=>name.endsWith('.json')).map(name=>[name,readFileSync(join(sourceRoot,name),'utf8')])
  return { ...f, sourceRoot, answer, sync, project, bytes, executor,
    setReadFailure: control.setReadFailure, setEmpty: control.setEmpty,
    setLabelOnlyStory: () => labelOnlyStory(raw, pkg),
    sourceRead: () => readCalendarEvidence({ dbPath: f.appDbPath }).attributionRead }
}
