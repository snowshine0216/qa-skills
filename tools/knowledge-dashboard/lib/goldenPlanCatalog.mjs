import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readConfinedPreview } from './pathPolicy.mjs'

const COMPONENTS = Object.freeze([
  Object.freeze({ name: 'case.json', content_type: 'application/json' }),
  Object.freeze({ name: 'source-manifest.json', content_type: 'application/json' }),
  Object.freeze({ name: 'source-hierarchy.json', content_type: 'application/json' }),
  Object.freeze({ name: 'coverage-obligations.json', content_type: 'application/json' }),
  Object.freeze({ name: 'glossary-expansions.json', content_type: 'application/json' }),
  Object.freeze({ name: 'adjudication.json', content_type: 'application/json' }),
  Object.freeze({ name: 'reference-plan.md', content_type: 'text/markdown' }),
])
const PURPOSE = Object.freeze({
  used_for: 'Compare a QA plan generated during backtesting with the approved reference’s coverage, hierarchy, and traceability obligations.',
  not_used_for: 'Not a retrieval query, not part of Phase 0 or Phase 4.5, and not searchable live knowledge.',
})

const readManifest = async path => JSON.parse(await readFile(path, 'utf8'))
const copyRows = rows => Object.freeze((rows ?? []).map(row => Object.freeze({ ...row })))
const componentPath = (record, component) => join(record.path, component.name)
const isMissing = error => ['ENOENT', 'ENOTDIR'].includes(error?.code)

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
  try {
    const preview = await readConfinedPreview(repoRoot, componentPath(record, component), { maxBytes: previewLimit })
    return Object.freeze({
      ...component,
      state: preview.truncated ? 'truncated' : 'available',
      content: preview.bytes.toString('utf8'),
      bytes: preview.bytes.length,
      total_bytes: preview.totalBytes,
      truncated: preview.truncated,
      digest: preview.digest,
    })
  } catch (error) {
    if (isMissing(error)) return Object.freeze({ ...component, state: 'missing' })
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
  if (source?.state !== 'available') return null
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
