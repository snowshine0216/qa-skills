import directory from '../../../config/operator-directory.json' with { type: 'json' }
import { optionValue } from '../cli-options.mjs'
import { DEFAULT_BIND } from './constants.mjs'
import { closeServer, formatListenAnnouncement, listenServer } from './listen.mjs'
import { createTriageServer } from './server.mjs'

const emptySnapshot = () => ({
  rows: [],
  movements: [],
  journal: [],
  operators: directory,
  health: { status: 'ok', freshness: null, revision: null, disk: null },
  revision: null,
})

export const runTriageServe = async ({ args = [], runtime = {} } = {}) => {
  const host = optionValue(args, '--host') ?? DEFAULT_BIND.host
  const port = Number(optionValue(args, '--port') ?? DEFAULT_BIND.port)
  const readProjection = runtime.readProjection ?? (async () => emptySnapshot())
  const server = createTriageServer({
    readProjection,
    assignmentAdapter: runtime.assignmentAdapter,
  })
  const address = await listenServer(server, { host, port })
  const stdout = `${formatListenAnnouncement({ host, port: address.port })}\n`
  runtime.announce?.(stdout.trim())
  if (runtime.serveOnce) await closeServer(server)
  return {
    exitCode: 0,
    stdout,
    stderr: '',
    bind: { host, port: address.port },
    server,
  }
}
