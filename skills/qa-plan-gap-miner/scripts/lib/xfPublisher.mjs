import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from '../../../strategy-knowledge/scripts/lib/article-schema/articleFrontmatter.mjs'
import { buildCatalog } from '../../../strategy-knowledge/scripts/lib/catalog/catalogBuilder.mjs'
import { writeCatalogAndIndex } from '../../../strategy-knowledge/scripts/lib/catalog/catalogWriter.mjs'
import { projectXfReservoirArticle } from '../../../strategy-knowledge/scripts/lib/xf-reservoir/xfReservoirProjection.mjs'
import { approveXfProposal } from './xfApproval.mjs'

const existingPublication = async (targetPath, proposal) => {
  if (!existsSync(targetPath)) return null
  const { frontmatter } = parse(await readFile(targetPath, 'utf8'))
  if (frontmatter?.semantic_digest === proposal.semantic_digest) {
    return { status: 'already-published', article_path: targetPath }
  }
  throw new Error(`cross-functional publication conflict at ${targetPath}`)
}

export async function publishApprovedXfProposal({ knowledgeRoot, proposal, event }) {
  const article = approveXfProposal(proposal, event)
  const targetDir = join(knowledgeRoot, 'cross_functional')
  const targetPath = join(targetDir, `${article.pattern_id}.md`)
  const existing = await existingPublication(targetPath, proposal)
  if (existing) return existing
  const projected = projectXfReservoirArticle({
    slug: article.pattern_id,
    title: article.title,
    type: article.type,
    status: article.status,
    body: article.markdown,
  })
  if (projected.error) throw new Error(`cross-functional projection invalid: ${projected.error}`)
  await mkdir(targetDir, { recursive: true })
  const tempPath = `${targetPath}.${process.pid}.pending`
  await writeFile(tempPath, article.markdown, 'utf8')
  try {
    await rename(tempPath, targetPath)
    const { catalog } = await buildCatalog(knowledgeRoot)
    writeCatalogAndIndex(knowledgeRoot, catalog)
    return { status: 'published', article_path: targetPath, projected: projected.entry }
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {})
    await rm(targetPath, { force: true }).catch(() => {})
    throw error
  }
}
