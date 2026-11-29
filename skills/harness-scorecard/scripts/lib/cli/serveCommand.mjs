// `serve [--port N] [--root <qa-runs>] [--public] [--verbose]` — start the scorecard server; Refresh runs collect.
// --verbose: every collect it runs prints its progress lines to this terminal's stderr.
// Loopback-only by default. --public binds every interface so everyone on the network can read the
// site; Refresh and answers still work only from this machine at 127.0.0.1 (owner 2026-11-18).
// Prints one JSON line with the URL(s), then keeps running until the process is stopped.
import { networkInterfaces } from 'node:os'
import { parseArgs } from 'node:util'
import { startServer } from '../ui/server.mjs'
import { collectCommand } from '../collector/collect.mjs'
import { lanUrls } from '../ui/access.mjs'

const USAGE = 'serve [--port 0-65535] [--root <qa-runs>] [--public] [--verbose]'

// args → { ok: true, port, root, public, verbose } | { ok: false, message }. Pure.
export const serveOptions = (args) => {
  const { values } = parseArgs({ args, options: { port: { type: 'string', default: '8126' }, root: { type: 'string' }, public: { type: 'boolean', default: false }, verbose: { type: 'boolean', default: false } } })
  const port = Number(values.port)
  if (!Number.isInteger(port) || port < 0 || port > 65535) return { ok: false, message: USAGE }
  return { ok: true, port, root: values.root ?? null, public: values.public, verbose: values.verbose }
}

// The Releases panel's Sync now (SPEC-feature-delivery §3.1): the delivery source for one release, frozen or not.
export const deliverySyncArgs = (release) => ['--sources', 'delivery', '--release', release, '--refresh']

// The printed line. Pure: the interfaces are passed in.
export const serveOutput = ({ port, isPublic, interfaces, store }) => {
  const url = `http://127.0.0.1:${port}/`
  if (!isPublic) return { exitCode: 0, url, store }
  return {
    exitCode: 0, url, store, public: true, lanUrls: lanUrls(interfaces, port),
    note: `Everyone on the network can read these URLs. Refresh and answers work only at ${url} on this machine.`,
  }
}

export const serveCommand = async (paths, args) => {
  const options = serveOptions(args)
  if (!options.ok) return { exitCode: 1, error: 'USAGE', message: options.message }
  const verbose = options.verbose ? ['--verbose'] : []
  const collectArgs = [...(options.root ? ['--root', options.root] : []), ...verbose]
  const server = await startServer({
    paths, port: options.port, public: options.public,
    collect: () => collectCommand(paths, collectArgs), deliverySync: (release) => collectCommand(paths, [...deliverySyncArgs(release), ...verbose]),
  })
  return serveOutput({ port: server.port, isPublic: options.public, interfaces: networkInterfaces(), store: paths.store })
}
