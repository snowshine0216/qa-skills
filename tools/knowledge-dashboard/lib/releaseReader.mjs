import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { loadPilotArtifacts } from './artifactReader.mjs'

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const exists = path => access(path).then(() => true, () => false)
const featureKey = title => title.match(/\b[A-Z][A-Z0-9]+-\d+\b/)?.[0] ?? null

const proposalFor = async (knowledgeRoot, proposalId) => {
  if (!proposalId) return null
  const path = join(knowledgeRoot, 'staging', `${proposalId.slice('proposal:'.length)}.json`)
  return exists(path) ? readJson(path) : null
}

const goldenStatuses = async repoRoot => {
  const base = join(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus')
  const manifest = await readJson(join(base, 'cases', 'golden-plans.json'))
  if (manifest.schema_version !== 2) return new Map()
  return new Map([
    ...manifest.cases.map(record => [record.case_id, record.status]),
    ...manifest.skips.map(record => [record.case_id, `skipped:${record.skip_reason}`]),
  ])
}

export async function readRelease({ repoRoot = join(process.cwd()), knowledgeRoot, sourceId, release, partitionRoot = null }) {
  const sourceRoot = partitionRoot ?? join(knowledgeRoot, 'sources', sourceId)
  const inventoryRoot = partitionRoot ? join(partitionRoot, 'inventory') : join(knowledgeRoot, 'inventory')
  const proposalRoot = partitionRoot ? join(partitionRoot, 'staging') : knowledgeRoot
  const required = partitionRoot
    ? [join(partitionRoot, 'manifest.json'), join(inventoryRoot, 'releases', `${release}.json`), join(inventoryRoot, 'artifacts.json'), join(inventoryRoot, 'lineage.json'), join(partitionRoot, 'staging'), join(partitionRoot, 'feedback', 'events.jsonl')]
    : []
  if (required.length && !(await Promise.all(required.map(exists))).every(Boolean)) {
    throw new Error(`Incomplete release partition for ${sourceId}/${release}`)
  }
  const [manifest, inventory, artifactIndex, pilotArtifacts, statuses] = await Promise.all([
    readJson(join(sourceRoot, 'manifest.json')),
    readJson(join(inventoryRoot, 'releases', `${release}.json`)),
    readJson(join(inventoryRoot, 'artifacts.json')),
    loadPilotArtifacts(repoRoot),
    goldenStatuses(repoRoot),
  ])
  if (manifest.release !== release) throw new Error(`Unknown release "${release}"`)
  const sourcePages = new Map(manifest.pages.map(page => [String(page.page_id), page]))
  const pages = await Promise.all(inventory.pages.map(async page => {
    const source = sourcePages.get(String(page.page_id))
    const proposal = await proposalFor(proposalRoot, page.proposal_id)
    const key = featureKey(page.title)
    return {
      ...page,
      feature_key: key,
      version: source?.version ?? null,
      attachments: source?.attachments ?? [],
      xmind_status: page.attachment_status.unresolved > 0 ? 'blocked'
        : page.attachment_status.xmind > 0 ? 'converted' : 'not-attached',
      facets: proposal?.article?.facets ?? {},
      compatibility_tags: proposal?.article?.compatibility_tags ?? [],
      generated_artifacts: [...artifactIndex.artifacts, ...pilotArtifacts].filter(item => String(item.page_id) === String(page.page_id)),
      golden_status: statuses.get(key) ?? 'not-admitted',
    }
  }))
  return {
    source_id: sourceId,
    release,
    snapshot_id: manifest.snapshot_id,
    counts: {
      discovered: manifest.counts.frozen_discovered,
      accounted: manifest.counts.terminally_accounted,
      mirrored: manifest.counts.mirrored,
      indexed: pages.length,
      classified: pages.filter(page => page.classification).length,
      dispositioned: pages.filter(page => page.knowledge_disposition).length,
      attachments: manifest.pages.reduce((sum, page) => sum + page.attachments.length, 0),
      xmind: manifest.pages.flatMap(page => page.attachments).filter(item => item.media_type === 'application/x-xmind').length,
      blockers: pages.filter(page => page.attachment_status.unresolved > 0).length,
    },
    pages,
  }
}
