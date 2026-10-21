// Runs the lock stampede (T13-F2 B1): `writers` writer processes share one store until `durationMs` has passed, and a
// writer that killed itself is replaced by a new one. Prints a JSON summary of what the writers logged.
// usage: node lock-stampede.mjs <store root> <log file> <writers> <durationMs> <killChance>
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const [root, log, writers, durationMs, killChance] = process.argv.slice(2)
const deadline = Date.now() + Number(durationMs)
const writerScript = fileURLToPath(new URL('./lock-stampede-writer.mjs', import.meta.url))
let killedWriters = 0

await Promise.all(Array.from({ length: Number(writers) }, keepWriting))
process.stdout.write(JSON.stringify(summarize(readLog())) + '\n')

async function keepWriting() {
  while (await runWriterUntilKilled()) { /* replace the killed writer */ }
}

function runWriterUntilKilled() {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [writerScript, root, log, String(deadline), killChance],
      { stdio: 'ignore', timeout: Number(durationMs) + NODE_TIMEOUT_MS })
    child.on('exit', (_, signal) => resolve(signal === 'SIGKILL' && mustReplace()))
  })
}

// The first killed writer is replaced even after the deadline: its replacement is what finds the lock it left, so
// every stampede breaks at least one lock. Later ones are replaced only before the deadline, which keeps it short.
function mustReplace() {
  killedWriters += 1
  return killedWriters === 1 || Date.now() < deadline
}

function readLog() {
  return existsSync(log) ? readFileSync(log, 'utf8') : ''
}

function summarize(text) {
  const lines = text.split('\n').filter(Boolean)
  const count = prefix => lines.filter(line => line.startsWith(prefix)).length
  const errors = {}
  for (const line of lines.filter(line => line.startsWith('error '))) errors[line.slice(6)] = (errors[line.slice(6)] ?? 0) + 1
  return { holds: count('held '), kills: count('killed '), breaks: count('warn stale lock removed'), overlaps: count('overlap '), errors }
}
