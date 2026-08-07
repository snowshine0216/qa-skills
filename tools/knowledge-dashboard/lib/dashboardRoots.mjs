import { isAbsolute, join, relative, resolve } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { buildAuthoritativeOutputRoot, resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'

const requireAbsolute = (label, path) => {
  if (!isAbsolute(path)) throw new Error(`${label} must be absolute`)
  return resolve(path)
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

export function createDashboardRoots({ codeRoot, mainRoot } = {}) {
  const normalizedCodeRoot = requireAbsolute('Code root', codeRoot)
  const normalizedMainRoot = requireAbsolute(
    'Main worktree root',
    mainRoot ?? resolveMainWorktreeRoot({ allowFallback: false }),
  )
  const outputRoot = buildAuthoritativeOutputRoot(normalizedMainRoot)
  return Object.freeze({
    codeRoot: normalizedCodeRoot,
    mainRoot: normalizedMainRoot,
    configRoot: join(normalizedMainRoot, 'skills', 'strategy-knowledge', 'config'),
    knowledgeRoot: join(normalizedMainRoot, 'knowledge'),
    outputRoot,
    syncRoot: join(outputRoot, 'strategy-knowledge', 'confluence-sync'),
    evaluationRoot: join(outputRoot, 'knowledge-corpus'),
    stateRoot: join(outputRoot, 'knowledge-dashboard'),
    reviewStateRoot: join(outputRoot, 'knowledge-dashboard', 'review-state'),
    verificationRoot: join(outputRoot, 'verification', 'knowledge-dashboard-evaluation-workflow'),
  })
}
