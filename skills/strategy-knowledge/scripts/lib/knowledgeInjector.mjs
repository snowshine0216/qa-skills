// Programmatic wrapper around collect + compile for in-process auto-injection.
// Mirrors the path resolution done by scripts/run.sh (cmd-collect.mjs, cmd-compile.mjs):
//   knowledgeDir = <repo>/knowledge, rawDir = <knowledgeDir>/raw, outputDir = <repo>/output

import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

// Lazy-loaded so this module stays importable when callers (tests) supply
// collectFn/compileFn overrides. Production callers pay one dynamic import.
async function loadDefaultCollect() {
  const mod = await import('./rawCollector.mjs')
  return mod.collect
}
async function loadDefaultCompile() {
  const mod = await import('./articleCompiler.mjs')
  return mod.compile
}

const __dirname = dirname(fileURLToPath(import.meta.url))
// scripts/lib → scripts → skill → skills → repo root
const DEFAULT_REPO_ROOT = join(__dirname, '..', '..', '..', '..')

function defaultPaths() {
  const knowledgeDir = join(DEFAULT_REPO_ROOT, 'knowledge')
  return {
    outputDir: join(DEFAULT_REPO_ROOT, 'output'),
    knowledgeDir,
    rawDir: join(knowledgeDir, 'raw'),
  }
}

/**
 * Collect raw outputs for a source/runKey and compile them into a wiki article.
 *
 * Called by qa-plan-orchestrator Phase 7 and other auto-injection sites. Returns a
 * plain result object so the caller can log or fall back to the advisory message.
 *
 * @param {string} source - Source skill name (e.g., 'qa-plan-orchestrator')
 * @param {string} runKey - Jira issue key (e.g., 'BCED-4570')
 * @param {string} [_runDir] - Unused; accepted for signature compatibility with callers
 * @param {{ outputDir?: string, knowledgeDir?: string, rawDir?: string, callBridge?: Function, collectFn?: Function, compileFn?: Function }} [opts]
 *   Test-only overrides. Production callers should pass nothing.
 * @returns {Promise<{ compiled: boolean, articlePath?: string, reason?: string, error?: string, retryCommand?: string, warnings?: string[] }>}
 */
export async function injectKnowledge(source, runKey, _runDir, opts = {}) {
  const paths = defaultPaths()
  const outputDir = opts.outputDir ?? paths.outputDir
  const knowledgeDir = opts.knowledgeDir ?? paths.knowledgeDir
  const rawDir = opts.rawDir ?? paths.rawDir
  const compileOpts = opts.callBridge ? { callBridge: opts.callBridge } : {}

  try {
    const collectFn = opts.collectFn ?? (await loadDefaultCollect())
    const collectResult = await collectFn(outputDir, source, runKey, rawDir)
    if (collectResult.collected.length === 0) {
      return {
        compiled: false,
        reason: 'no-files-collected',
        warnings: collectResult.warnings ?? [],
      }
    }
    const compileFn = opts.compileFn ?? (await loadDefaultCompile())
    const compileResult = await compileFn(source, runKey, rawDir, knowledgeDir, compileOpts)
    if (compileResult.error) {
      return {
        compiled: false,
        error: compileResult.error,
        retryCommand: compileResult.retryCommand,
        warnings: [...(collectResult.warnings ?? []), ...(compileResult.warnings ?? [])],
      }
    }
    return {
      compiled: true,
      articlePath: compileResult.articlePath,
      warnings: [...(collectResult.warnings ?? []), ...(compileResult.warnings ?? [])],
    }
  } catch (err) {
    return { compiled: false, error: String(err?.message ?? err) }
  }
}
