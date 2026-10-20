// One writer of the lock stampede (T13-F2 B1). It takes the store lock over and over until the deadline and sometimes
// kills itself while holding it, as a crashed writer would. Inside the lock it claims a shared holder file: finding
// that file claimed by another LIVE writer means two writers held the lock at the same time.
import { appendFileSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { withStoreLock } from '../../../evidence/atomic.mjs'

const [root, log, deadline, killChance] = process.argv.slice(2)
const holderFile = join(root, 'holder')
const note = line => appendFileSync(log, line + '\n')

while (Date.now() < Number(deadline)) {
  try { withStoreLock(root, holdLock, { warn: message => note('warn ' + message) }) }
  catch (error) { if (error.message !== 'STORE_BUSY') note('error ' + (error.code ?? error.message)) }
  busyWait(Math.random())
}

function holdLock() {
  noteOverlapWith(readHolder())
  writeFileSync(holderFile, String(process.pid))
  busyWait(2)
  if (Math.random() < Number(killChance)) { note('killed ' + process.pid); process.kill(process.pid, 'SIGKILL') }
  const holder = readHolder()
  if (holder === process.pid) unlinkSync(holderFile)
  else noteOverlapWith(holder)
  note('held ' + process.pid)
}

function noteOverlapWith(holder) {
  if (holder && holder !== process.pid && isAlive(holder)) note(`overlap ${process.pid} ${holder}`)
}

function readHolder() {
  try { return Number(readFileSync(holderFile, 'utf8')) } catch { return null }
}

function isAlive(pid) {
  try { process.kill(pid, 0); return true } catch { return false }
}

function busyWait(ms) {
  const until = performance.now() + ms
  while (performance.now() < until) { /* hold the CPU like a real write would */ }
}
