import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createFeedbackRequestStore } from '../../lib/feedbackRequestStore.mjs'
import { appendFeedback } from '../../lib/feedbackStore.mjs'
import { createJourneyJournal } from '../../lib/journeyJournal.mjs'

const [root, readyPath, requestJson] = process.argv.slice(2)
const request = JSON.parse(requestJson)
const feedbackRoot = join(root, 'feedback')
const journal = createJourneyJournal(join(root, 'journal'))
const store = createFeedbackRequestStore({
  root: join(feedbackRoot, 'requests'),
  persistFeedback: input => appendFeedback(feedbackRoot, input, {
    lockOptions: {
      afterAcquire: async () => {
        await writeFile(readyPath, 'acquired\n')
        await new Promise(() => setInterval(() => {}, 1_000))
      },
    },
  }),
  persistActivity: journal.append,
})

await store.submit(request)
