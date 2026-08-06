import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readConfinedPreview } from './pathPolicy.mjs'
import { referenceId } from './referenceReader.mjs'

const COMPONENTS = Object.freeze([
  Object.freeze({ name: 'case.json', media_type: 'application/json' }),
  Object.freeze({ name: 'source-manifest.json', media_type: 'application/json' }),
  Object.freeze({ name: 'source-hierarchy.json', media_type: 'application/json' }),
  Object.freeze({ name: 'coverage-obligations.json', media_type: 'application/json' }),
  Object.freeze({ name: 'glossary-expansions.json', media_type: 'application/json' }),
  Object.freeze({ name: 'adjudication.json', media_type: 'application/json' }),
  Object.freeze({ name: 'reference-plan.md', media_type: 'text/markdown' }),
])
const PURPOSE = Object.freeze({
  used_for: 'Compare a QA plan generated during backtesting with the approved reference’s coverage, hierarchy, and traceability obligations.',
  not_used_for: 'Not a retrieval query, not part of Phase 0 or Phase 4.5, and not searchable live knowledge.',
})

const assertManifest = manifest => {
  if (!Array.isArray(manifest?.cases) || !Array.isArray(manifest?.skips)) {
    throw new Error('Golden Plan manifest requires "cases" and "skips" arrays')
  }
  return manifest
}
const readManifest = async path => assertManifest(JSON.parse(await readFile(path, 'utf8')))
const copyRows = rows => Object.freeze(rows.map(row => Object.freeze({ ...row })))
const componentPath = (record, component) => join(record.path, component.name)
const isMissing = error => ['ENOENT', 'ENOTDIR'].includes(error?.code)
const unavailableParse = reason => Object.freeze({ status: 'unavailable', reason })
const parsePreview = (component, content, truncated) => {
  if (truncated) return unavailableParse('truncated')
  if (component.media_type !== 'application/json') return Object.freeze({ status: 'not-applicable' })
  try { JSON.parse(content); return Object.freeze({ status: 'valid' }) }
  catch (error) { return Object.freeze({ status: 'invalid', error: error.message }) }
}

const unavailableOrigin = record => Object.freeze({
  manifest_path: record.path ?? null,
  source_kind: record.source_kind ?? null,
  source_snapshot_id: null,
  page_id: null,
  jira_keys: record.case_id ? Object.freeze([record.case_id]) : Object.freeze([]),
  attachments: Object.freeze([]),
})

const attachment = root => Object.freeze({
  attachment_id: root?.attachment_id ?? null,
  attachment_version: root?.attachment_version ?? null,
  title: root?.title ?? null,
  path: root?.path ?? null,
})

const originFor = (record, source) => Object.freeze({
  ...unavailableOrigin(record),
  source_snapshot_id: source?.source_snapshot_id ?? null,
  page_id: source?.page_id ?? null,
  attachments: Object.freeze((source?.roots ?? []).map(attachment)),
})

const previewComponent = async (repoRoot, record, component, previewLimit) => {
  const path = componentPath(record, component)
  try {
    const preview = await readConfinedPreview(repoRoot, path, { maxBytes: previewLimit })
    const content = preview.bytes.toString('utf8')
    return Object.freeze({
      state: preview.truncated ? 'truncated' : 'available',
      ...component,
      digest: preview.digest,
      total_bytes: preview.totalBytes,
      content,
      truncated: preview.truncated,
      parse: parsePreview(component, content, preview.truncated),
      reference_id: referenceId('golden', path),
    })
  } catch (error) {
    if (isMissing(error)) return Object.freeze({
      state: 'missing', ...component, digest: null, total_bytes: null, content: null, truncated: false,
      parse: unavailableParse('missing'), reference_id: null,
      error: `Missing Golden Plan component "${component.name}"`,
    })
    throw error
  }
}

const validSourceManifest = source => source !== null
  && typeof source === 'object'
  && !Array.isArray(source)
  && Array.isArray(source.roots)
  && source.roots.every(root => root !== null && typeof root === 'object' && !Array.isArray(root))

const sourceManifest = components => {
  const source = components.find(component => component.name === 'source-manifest.json')
  if (source?.state !== 'available' || source.parse.status !== 'valid') return null
  try {
    const parsed = JSON.parse(source.content)
    return validSourceManifest(parsed) ? parsed : null
  } catch { return null }
}

export function createGoldenPlanCatalog({ manifestPath, repoRoot, previewLimit = 512 * 1024 }) {
  const list = async () => {
    const manifest = await readManifest(manifestPath)
    return Object.freeze({
      cases: copyRows(manifest.cases),
      skips: copyRows(manifest.skips),
      comparison: Object.freeze({ state: 'unavailable' }),
    })
  }
  const get = async caseId => {
    const manifest = await readManifest(manifestPath)
    const record = manifest.cases?.find(candidate => candidate.case_id === caseId)
    if (!record) throw new Error(`Unknown Golden Plan case "${caseId}"`)
    const components = Object.freeze(await Promise.all(COMPONENTS.map(component => previewComponent(repoRoot, record, component, previewLimit))))
    return Object.freeze({
      case: Object.freeze({ ...record }),
      origin: originFor(record, sourceManifest(components)),
      purpose: PURPOSE,
      components,
    })
  }
  return Object.freeze({ list, get })
}
