import { createHash } from 'node:crypto'
import { stableJson } from './writeCoordinator.mjs'

const sha256 = value => createHash('sha256').update(value).digest('hex')
const sortedPages = pages => [...pages].sort((left, right) => String(left.page_id).localeCompare(String(right.page_id)))
const sortedTombstones = rows => [...rows].sort((left, right) => String(left.page_id).localeCompare(String(right.page_id)))

const manifestPayload = ({ sourceId, release, pages, tombstones }) => ({
  schema_version: 1,
  source_id: sourceId,
  release,
  pages: sortedPages(pages),
  tombstones: sortedTombstones(tombstones ?? []),
})

export function buildSourceManifest(input) {
  const payload = manifestPayload(input)
  const frozenDiscoveredCount = payload.pages.length
  const terminallyAccountedCount = payload.pages.filter(page => (
    ['mirrored', 'failed', 'restricted', 'excluded', 'non-feature'].includes(page.status)
  )).length
  return {
    ...payload,
    snapshot_id: `sha256:${sha256(stableJson(payload))}`,
    counts: {
      frozen_discovered: frozenDiscoveredCount,
      terminally_accounted: terminallyAccountedCount,
      mirrored: payload.pages.filter(page => page.status === 'mirrored').length,
      failed: payload.pages.filter(page => page.status === 'failed').length,
      tombstoned: payload.tombstones.length,
    },
  }
}

const pageSignature = page => stableJson({
  version: page.version,
  status: page.status,
  body_sha256: page.body_sha256 ?? null,
  attachments: page.attachments ?? [],
})

export function computeManifestDelta(previous, next) {
  const prior = new Map((previous?.pages ?? []).map(page => [String(page.page_id), page]))
  const rows = next.pages.map(page => {
    if (page.status === 'failed') return { page_id: page.page_id, title: page.title, disposition: 'failed' }
    const before = prior.get(String(page.page_id))
    if (!before) return { page_id: page.page_id, title: page.title, disposition: 'new' }
    const disposition = pageSignature(before) === pageSignature(page) ? 'unchanged' : 'changed'
    return { page_id: page.page_id, title: page.title, disposition }
  })
  const tombstoned = (next.tombstones ?? []).map(row => ({ ...row, disposition: 'tombstoned' }))
  const allRows = [...rows, ...tombstoned]
  const names = ['new', 'changed', 'unchanged', 'failed', 'tombstoned']
  return {
    counts: Object.fromEntries(names.map(name => [name, allRows.filter(row => row.disposition === name).length])),
    rows: allRows.sort((left, right) => String(left.page_id).localeCompare(String(right.page_id))),
  }
}

const heading = value => `${value[0].toUpperCase()}${value.slice(1)}`

export function renderDeltaMarkdown(delta) {
  const sections = ['new', 'changed', 'unchanged', 'failed', 'tombstoned'].map(disposition => {
    const rows = delta.rows.filter(row => row.disposition === disposition)
    const bullets = rows.length === 0
      ? '- none'
      : rows.map(row => `- ${row.page_id}: ${row.title}`).join('\n')
    return `## ${heading(disposition)} (${rows.length})\n\n${bullets}`
  })
  return `# Confluence sync delta\n\n${sections.join('\n\n')}\n`
}
