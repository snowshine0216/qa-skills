// Native syscall scheduling only: bytes, links, moves and retirement remain real.
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
const [stage, lock] = process.argv.slice(2)
const gate = `${lock}.reclaim`
const pause = async () => {
  console.log('STAGE')
  await delay(NODE_TIMEOUT_MS)
  throw new Error('Crash checkpoint exceeded the bounded child lifetime')
}
const native = { open: fs.open, link: fs.link, rename: fs.rename, unlink: fs.unlink }
fs.open = async (...args) => {
  const handle = await native.open(...args)
  if (stage === 'proof-write' && args[0].startsWith(`${gate}.claim-`)) {
    handle.writeFile = async () => { await handle.write('{'); await pause() }
  }
  return handle
}
fs.link = async (...args) => {
  if (stage === 'proof-ready' && args[1] === gate) await pause()
  await native.link(...args)
  if (stage === 'published' && args[1] === gate) await pause()
}
fs.rename = async (...args) => {
  await native.rename(...args)
  if ((stage === 'detached' || stage === 'displaced') && args[0] === gate) await pause()
}
fs.unlink = async (...args) => {
  await native.unlink(...args)
  if (stage === 'retired' && args[0].startsWith(`${gate}.claim-`)) await pause()
}
syncBuiltinESMExports()
const { withNamedLockGate } = await import('../../lib/unit-commit/namedLockGate.mjs')
const waitForContinue = async () => {
  console.log('OBSERVED')
  await new Promise((resolve) => process.stdin.once('data', resolve))
}
await withNamedLockGate(lock, async () => { console.log('ENTERED') }, {
  retryMs: 1, timeoutMs: 1500,
  _afterGateStaleDecision: stage === 'displaced' ? waitForContinue : undefined,
})
console.log('COMPLETE')
