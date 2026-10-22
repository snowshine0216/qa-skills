import { createSnapshotStore } from '../snapshot/store.mjs'
import { readdir, readFile } from 'node:fs/promises'
import directory from '../../../config/operator-directory.json' with { type: 'json' }
import { optionValue } from '../cli-options.mjs'
import { CUSTOMER_DEFECT_TRIAGE_OUTPUT_ROOT } from '../runtime/canonicalRoot.mjs'
import { DEFAULT_BIND } from './constants.mjs'
import { withAssignmentJournal } from './assignment-journal.mjs'
import { createDiskProjectionReader, resolveServeProjectionPath } from './diskProjection.mjs'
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

const defaultReadText = (path) => readFile(path, 'utf8')

const diskProjectionReader = ({ args, runtime }) => {
  const outputDir = optionValue(args, '--output-dir')
    ?? runtime.canonicalRoot
    ?? CUSTOMER_DEFECT_TRIAGE_OUTPUT_ROOT
  const projectionPath = optionValue(args, '--projection')
  const readText = runtime.readText ?? defaultReadText
  const loadFile = runtime.readFile ?? readFile
  const merge = async (base) => withAssignmentJournal(base, outputDir, runtime)
  const pinned = createDiskProjectionReader({ path: projectionPath, readFile: loadFile })
  if (pinned) return async () => merge(await pinned())
  return async () => {
    const path = await resolveServeProjectionPath({
      outputDir,
      readdir: runtime.readdir ?? readdir,
      readText,
    })
    const reader = createDiskProjectionReader({ path, readFile: loadFile })
    return merge(reader ? await reader() : emptySnapshot())
  }
}

export const runTriageServe = async ({ args = [], runtime = {} } = {}) => {
  const host = optionValue(args, '--host') ?? DEFAULT_BIND.host
  const port = Number(optionValue(args, '--port') ?? DEFAULT_BIND.port)
  const readProjection = typeof runtime.readProjection === 'function'
    ? runtime.readProjection
    : await diskProjectionReader({ args, runtime })
  const outputDir = optionValue(args, '--output-dir') ?? runtime.canonicalRoot ?? CUSTOMER_DEFECT_TRIAGE_OUTPUT_ROOT
  const server = createTriageServer({
    snapshotStore: runtime.snapshotStore ?? createSnapshotStore({ outputDir }),
    notificationSettingsStore: runtime.notificationSettingsStore,
    outputDir,
    now: runtime.now,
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
