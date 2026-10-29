import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import MarkdownIt from 'markdown-it'
import { snapshotGlossary } from '../../../../strategy-knowledge/scripts/lib/corpus/glossary.mjs'
import { classifyGoldenEligibility } from '../../../../strategy-knowledge/scripts/lib/corpus/goldenEligibility.mjs'
import { buildXmindForest, deriveLeafProjection } from '../../../../strategy-knowledge/scripts/lib/corpus/xmindHierarchy.mjs'
import { buildCoverageObligations } from './obligationBuilder.mjs'
import { stableStringify } from './suite.mjs'

const digest = content => `sha256:${createHash('sha256').update(content).digest('hex')}`
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const featureKey = title => String(title).match(/\bBC[A-Z]+-\d+\b/)?.[0] ?? null
const numberedId = (prefix, index) => `${prefix}-${String(index + 1).padStart(4, '0')}`
const markdown = new MarkdownIt({ html: true })

const attachmentTitle = href => {
  const target = String(href).split(/[?#]/, 1)[0]
  if (!target.startsWith('attachments/')) return null
  try { return decodeURIComponent(target.slice('attachments/'.length)) }
  catch { return target.slice('attachments/'.length) }
}

const visibleInlineSource = content => content
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/(`+)[\s\S]*?\1/g, '')

const confluenceAttachmentTitles = segments => segments
  .flatMap(segment => [...visibleInlineSource(segment)
    .matchAll(/(?<!!)(?<!\\)\[[^\]\n]*\]\(attachments\/([^\n)]+\.xmind)(?:[?#][^)]*)?\)/giu)])
  .map(match => attachmentTitle(`attachments/${match[1]}`))

export const linkedAttachmentTitles = body => {
  const tokens = markdown.parse(body, {})
  const children = tokens.flatMap(token => token.children ?? [])
  return new Set([
    ...children
    .filter(token => token.type === 'link_open')
    .map(token => attachmentTitle(token.attrGet('href')))
    .filter(Boolean),
    ...confluenceAttachmentTitles(tokens
      .filter(token => token.type === 'inline')
      .map(token => token.content)),
  ])
}

const ingestPath = (mirrorRoot, page, attachment) => join(
  mirrorRoot, 'pages', String(page.page_id), 'attachments', attachment.attachment_id,
  'versions', String(attachment.attachment_version), 'ingest.json',
)

export async function loadPageIngestRecords({ mirrorRoot, page, linkedTitles, readIngest = readJson }) {
  const xmind = (page.attachments ?? []).filter(attachment => attachment.media_type === 'application/x-xmind')
  const boundAttachments = xmind.filter(attachment => linkedTitles.has(attachment.title))
  return {
    bound: await Promise.all(boundAttachments.map(attachment => readIngest(ingestPath(mirrorRoot, page, attachment)))),
    excluded: xmind.filter(attachment => !linkedTitles.has(attachment.title)).map(attachment => ({
      attachment_id: attachment.attachment_id,
      attachment_version: attachment.attachment_version,
      title: attachment.title,
      status: 'not-loaded',
      reason: 'not-linked-by-page-body',
    })),
  }
}

const loadAttachments = async (mirrorRoot, page, records) => Promise.all(records
  .filter(record => ['converted', 'repaired'].includes(record.status))
  .map(async record => ({
    attachment_id: record.attachment_id, attachment_version: record.attachment_version,
    title: record.title, source_sha256: record.hashes.source_sha256,
    derived_sha256: record.hashes.derived_sha256,
    output_path: record.output_path,
    content: await readFile(join(mirrorRoot, record.output_path), 'utf8'),
  })))

const renderReferencePlan = (caseId, hierarchy) => {
  const scenarios = hierarchy.nodes.filter(node => node.depth === 1).map((node, index) => [
    `    * <P1> [${numberedId('S', index)}] ${node.expanded_text}`,
    `        - Exercise the behavior branch represented by "${node.expanded_path}"`,
    '            - The observable result preserves every reviewed terminal obligation mapped to this branch',
  ].join('\n'))
  return [`Feature QA Plan (${caseId})`, '', '## Pre-Requisites', '', '> Candidate generated from the pinned XMind forest; reviewer adjudication is required.', '', '- Functional', ...scenarios, ''].join('\n')
}

const sourceManifest = ({ repoRoot, mirrorRoot, manifest, page, caseId, attachments, excludedAttachments, hierarchy }) => ({
  schema_version: 2, artifact_id: `${caseId}-xmind-forest`, source_kind: 'xmindmark',
  digest: digest(attachments.map(item => item.derived_sha256).join('|')),
  path: relative(repoRoot, mirrorRoot), page_id: String(page.page_id), page_version: page.version,
  release: manifest.release, source_snapshot_id: manifest.snapshot_id, forest_digest: hierarchy.digest,
  roots: attachments.map(item => ({
    attachment_id: item.attachment_id, attachment_version: item.attachment_version, title: item.title,
    source_sha256: item.source_sha256, derived_sha256: item.derived_sha256,
    path: relative(repoRoot, join(mirrorRoot, item.output_path)),
  })),
  excluded_attachments: excludedAttachments,
})

const candidateFrom = ({ repoRoot, mirrorRoot, manifest, page, attachments, excludedAttachments, glossarySnapshot }) => {
  const caseId = featureKey(page.title)
  const hierarchy = buildXmindForest({ page: { page_id: page.page_id, feature_key: caseId }, attachments, glossarySnapshot })
  const leaves = deriveLeafProjection(hierarchy)
  const source = sourceManifest({ repoRoot, mirrorRoot, manifest, page, caseId, attachments, excludedAttachments, hierarchy })
  const coverage = {
    schema_version: 2, case_id: caseId, hierarchy_digest: hierarchy.digest,
    glossary_snapshot_digest: glossarySnapshot.digest, leaves,
    obligations: buildCoverageObligations(leaves, {}, (_leafId, index) => numberedId('O', index)),
    dispositions: [],
  }
  const caseRecord = {
    schema_version: 2, case_id: caseId, title: page.title, status: 'candidate',
    as_of: manifest.generated_at ?? '2026-08-03T00:00:00.000Z',
    approval: { basis: 'awaiting-human-hierarchy-and-leaf-adjudication' },
    source_snapshot_id: manifest.snapshot_id, glossary_snapshot_digest: glossarySnapshot.digest,
  }
  const glossaryExpansions = {
    schema_version: 1, glossary_snapshot_digest: glossarySnapshot.digest,
    matches: hierarchy.nodes.flatMap(node => node.glossary_matches.map(match => ({ node_id: node.node_id, ...match }))),
  }
  const referencePlan = renderReferencePlan(caseId, hierarchy)
  return { case: caseRecord, source, hierarchy, coverage, glossaryExpansions, referencePlan }
}

export async function buildPilotModel({ repoRoot, release }) {
  const mirrorRoot = join(repoRoot, 'knowledge', 'sources', 'cqt-feature-qa')
  const [manifest, glossary] = await Promise.all([
    readJson(join(mirrorRoot, 'manifest.json')),
    readJson(join(repoRoot, 'knowledge', 'glossary', 'company-abbreviations.json')),
  ])
  if (manifest.release !== release) throw new Error(`Release ${release} is not the mirrored release`)
  const glossarySnapshot = snapshotGlossary(glossary)
  const rows = await Promise.all(manifest.pages.map(async page => {
    const body = await readFile(join(mirrorRoot, page.body_path), 'utf8')
    const linkedTitles = linkedAttachmentTitles(body)
    const binding = await loadPageIngestRecords({ mirrorRoot, page, linkedTitles })
    const boundPage = {
      ...page,
      attachments: (page.attachments ?? []).filter(attachment => linkedTitles.has(attachment.title)),
    }
    const eligibility = classifyGoldenEligibility({ page: boundPage, ingestRecords: binding.bound })
    if (eligibility.status !== 'candidate') return { page, eligibility }
    const attachments = await loadAttachments(mirrorRoot, page, binding.bound)
    return {
      page,
      eligibility,
      candidate: candidateFrom({
        repoRoot, mirrorRoot, manifest, page, attachments,
        excludedAttachments: binding.excluded, glossarySnapshot,
      }),
    }
  }))
  const dispositions = rows.map(({ page, eligibility }) => ({
    page_id: String(page.page_id), case_id: featureKey(page.title), ...eligibility,
  }))
  return {
    release, source_snapshot_id: manifest.snapshot_id, glossarySnapshot, dispositions,
    candidates: rows.filter(row => row.candidate).map(row => row.candidate),
    skips: dispositions.filter(row => row.status === 'skipped'),
  }
}

export function candidateFiles(candidate) {
  const components = {
    'case.json': stableStringify(candidate.case),
    'source-manifest.json': stableStringify(candidate.source),
    'source-hierarchy.json': stableStringify(candidate.hierarchy),
    'coverage-obligations.json': stableStringify(candidate.coverage),
    'reference-plan.md': candidate.referencePlan,
    'glossary-expansions.json': stableStringify(candidate.glossaryExpansions),
  }
  const componentDigests = Object.fromEntries(Object.entries(components).map(([name, content]) => [name, digest(content)]))
  const bundleDigest = digest(stableStringify(componentDigests))
  return {
    ...components,
    'adjudication.json': stableStringify({
      schema_version: 1, status: 'pending', bundle_digest: bundleDigest,
      component_digests: componentDigests, reviewed_node_roles: [], leaf_dispositions: [],
    }),
  }
}
