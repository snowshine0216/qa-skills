import { createHash, randomUUID } from 'node:crypto'
import { appendFile, lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { normalizeSourceRecordV2 } from './source-record.mjs'
import { sanitizeV2SourceRecord } from './source-store.mjs'
import { generationDigest, publishGeneration } from './source-publication.mjs'
import { requireExactSourceScope } from './source-scope.mjs'
import { withRebuildLock } from './sourceRebuild/rebuildLock.mjs'
import { isOperationalGenerationReadError } from './sourceRebuild/operationalReadError.mjs'

const json = (value) => `${JSON.stringify(value, null, 2)}\n`
const hash = (value) => createHash('sha256').update(value).digest('hex')
const historicalRecords = (fixture) => fixture?.historicalArtifacts?.sourceRecords ?? []
const projectOf = (item) => item?.issue?.fields?.project?.key ?? ''
const activeProjects = (fixture) => fixture?.policy?.projects ?? []
const recordPath = (record) => {
  if (!/^[A-Z][A-Z0-9]+-\d+$/.test(record?.issueKey ?? '')) throw new Error(`Unsafe Jira issue key: ${record?.issueKey}`)
  return `source-records/${record.issueKey}.json`
}
const maxRevision = (records) => records.map((record) => record.sourceRevision).filter(Boolean).sort().at(-1) ?? null

export const detectSupersededArtifacts = (fixture) => {
  const records = historicalRecords(fixture)
  const excludedProjects = new Set(['BCEN', 'BHDE'])
  return Object.freeze({
    historicalV1RecordCount: records.filter((record) => record?.schemaVersion === 1).length,
    supersededProjectArtifactCount: records.filter((record) => excludedProjects.has(String(record?.issueKey).split('-')[0])).length,
    supersededArtifactCount: Object.values(fixture?.historicalArtifacts ?? {}).reduce((count, value) =>
      count + (Array.isArray(value) ? value.length : 0), 0),
  })
}

const sourceRecords = (fixture) => {
  const active = new Set(activeProjects(fixture))
  return (fixture?.issues ?? []).filter((item) => active.has(projectOf(item))).map((item) => {
    const sanitized = sanitizeV2SourceRecord(normalizeSourceRecordV2({ ...item, catalog: fixture.catalog, policy: fixture.policy }))
    if (sanitized.quarantine.required) throw new Error(`Source record requires quarantine: ${item.issue?.key}`)
    return sanitized.record
  })
    .sort((left, right) => left.issueKey.localeCompare(right.issueKey))
}

export const buildSourceGeneration = (fixture, replayMismatchCount = 0) => {
  const records = sourceRecords(fixture)
  const active = new Set(activeProjects(fixture))
  const excludedProjectRecordCount = records.filter((record) => !active.has(record.fields.project?.key)).length
  const files = Object.fromEntries(records.map((record) => [recordPath(record), json(record)]))
  const lifecycleInputs = records.map((record) => ({ issueKey: record.issueKey, sourceRevision: record.sourceRevision,
    projectKey: record.fields.project?.key ?? null, statusId: record.fields.status?.id ?? null }))
  files['lifecycle-inputs.json'] = json(lifecycleInputs)
  files['projections.json'] = json(lifecycleInputs.map(({ issueKey, projectKey, statusId }) => ({ issueKey, projectKey, statusId })))
  files['cursor-baselines.json'] = json({ sourceRevision: maxRevision(records), issueCount: records.length })
  files['reconciliation-state.json'] = json({ sourceRevision: maxRevision(records), recordChecksums: records.map(({ issueKey, checksum }) => ({ issueKey, checksum })) })
  const historical = detectSupersededArtifacts(fixture)
  const journalLines = Object.values(fixture?.journals ?? {}).reduce((count, text) => count + String(text).split('\n').filter(Boolean).length, 0)
  const report = {
    schemaVersion: 'customer-defect-triage/source-rebuild-report/v1',
    policyVersions: { old: historical.historicalV1RecordCount ? 'customer-defect-source-v1' : null, new: fixture.policy?.sourcePolicyVersion ?? null },
    ...historical, sourceRecordCount: records.length, excludedProjectRecordCount,
    replayMismatchCount, highWaterMarks: { sourceRevision: maxRevision(records), journalLines },
    artifactHashes: Object.fromEntries(Object.entries(files).sort(([left], [right]) => left.localeCompare(right)).map(([path, content]) => [path, hash(content)])),
  }
  files['rebuild-report.json'] = json(report)
  return Object.freeze({ files: Object.freeze(files), report: Object.freeze(report) })
}

export const validateSourceGeneration = ({ files, report }) => {
  const required = ['lifecycle-inputs.json', 'projections.json', 'cursor-baselines.json',
    'reconciliation-state.json', 'rebuild-report.json']
  if (required.some((path) => typeof files?.[path] !== 'string') || report?.excludedProjectRecordCount !== 0) {
    throw new Error('Source generation is incomplete or contains excluded project records')
  }
  if (Object.keys(files).some((path) => path.startsWith('source-records/BCEN-') || path.startsWith('source-records/BHDE-'))) {
    throw new Error('Source generation contains superseded project records')
  }
  return true
}

const journalEvent = (value) => ['historic', 'ingested', 'rebuild'].includes(value)
const validIssueKey = (value) => value == null || /^[A-Z][A-Z0-9]+-\d+$/.test(value)
const validRevision = (value) => value == null || (typeof value === 'string' && Number.isFinite(Date.parse(value)))
const validChecksum = (value) => value == null || /^[a-f0-9]{64}$/.test(value)

const validateJournalJsonl = (content, name) => {
  if (typeof content !== 'string' || !content || !content.endsWith('\n')) throw new Error(`Journal ${name} must be non-empty JSONL`)
  for (const line of content.trimEnd().split('\n')) {
    let event
    try { event = JSON.parse(line) } catch { throw new Error(`Journal ${name} contains invalid JSONL`) }
    const keys = Object.keys(event ?? {}).sort()
    const allowed = ['checksum', 'event', 'issueKey', 'sourceRevision']
    if (!event || Array.isArray(event) || keys.some((key) => !allowed.includes(key)) || !journalEvent(event.event) ||
      !validIssueKey(event.issueKey) || !validRevision(event.sourceRevision) || !validChecksum(event.checksum)) {
      throw new Error(`Journal ${name} contains disallowed data`)
    }
  }
  return content
}

const preserveJournals = async ({ outputDir, journals, deps }) => {
  const preserved = {}
  for (const [name, content] of Object.entries(journals ?? {})) {
    if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`Unsafe journal name: ${name}`)
    const path = join(outputDir, 'journals', `${name}.jsonl`)
    const requested = validateJournalJsonl(String(content), name)
    try {
      const existing = await deps.readFile(path, 'utf8')
      validateJournalJsonl(existing, name)
      if (requested === existing) preserved[name] = existing
      else if (requested.startsWith(existing)) {
        const suffix = validateJournalJsonl(requested.slice(existing.length), name)
        await deps.appendFile(path, suffix, 'utf8')
        preserved[name] = requested
      } else throw new Error(`Journal history conflicts: ${name}`)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      preserved[name] = requested
      await deps.mkdir(join(outputDir, 'journals'), { recursive: true })
      await deps.writeFile(path, preserved[name], 'utf8')
    }
  }
  return preserved
}

