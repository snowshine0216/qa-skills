import { join } from 'node:path'
import { rebuildIndex } from '../../../lib/dashboard/index.mjs'
import { admitApplicationRecords, readRetainedRecord } from '../../../lib/dashboard/record-store.mjs'
import { recordSource } from './record-conflict.mjs'

const [action, root, dbPath] = process.argv.slice(2)
if (![action, root, dbPath].every(Boolean)) {
  throw new Error('Usage: record-conflict-browser ACTION ROOT DB_PATH')
}

const fixture = { root, dbPath }
const at = (id, outcome, observedAt, title) => recordSource(fixture,
  { id, outcome, observedAt, title })
const actions = {
  'setup-known': () => [
    at('known-failed-a', 'ai-verify-failed', '2026-10-27T02:00:00Z', 'Known first title'),
    at('known-failed-b', 'ai-verify-failed', '2026-10-27T02:00:00Z', 'Known different title'),
  ],
  'resolve-known': () => [
    at('known-newer-blocked', 'ai-verify-blocked', '2026-10-27T03:00:00Z', 'Known resolved title'),
  ],
  'setup-unknown': () => [
    at('unknown-failed', 'ai-verify-failed', '2026-10-27T02:00:00Z', 'Unknown failed title'),
    at('unknown-blocked', 'ai-verify-blocked', '2026-10-27T02:00:00Z', 'Unknown blocked title'),
  ],
  'resolve-unknown': () => [
    at('unknown-newer-blocked', 'ai-verify-blocked', '2026-10-27T03:00:00Z', 'Unknown resolved title'),
  ],
}

if (!actions[action]) throw new Error(`Unsupported action: ${action}`)
const sources = actions[action]()
const admitted = await admitApplicationRecords({ ...fixture, sources })
if (action.startsWith('setup-')) await rebuildIndex({ root, dbPath: join(root, 'review.sqlite'),
  manifest: { schema: 'qa-progress-dashboard-intake/v1', sources } })
console.log(JSON.stringify({ action, admitted,
  record: readRetainedRecord({ dbPath, recordId: 'jira:1' }) }))
