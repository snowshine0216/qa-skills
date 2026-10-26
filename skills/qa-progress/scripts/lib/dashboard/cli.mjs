import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { appendIntake, reviewPaths } from './registry.mjs'
import { rebuildIndex } from './index.mjs'
import { startServer } from './server.mjs'
export async function dashboardCli(argv) {
  const [operation, ...flags] = argv
  if (!['rebuild', 'intake', 'serve'].includes(operation) || flags.length % 2) throw new Error('Usage: dashboard intake --manifest FILE | rebuild [--manifest FILE] | serve [--port 8117] [--db FILE] [--root PRIMARY]')
  const values = Object.fromEntries(Array.from({ length: flags.length / 2 }, (_, index) => [flags[index * 2], flags[index * 2 + 1]]))
  if (Object.keys(values).some(key => !['--root', '--db', '--port', '--manifest'].includes(key))) throw new Error('INVALID_OPTION')
  const root = resolve(values['--root'] ?? resolveMainRepoRoot())
  const dbPath = resolve(values['--db'] ?? resolveAuthoritativeOutputPath(root, 'qa-progress/dashboard/review.sqlite'))
  if (operation !== 'serve') {
    if (operation === 'intake' && !values['--manifest']) throw new Error('MANIFEST_REQUIRED')
    const manifest = JSON.parse(readFileSync(values['--manifest'] ?? reviewPaths(root).registryPath, 'utf8'))
    const result = operation === 'intake' ? await appendIntake({ root, dbPath, sources: manifest.sources }) :
      await rebuildIndex({ root, dbPath, manifest })
    console.log(JSON.stringify(result))
    if (result.rejected.length) process.exitCode = 1
    return
  }
  const port = Number(values['--port'] ?? 8117)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('INVALID_PORT')
  const { url } = await startServer({ root, dbPath, port })
  console.log(JSON.stringify({ url, dbPath, mode: 'read-only' }))
}
