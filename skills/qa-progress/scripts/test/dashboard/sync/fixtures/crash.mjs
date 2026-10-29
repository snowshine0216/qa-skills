import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createSyncExecutor } from '../../../../lib/dashboard/sync/executor.mjs'
import { readLocalSource } from '../../../../lib/dashboard/sync/local.mjs'
import { startRequest } from './local.mjs'

const [root, mode] = process.argv.slice(2)
let fail = mode === 'retry'
const executor = createSyncExecutor({ root, appDbPath: join(root, 'metrics.sqlite'), sync: {
  readSource: input => {
    if (input.captured.descriptor.id === 'held' && mode === 'kill') return new Promise(() => {})
    if (input.captured.descriptor.id === 'held' && fail) throw new Error('INJECTED_CHILD_FAILURE')
    return readLocalSource(input)
  },
} })
let response = executor.start(startRequest())
await new Promise(resolve => setImmediate(resolve))
for (let count = 0; count < 100; count += 1) {
  if (executor.list()[0].sources[0].state === 'succeeded') break
  await new Promise(resolve => setTimeout(resolve, 10))
}
let retryCommand = null
if (mode === 'retry') {
  const parent = executor.list()[0]
  fail = false
  retryCommand = { mutationId: ' child retry 同步 ', parentAttemptId: parent.attemptId, expectedRevision: parent.revision }
  response = executor.start(retryCommand, true)
  await new Promise(resolve => setImmediate(resolve))
}
writeFileSync(join(root, 'child-before-exit.json'), JSON.stringify({ response, retryCommand, attempts: executor.list() }))
if (mode === 'kill') process.kill(process.pid, 'SIGKILL')
// Deliberately no close: a fresh process must prove death before recovering.
