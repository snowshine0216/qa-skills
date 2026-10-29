import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { startServer } from '../../../../lib/dashboard/server.mjs'
import { readLocalSource } from '../../../../lib/dashboard/sync/local.mjs'

const [root] = process.argv.slice(2)
const running = await startServer({ root, appDbPath: join(root, 'metrics.sqlite'), port: 0, sync: {
  readSource: async input => {
    for (let index = 0; !existsSync(join(root, 'release')); index += 1) {
      if (index > 100) throw new Error('FIXTURE_GATE_EXPIRED')
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    return readLocalSource(input)
  },
} })
console.log(JSON.stringify({ url: running.url, pid: process.pid }))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => running.server.close(() => process.exit(0)))
