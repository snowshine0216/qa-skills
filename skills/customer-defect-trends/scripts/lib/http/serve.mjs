import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getJiraConfig } from '../../../../../lib/jira/client.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readCustomerIndex as readCustomerIndexFromDisk } from '../customer/index.mjs'
import { readIssuePreview as readIssuePreviewFromDisk } from '../customer/preview.mjs'
import { fetchIssueDraftInput } from '../overlay/spawn.mjs'
import { listDrafts as listDraftsFromDisk, readDraft as readDraftFromDisk } from '../overlay/draftSchema.mjs'
import { managerProjectionPath } from '../projection/write.mjs'
import { listRecords as listRecordsFromDisk, readRecord as readRecordFromDisk } from '../record/persist.mjs'
import { resolveTrendsOutputRoot } from '../runtime/outputRoot.mjs'
import { createLiveAdapter } from '../source/search.mjs'
import { DEFAULT_BIND } from './constants.mjs'
import { closeServer, formatListenAnnouncement, listenServer } from './listen.mjs'
import { createTrendsServer } from './server.mjs'

export const DEFAULT_SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')

const optionValue = (args, name) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : null
}

const emptyDraftInput = () => ({
  summary: '',
  description: '',
  comments: [],
  affectedCustomersPlaintext: '',
})

const diskReaders = (outputRoot, skillDir, runtime) => ({
  readProjection: async () => readJson(managerProjectionPath(outputRoot), null),
  listRecords: async () => listRecordsFromDisk(outputRoot),
  readRecord: async (key) => readRecordFromDisk(outputRoot, key),
  readCustomerIndex: async () => readCustomerIndexFromDisk(outputRoot),
  readIssuePreview: async () => readIssuePreviewFromDisk(outputRoot),
  readDraft: async (key) => readDraftFromDisk(outputRoot, key),
  listDrafts: async () => (outputRoot ? listDraftsFromDisk(outputRoot) : []),
  readDraftInput: async (key) => {
    if (!runtime.jiraAdapter) return emptyDraftInput()
    return fetchIssueDraftInput({
      adapter: runtime.jiraAdapter,
      key,
      skillDir,
      jiraConfig: runtime.jiraConfig ?? {},
    })
  },
})

function resolveServeJira(runtime) {
  const jiraAdapter = runtime.jiraAdapter ?? createLiveAdapter()
  if (runtime.jiraConfig) return { jiraAdapter, jiraConfig: runtime.jiraConfig }
  if (runtime.jiraAdapter) return { jiraAdapter, jiraConfig: {} }
  try {
    return { jiraAdapter, jiraConfig: getJiraConfig() }
  } catch {
    return { jiraAdapter, jiraConfig: {} }
  }
}

const pickReader = (runtime, name, fallback) =>
  (typeof runtime[name] === 'function' ? runtime[name] : fallback)

export function createTrendsHttpOptions({
  outputRoot,
  skillDir = DEFAULT_SKILL_DIR,
  runtime = {},
} = {}) {
  const disk = diskReaders(outputRoot, skillDir, runtime)
  return {
    outputRoot,
    skillDir,
    jiraAdapter: runtime.jiraAdapter,
    jiraConfig: runtime.jiraConfig,
    readAffectedCustomers: runtime.readAffectedCustomers,
    readProjection: pickReader(runtime, 'readProjection', disk.readProjection),
    listRecords: pickReader(runtime, 'listRecords', disk.listRecords),
    readRecord: pickReader(runtime, 'readRecord', disk.readRecord),
    readCustomerIndex: pickReader(runtime, 'readCustomerIndex', disk.readCustomerIndex),
    readIssuePreview: pickReader(runtime, 'readIssuePreview', disk.readIssuePreview),
    jiraBrowseBase: runtime.jiraBrowseBase ?? runtime.jiraConfig?.baseUrl ?? '',
    readDraft: pickReader(runtime, 'readDraft', disk.readDraft),
    listDrafts: pickReader(runtime, 'listDrafts', disk.listDrafts),
    readDraftInput: pickReader(runtime, 'readDraftInput', disk.readDraftInput),
  }
}

export async function runTrendsServe({ args = [], runtime = {} } = {}) {
  const host = optionValue(args, '--host') ?? DEFAULT_BIND.host
  const port = Number(optionValue(args, '--port') ?? DEFAULT_BIND.port)
  const outputDir = optionValue(args, '--output-dir')
  const outputRoot = resolveTrendsOutputRoot({ outputDir })
  const skillDir = runtime.skillDir ?? DEFAULT_SKILL_DIR
  const server = createTrendsServer(createTrendsHttpOptions({
    outputRoot,
    skillDir,
    runtime: { ...runtime, ...resolveServeJira(runtime) },
  }))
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
