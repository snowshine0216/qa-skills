import { readFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { parseJsonNamed } from '../../../../../lib/json-io.mjs'
import { digestOf } from '../delivery/digest.mjs'
import { isReleaseToken } from '../analytics/releaseJql.mjs'
import { issuePreviewPath, previewByKey, validateIssuePreview } from '../customer/preview.mjs'
import { validateIntroduction } from '../introduction/schema.mjs'
import { lineageHistoryPath, lineagePath } from '../introduction/lineage.mjs'
import { readOriginHistory } from '../introduction/originHistory.mjs'
import { migrateRecord } from '../record/schema.mjs'
import { recordPath } from '../record/persist.mjs'
import { readCurrent } from '../refresh/pointer.mjs'
import { snapshotDir } from '../refresh/store.mjs'
import {
  buildOriginContext, originInputDigest, sameContext, validateOriginScopeReceipt,
} from './originContext.mjs'

const unavailable = (reason) => ({ error: 'origin_source_unavailable', reason })
const enoent = (error) => error?.code === 'ENOENT'
async function listEntries(dir) {
  try {
    return await readdir(dir, { withFileTypes: true })
  } catch (error) {
    if (enoent(error)) return []
    throw error
  }
}
async function readNamed(path, reason) {
  try {
    const text = await readFile(path, 'utf8')
    return { value: parseJsonNamed(text, path), digest: digestOf(text) }
  } catch (error) {
    if (enoent(error)) return { missing: true, digest: null }
    return unavailable(reason)
  }
}

const fileRow = (outputRoot, path, digest, key = null) => (
  digest == null ? null : { key, path: relative(outputRoot, path), digest }
)

const requiredNamed = async (path, reason) => {
  const named = await readNamed(path, reason)
  return named.error || named.missing || named.value == null ? (named.error ?? unavailable(reason)) : named
}

async function readJsonFiles(outputRoot, dir, reason, validate) {
  const rows = []
  const files = []
  for (const file of (await listEntries(dir)).filter((entry) => entry.isFile() && entry.name.endsWith('.json'))) {
    const path = join(dir, file.name)
    const named = await readNamed(path, reason)
    if (named.error) return named
    if (named.missing) continue
    try {
      const value = validate(named.value, file.name.slice(0, -'.json'.length))
      rows.push(value)
      files.push(fileRow(outputRoot, path, named.digest, value.key))
    } catch {
      return unavailable(reason)
    }
  }
  return { rows, files }
}

const introOf = (value, key) => {
  const row = validateIntroduction(value)
  if (row.key !== key) throw new Error('introduction key mismatch')
  return row
}

async function readStamps(outputRoot, published) {
  const stamps = []
  const files = []
  for (const entry of (await listEntries(join(published, 'cohorts'))).filter((row) => row.isDirectory() && isReleaseToken(row.name))) {
    const loaded = await readJsonFiles(
      outputRoot, join(published, 'cohorts', entry.name, 'introductions'), 'stamp-unreadable', introOf,
    )
    if (loaded.error) return loaded
    stamps.push(...loaded.rows)
    files.push(...loaded.files)
  }
  return { stamps, files }
}

async function readRecords(outputRoot, published, activeKeys) {
  const records = []
  const files = []
  for (const key of activeKeys) {
    const path = recordPath(published, key)
    const named = await readNamed(path, 'record-unreadable')
    if (named.error) return named
    if (named.missing) continue
    try {
      records.push(migrateRecord(named.value))
      files.push(fileRow(outputRoot, path, named.digest, key))
    } catch {
      return unavailable('record-unreadable')
    }
  }
  return { records, files }
}

async function lineageFiles(outputRoot, lineage) {
  const files = []
  for (const entry of lineage) {
    const paths = [
      ...(entry.legacy ? [lineagePath(outputRoot, entry.key)] : []),
      ...(entry.pointer ? [join(lineageHistoryPath(outputRoot, entry.key), 'current.json')] : []),
      ...entry.edges.map((edge) => join(lineageHistoryPath(outputRoot, entry.key), 'revisions', `${edge.revision}.json`)),
    ]
    for (const path of paths) {
      const named = await readNamed(path, 'lineage-unreadable')
      if (named.error) return named
      if (!named.missing) files.push(fileRow(outputRoot, path, named.digest, entry.key))
    }
  }
  return { files }
}

async function readPreview(outputRoot, published) {
  const path = issuePreviewPath(published)
  const named = await readNamed(path, 'preview-unreadable')
  if (named.error || named.missing) return named.error ?? { preview: null, files: [] }
  try {
    return { preview: validateIssuePreview(named.value), files: [fileRow(outputRoot, path, named.digest)] }
  } catch { return unavailable('preview-unreadable') }
}

function reviewOf(current, snapshotId, manifest) {
  const value = snapshotId === current.snapshotId ? current.reviewRevision : manifest?.reviewRevision
  return Number.isInteger(value) ? value : null
}

async function loadSnapshot({ outputRoot, snapshotId, current }) {
  const published = snapshotDir(outputRoot, snapshotId)
  const populationFile = await requiredNamed(join(published, 'population.json'), 'population-unreadable')
  if (populationFile.error) return populationFile
  const manifestFile = await requiredNamed(join(published, 'refresh-manifest.json'), 'manifest-unreadable')
  if (manifestFile.error) return manifestFile
  const searchFile = await requiredNamed(join(published, 'receipts', 'search.json'), 'receipt-unreadable')
  if (searchFile.error) return searchFile
  const scopeFile = await readNamed(join(published, 'receipts', 'origin-scope.json'), 'receipt-unreadable')
  if (scopeFile.error) return scopeFile
  const activeKeys = Array.isArray(populationFile.value.activeKeys) ? populationFile.value.activeKeys : null
  if (activeKeys == null) return unavailable('population-unreadable')
  const scopeValidation = validateOriginScopeReceipt({
    receipt: scopeFile.missing ? null : scopeFile.value, snapshotId, activeKeys,
  })
  if (!scopeValidation.valid) return unavailable('origin-scope-invalid')
  const history = await readOriginHistory(outputRoot)
  if (history.error) return history
  const records = await readRecords(outputRoot, published, activeKeys)
  if (records.error) return records
  const stamps = await readStamps(outputRoot, published)
  if (stamps.error) return stamps
  const drafts = await readJsonFiles(outputRoot, join(outputRoot, 'drafts', 'introductions'), 'draft-unreadable', introOf)
  if (drafts.error) return drafts
  const preview = await readPreview(outputRoot, published)
  if (preview.error) return preview
  const lineageDigests = await lineageFiles(outputRoot, history.lineage)
  if (lineageDigests.error) return lineageDigests
  const files = [
    fileRow(outputRoot, join(published, 'population.json'), populationFile.digest),
    fileRow(outputRoot, join(published, 'refresh-manifest.json'), manifestFile.digest),
    fileRow(outputRoot, join(published, 'receipts', 'search.json'), searchFile.digest),
    ...(scopeFile.missing ? [] : [fileRow(outputRoot, join(published, 'receipts', 'origin-scope.json'), scopeFile.digest)]),
    ...records.files, ...stamps.files, ...drafts.files, ...preview.files, ...lineageDigests.files,
  ].filter(Boolean)
  return {
    outputRoot, snapshotId, current, published,
    context: buildOriginContext({
      snapshotId, reviewRevision: reviewOf(current, snapshotId, manifestFile.value),
      lineageRevision: originInputDigest(files),
    }),
    records: records.records, stamps: stamps.stamps, lineage: history.lineage, proposals: history.proposals,
    preview: preview.preview, previewByKey: previewByKey(preview.preview),
    population: { ...populationFile.value, digest: scopeValidation.populationDigest },
    refreshManifest: manifestFile.value,
    searchReceipt: searchFile.value, originScope: scopeFile.missing ? null : scopeFile.value,
  }
}

export async function readOriginSources({ outputRoot, requestedContext = null } = {}) {
  if (!outputRoot) return unavailable('publication-unavailable')
  const current = await readCurrent(outputRoot)
  if (!current?.snapshotId) return unavailable('publication-unavailable')
  const snapshotId = requestedContext?.snapshotId ?? current.snapshotId
  const loaded = await loadSnapshot({ outputRoot, snapshotId, current })
  if (loaded.error && requestedContext && snapshotId !== current.snapshotId) {
    const actual = await loadSnapshot({ outputRoot, snapshotId: current.snapshotId, current })
    return { error: 'stale_context', expected: requestedContext, actual: actual.context ?? null }
  }
  if (loaded.error) return loaded
  if (requestedContext && !sameContext(requestedContext, loaded.context)) {
    return { error: 'stale_context', expected: requestedContext, actual: loaded.context }
  }
  return loaded
}
