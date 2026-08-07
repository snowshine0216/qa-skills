import { access, open } from 'node:fs/promises'
import { dirname } from 'node:path'
import { createJourneyJournal } from '../../lib/journeyJournal.mjs'

const [root, attemptingPath, blockedPath, acquiredPath, releasePath, writtenPath, summary] = process.argv.slice(2)
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
const released = async () => {
  try { await access(releasePath); return true } catch { return false }
}
const markDurable = async (path, value) => {
  const handle = await open(path, 'wx', 0o600)
  try { await handle.writeFile(`${value}\n`); await handle.sync() } finally { await handle.close() }
  const directory = await open(dirname(path), 'r')
  try { await directory.sync() } finally { await directory.close() }
}
let attempted = false
let blocked = false

const journal = createJourneyJournal(root, {
  beforeAcquireAttempt: async () => {
    if (attempted) return
    attempted = true
    await markDurable(attemptingPath, 'attempting')
  },
  afterAcquireBlocked: async () => {
    if (blocked) return
    blocked = true
    await markDurable(blockedPath, 'blocked')
  },
  afterAcquire: async owner => {
    await markDurable(acquiredPath, JSON.stringify(owner))
    while (!await released()) await delay(10)
  },
  durableHooks: { afterAppend: () => markDurable(writtenPath, 'written') },
})

await journal.append({
  type: 'review.feedback', actor: 'qa-owner', summary, reason: `Feedback: ${summary}`,
  artifact_id: 'artifact:mutex', artifact_digest: `sha256:${'a'.repeat(64)}`, status: 'draft',
})
