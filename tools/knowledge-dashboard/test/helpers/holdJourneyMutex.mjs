import { access, writeFile } from 'node:fs/promises'
import { createJourneyJournal } from '../../lib/journeyJournal.mjs'

const [root, readyPath, releasePath, summary] = process.argv.slice(2)
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
const released = async () => {
  try { await access(releasePath); return true } catch { return false }
}

const journal = createJourneyJournal(root, {
  afterAcquire: async owner => {
    await writeFile(readyPath, `${JSON.stringify(owner)}\n`)
    while (!await released()) await delay(10)
  },
})

await journal.append({ type: 'review.feedback', actor: 'qa-owner', summary })
