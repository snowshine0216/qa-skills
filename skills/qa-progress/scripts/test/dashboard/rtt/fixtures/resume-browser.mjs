import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { startServer } from '../../../../lib/dashboard/server.mjs'
import { replayVerificationRequest } from '../../../../lib/rtt/verification/transport.mjs'
import { site, anyBoundReplay } from './provider.mjs'
const [root] = process.argv.slice(2)
const provider = join(root, 'browser-provider.json')
const rtt = existsSync(provider) ? { mode: 'live', site, provenanceOrigin: 'synthetic-provider-fixture',
  request: (...args) => anyBoundReplay(replayVerificationRequest(JSON.parse(readFileSync(provider, 'utf8'))))(...args) } : null
const running = await startServer({ root, appDbPath: join(root, 'metrics.sqlite'), dbPath: join(root, 'review.sqlite'),
  port: 0, sync: { rtt } })
console.log(JSON.stringify({ root, url: running.url, pid: process.pid, provenanceOrigin: rtt?.provenanceOrigin ?? 'retained-real-copy' }))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => running.server.close(() => process.exit(0)))
