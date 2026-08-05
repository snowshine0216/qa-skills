import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep, win32 } from 'node:path'
import { serialize } from '../article-schema/articleFrontmatter.mjs'

const FALLBACK_CODES = Object.freeze(['ENOENT', 'ENOTDIR'])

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

const digestContent = content => (
  `sha256:${createHash('sha256').update(content).digest('hex')}`
)

const isConfined = (root, candidate) => {
  const pathFromRoot = relative(root, candidate)
  return pathFromRoot === '' || (
    pathFromRoot !== '..' && !pathFromRoot.startsWith(`..${sep}`) && !isAbsolute(pathFromRoot)
  )
}

const assertConfined = (root, candidate, label) => {
  if (!isConfined(root, candidate)) throw new Error(`${label} must remain confined to the knowledge root`)
  return candidate
}

const assertSegment = (value, label) => {
  if (typeof value !== 'string' || !value || /[\\/]/.test(value) || value === '.' || value === '..') {
    throw new Error(`${label} must be one path segment`)
  }
  return value
}

const assertRelativeBodyPath = bodyPath => {
  if (bodyPath == null || bodyPath === '') return null
  if (typeof bodyPath !== 'string') throw new Error('candidate body path must be a string when provided')
  if (isAbsolute(bodyPath) || win32.isAbsolute(bodyPath)) {
    throw new Error('candidate body path must be relative to the knowledge root')
  }
  if (bodyPath.split(/[\\/]/).includes('..')) {
    throw new Error('candidate body path must remain confined to the knowledge root')
  }
  return bodyPath
}

const nearestExistingPath = async candidate => {
  try {
    await lstat(candidate)
    return candidate
  } catch (error) {
    if (error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR') throw error
    const parent = dirname(candidate)
    if (parent === candidate) throw error
    return nearestExistingPath(parent)
  }
}

const assertExistingPathConfined = async ({ rootPath, realRoot, candidate, label }) => {
  assertConfined(rootPath, candidate, label)
  const existingPath = await nearestExistingPath(candidate)
  const canonicalPath = await realpath(existingPath)
  assertConfined(realRoot, canonicalPath, label)
}

const targetPath = async ({ knowledgeRoot, proposal }) => {
  const rootPath = resolve(knowledgeRoot)
  const realRoot = await realpath(rootPath)
  const type = assertSegment(proposal.article.type, 'candidate article type')
  const slug = assertSegment(proposal.article.slug, 'candidate article slug')
  const candidate = resolve(rootPath, type, `${slug}.md`)
  await assertExistingPathConfined({ rootPath, realRoot, candidate, label: 'candidate target path' })
  return candidate
}

export async function assertCandidateTargetConfined({ knowledgeRoot, targetPath: candidate }) {
  const rootPath = resolve(knowledgeRoot)
  const realRoot = await realpath(rootPath)
  const absoluteCandidate = resolve(candidate)
  await assertExistingPathConfined({
    rootPath, realRoot, candidate: absoluteCandidate, label: 'candidate target path',
  })
  return absoluteCandidate
}

const previewBody = (proposal, bodySourcePath, fallbackReason) => Object.freeze({
  body: proposal.article.body_preview,
  body_source: 'body-preview',
  body_source_path: bodySourcePath,
  fallback_reason: fallbackReason,
})

const readBody = async ({ knowledgeRoot, proposal }) => {
  const bodyPath = assertRelativeBodyPath(proposal.article.body_path)
  if (!bodyPath) return previewBody(proposal, null, null)
  const rootPath = resolve(knowledgeRoot)
  const realRoot = await realpath(rootPath)
  const bodySourcePath = assertConfined(rootPath, resolve(rootPath, bodyPath), 'candidate body path')
  await assertExistingPathConfined({ rootPath, realRoot, candidate: bodySourcePath, label: 'candidate body path' })
  try {
    const canonicalPath = await realpath(bodySourcePath)
    assertConfined(realRoot, canonicalPath, 'candidate body path')
    const pathMetadata = await lstat(canonicalPath)
    if (!pathMetadata.isFile()) throw new Error('candidate body path must reference a regular file')
    const handle = await open(canonicalPath, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const metadata = await handle.stat()
      if (!metadata.isFile()) throw new Error('candidate body path must reference a regular file')
      return Object.freeze({
        body: await handle.readFile({ encoding: 'utf8' }),
        body_source: 'body-path', body_source_path: bodySourcePath, fallback_reason: null,
      })
    } finally {
      await handle.close()
    }
  } catch (error) {
    if (!FALLBACK_CODES.includes(error?.code)) throw error
    return previewBody(proposal, bodySourcePath, error.code)
  }
}

export async function resolveCandidatePublication({ knowledgeRoot, proposal }) {
  const [target_path, bodyResult] = await Promise.all([
    targetPath({ knowledgeRoot, proposal }),
    readBody({ knowledgeRoot, proposal }),
  ])
  const candidate_content = serialize(articleFrontmatter(proposal), bodyResult.body)
  return Object.freeze({
    target_path,
    candidate_content,
    candidate_digest: digestContent(candidate_content),
    body_source: bodyResult.body_source,
    body_source_path: bodyResult.body_source_path,
    fallback_reason: bodyResult.fallback_reason,
  })
}
