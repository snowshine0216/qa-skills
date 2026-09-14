import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTrendsHttpOptions } from '../../../lib/http/serve.mjs'
import { createTrendsServer } from '../../../lib/http/server.mjs'

export async function withMigrateReleaseHarness(run) {
  const roots = []
  const servers = []
  const tempRoot = () => {
    const root = mkdtempSync(join(tmpdir(), 'cdt-legacy-release-'))
    roots.push(root)
    return root
  }
  async function startServer(root) {
    const server = createTrendsServer(createTrendsHttpOptions({ outputRoot: root }))
    servers.push(server)
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    return `http://127.0.0.1:${server.address().port}`
  }
  try {
    return await run({ tempRoot, startServer })
  } finally {
    await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))))
    roots.forEach((root) => rmSync(root, { recursive: true, force: true }))
  }
}
