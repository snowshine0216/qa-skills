import { mkdtempSync, realpathSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { sha256 } from '../../../../lib/dashboard/source.mjs'
import { reviewPaths } from '../../../../lib/dashboard/registry.mjs'

export const member = (id = '1001', extra = {}) => ({ id: `jira:${id}`, key: `SYN-${id}`,
  stream: 'rtt', kind: 'verification', outcome: 'ai-verify-failed',
  eventTime: '2026-10-27T01:00:00Z', metadata: { issueId: id }, ...extra })

export function localFixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-sync-')))
  return { root, appDbPath: join(root, 'metrics.sqlite'), dbPath: join(root, 'review.sqlite') }
}

export function localSource(fixture, id = ' retained 源 ', items = [member()], extra = {}) {
  const path = `source-${sha256(id).slice(0, 12)}.json`
  const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: 'retained/local',
    observedAt: '2026-10-28T02:00:00Z', items, ...extra })
  writeFileSync(join(fixture.root, path), bytes)
  return { id, path, type: 'item-snapshot', sha256: sha256(bytes) }
}

export function catalog(fixture, sources) {
  const path = reviewPaths(fixture.root).registryPath
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify({ schema: 'qa-progress-dashboard-intake/v1', sources }))
}

export async function post(url, path, body) {
  const response = await fetch(`${url}${path}`, { method: 'POST',
    headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

export const startRequest = (extra = {}) => ({ mutationId: ' start 同步 ', syncStart: '2026-10-01',
  syncEnd: '2026-10-27', ...extra })

export async function settled(url) {
  for (let index = 0; index < 100; index += 1) {
    const data = await (await fetch(`${url}/api/sync-attempts`)).json()
    if (data.attempts?.every(attempt => !['queued', 'running'].includes(attempt.state))) return data.attempts
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error('SYNC_DID_NOT_SETTLE')
}
