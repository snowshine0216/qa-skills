import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const exists = path => access(path).then(() => true, () => false)
const featureKey = title => title.match(/\b[A-Z][A-Z0-9]+-\d+\b/)?.[0] ?? null

const proposalFor = async (knowledgeRoot, proposalId) => {
  if (!proposalId) return null
  const path = join(knowledgeRoot, 'staging', `${proposalId.slice('proposal:'.length)}.json`)
  return exists(path) ? readJson(path) : null
}

const goldenStatus = async (repoRoot, key) => {
  if (!key) return 'not-admitted'
  const base = join(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus')
  if (await exists(join(base, 'corpus', key, 'case.json'))) return 'approved'
  if (await exists(join(base, 'candidates', key, 'case.json'))) return 'candidate'
  return 'not-admitted'
}

export async function readRelease({ repoRoot = join(process.cwd()), knowledgeRoot, sourceId, release }) {
  const sourceRoot = join(knowledgeRoot, 'sources', sourceId)
  const [manifest, inventory, artifactIndex] = await Promise.all([
    readJson(join(sourceRoot, 'manifest.json')),
    readJson(join(knowledgeRoot, 'inventory', 'releases', `${release}.json`)),
    readJson(join(knowledgeRoot, 'inventory', 'artifacts.json')),
  ])
  if (manifest.release !== release) throw new Error(`Unknown release "${release}"`)
  const sourcePages = new Map(manifest.pages.map(page => [String(page.page_id), page]))
  const pages = await Promise.all(inventory.pages.map(async page => {
    const source = sourcePages.get(String(page.page_id))
    const proposal = await proposalFor(knowledgeRoot, page.proposal_id)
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
      generated_artifacts: artifactIndex.artifacts.filter(item => String(item.page_id) === String(page.page_id)),
      golden_status: await goldenStatus(repoRoot, key),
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
