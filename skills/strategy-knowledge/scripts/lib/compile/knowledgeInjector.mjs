// Programmatic wrapper around collect + compile for in-process auto-injection.
// Mirrors the path resolution done by scripts/run.sh (cmd-collect.mjs, cmd-compile.mjs):
//   knowledgeDir = <repo>/knowledge, rawDir = <knowledgeDir>/raw, outputDir = <repo>/output
//
// Three terminal shapes:
//   - opts.llmOutputFile present → resume. Read the file, compile, stamp what
//       produced the article, return { compiled: true }.
//   - the existing article already covers this raw content → { skipped: true,
//       reason } and NO dispatch. See compileSkipContract.mjs for why.
//   - otherwise → emit a spawn manifest, return { pending: true, manifestPath,
//       llmOutputFile }. The caller signals SPAWN_MANIFEST so the orchestrating
//       agent dispatches qa-wiki-compiler and re-enters with the output file.
//
// A fourth mode used to compile in-process by piping the prompt to a local LLM
// CLI; it is gone (CLAUDE.md "Spawn Bridge").

import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { buildCompilePrompt } from './compilePromptBuilder.mjs'
import { buildCompileManifest } from './compileManifestBuilder.mjs'
import { decideCompile, digestRawContent } from './compileSkipContract.mjs'
import { loadCompileStamp, readRawRows, recordCompileStamp } from './compileStamp.mjs'

async function loadDefaultCollect() {
  const mod = await import('../ingest/rawCollector.mjs')
  return mod.collect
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
    loadCatalogEntries: mod.loadCatalogEntries,
    truncateRawContent: mod.truncateRawContent,
  }
}

const __dirname = dirname(fileURLToPath(import.meta.url))
// scripts/lib/compile → scripts/lib → scripts → skill → skills → this checkout
const CODE_ROOT = join(__dirname, '..', '..', '..', '..', '..')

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
    : join(CODE_ROOT, 'knowledge')
  return {
    outputDir: join(resolveMainRepoRoot({ env: process.env }), 'output'),
    knowledgeDir,
    rawDir: join(knowledgeDir, 'raw'),
  }
}

// T13-07 (R5): an RCA compiles one collected revision, raw/rca/<KEY>/<commentId>/, which this wrapper
// cannot name; compiling raw/rca/<KEY> would dispatch the compiler with no RCA text. Refused, not supported.
const RCA_SOURCE = 'rca'
const refuseRca = runKey => ({ compiled: false, reason: 'rca-needs-explicit-path',
  error: `injectKnowledge does not compile rca; run collect --source rca --run ${runKey}, ` +
    `then compile --source rca --run ${runKey}/<commentId>` })

/**
 * Collect raw outputs for a source/runKey and compile them into a wiki article.
 * opts.force compiles even when the existing article still covers this raw content.
 * The rca source is refused before anything is collected (see refuseRca).
 */
export async function injectKnowledge(source, runKey, runDir, opts = {}) {
  if (source === RCA_SOURCE) return refuseRca(runKey)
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
    const ctx = { source, runKey, runDir, knowledgeDir, rawDir, opts, collectResult }
    // Resume takes priority over emit when both signals are present — file existence is the stronger intent.
    if (opts.llmOutputFile) return resumeFromLlmOutput(ctx)
    return skipOrEmitCompile(ctx)
  } catch (err) {
    return { compiled: false, error: String(err?.message ?? err) }
  }
}

async function resumeFromLlmOutput({ source, runKey, knowledgeDir, rawDir, opts, collectResult }) {
  const warnings = collectResult.warnings ?? []
  const { compileFromLlmOutput, buildRetryCommand } = await loadCompileFromLlmOutput()
  if (!existsSync(opts.llmOutputFile)) {
    return {
      compiled: false,
      error: `LLM output file not found at ${opts.llmOutputFile}`,
      retryCommand: buildRetryCommand(source, runKey),
      warnings,
    }
  }
  const llmOutput = readFileSync(opts.llmOutputFile, 'utf8')
  const compileResult = await compileFromLlmOutput({ source, runKey, llmOutput, knowledgeDir })
  if (compileResult.error) {
    return {
      compiled: false,
      error: compileResult.error,
      retryCommand: compileResult.retryCommand,
      warnings: [...warnings, ...(compileResult.warnings ?? [])],
    }
  }
  // Digest this run's collected raw (staging); persist the stamp under
  // knowledgeDir/raw so the next run with a fresh staging tree can skip.
  recordCompileStamp({
    knowledgeDir, source, runKey,
    articlePath: compileResult.articlePath,
    rawRunDir: join(rawDir, source, runKey),
  })
  return {
    compiled: true,
    articlePath: compileResult.articlePath,
    warnings: [...warnings, ...(compileResult.warnings ?? [])],
  }
}

async function skipOrEmitCompile({ source, runKey, runDir, knowledgeDir, rawDir, opts, collectResult }) {
  const { readRawFiles, loadCatalogSlugs, loadCatalogEntries, truncateRawContent } = await loadRawHelpers()
  const rawRunDir = join(rawDir, source, runKey)
  // An article that already covers this exact raw content is the article a
  // recompile would produce, so dispatching one buys a churned diff.
  const decision = decideCompile({
    catalogEntries: loadCatalogEntries(knowledgeDir),
    source,
    runKey,
    rawDigest: digestRawContent(readRawRows(rawRunDir)),
    stamp: loadCompileStamp({ knowledgeDir, source, runKey }),
    force: Boolean(opts.force),
  })
  if (!decision.compile) {
    return {
      compiled: false,
      skipped: true,
      reason: decision.reason,
      articleSlug: decision.articleSlug,
      articlePath: decision.articlePath,
      warnings: collectResult.warnings ?? [],
    }
  }
  const rawContent = truncateRawContent(readRawFiles(rawRunDir))
  const prompt = buildCompilePrompt(
    source, runKey, rawContent, loadCatalogSlugs(knowledgeDir), new Date().toISOString(), _readGaps(runDir),
  )
  const llmOutputFile = join(rawRunDir, 'llm_compile_output.md')
  const manifestPath = join(rawRunDir, 'spawn_manifest_compile.json')
  mkdirSync(dirname(manifestPath), { recursive: true })
  writeFileSync(manifestPath, JSON.stringify(
    buildCompileManifest({ source, runKey, prompt, outputFile: llmOutputFile }), null, 2,
  ))
  return { compiled: false, pending: true, manifestPath, llmOutputFile, reason: decision.reason }
}
