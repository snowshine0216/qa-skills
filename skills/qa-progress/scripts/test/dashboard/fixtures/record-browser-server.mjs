import { startServer } from '../../../lib/dashboard/server.mjs'

const [root, dbPath, appDbPath, portText = '8127', mode = 'normal'] = process.argv.slice(2)
if (![root, dbPath, appDbPath].every(Boolean)) throw new Error('Usage: record-browser-server ROOT REVIEW_DB APP_DB [PORT] [normal|fail-save]')
const recordFault = mode.includes('fail-save') ? point => {
  if (point !== 'before-commit') return
  if (mode === 'delayed-fail-save') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000)
  throw new Error('INJECTED_BROWSER_SAVE_FAILURE')
} : undefined
const { server, url } = await startServer({ root, dbPath, appDbPath, port: Number(portText), recordFault })
console.log(JSON.stringify({ url, root, dbPath, appDbPath, mode }))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(() => process.exit(0)))
