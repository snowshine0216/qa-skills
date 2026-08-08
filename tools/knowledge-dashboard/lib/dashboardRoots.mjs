import { existsSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { buildAuthoritativeOutputRoot, resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'

const requireAbsolute = (label, path) => {
  if (!isAbsolute(path)) throw new Error(`${label} must be absolute`)
  return resolve(path)
}

const canonicalPath = path => {
  if (existsSync(path)) return realpathSync(path)
  const parent = dirname(path)
  return parent === path ? path : join(canonicalPath(parent), basename(path))
}

export const isConfinedPath = (root, candidate) => {
  const offset = relative(root, candidate)
  return offset !== '..' && !offset.startsWith(`..${sep}`) && !isAbsolute(offset)
}

export const knowledgeDisplayRoot = (mainRoot, knowledgeRoot) => {
  const normalizedMainRoot = requireAbsolute('Main worktree root', mainRoot)
  const normalizedKnowledgeRoot = requireAbsolute('Knowledge root', knowledgeRoot)
  if (!isConfinedPath(normalizedMainRoot, normalizedKnowledgeRoot)) throw new Error('ROOT_OUTSIDE_REPOSITORY')
  const canonicalMainRoot = canonicalPath(normalizedMainRoot)
  const canonicalKnowledgeRoot = canonicalPath(normalizedKnowledgeRoot)
  if (!isConfinedPath(canonicalMainRoot, canonicalKnowledgeRoot)) throw new Error('ROOT_OUTSIDE_REPOSITORY')
  const offset = relative(canonicalMainRoot, canonicalKnowledgeRoot).replaceAll('\\', '/')
  return offset ? `${offset}/` : './'
}

export const assertMainOwnedPath = (mainRoot, candidate) => {
  const outputRoot = buildAuthoritativeOutputRoot(requireAbsolute('Main worktree root', mainRoot))
  const normalized = requireAbsolute('Dashboard state path', candidate)
  const offset = relative(outputRoot, normalized)
  if (offset && !offset.startsWith('..') && !isAbsolute(offset)) {
    return resolveAuthoritativeOutputPath(mainRoot, offset)
  }
  throw new Error('Dashboard production state must remain inside the main worktree output directory')
}

export function createDashboardRoots({ codeRoot, mainRoot, knowledgeRoot } = {}) {
  const normalizedCodeRoot = requireAbsolute('Code root', codeRoot)
  const normalizedMainRoot = requireAbsolute(
    'Main worktree root',
    mainRoot ?? resolveMainWorktreeRoot({ allowFallback: false }),
  )
  const normalizedKnowledgeRoot = requireAbsolute('Knowledge root', knowledgeRoot ?? join(normalizedMainRoot, 'knowledge'))
  const outputRoot = buildAuthoritativeOutputRoot(normalizedMainRoot)
  return Object.freeze({
    codeRoot: normalizedCodeRoot,
    mainRoot: normalizedMainRoot,
    configRoot: join(normalizedMainRoot, 'skills', 'strategy-knowledge', 'config'),
    knowledgeRoot: normalizedKnowledgeRoot,
    displayKnowledgeRoot: knowledgeDisplayRoot(normalizedMainRoot, normalizedKnowledgeRoot),
    outputRoot,
    syncRoot: join(outputRoot, 'strategy-knowledge', 'confluence-sync'),
    evaluationRoot: join(outputRoot, 'knowledge-corpus'),
    stateRoot: join(outputRoot, 'knowledge-dashboard'),
    reviewStateRoot: join(outputRoot, 'knowledge-dashboard', 'review-state'),
    verificationRoot: join(outputRoot, 'verification', 'knowledge-dashboard-evaluation-workflow'),
  })
}
