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
import { mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { buildCompilePrompt } from './compilePromptBuilder.mjs'
import { buildCompileManifest } from './compileManifestBuilder.mjs'
import {
  COMPILE_STAMP_BASENAME,
  decideCompile,
  digestRawContent,
  isCollectedEvidence,
} from './compileSkipContract.mjs'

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

// I/O: the sidecar recording which raw content produced the current article.
// Unreadable or malformed reads as absent, which decideCompile turns into a
// compile — the safe direction.
function readCompileStamp(rawRunDir) {
  try {
    return JSON.parse(readFileSync(join(rawRunDir, COMPILE_STAMP_BASENAME), 'utf8'))
  } catch {
    return null
  }
}

// I/O: best-effort. A stamp that fails to write costs one redundant compile next
// run; a compile refused because the stamp write failed would cost the lessons.
function writeCompileStamp(rawRunDir, stamp) {
  try {
    mkdirSync(rawRunDir, { recursive: true })
    writeFileSync(join(rawRunDir, COMPILE_STAMP_BASENAME), `${JSON.stringify(stamp, null, 2)}\n`)
  } catch { /* non-fatal by design */ }
}

// Pure: `…/operational/my-article-BCIN-1.md` -> `my-article-BCIN-1`. The compile
// result reports a path; the catalog keys on the slug, and the stamp has to
// speak the catalog's language for decideCompile to compare them.
function slugOfArticlePath(articlePath) {
  const base = String(articlePath ?? '').split('/').pop() ?? ''
  return base.endsWith('.md') ? base.slice(0, -3) : base
}

// I/O: raw content as {name, content} rows, for the digest. `readRawFiles`
// returns one concatenated blob, which cannot distinguish a rename from an edit.
function readRawRows(rawRunDir) {
  try {
    return readdirSync(rawRunDir)
      .filter(isCollectedEvidence)
      .filter((name) => {
        try { return statSync(join(rawRunDir, name)).isFile() } catch { return false }
      })
      .map((name) => {
        try { return { name, content: readFileSync(join(rawRunDir, name), 'utf8') } }
        catch { return { name, content: '' } }
      })
  } catch {
    return []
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

/**
 * Collect raw outputs for a source/runKey and compile them into a wiki article.
 *
 * @param {string} source - Source skill name (e.g., 'qa-browser-test')
 * @param {string} runKey - Jira issue key (e.g., 'BCIN-2681')
 * @param {string} [runDir] - Run directory; used to read context/knowledge_gaps.json when present
 * @param {{
 *   outputDir?: string, knowledgeDir?: string, rawDir?: string,
 *   llmOutputFile?: string, force?: boolean,
 *   collectFn?: Function, sourceRunDir?: string
 * }} [opts] - force: compile even when the existing article still covers this raw content.
 * @returns {Promise<{
 *   compiled: boolean,
 *   pending?: boolean,
 *   skipped?: boolean,
 *   manifestPath?: string,
 *   llmOutputFile?: string,
 *   articlePath?: string,
 *   articleSlug?: string,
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
      // Stamp what produced this article, so the NEXT run can tell an unchanged
      // feature from one with new lessons instead of recompiling either way.
      const rawRunDir = join(rawDir, source, runKey)
      writeCompileStamp(rawRunDir, {
        source,
        run_key: runKey,
        article_slug: slugOfArticlePath(compileResult.articlePath),
        raw_digest: digestRawContent(readRawRows(rawRunDir)),
        compiled_at: new Date().toISOString(),
      })
      return {
        compiled: true,
        articlePath: compileResult.articlePath,
        warnings: [...(collectResult.warnings ?? []), ...(compileResult.warnings ?? [])],
      }
    }

    const { readRawFiles, loadCatalogSlugs, loadCatalogEntries, truncateRawContent } = await loadRawHelpers()
    const rawRunDir = join(rawDir, source, runKey)

    // The skip gate. An article that already covers this exact raw content is
    // the article a recompile would produce, so dispatching one buys a churned
    // diff and a self-citation on the next run's retrieval.
    const decision = decideCompile({
      catalogEntries: loadCatalogEntries(knowledgeDir),
      source,
      runKey,
      rawDigest: digestRawContent(readRawRows(rawRunDir)),
      stamp: readCompileStamp(rawRunDir),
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

    // Emit a manifest and pause. The orchestrating agent dispatches
    // qa-wiki-compiler and re-enters through the resume branch above.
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
    return { compiled: false, pending: true, manifestPath, llmOutputFile, reason: decision.reason }
  } catch (err) {
    return { compiled: false, error: String(err?.message ?? err) }
  }
}
