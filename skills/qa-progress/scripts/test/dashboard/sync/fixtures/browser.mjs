import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { localFixture, localSource, member, catalog } from './local.mjs'
import { startServer } from '../../../../lib/dashboard/server.mjs'
import { readLocalSource } from '../../../../lib/dashboard/sync/local.mjs'
import { readSource, sourcePath, verifyInput, sha256 } from '../../../../lib/dashboard/source.mjs'

const [scenario = 'synthetic', existingRoot, portText = '0'] = process.argv.slice(2)
const fixture = existingRoot ? { root: existingRoot, appDbPath: join(existingRoot, 'metrics.sqlite'),
  dbPath: join(existingRoot, 'review.sqlite') } : localFixture()
const controlPath = join(fixture.root, 'browser-control.json')

function retainedFixture() {
  const primary = '/Users/xuyin/Documents/Repository/qa-skills'
  const path = 'output/qa-progress/reporting-corrections/runs/20261026/reports/dashboard/pilot-items.json'
  const descriptor = { id: 'audit-supplement-20261026', path, type: 'item-snapshot',
    sha256: '08757871a5b77f5a990f641f01628429ad19f487f57bc83c1b566912bfed4e00' }
  const data = readSource(primary, descriptor)
  for (const input of data.inputs ?? []) verifyInput(primary, input)
  for (const ref of [descriptor, ...(data.inputs ?? [])]) {
    const bytes = readFileSync(sourcePath(primary, ref.path))
    if (sha256(bytes) !== ref.sha256) throw new Error('FIXTURE_HASH_MISMATCH')
    const target = sourcePath(fixture.root, ref.path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, bytes)
  }
  return [descriptor]
}

if (!existingRoot) {
  const sources = scenario === 'retained' ? retainedFixture() : [
    localSource(fixture, 'A · valid', [member('1')]),
    localSource(fixture, 'B · retry', [member('2')]),
    localSource(fixture, 'C · mixed snapshot', [member('3'), member('4', { key: null }), member('5'), member('5')]),
  ]
  catalog(fixture, sources)
  writeFileSync(controlPath, JSON.stringify({ fail: ['B · retry'], hold: [] }))
}

async function fixtureRead(input) {
  const readControl = () => existsSync(controlPath) ? JSON.parse(readFileSync(controlPath, 'utf8')) : {}
  const id = input.captured.descriptor.id
  for (let count = 0; readControl().hold?.includes(id); count += 1) {
    if (count > 1200) throw new Error('FIXTURE_HOLD_EXPIRED')
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  if (readControl().fail?.includes(id)) throw new Error('INJECTED_BROWSER_READ_FAILURE')
  return readLocalSource(input)
}

const running = await startServer({ ...fixture, port: Number(portText),
  ...(scenario === 'retained' ? {} : { sync: { readSource: fixtureRead } }) })
console.log(JSON.stringify({ ...fixture, url: running.url, pid: process.pid, scenario,
  provenance: scenario === 'retained' ? 'Supplied retained-real capsule copied and hash verified; isolated consumer Sync.' :
    'Synthetic snapshots; file-gated fixture I/O and failures only. Production APIs unchanged.' }))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => running.server.close(() => process.exit(0)))
