import { access, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createFeedbackRequestStore } from '../../lib/feedbackRequestStore.mjs'
import { appendFeedback } from '../../lib/feedbackStore.mjs'
import { createJourneyJournal } from '../../lib/journeyJournal.mjs'

const [root, barrierPath, startedPath, outputPath, requestJson] = process.argv.slice(2)
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
const exists = async path => { try { await access(path); return true } catch { return false } }
await writeFile(startedPath, 'acquired\n')
while (!await exists(barrierPath)) await delay(10)

const request = JSON.parse(requestJson)
const feedbackRoot = join(root, 'feedback')
const journal = createJourneyJournal(join(root, 'journal'))
const store = createFeedbackRequestStore({
  root: join(feedbackRoot, 'requests'),
  persistFeedback: input => appendFeedback(feedbackRoot, input),
  persistActivity: journal.append,
})
try {
  const result = await store.submit(request)
  await writeFile(outputPath, `${JSON.stringify({ result })}\n`)
} catch (error) {
  await writeFile(outputPath, `${JSON.stringify({
    error: { message: error.message, code: error.code ?? null, diff: error.diff ?? null },
  })}\n`)
}
