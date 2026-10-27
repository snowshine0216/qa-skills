import { correctRetainedRecord } from '../../../lib/dashboard/record-store.mjs'

const [dbPath, recordId, writeCountText = '40'] = process.argv.slice(2)
const writeCount = Number(writeCountText)
if (!dbPath || !recordId || !Number.isInteger(writeCount)) throw new Error('Invalid writer arguments')

const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
const isBusy = error => /busy|locked/i.test(String(error?.message))

async function writeRevision(index) {
  for (;;) {
    try {
      correctRetainedRecord({ dbPath, recordId, expectedRevision: index,
        mutationId: `snapshot-writer-${index}`,
        value: index % 2 ? 'ai-verify-pass' : 'ai-verify-blocked', reason: `Concurrent ${index}` })
      return
    } catch (error) {
      if (!isBusy(error)) throw error
      await pause(1)
    }
  }
}

process.send?.({ type: 'ready' })
await pause(100)
for (let index = 1; index <= writeCount; index += 1) await writeRevision(index)
process.send?.({ type: 'complete', writes: writeCount })
