import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createFeedbackRequestStore } from '../../lib/feedbackRequestStore.mjs'
import { appendFeedback } from '../../lib/feedbackStore.mjs'
import { createJourneyJournal } from '../../lib/journeyJournal.mjs'

const [root, readyPath, boundary, requestJson] = process.argv.slice(2)
const hold = async label => {
  if (boundary !== label) return
  await writeFile(readyPath, `${label}\n`)
  await new Promise(() => setInterval(() => {}, 1_000))
}
const request = JSON.parse(requestJson)
const feedbackRoot = join(root, 'feedback')
const journal = createJourneyJournal(join(root, 'journal'), {
  durableHooks: {
    afterAppend: () => hold('activity_append'),
    afterFsync: () => hold('activity_fsync'),
  },
})
const store = createFeedbackRequestStore({
  root: join(feedbackRoot, 'requests'),
  afterClaimPersisted: () => hold('claim'),
  persistFeedback: input => appendFeedback(feedbackRoot, input, {
    durableHooks: {
      afterAppend: () => hold('feedback_append'),
      afterFsync: () => hold('feedback_fsync'),
    },
  }),
  persistActivity: journal.append,
})
await store.submit(request)
