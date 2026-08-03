import { manifestDigest } from '../sibling/manifest.mjs'

const contextRelative = (path) => {
  const value = String(path || '').replaceAll('\\', '/')
  const marker = value.indexOf('context/')
  return marker >= 0 ? value.slice(marker) : value.replace(/^\.\//, '')
}

const isSiblingXmind = (path) => path.includes('/sibling_plans_')
  && (path.endsWith('.xmind') || path.endsWith('.xmind.md'))

function describeArtifact(artifact, manifest, digest) {
  const page = (manifest.selected || []).find((row) => String(row.page_id) === String(artifact.page_id))
  const siblings = (manifest.artifacts || []).filter((row) => String(row.page_id) === String(artifact.page_id)
    && String(row.attachment_id || '') === String(artifact.attachment_id || ''))
  const binary = siblings.find((row) => row.kind === 'xmind-binary')
  const markdown = siblings.find((row) => row.kind === 'xmind-md')
  const details = [
    `page=${artifact.page_id || '—'}`,
    `title=${page?.title || '—'}`,
    ...(artifact.attachment_id ? [`attachment=${artifact.attachment_id}@v${artifact.attachment_version ?? '—'}`] : []),
    ...(artifact.original_filename ? [`filename=${artifact.original_filename}`] : []),
    ...(binary?.sha256 ? [`binary_sha256=${binary.sha256}`] : []),
    ...(markdown?.sha256 ? [`markdown_sha256=${markdown.sha256}`] : []),
    ...(markdown?.source_token ? [`source_token=${markdown.source_token}`] : artifact.source_token ? [`source_token=${artifact.source_token}`] : []),
    `generation_digest=${digest}`,
  ]
  return details.join('; ')
}

export function projectSiblingLineage(manifest, materialPaths) {
  if (!manifest) return { byPath: new Map(), failures: [] }
  const digest = manifestDigest(manifest)
  const artifacts = new Map((manifest.artifacts || []).map((artifact) => [contextRelative(artifact.path), artifact]))
  const failures = materialPaths
    .filter(isSiblingXmind)
    .filter((path) => !artifacts.has(contextRelative(path)))
    .map((path) => `Unmanifested sibling XMind artifact: ${path}`)
  const byPath = new Map([...artifacts].map(([path, artifact]) => [path, describeArtifact(artifact, manifest, digest)]))
  const manifestPath = materialPaths.find((path) => /\/sibling_plans_[^/]+\/_fetch\.json$/.test(path))
  if (manifestPath) byPath.set(contextRelative(manifestPath), `sibling generation manifest; generation_digest=${digest}`)
  return { byPath, failures }
}
