import { readFile as defaultReadFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { resolveConfinedPath as defaultResolveConfinedPath } from './pathPolicy.mjs'

const PARENT = '..'
const hasParentSegment = value => typeof value === 'string' && value.split(/[\\/]/).includes(PARENT)

const withArticle = (proposal, article) => ({ ...proposal, article: { ...proposal.article, ...article } })
const withoutBodyPath = proposal => withArticle(proposal, { body_path: null })

const relativeInside = (root, candidate) => {
  const offset = relative(root, candidate)
  if (!offset || offset === PARENT || offset.startsWith(`${PARENT}${sep}`) || isAbsolute(offset)) return null
  return offset
}

export async function rewriteProposalBodyPath({
  proposal,
  knowledgeRoot,
  syncRoot,
  readFile = defaultReadFile,
  resolveConfinedPath = defaultResolveConfinedPath,
} = {}) {
  const bodyPath = proposal?.article?.body_path
  if (!hasParentSegment(bodyPath) || !syncRoot) return proposal
  const relativePath = relativeInside(syncRoot, resolve(knowledgeRoot, bodyPath))
  if (!relativePath) return withoutBodyPath(proposal)
  try {
    const canonical = await resolveConfinedPath(syncRoot, relativePath)
    return withArticle(proposal, { body_path: null, body_preview: await readFile(canonical, 'utf8') })
  } catch {
    return withoutBodyPath(proposal)
  }
}
