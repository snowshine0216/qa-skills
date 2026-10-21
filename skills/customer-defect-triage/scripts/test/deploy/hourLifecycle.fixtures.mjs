import { rm } from 'node:fs/promises'
import { afterEach } from 'vitest'
import { bundle, harness, fields } from '../biIntake/fixtures.mjs'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { createSnapshotStore } from '../../lib/snapshot/store.mjs'
import { createTriageServer } from '../../lib/http/server.mjs'

export { bundle, fields }
export const DUE = '2026-11-09T01:00:00.000Z'
export const ENTRY = '2026-11-08T01:00:00.000Z'
const roots = []
const servers = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map(s => new Promise(r => s.close(r))))
  await Promise.all(roots.splice(0).map(path => rm(path, { recursive: true, force: true })))
})
export async function fixture(sources) {
  const h = await harness(sources)
  roots.push(h.outputDir)
  const refresh = (now = DUE) => refreshHour({ ...h.options, now,
    runId: `run-${now.slice(0, 13)}`, currentCommit: () => '75ae9d7c5704a2f66cdebd2a2f7c1b420e9968cc',
    env: { ...h.options.env, CUSTOMER_DEFECT_TRIAGE_BASE_URL: 'https://triage.example.test/' } })
  return { ...h, refresh }
}
export async function snapshot(h, result) {
  return createSnapshotStore({ outputDir: h.outputDir }).read(result.notification.reminder.occurrence.snapshotId)
}
export function change(source, at, items, overrides) {
  source.issue.fields = { ...source.issue.fields, ...overrides, updated: at }
  source.changelog.push({ id: `history-${source.changelog.length}`, created: at, items })
}
export const releaseChange = (fromString, toString) => ({ field: 'Target Version',
  fieldId: fields.release.fieldId, fromString, toString })
export async function http(h, projection) {
  const server = createTriageServer({ outputDir: h.outputDir, readProjection: async () => projection,
    snapshotStore: createSnapshotStore({ outputDir: h.outputDir }) })
  servers.push(server)
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  return `http://127.0.0.1:${server.address().port}`
}
export function comment(text, overrides = {}) {
  return { id: 'comment-1', author: { accountId: 'support-1', displayName: 'Xiaoning Cui', accountType: 'atlassian' },
    created: ENTRY, body: { type: 'doc', version: 1, content: [
      { type: 'paragraph', content: [{ type: 'text', text }] },
    ] }, ...overrides }
}
