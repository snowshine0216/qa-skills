// `serve [--port N] [--root <qa-runs>]` — start the loopback scorecard server; Refresh runs collect.
// Prints one JSON line with the URL, then keeps running until the process is stopped.
import { parseArgs } from 'node:util'
import { startServer } from '../ui/server.mjs'
import { collectCommand } from '../collector/collect.mjs'

export const serveCommand = async (paths, args) => {
  const { values } = parseArgs({ args, options: { port: { type: 'string', default: '8126' }, root: { type: 'string' } } })
  const port = Number(values.port)
  if (!Number.isInteger(port) || port < 0 || port > 65535) return { exitCode: 1, error: 'USAGE', message: 'serve [--port 0-65535] [--root <qa-runs>]' }
  const collectArgs = values.root ? ['--root', values.root] : []
  const server = await startServer({ paths, port, collect: () => collectCommand(paths, collectArgs) })
  return { exitCode: 0, url: `http://127.0.0.1:${server.port}/`, store: paths.store }
}
