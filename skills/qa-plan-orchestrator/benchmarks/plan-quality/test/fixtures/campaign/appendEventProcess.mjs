import { appendFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { createEventStore } from '../../../lib/campaign/eventStore.mjs'
import { createFilesystemProjectionLock } from '../../../lib/campaign/projectionLock.mjs'

const [root, caseId] = process.argv.slice(2)
await mkdir(root, { recursive: true })
const lock = createFilesystemProjectionLock({ root, mkdir, rm })
const store = createEventStore({
  fs: { appendFile, readFile, rename, writeFile },
  root,
  now: () => new Date().toISOString(),
  uniqueToken: () => `${process.pid}-${caseId}`,
  withProjectionLock: lock.withLock,
})
await store.append({ event_id: `${caseId}-${process.pid}`, type: 'attempt_started', identity: { case_id: caseId, lane: 'cutoff_clean', trial: 1, attempt: 1 } })
