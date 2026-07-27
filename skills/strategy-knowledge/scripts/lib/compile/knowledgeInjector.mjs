// Programmatic wrapper around collect + compile for in-process auto-injection.
// Mirrors the path resolution done by scripts/run.sh (cmd-collect.mjs, cmd-compile.mjs):
//   knowledgeDir = <repo>/knowledge, rawDir = <knowledgeDir>/raw, outputDir = <repo>/output
//
// Modes:
//   - opts.llmOutputFile present → resume mode. Read the file, call compileFromLlmOutput.
//   - SPAWN_BRIDGE=orchestrator (or opts.bridge='orchestrator') and no llmOutputFile →
//       emit a spawn manifest and return { pending: true, manifestPath, llmOutputFile }.
//       Caller (runStage.mjs::runKnowledgeInjection) writes its own state and signals
//       SPAWN_MANIFEST so the orchestrator can dispatch the qa-wiki-compiler subagent.
//   - Otherwise → legacy in-process compile via callBridge (CLI sessions with
//       SPAWN_BRIDGE=claude/codex/etc.).

import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { buildCompilePrompt } from './compilePromptBuilder.mjs'
import { buildCompileManifest } from './compileManifestBuilder.mjs'

async function loadDefaultCollect() {
  const mod = await import('../ingest/rawCollector.mjs')
  return mod.collect
}
async function loadDefaultCompile() {
  const mod = await import('./articleCompiler.mjs')
  return mod.compile
}
async function loadCompileFromLlmOutput() {
  const mod = await import('./articleCompiler.mjs')
  return { compileFromLlmOutput: mod.compileFromLlmOutput, buildRetryCommand: mod.buildRetryCommand }
}
async function loadRawHelpers() {
  const mod = await import('./articleCompiler.mjs')
  return {
    readRawFiles: mod.readRawFiles,
    loadCatalogSlugs: mod.loadCatalogSlugs,
    truncateRawContent: mod.truncateRawContent,
  }
}

const __dirname = dirname(fileURLToPath(import.meta.url))
// scripts/lib/compile → scripts/lib → scripts → skill → skills → repo root
const DEFAULT_REPO_ROOT = join(__dirname, '..', '..', '..', '..', '..')

function _readGaps(runDir) {
  if (!runDir) return undefined
  try {
    const p = join(runDir, 'context', 'knowledge_gaps.json')
    if (!existsSync(p)) return undefined
    return JSON.parse(readFileSync(p, 'utf8'))
  } catch { return undefined }
}

function defaultPaths() {
  // KNOWLEDGE_DIR is the documented knob for pointing the skill at a different
  // knowledge base, and lib/wiki-retrieval.mjs (the READ path) already honours
  // it. This path ignoring it meant a redirected operator retrieved from one
  // base and wrote compiled articles back into the repo's — two bases in one
  // run, silently. outputDir stays repo-rooted: it names where SOURCE SKILLS
  // wrote their run output, which is not what KNOWLEDGE_DIR is about.
  const knowledgeDir = process.env.KNOWLEDGE_DIR
    ? resolve(process.env.KNOWLEDGE_DIR)
    : join(DEFAULT_REPO_ROOT, 'knowledge')
  return {
    outputDir: join(DEFAULT_REPO_ROOT, 'output'),
    knowledgeDir,
    rawDir: join(knowledgeDir, 'raw'),
  }
}

/**
 * Collect raw outputs for a source/runKey and compile them into a wiki article.
 *
 * @param {string} source - Source skill name (e.g., 'qa-browser-test')
 * @param {string} runKey - Jira issue key (e.g., 'BCIN-2681')
 * @param {string} [runDir] - Run directory; used to read context/knowledge_gaps.json when present
 * @param {{
 *   outputDir?: string, knowledgeDir?: string, rawDir?: string,
 *   bridge?: string, llmOutputFile?: string,
 *   callBridge?: Function, collectFn?: Function, compileFn?: Function
 * }} [opts] - bridge: override SPAWN_BRIDGE for this call (e.g., 'orchestrator' forces manifest-emit mode without mutating the env var).
 * @returns {Promise<{
 *   compiled: boolean,
 *   pending?: boolean,
 *   manifestPath?: string,
 *   llmOutputFile?: string,
 *   articlePath?: string,
 *   reason?: string,
 *   error?: string,
 *   retryCommand?: string,
 *   warnings?: string[]
 * }>}
 */
export async function injectKnowledge(source, runKey, runDir, opts = {}) {
  const paths = defaultPaths()
  const outputDir = opts.outputDir ?? paths.outputDir
  const knowledgeDir = opts.knowledgeDir ?? paths.knowledgeDir
  const rawDir = opts.rawDir ?? paths.rawDir

  try {
    const collectFn = opts.collectFn ?? (await loadDefaultCollect())
    // opts.sourceRunDir lets a run-scoped caller name the directory its
    // artifacts actually live in. Since S0, qa-plan-orchestrator writes to
    // output/<source>/<key>/runs/<run-id>/, so the derived path collects
    // nothing. Omitted by flat-layout callers, whose behaviour is unchanged.
    const collectResult = await collectFn(outputDir, source, runKey, rawDir, { sourceRunDir: opts.sourceRunDir })
    if (collectResult.collected.length === 0) {
      return { compiled: false, reason: 'no-files-collected', warnings: collectResult.warnings ?? [] }
    }

    // Resume takes priority over orchestrator-emit when both signals are present — file existence is the stronger intent signal.
    // Resume path: orchestrator already produced an llm output file.
    if (opts.llmOutputFile) {
      const { compileFromLlmOutput, buildRetryCommand } = await loadCompileFromLlmOutput()
      if (!existsSync(opts.llmOutputFile)) {
        return {
          compiled: false,
          error: `LLM output file not found at ${opts.llmOutputFile}`,
          retryCommand: buildRetryCommand(source, runKey),
          warnings: collectResult.warnings ?? [],
        }
      }
      const llmOutput = readFileSync(opts.llmOutputFile, 'utf8')
      const compileResult = await compileFromLlmOutput({ source, runKey, llmOutput, knowledgeDir })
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
    }

    // Orchestrator emit path: produce a manifest and pause.
    if ((opts.bridge ?? process.env.SPAWN_BRIDGE) === 'orchestrator') {
      const { readRawFiles, loadCatalogSlugs, truncateRawContent } = await loadRawHelpers()
      const rawRunDir = join(rawDir, source, runKey)
      const rawContent = truncateRawContent(readRawFiles(rawRunDir))
      const catalogSlugs = loadCatalogSlugs(knowledgeDir)
      const nowIso = new Date().toISOString()
      const knowledgeGaps = _readGaps(runDir)
      const prompt = buildCompilePrompt(source, runKey, rawContent, catalogSlugs, nowIso, knowledgeGaps)
      const llmOutputFile = join(rawRunDir, 'llm_compile_output.md')
      const manifestPath = join(rawRunDir, 'spawn_manifest_compile.json')
      const manifest = buildCompileManifest({ source, runKey, prompt, outputFile: llmOutputFile })
      mkdirSync(dirname(manifestPath), { recursive: true })
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
      return { compiled: false, pending: true, manifestPath, llmOutputFile }
    }

    // Legacy in-process path (CLI sessions with SPAWN_BRIDGE=claude/codex/etc).
    const compileOpts = opts.callBridge ? { callBridge: opts.callBridge } : {}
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
