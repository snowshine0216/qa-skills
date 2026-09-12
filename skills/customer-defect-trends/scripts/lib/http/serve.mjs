import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getJiraConfig } from '../../../../../lib/jira/client.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { loadAssessment } from '../classification/loadSidecars.mjs'
import { readCustomerIndex as readCustomerIndexFromDisk } from '../customer/index.mjs'
import { readIssuePreview as readIssuePreviewFromDisk } from '../customer/preview.mjs'
import { listDrafts as listDraftsFromDisk, readDraft as readDraftFromDisk } from '../overlay/draftSchema.mjs'
import { fetchIssueDraftInput } from '../overlay/spawn.mjs'
import { managerProjectionPath } from '../projection/write.mjs'
import { projectReleaseBundle } from '../projection/releaseBundle.mjs'
import { readReleaseBundle } from '../refresh/releaseBundle.mjs'
import { listRecords as listRecordsFromDisk, readRecord as readRecordFromDisk } from '../record/persist.mjs'
import { readCurrent as readCurrentFromDisk } from '../refresh/pointer.mjs'
import { resolvePublishedRoot } from '../refresh/resolve.mjs'
import { evidencePath, snapshotDir } from '../refresh/store.mjs'
import { resolveTrendsOutputRoot } from '../runtime/outputRoot.mjs'
import { createLiveAdapter } from '../source/search.mjs'
import { DEFAULT_BIND } from './constants.mjs'
import { closeServer, formatListenAnnouncement, listenServer } from './listen.mjs'
import { createPublishedInvestigationReaders } from './investigation.mjs'
import { createPublishedAnalyticsReaders } from './metrics.mjs'
import { createPublishedPreventionReaders } from './prevention.mjs'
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

const publishedRootOf = async (outputRoot) => {
  if (!outputRoot) return outputRoot
  const { publishedRoot } = await resolvePublishedRoot(outputRoot)
  return publishedRoot
}

const diskReaders = (outputRoot, skillDir, runtime) => ({
  ...createPublishedAnalyticsReaders({ outputRoot }),
  ...createPublishedInvestigationReaders({ outputRoot }),
  ...createPublishedPreventionReaders({ outputRoot }),
  readCurrent: async () => (outputRoot ? readCurrentFromDisk(outputRoot) : null),
  readProjection: async (release, current) => {
    const active = current ?? (outputRoot ? await readCurrentFromDisk(outputRoot) : null)
    const root = active?.snapshotId ? snapshotDir(outputRoot, active.snapshotId) : await publishedRootOf(outputRoot)
    const projection = await readJson(managerProjectionPath(root), null)
    if (!release || projection == null) return projection
    return projectReleaseBundle(projection, release, await readReleaseBundle(root, release))
  },
  listRecords: async () => listRecordsFromDisk(await publishedRootOf(outputRoot)),
  readRecord: async (key) => readRecordFromDisk(await publishedRootOf(outputRoot), key),
  readCustomerIndex: async () => readCustomerIndexFromDisk(await publishedRootOf(outputRoot)),
  readIssuePreview: async () => readIssuePreviewFromDisk(await publishedRootOf(outputRoot)),
  readDraft: async (key) => readDraftFromDisk(outputRoot, key),
  listDrafts: async () => (outputRoot ? listDraftsFromDisk(outputRoot) : []),
  readAssessment: async (key) => loadAssessment(await publishedRootOf(outputRoot), key),
  readEvidence: async (key) => {
    const current = outputRoot ? await readCurrentFromDisk(outputRoot) : null
    if (!outputRoot || !current?.snapshotId) return null
    return readJson(evidencePath(snapshotDir(outputRoot, current.snapshotId), key), null)
  },
  readOverlayFlags: async () => ({}),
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
    readCurrent: pickReader(runtime, 'readCurrent', disk.readCurrent),
    readProjection: pickReader(runtime, 'readProjection', disk.readProjection),
    listRecords: pickReader(runtime, 'listRecords', disk.listRecords),
    readRecord: pickReader(runtime, 'readRecord', disk.readRecord),
    readCustomerIndex: pickReader(runtime, 'readCustomerIndex', disk.readCustomerIndex),
    readIssuePreview: pickReader(runtime, 'readIssuePreview', disk.readIssuePreview),
    jiraBrowseBase: runtime.jiraBrowseBase ?? runtime.jiraConfig?.baseUrl ?? '',
    readDraft: pickReader(runtime, 'readDraft', disk.readDraft),
    listDrafts: pickReader(runtime, 'listDrafts', disk.listDrafts),
    readDraftInput: pickReader(runtime, 'readDraftInput', disk.readDraftInput),
    readAssessment: pickReader(runtime, 'readAssessment', disk.readAssessment),
    readEvidence: pickReader(runtime, 'readEvidence', disk.readEvidence),
    readOverlayFlags: pickReader(runtime, 'readOverlayFlags', disk.readOverlayFlags),
    readMetrics: pickReader(runtime, 'readMetrics', disk.readMetrics),
    readMetric: pickReader(runtime, 'readMetric', disk.readMetric),
    readMatrixCell: pickReader(runtime, 'readMatrixCell', disk.readMatrixCell),
    readInvestigation: pickReader(runtime, 'readInvestigation', disk.readInvestigation),
    readPrevention: pickReader(runtime, 'readPrevention', disk.readPrevention),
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
