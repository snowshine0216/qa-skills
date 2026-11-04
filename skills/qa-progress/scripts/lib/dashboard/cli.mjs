import { assertManifest } from './source.mjs'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { appendIntake, rebuildDashboard, registerSources } from './registry.mjs'
import { startServer } from './server.mjs'
import { liveSyncCapabilities } from './sync/capabilities.mjs'
import { serveWarnings } from './serve-warnings.mjs'
import { applicationPaths } from './record-store.mjs'
import { assertSeparateDatabasePaths } from './database-paths.mjs'
export async function dashboardCli(argv) {
  const [operation, ...flags] = argv
  if (!['register', 'rebuild', 'intake', 'serve'].includes(operation) || flags.length % 2) throw new Error('Usage: dashboard register|intake --manifest FILE | rebuild [--manifest FILE] | serve [--port 8117] [--db FILE] [--app-db FILE] [--root PRIMARY]')
  const values = Object.fromEntries(Array.from({ length: flags.length / 2 }, (_, index) => [flags[index * 2], flags[index * 2 + 1]]))
  if (Object.keys(values).some(key => !['--root', '--db', '--app-db', '--port', '--manifest'].includes(key))) throw new Error('INVALID_OPTION')
  const root = resolve(values['--root'] ?? resolveMainRepoRoot())
  const dbPath = resolve(values['--db'] ?? resolveAuthoritativeOutputPath(root, 'qa-progress/dashboard/review.sqlite'))
  const appDbPath = resolve(values['--app-db'] ?? applicationPaths(root).dbPath)
  assertSeparateDatabasePaths(dbPath, appDbPath)
  if (operation !== 'serve') {
    if (['intake', 'register'].includes(operation) && !values['--manifest']) throw new Error('MANIFEST_REQUIRED')
    const result = operation === 'register' ?
      await registerSources({ root, sources: assertManifest(JSON.parse(readFileSync(values['--manifest'], 'utf8'))).sources }) : operation === 'intake' ?
      await appendIntake({ root, dbPath, appDbPath, sources: JSON.parse(readFileSync(values['--manifest'], 'utf8')).sources }) :
      await rebuildDashboard({ root, dbPath, manifestPath: values['--manifest'] })
    console.log(JSON.stringify(result))
    if (result.rejected.length) process.exitCode = 1
    return
  }
  const port = Number(values['--port'] ?? 8117)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('INVALID_PORT')
  const sync = liveSyncCapabilities(root)
  for (const warning of serveWarnings(sync)) console.error(`WARNING: ${warning}`)
  const { url } = await startServer({ root, dbPath, appDbPath, port, sync })
  console.log(JSON.stringify({ url, dbPath, appDbPath, mode: 'record-corrections' }))
}
