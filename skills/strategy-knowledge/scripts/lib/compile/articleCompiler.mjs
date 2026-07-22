// I/O module: article compiler for strategy-knowledge ingest pipeline.
// Two entry points:
//   compile(source, runKey, rawDir, knowledgeDir, opts) — read raw, build prompt, optionally
//     call provided callBridge to obtain LLM output, then validate+write. The default
//     callBridge throws under SPAWN_BRIDGE=orchestrator; the orchestrator-aware path lives
//     in cmd-compile.mjs (which emits a spawn manifest instead of calling callBridge here).
//   compileFromLlmOutput({ source, runKey, llmOutput, knowledgeDir }) — pure wrt the LLM:
//     callers obtain the LLM output by any means (orchestrator subagent, CLI test, mock)
//     and pass it in for validation + writing.

import { mkdirSync, readFileSync, readdirSync, existsSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { callBridge as defaultCallBridge } from '../../../../../lib/spawn-bridge.mjs'
import { parse as parseFrontmatter, serialize } from '../article-schema/articleFrontmatter.mjs'
import { isValidTag } from '../article-schema/tagRegistry.mjs'
import {
  buildCompilePrompt,
  validateAndPrepareArticle,
  whitelistFrontmatter,
  buildSlug,
  stripCodeFences,
  truncateRawContent,
} from './compilePromptBuilder.mjs'
import { findMergeTarget } from './mergeDetector.mjs'
import { isCapabilityMatrixEntry } from '../capability-guard/capabilityMatrixGuard.mjs'

export { truncateRawContent }

export async function compile(source, runKey, rawDir, knowledgeDir, opts = {}) {
  const callBridgeFn = opts.callBridge ?? defaultCallBridge
  const rawRunDir = join(rawDir, source, runKey)
  if (!existsSync(rawRunDir)) {
    return {
      error: `Raw directory not found for ${source}/${runKey}. Run collect first.`,
      warnings: [],
      retryCommand: buildRetryCommand(source, runKey),
    }
  }
  const rawContent = readRawFiles(rawRunDir)
  const truncatedContent = truncateRawContent(rawContent)
  const catalogSlugs = loadCatalogSlugs(knowledgeDir)
  const nowIso = new Date().toISOString()
  const prompt = buildCompilePrompt(source, runKey, truncatedContent, catalogSlugs, nowIso)
  let llmOutput
  try {
    llmOutput = await callBridgeFn(prompt)
  } catch (err) {
    return {
      error: `LLM call failed: ${err.message}`,
      warnings: [],
      retryCommand: buildRetryCommand(source, runKey),
    }
  }
  return compileFromLlmOutput({ source, runKey, llmOutput, knowledgeDir })
}

export async function compileFromLlmOutput({ source, runKey, llmOutput, knowledgeDir }) {
  const cleaned = stripCodeFences(llmOutput)
  const validation = validateAndPrepareArticle(cleaned)
  if (!validation.ok) {
    return {
      error: `Invalid article from LLM: ${validation.reason}`,
      warnings: [],
      retryCommand: buildRetryCommand(source, runKey),
    }
  }
  const { frontmatter, body } = validation
  const cleanFm = whitelistFrontmatter(frontmatter)
  cleanFm.status = 'draft'

  const warnings = []
  const rawTags = Array.isArray(cleanFm.tags) ? cleanFm.tags : []
  for (const tag of rawTags) {
    if (!isValidTag(tag)) warnings.push(`Unknown tag '${tag}' — not in canonical tag registry`)
  }
  if (Array.isArray(cleanFm.source_files)) {
    cleanFm.source_files = cleanFm.source_files.filter(f =>
      typeof f === 'string' && !f.startsWith('/') && !f.includes('..'))
  }

  const catalogEntries = loadCatalogEntries(knowledgeDir)
  const merge = findMergeTarget({ catalogEntries, newFrontmatter: cleanFm })
  if (merge) {
    const targetPath = join(knowledgeDir, merge.target.type, `${merge.target.slug}.md`)
    let existingArticle = ''
    try { existingArticle = readFileSync(targetPath, 'utf-8') } catch { /* missing; treat as no fuse */ }
    if (existingArticle) {
      return {
        needsFuse: true,
        target: merge.target,
        targetPath,
        existingArticle,
        proposedFrontmatter: cleanFm,
        proposedBody: body,
        reason: merge.reason,
        warnings,
      }
    }
  }

  const articleType = cleanFm.type
  const articleDir = join(knowledgeDir, articleType)
  mkdirSync(articleDir, { recursive: true })
  const slug = buildSlug(cleanFm.title || 'article', runKey)
  const finalSlug = findAvailableSlug(articleDir, slug)
  const articlePath = join(articleDir, `${finalSlug}.md`)
  const finalContent = serialize(cleanFm, body)
  const tmpPath = `${articlePath}.tmp`
  writeFileSync(tmpPath, finalContent, 'utf-8')
  renameSync(tmpPath, articlePath)
  return { articlePath, warnings }
}

function readRawFiles(rawRunDir) {
  const parts = []
  try {
    const entries = readdirSync(rawRunDir)
    for (const entry of entries) {
      if (!entry.endsWith('.md')) continue
      try {
        const content = readFileSync(join(rawRunDir, entry), 'utf-8')
        parts.push(`### File: ${entry}\n\n${content}`)
      } catch { /* skip */ }
    }
  } catch { /* empty */ }
  const contextDir = join(rawRunDir, 'context')
  try {
    const entries = readdirSync(contextDir)
    for (const entry of entries) {
      if (!entry.endsWith('.md')) continue
      try {
        const content = readFileSync(join(contextDir, entry), 'utf-8')
        parts.push(`### File: context/${entry}\n\n${content}`)
      } catch { /* skip */ }
    }
  } catch { /* no context */ }
  return parts.join('\n\n---\n\n')
}

function loadCatalogSlugs(knowledgeDir) {
  const catalogPath = join(knowledgeDir, '_catalog.json')
  try {
    const catalog = JSON.parse(readFileSync(catalogPath, 'utf-8'))
    return (catalog.entries || []).map(e => e.slug).filter(Boolean)
  } catch { return [] }
}

function loadCatalogEntries(knowledgeDir) {
  const catalogPath = join(knowledgeDir, '_catalog.json')
  try {
    const catalog = JSON.parse(readFileSync(catalogPath, 'utf-8'))
    return (catalog.entries || []).filter(e => e && e.slug)
  } catch { return [] }
}

function findAvailableSlug(dir, baseSlug) {
  if (!existsSync(join(dir, `${baseSlug}.md`))) return baseSlug
  let counter = 2
  while (existsSync(join(dir, `${baseSlug}-${counter}.md`))) counter++
  return `${baseSlug}-${counter}`
}

function buildRetryCommand(source, runKey) {
  return `bash skills/strategy-knowledge/scripts/run.sh compile --source ${source} --run ${runKey}`
}

// Fused-write boundary (Item 3.6 / ADR 0025 incident note): the target and every
// sourcesToArchive entry may originate from a manifest file on disk (spawn_manifest_fuse.json,
// spawn_manifest_promote.json) that carries only {slug, type} — no tags. A forged or stale
// manifest could name the hand-curated capability-matrix article there without this function
// ever seeing its real frontmatter. So this rereads each candidate's actual file — never
// trusting caller-supplied tags — and is the last line of defense before any write happens.
function readEntryFrontmatter(knowledgeDir, entry) {
  const path = join(knowledgeDir, entry.type, `${entry.slug}.md`)
  try {
    const { frontmatter } = parseFrontmatter(readFileSync(path, 'utf-8'))
    return { path, frontmatter }
  } catch {
    return { path, frontmatter: null }
  }
}

function findCapabilityMatrixViolation(knowledgeDir, target, sourcesToArchive) {
  const targetRead = readEntryFrontmatter(knowledgeDir, target)
  if (isCapabilityMatrixEntry(targetRead.frontmatter)) {
    return `FUSE_CAPABILITY_MATRIX_FORBIDDEN: ${targetRead.path} is a hand-curated capability article and cannot be used as a fuse target.`
  }
  for (const source of sourcesToArchive) {
    const sourceRead = readEntryFrontmatter(knowledgeDir, source)
    if (isCapabilityMatrixEntry(sourceRead.frontmatter)) {
      return `FUSE_CAPABILITY_MATRIX_FORBIDDEN: ${sourceRead.path} is a hand-curated capability article and cannot be archived by fuse.`
    }
  }
  return null
}

export async function writeFusedArticle({ knowledgeDir, target, fusedLlmOutput, sourcesToArchive = [], status = 'draft' }) {
  const violation = findCapabilityMatrixViolation(knowledgeDir, target, sourcesToArchive)
  if (violation) return { error: violation }

  const cleaned = stripCodeFences(fusedLlmOutput)
  const validation = validateAndPrepareArticle(cleaned)
  if (!validation.ok) {
    return { error: `Invalid fused article: ${validation.reason}` }
  }
  const { frontmatter, body } = validation
  if (!frontmatter.created_at) {
    return { error: 'Fused article frontmatter is missing created_at — must be preserved from existing article.' }
  }
  const cleanFm = whitelistFrontmatter(frontmatter)
  // Default 'draft' preserves fuse back-compat; promote passes 'reviewed' to fold
  // the draft into the canonical (reviewed) knowledge base.
  cleanFm.status = status === 'reviewed' ? 'reviewed' : 'draft'
  const targetDir = join(knowledgeDir, target.type)
  mkdirSync(targetDir, { recursive: true })
  const articlePath = join(targetDir, `${target.slug}.md`)
  const finalContent = serialize(cleanFm, body)
  const tmpPath = `${articlePath}.tmp`
  writeFileSync(tmpPath, finalContent, 'utf-8')
  renameSync(tmpPath, articlePath)

  const archived = []
  for (const source of sourcesToArchive) {
    try {
      const src = join(knowledgeDir, source.type, `${source.slug}.md`)
      if (existsSync(src)) {
        const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
        const dest = `${src}.archived-${stamp}`
        renameSync(src, dest)
        archived.push(dest)
      }
    } catch { /* continue archiving other sources */ }
  }
  return { articlePath, archived }
}

// Internal exports for orchestrator-pattern callers (cmd-compile.mjs).
export { readRawFiles, loadCatalogSlugs, loadCatalogEntries, buildRetryCommand }
