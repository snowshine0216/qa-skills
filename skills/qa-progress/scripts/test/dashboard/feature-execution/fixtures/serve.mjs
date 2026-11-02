import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { startServer } from '../../../../lib/dashboard/server.mjs'
const [root, port = '0'] = process.argv.slice(2)
if (!root || !process.env.QA_PLANS_ROOT) throw new Error('OWNED_ROOT_AND_NATIVE_INPUT_REQUIRED')
mkdirSync(root, { recursive: true })
const running = await startServer({ root, appDbPath: join(root, 'metrics.sqlite'), dbPath: join(root, 'review.sqlite'),
  port: Number(port), sync: { rtt: null, github: null, rca: null } })
const info = { pid: process.pid, url: running.url, root, nativeRoot: process.env.QA_PLANS_ROOT,
  designation: 'Native-format fixture bytes through the installed production catalog/Sync; no synthetic exhaustive claims or live providers.' }
writeFileSync(join(root, 'server-info.json'), JSON.stringify(info, null, 2) + '\n')
console.log(JSON.stringify(info))
process.on('SIGTERM', () => running.server.close(() => process.exit(0)))
