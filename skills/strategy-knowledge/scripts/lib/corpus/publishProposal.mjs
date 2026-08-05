import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { parse } from '../article-schema/articleFrontmatter.mjs'
import { buildCatalog } from '../catalog/catalogBuilder.mjs'
import { writeCatalogAndIndex } from '../catalog/catalogWriter.mjs'
import { assertPublishable } from './fusionPolicy.mjs'
import { assertCandidateTargetConfined, resolveCandidatePublication } from './proposalPublication.mjs'

const existingPublication = async (targetPath, proposal) => {
  if (!existsSync(targetPath)) return null
  const { frontmatter } = parse(await readFile(targetPath, 'utf8'))
  if (frontmatter?.semantic_digest === proposal.semantic_digest) {
    return { status: 'already-published', article_path: targetPath }
  }
  throw new Error(`publication conflict at ${targetPath}`)
}

const removeConfined = async (knowledgeRoot, targetPath) => {
  try {
    await assertCandidateTargetConfined({ knowledgeRoot, targetPath })
    await rm(targetPath, { force: true })
  } catch {}
}

const updateCatalog = async (knowledgeRoot, targetPath) => {
  try {
    const { catalog } = await buildCatalog(knowledgeRoot)
    writeCatalogAndIndex(knowledgeRoot, catalog)
  } catch (error) {
    await removeConfined(knowledgeRoot, targetPath)
    throw error
  }
}

export async function publishProposal({ knowledgeRoot, proposal, event, runShadowCases = async () => ({ passed: true }) }) {
  assertPublishable(proposal, event)
  const publication = await resolveCandidatePublication({ knowledgeRoot, proposal })
  const targetPath = publication.target_path
  const targetDir = dirname(targetPath)
  const existing = await existingPublication(targetPath, proposal)
  if (existing) return existing
  await mkdir(targetDir, { recursive: true })
  const tempPath = `${targetPath}.${process.pid}.pending`
  await assertCandidateTargetConfined({ knowledgeRoot, targetPath })
  await writeFile(tempPath, publication.candidate_content, { encoding: 'utf8', flag: 'wx' })
  try {
    const shadow = await runShadowCases({ proposal, draftPath: tempPath })
    if (shadow?.passed !== true) throw new Error('affected shadow retrieval cases failed')
    await assertCandidateTargetConfined({ knowledgeRoot, targetPath })
    await rename(tempPath, targetPath)
    await updateCatalog(knowledgeRoot, targetPath)
    return { status: 'published', article_path: targetPath, shadow }
  } catch (error) {
    await removeConfined(knowledgeRoot, tempPath)
    throw error
  }
}
