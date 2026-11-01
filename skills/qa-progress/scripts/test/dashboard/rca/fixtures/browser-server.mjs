import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { startServer } from '../../../../lib/dashboard/server.mjs'
import { sourcePackage, scope } from './candidates.mjs'
import { retainSyntheticStages } from './stages.mjs'
import { sha256 } from '../../../../lib/dashboard/source.mjs'
const [root, port, mode] = process.argv.slice(2)
if (!root || !port) throw new Error('FIXTURE_ROOT_AND_PORT_REQUIRED')
mkdirSync(root, { recursive: true })
const complete = sourcePackage(scope), partial = sourcePackage({ ...scope, until: '2026-10-27' }, undefined, true)
const bytes = JSON.stringify({ ...complete, search: [...complete.search, ...partial.search] })
writeFileSync(join(root, 'package.json'), bytes)
const fixture = { root, appDbPath: join(root, 'metrics.sqlite'), dbPath: join(root, 'review.sqlite') }
const synthetic = mode?.startsWith('synthetic')
if (synthetic) retainSyntheticStages(fixture, mode.split('-')[1])
const running = await startServer({ ...fixture, port: Number(port), sync: { rtt: null, github: null,
  rca: synthetic ? null : { site: 'https://synthetic.atlassian.net', mode: 'replay',
    package: { path: 'package.json', sha256: sha256(bytes) }, observedAt: '2026-10-28T04:00:00Z' } } })
const info = { pid: process.pid, url: running.url, fixture, designation: 'Isolated synthetic package transport; actual installed application and Sync', mode: mode ?? 'candidate' }
writeFileSync(join(root, 'server-info.json'), JSON.stringify(info, null, 2) + '\n')
console.log(JSON.stringify(info))
process.on('SIGTERM', () => running.server.close(() => process.exit(0)))