const safeGenerationReference = (value) => typeof value === 'string' && /^generations\/[a-f0-9]{64}$/.test(value)

const comparableReport = (content) => {
  try {
    const report = JSON.parse(content)
    if (!report || Array.isArray(report) || typeof report !== 'object') return null
    const { replayMismatchCount, ...rest } = report
    return Number.isInteger(replayMismatchCount) && replayMismatchCount >= 0 ? rest : null
  } catch { return null }
}

const sameGenerationTree = async ({ root, files, deps }) => {
  const expectedPaths = Object.keys(files).sort()
  const actualPaths = (await Promise.all((await deps.readdir(root, { recursive: true })).map(async (path) =>
    (await deps.lstat(join(root, path))).isFile() ? path : null))).filter(Boolean).sort()
  if (expectedPaths.length !== actualPaths.length || expectedPaths.some((path, index) => path !== actualPaths[index])) return false
  return (await Promise.all(expectedPaths.map(async (path) => {
    const actual = await deps.readFile(join(root, path), 'utf8')
    return path === 'rebuild-report.json'
      ? JSON.stringify(comparableReport(actual)) === JSON.stringify(comparableReport(files[path]))
      : actual === files[path]
  }))).every(Boolean)
}

const publishedMismatchCount = async ({ outputDir, files, deps }) => {
  try {
    const manifest = JSON.parse(await deps.readFile(join(outputDir, 'manifest.json'), 'utf8'))
    if (!safeGenerationReference(manifest?.generation)) return { replayMismatchCount: 1, generation: null }
    const root = join(outputDir, manifest.generation)
    const matches = await sameGenerationTree({ root, files, deps }).catch((error) => {
      if (isOperationalGenerationReadError(error)) throw error
      return false
    })
    return { replayMismatchCount: matches ? 0 : 1, generation: matches ? manifest.generation : null }
  } catch (error) {
    if (error?.code === 'ENOENT') return { replayMismatchCount: 0, generation: null }
    throw error
  }
}

export async function rebuildSourceArtifacts({ fixture, outputDir, commit = null }, overrides = {}) {
  const deps = {
    appendFile, lstat, mkdir, readFile, readdir, rename, rm, writeFile,
    publish: publishGeneration, nonce: randomUUID, ...overrides,
  }
  return withRebuildLock({ outputDir, deps, run: async () => {
    requireExactSourceScope(fixture?.policy?.projects)
    const journals = await preserveJournals({ outputDir, journals: fixture?.journals, deps })
    const replayFixture = { ...fixture, journals }
    const initial = buildSourceGeneration(replayFixture)
    const replay = await publishedMismatchCount({ outputDir, files: initial.files, deps })
    const built = buildSourceGeneration(replayFixture, replay.replayMismatchCount)
    validateSourceGeneration(built)
    const generation = replay.generation ?? `generations/${generationDigest(built.files)}`
    if (!replay.generation) await deps.publish({ outputDir, generation, files: built.files })
    const result = Object.freeze({ ...built.report, generation, commit })
    const temporaryResult = join(outputDir, `.result.${deps.nonce()}.tmp`)
    await deps.writeFile(temporaryResult, json(result), 'utf8')
    await deps.rename(temporaryResult, join(outputDir, 'result.json'))
    return result
  } })
}
