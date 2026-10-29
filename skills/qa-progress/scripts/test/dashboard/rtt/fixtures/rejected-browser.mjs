// Synthetic immutable provider replay; production HTTP/Sync/SQLite/rendering remain real.
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { fixture, providerPackage, issue } from './provider.mjs'
import { startServer } from '../../../../lib/dashboard/server.mjs'
const sessions = []
for (const kind of ['mixed', 'all-invalid']) {
  const invalid = issue(undefined, 'pass', '43', 'invalid key')
  const f = fixture(providerPackage(kind === 'mixed' ? [issue(), invalid] : [invalid]))
  const running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
  sessions.push({ ...f, ...running, kind })
}
console.log(JSON.stringify({ pid: process.pid, provenance: 'synthetic-provider-replay', sessions: sessions.map(
  ({ kind, root, url, rtt }) => ({ kind, root, url, packagePath: join(root, rtt.package.path) })) }))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
  for (const session of sessions) {
    await new Promise(resolve => session.server.close(resolve))
    rmSync(session.root, { recursive: true, force: true })
  }
  process.exit(0)
})
