import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { startFixture } from './server.mjs'
import { fixtureBundle } from './bundle.mjs'

const root = process.argv[2]
mkdirSync(root, { recursive: true })
const fixtures = []
for (const mode of ['pass', 'fail-block', 'blocked', 'interrupted']) {
  const fixture = await startFixture({ mode: mode === 'interrupted' ? 'pass' : mode })
  fixtures.push({ mode, fixture })
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    writeFileSync(join(root, mode + '-' + viewport.width + '.json'), JSON.stringify(fixtureBundle(fixture,
      { sourceKey: 'controlled:retained-' + mode + '-' + viewport.width, viewport }), null, 2) + '\n')
  }
}
writeFileSync(join(root, 'manual-fixtures.json'), JSON.stringify(fixtures.map(({ mode, fixture }) =>
  ({ mode, url: fixture.url, target: fixture.target, binding: fixture.binding })), null, 2) + '\n')
process.stdout.write('Controlled Library fixture servers ready\n')
const shutdown = async () => { await Promise.all(fixtures.map(({ fixture }) => fixture.close())); process.exit(0) }
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
