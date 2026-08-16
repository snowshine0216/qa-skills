import { createHash } from 'node:crypto'
import { lstat, readFile, realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'

const SHA = /^[0-9a-f]{64}$/
const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: design storage ${message}`) }
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const contained = (root, path) => {
  const child = relative(resolve(root), resolve(path))
  return child !== '' && !child.startsWith('..') && !isAbsolute(child)
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const nonEmpty = (value, label) => {
  if (typeof value !== 'string' || !value.trim()) fail(`${label} is required`)
  return value
}

/**
 * Reads a capture artifact only after proving its whole ancestry is regular and
 * contained by the frozen output root.  The caller's claimed digest and size
 * are verified against the bytes read through that checked path.
 */
export const readBoundArtifact = async ({ outputRoot, artifact, label }) => {
  const path = nonEmpty(artifact?.path, `${label} path`)
  if (!isAbsolute(path) || !contained(outputRoot, path)) fail(`${label} path must be contained by outputRoot`)
  const rootEntry = await lstat(outputRoot).catch(() => null)
  if (!rootEntry?.isDirectory() || rootEntry.isSymbolicLink()) fail('outputRoot must be a regular non-symlink directory')
  const lexicalRoot = resolve(outputRoot)
  const root = await realpath(outputRoot)
  const requested = resolve(path)
  const parts = relative(lexicalRoot, requested).split('/').filter(Boolean)
  let current = lexicalRoot
  for (const part of parts) {
    current = resolve(current, part)
    const entry = await lstat(current).catch(() => null)
    if (!entry || entry.isSymbolicLink()) fail(`${label} ancestry must contain no symbolic links`)
    if (current !== requested && !entry.isDirectory()) fail(`${label} parent must be a regular directory`)
    if (current === requested && !entry.isFile()) fail(`${label} must be a regular file`)
  }
  const canonicalPath = await realpath(requested)
  if (!contained(root, canonicalPath)) fail(`${label} canonical path escapes outputRoot`)
  const bytes = await readFile(requested)
  if (!SHA.test(artifact?.sha256 ?? '') || hash(bytes) !== artifact.sha256) fail(`${label} digest does not match actual bytes`)
  if (!Number.isSafeInteger(artifact?.byte_size) || artifact.byte_size < 0 || bytes.length !== artifact.byte_size) fail(`${label} byte size does not match actual bytes`)
  return Object.freeze({ path: canonicalPath, sha256: artifact.sha256, byte_size: artifact.byte_size })
}

/** Validates an already-created output parent without following any link. */
export const validateStorageNoReplaceTarget = async ({ outputRoot, path, label = 'capture target' }) => {
  if (typeof path !== 'string' || !isAbsolute(path) || !contained(outputRoot, path)) fail(`${label} path must be contained by outputRoot`)
  const rootEntry = await lstat(outputRoot).catch(() => null)
  if (!rootEntry?.isDirectory() || rootEntry.isSymbolicLink()) fail('outputRoot must be a regular non-symlink directory')
  const lexicalRoot = resolve(outputRoot); const root = await realpath(outputRoot); const target = resolve(path)
  const parts = relative(lexicalRoot, target).split('/').filter(Boolean)
  let current = lexicalRoot
  for (const part of parts.slice(0, -1)) {
    current = resolve(current, part)
    const entry = await lstat(current).catch(() => null)
    if (!entry?.isDirectory() || entry.isSymbolicLink()) fail(`${label} parent must contain only regular directories`)
  }
  if (!contained(root, await realpath(dirnameOf(target)))) fail(`${label} parent escapes outputRoot`)
  if (await lstat(target).catch(() => null)) fail(`${label} already exists`)
  return Object.freeze({ path: target })
}

const dirnameOf = path => path.slice(0, path.lastIndexOf('/')) || '/'

const requireSource = ({ sourceUrl, expectedSourceUrl, kind }) => {
  if (nonEmpty(sourceUrl, `${kind} source URL`) !== nonEmpty(expectedSourceUrl, `authorized ${kind} source URL`)) fail(`${kind} source URL does not match the authoritative contract`)
  return sourceUrl
}

export const bindConfluenceExport = async ({ outputRoot, sourceUrl, expectedSourceUrl, exportedBody }) => {
  const boundSource = requireSource({ sourceUrl, expectedSourceUrl, kind: 'Confluence' })
  if (exportedBody?.complete !== true) fail('Confluence export must be complete')
  const body = await readBoundArtifact({ outputRoot, artifact: exportedBody, label: 'Confluence exported body' })
  return Object.freeze({ source_url: boundSource, exported_body: Object.freeze({ ...body, complete: true }) })
}

const requestedSet = requestedViewIds => {
  if (!Array.isArray(requestedViewIds) || requestedViewIds.length === 0 || requestedViewIds.some(id => typeof id !== 'string' || !id)) fail('authorized Figma requested view IDs are required')
  const sorted = [...requestedViewIds].sort()
  if (new Set(sorted).size !== sorted.length) fail('authorized Figma requested view IDs contain duplicates')
  return sorted
}

const manifestRow = ({ laneRoot, artifact, targetPath }) => Object.freeze({
  source_path: relative(laneRoot, artifact.path), target_path: targetPath, byte_size: artifact.byte_size, sha256: artifact.sha256,
})
const safeViewName = view => {
  try {
    const encoded = encodeURIComponent(view)
    if (!encoded || encoded.includes('/')) fail('Figma requested view cannot produce a safe target path')
    return encoded
  } catch (error) {
    if (String(error?.message ?? error).includes('CAMPAIGN_CAPTURE')) throw error
    fail('Figma requested view cannot produce a safe target path')
  }
}

const bindView = async ({ outputRoot, view }) => {
  if (typeof view?.requested_view !== 'string' || !view.requested_view || typeof view?.captured_view !== 'string' || !view.captured_view) fail('every requested Figma view needs a captured view')
  const artifact = await readBoundArtifact({ outputRoot, artifact: view, label: `Figma frame ${view.requested_view}` })
  return Object.freeze({ requested_view: view.requested_view, captured_view: view.captured_view, ...artifact, bytes_sha256: artifact.sha256 })
}

export const bindFigmaFrames = async ({ outputRoot, sourceUrl, expectedSourceUrl, requestedViewIds, views }) => {
  const boundSource = requireSource({ sourceUrl, expectedSourceUrl, kind: 'Figma' })
  const expected = requestedSet(requestedViewIds)
  if (!Array.isArray(views)) fail('Figma views are required')
  const boundViews = await Promise.all(views.map(view => bindView({ outputRoot, view })))
  const actual = boundViews.map(view => view.requested_view).sort()
  if (new Set(actual).size !== actual.length) fail('Figma views contain duplicates')
  if (!same(actual, expected)) fail('every authorized requested Figma view must be captured exactly once')
  if (boundViews.some(view => view.requested_view !== view.captured_view)) fail('Figma captured view does not match its requested view')
  return Object.freeze({ source_url: boundSource, requested_view_ids: expected, views: Object.freeze(boundViews.sort((left, right) => left.requested_view.localeCompare(right.requested_view))) })
}

/**
 * The trial materializer resolves manifest sources relative to its lane root.
 * Keep raw design assets under that root and project them to clean context
 * targets so the published JSON never depends on a host-specific absolute path.
 */
export const projectDesignManifestFiles = async ({ family, laneRoot, provider }) => {
  if (family === 'confluence_se') {
    if (provider?.exported_body?.complete !== true) fail('Confluence exported body must be complete before manifest projection')
    const artifact = await readBoundArtifact({ outputRoot: laneRoot, artifact: provider.exported_body, label: 'Confluence exported body' })
    return Object.freeze([manifestRow({ laneRoot: await realpath(laneRoot), artifact, targetPath: 'context/confluence_se/exported-body.md' })])
  }
  if (family !== 'figma' || !Array.isArray(provider?.views) || provider.views.length === 0) fail('Figma views are required before manifest projection')
  const lane = await realpath(laneRoot)
  const rows = await Promise.all(provider.views.map(async view => {
    if (typeof view?.requested_view !== 'string' || !view.requested_view) fail('Figma projected view is missing its requested view ID')
    const artifact = await readBoundArtifact({ outputRoot: laneRoot, artifact: view, label: `Figma frame ${view.requested_view}` })
    return manifestRow({ laneRoot: lane, artifact, targetPath: `context/figma/frames/${safeViewName(view.requested_view)}.png` })
  }))
  if (new Set(rows.map(row => row.target_path)).size !== rows.length) fail('Figma projected targets contain duplicates')
  return Object.freeze(rows.sort((left, right) => left.target_path.localeCompare(right.target_path)))
}
