import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse, serialize } from '../article-schema/articleFrontmatter.mjs'
import { buildCatalog } from '../catalog/catalogBuilder.mjs'
import { writeCatalogAndIndex } from '../catalog/catalogWriter.mjs'
import { assertPublishable } from './fusionPolicy.mjs'

const articleFrontmatter = proposal => ({
  title: proposal.article.title,
  type: proposal.article.type,
  tags: proposal.article.compatibility_tags,
  status: 'reviewed',
  available_at: proposal.article.available_at,
  semantic_digest: proposal.semantic_digest,
  source_snapshot: proposal.source_snapshot,
  source_artifacts: [proposal.source.artifact_id],
  ...proposal.article.facets,
})

const articleBody = async (knowledgeRoot, proposal) => {
  const sourcePath = proposal.article.body_path && join(knowledgeRoot, proposal.article.body_path)
  return sourcePath && existsSync(sourcePath)
    ? readFile(sourcePath, 'utf8')
    : proposal.article.body_preview
}

const existingPublication = async (targetPath, proposal) => {
  if (!existsSync(targetPath)) return null
  const { frontmatter } = parse(await readFile(targetPath, 'utf8'))
  if (frontmatter?.semantic_digest === proposal.semantic_digest) {
    return { status: 'already-published', article_path: targetPath }
  }
  throw new Error(`publication conflict at ${targetPath}`)
}

export async function publishProposal({ knowledgeRoot, proposal, event, runShadowCases = async () => ({ passed: true }) }) {
  assertPublishable(proposal, event)
  const targetDir = join(knowledgeRoot, proposal.article.type)
  const targetPath = join(targetDir, `${proposal.article.slug}.md`)
  const existing = await existingPublication(targetPath, proposal)
  if (existing) return existing
  await mkdir(targetDir, { recursive: true })
  const tempPath = `${targetPath}.${process.pid}.pending`
  const body = await articleBody(knowledgeRoot, proposal)
  await writeFile(tempPath, serialize(articleFrontmatter(proposal), body), 'utf8')
  try {
    const shadow = await runShadowCases({ proposal, draftPath: tempPath })
    if (shadow?.passed !== true) throw new Error('affected shadow retrieval cases failed')
    await rename(tempPath, targetPath)
    const { catalog } = await buildCatalog(knowledgeRoot)
    writeCatalogAndIndex(knowledgeRoot, catalog)
    return { status: 'published', article_path: targetPath, shadow }
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {})
    await rm(targetPath, { force: true }).catch(() => {})
    throw error
  }
}
