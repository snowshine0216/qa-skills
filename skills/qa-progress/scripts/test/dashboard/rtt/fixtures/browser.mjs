import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fixture, providerPackage, issue, comment, site, anyBoundReplay } from './provider.mjs'
import { replayVerificationRequest } from '../../../../lib/rtt/verification/transport.mjs'
import { startServer } from '../../../../lib/dashboard/server.mjs'
import { createSyncExecutor } from '../../../../lib/dashboard/sync/executor.mjs'
import { localSource, catalog, member } from '../../sync/fixtures/local.mjs'
const f = fixture()
const path = join(f.root, 'browser-provider.json')
const control = join(f.root, 'browser-control.json')
writeFileSync(path, JSON.stringify(providerPackage([issue([comment('e1', '26', 'failed', 'fix-not-working — synthetic earlier')], 'failed')])))
writeFileSync(control, JSON.stringify({ hold: false }))
const rtt = { mode: 'live', site, provenanceOrigin: 'synthetic-provider-fixture', request: async (...args) => {
  for (let n = 0; JSON.parse(readFileSync(control, 'utf8')).hold; n++) {
    if (n > 600) throw Error('SYNTHETIC_GATE_EXPIRED')
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return anyBoundReplay(replayVerificationRequest(JSON.parse(readFileSync(path, 'utf8'))))(...args)
} }
const legacy = localSource(f, 'Synthetic legacy identity gap', [member('legacy', { eventTime: null })])
catalog(f, [legacy])
const seed = createSyncExecutor({ ...f, sync: { rtt } })
seed.start({ mutationId: 'synthetic-e1-seed', syncStart: '2026-10-26', syncEnd: '2026-10-27', sourceIds: ['jira-rtt-verification'] })
for (let n = 0; seed.list().some(attempt => ['queued', 'running'].includes(attempt.state)); n++) {
  if (n > 200) throw Error('SEED_NOT_SETTLED')
  await new Promise(resolve => setTimeout(resolve, 10))
}
seed.close()
writeFileSync(path, JSON.stringify(providerPackage([issue([comment('e2', '27', 'pass', 'not-reproducible — synthetic current')]) ])))
const running = await startServer({ ...f, port: 0, sync: { rtt } })
console.log(JSON.stringify({ root: f.root, appDbPath: f.appDbPath, dbPath: f.dbPath, providerPath: path,
  controlPath: control, url: running.url, pid: process.pid, provenanceOrigin: rtt.provenanceOrigin }))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => running.server.close(() => {
  rmSync(f.root, { recursive: true, force: true }); process.exit(0)
}))
