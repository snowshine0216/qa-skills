import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'

const [operation, root, pausePath, manifestPath, dbPath] = process.argv.slice(2)
const originalRead = fs.readFileSync
fs.readFileSync = function (path, ...args) {
  const bytes = originalRead.call(this, path, ...args)
  if (String(path) === pausePath) {
    fs.writeSync(1, 'READ\n')
    fs.readSync(0, Buffer.alloc(1), 0, 1, null)
  }
  return bytes
}
syncBuiltinESMExports()
try {
  if (operation === 'intake') {
    const { appendIntake } = await import('../../../lib/dashboard/registry.mjs')
    const manifest = JSON.parse(originalRead(manifestPath, 'utf8'))
    console.log(JSON.stringify(await appendIntake({ root, sources: manifest.sources })))
  } else {
    const { dashboardCli } = await import('../../../lib/dashboard/cli.mjs')
    await dashboardCli(['rebuild', '--root', root, ...(manifestPath ? ['--manifest', manifestPath] : []),
      ...(dbPath ? ['--db', dbPath] : [])])
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
