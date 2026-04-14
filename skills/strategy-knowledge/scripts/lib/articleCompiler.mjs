// I/O module: article compiler for strategy-knowledge ingest pipeline.
// Reads raw output files, calls LLM via SPAWN_BRIDGE, validates and writes wiki article.
// All compiled articles default to status: draft (requires human review).

import { mkdirSync, readFileSync, readdirSync, existsSync, writeFileSync, renameSync } from 'node:fs'
import { join, basename } from 'node:path'
import { createHash } from 'node:crypto'
import { callBridge as defaultCallBridge } from '../../../../lib/spawn-bridge.mjs'
import { parse, serialize } from './articleFrontmatter.mjs'
import { isValidTag, normalizeTags } from './tagRegistry.mjs'

// Allowed frontmatter fields from LLM output (whitelist)
const ALLOWED_FM_FIELDS = new Set([
  'title', 'type', 'tags', 'source', 'source_files',
  'created_at', 'updated_at', 'status',
])

// Valid article types
const VALID_TYPES = new Set(['domain', 'operational'])

// Oversized input threshold in words
const WORD_LIMIT = 6000
const FIRST_WORDS = 500
const LAST_WORDS = 2000

/**
 * Compile raw output for a source/runKey into a wiki article.
 *
 * @param {string} source - Source skill name
 * @param {string} runKey - Jira issue key
 * @param {string} rawDir - Path to knowledge/raw/ staging directory
 * @param {string} knowledgeDir - Path to knowledge/ root
 * @param {{ callBridge?: Function }} opts
 * @returns {Promise<{ articlePath?: string, warnings: string[], error?: string, retryCommand?: string }>}
 */
export async function compile(source, runKey, rawDir, knowledgeDir, opts = {}) {
  const callBridgeFn = opts.callBridge ?? defaultCallBridge

  const rawRunDir = join(rawDir, source, runKey)

  if (!existsSync(rawRunDir)) {
    const retryCommand = buildRetryCommand(source, runKey)
    return {
      error: `Raw directory not found for ${source}/${runKey}. Run collect first.`,
      warnings: [],
      retryCommand,
    }
  }

  // Read raw files
  const rawContent = readRawFiles(rawRunDir)

  // Truncate if oversized
  const truncatedContent = truncateRawContent(rawContent)

  // Load catalog for wikilink context
  const catalogSlugs = loadCatalogSlugs(knowledgeDir)

  // Build prompt
  const nowIso = new Date().toISOString()
  const prompt = buildCompilePrompt(source, runKey, truncatedContent, catalogSlugs, nowIso)

  // Call LLM
  let llmOutput
  try {
    llmOutput = await callBridgeFn(prompt)
  } catch (err) {
    const retryCommand = buildRetryCommand(source, runKey)
    return {
      error: `LLM call failed: ${err.message}`,
      warnings: [],
      retryCommand,
    }
  }

  // Extract markdown from potential code fences
  const cleaned = stripCodeFences(llmOutput)

  // Validate LLM output
  const validation = validateArticle(cleaned)
  if (!validation.ok) {
    const retryCommand = buildRetryCommand(source, runKey)
    return {
      error: `Invalid article from LLM: ${validation.reason}`,
      warnings: [],
      retryCommand,
    }
  }

  const { frontmatter, body } = validation

  // Whitelist frontmatter fields
  const cleanFm = whitelistFrontmatter(frontmatter)

  // Force status to draft
  cleanFm.status = 'draft'

  // Collect warnings for unknown tags
  const warnings = []
  const rawTags = Array.isArray(cleanFm.tags) ? cleanFm.tags : []
  for (const tag of rawTags) {
    if (!isValidTag(tag)) {
      warnings.push(`Unknown tag '${tag}' — not in canonical tag registry`)
    }
  }

  // Sanitize source_files: reject path traversal and absolute paths
  if (Array.isArray(cleanFm.source_files)) {
    cleanFm.source_files = cleanFm.source_files.filter(f => {
      if (typeof f !== 'string') return false
      if (f.startsWith('/') || f.includes('..')) return false
      return true
    })
  }

  // Determine output directory
  const articleType = cleanFm.type
  const articleDir = join(knowledgeDir, articleType)
  mkdirSync(articleDir, { recursive: true })

  // Generate slug from title + source key
  const slug = buildSlug(cleanFm.title || 'article', runKey)

  // Deduplicate: if slug exists, add numeric suffix
  const finalSlug = findAvailableSlug(articleDir, slug)
  const articlePath = join(articleDir, `${finalSlug}.md`)

  // Build final article content
  const finalContent = serialize(cleanFm, body)

  // Atomic write: tmp + rename
  const tmpPath = `${articlePath}.tmp`
  writeFileSync(tmpPath, finalContent, 'utf-8')
  renameSync(tmpPath, articlePath)

  return { articlePath, warnings }
}

/**
 * Truncate raw content if it exceeds the word limit.
 * Preserves first FIRST_WORDS + last LAST_WORDS words.
 * @param {string} content
 * @returns {string}
 */
export function truncateRawContent(content) {
  const words = content.split(/\s+/)
  if (words.length <= WORD_LIMIT) return content

  const firstPart = words.slice(0, FIRST_WORDS).join(' ')
  const lastPart = words.slice(-LAST_WORDS).join(' ')
  return `${firstPart}\n\n[... truncated ...]\n\n${lastPart}`
}

// --- Internal helpers ---

/**
 * Read all .md files from a raw run directory and concatenate with filenames.
 * Reads top-level .md files and context/ subdirectory .md files (mirrors rawCollector).
 */
function readRawFiles(rawRunDir) {
  const parts = []

  // Top-level .md files
  try {
    const entries = readdirSync(rawRunDir)
    for (const entry of entries) {
      if (!entry.endsWith('.md')) continue
      const filePath = join(rawRunDir, entry)
      try {
        const content = readFileSync(filePath, 'utf-8')
        parts.push(`### File: ${entry}\n\n${content}`)
      } catch {
        // Skip unreadable files
      }
    }
  } catch {
    // Can't read run dir
  }

  // context/ subdirectory .md files
  const contextDir = join(rawRunDir, 'context')
  try {
    const entries = readdirSync(contextDir)
    for (const entry of entries) {
      if (!entry.endsWith('.md')) continue
      const filePath = join(contextDir, entry)
      try {
        const content = readFileSync(filePath, 'utf-8')
        parts.push(`### File: context/${entry}\n\n${content}`)
      } catch {
        // Skip unreadable files
      }
    }
  } catch {
    // context/ dir doesn't exist — that's fine
  }

  return parts.join('\n\n---\n\n')
}

/**
 * Load existing article slugs from _catalog.json for wikilink context.
 */
function loadCatalogSlugs(knowledgeDir) {
  const catalogPath = join(knowledgeDir, '_catalog.json')
  try {
    const catalog = JSON.parse(readFileSync(catalogPath, 'utf-8'))
    const entries = catalog.entries || []
    return entries.map(e => e.slug).filter(Boolean)
  } catch {
    return []
  }
}

/**
 * Build the compile prompt for the LLM.
 */
function buildCompilePrompt(source, runKey, rawContent, catalogSlugs, nowIso) {
  const wikilinkContext = catalogSlugs.length > 0
    ? `\nExisting wiki articles (use these slugs in [[wikilinks]]):\n${catalogSlugs.map(s => `- ${s}`).join('\n')}\n`
    : ''

  return `You are a technical wiki editor. Synthesize the raw QA output below into a wiki article.

${wikilinkContext}
Output a complete markdown file with:
1. Valid YAML frontmatter between --- delimiters with these fields:
   - title: (concise article title)
   - type: domain OR operational
   - tags: [comma-separated tags from: report, workstation, webstation, bi-web, library, prompt, attribute-editor, metric-editor, dashboard, template, import, export, consumption, contextual-link, view-filter, report-filter, authoring, save, i18n, sdk, login, navigation, session, selector, environment, api, regression, performance, security, accessibility]
   - source: ${source}/${runKey}
   - source_files: []
   - created_at: ${nowIso}
   - updated_at: ${nowIso}
   - status: draft
2. Body with sections: summary paragraph, ## Key Facts (bullet list), ## Related ([[wikilinks]] to existing articles), ## Evidence (source refs)

IMPORTANT: Output ONLY the markdown file. No explanation or commentary.

---
RAW INPUT:

${rawContent}
`
}

/**
 * Strip code fences from LLM output.
 */
function stripCodeFences(text) {
  return text.trim()
    .replace(/^```(?:markdown|md)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim()
}

/**
 * Validate article has required frontmatter fields.
 * @returns {{ ok: boolean, reason?: string, frontmatter?: object, body?: string }}
 */
function validateArticle(md) {
  const { frontmatter, body } = parse(md)

  if (!frontmatter) {
    return { ok: false, reason: 'No valid YAML frontmatter found' }
  }

  if (!frontmatter.title || String(frontmatter.title).trim() === '') {
    return { ok: false, reason: 'Missing required frontmatter field: title' }
  }

  if (!frontmatter.type) {
    return { ok: false, reason: 'Missing required frontmatter field: type' }
  }

  if (!VALID_TYPES.has(String(frontmatter.type).trim())) {
    return { ok: false, reason: `Invalid type '${frontmatter.type}'. Must be 'domain' or 'operational'` }
  }

  return { ok: true, frontmatter, body }
}

/**
 * Filter frontmatter to only allowed fields (security whitelist).
 */
function whitelistFrontmatter(frontmatter) {
  const clean = {}
  for (const key of ALLOWED_FM_FIELDS) {
    if (key in frontmatter) {
      clean[key] = frontmatter[key]
    }
  }
  return clean
}

/**
 * Build a URL-safe slug from title + runKey.
 * e.g., "Login Flow Patterns" + "BCIN-2681" → "login-flow-patterns-BCIN-2681"
 */
function buildSlug(title, runKey) {
  const titlePart = String(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `${titlePart}-${runKey}`
}

/**
 * Find an available slug, adding numeric suffix if slug already exists.
 * e.g., "login-flow-BCIN-2681" → "login-flow-BCIN-2681-2" if first exists
 */
function findAvailableSlug(dir, baseSlug) {
  if (!existsSync(join(dir, `${baseSlug}.md`))) return baseSlug

  let counter = 2
  while (existsSync(join(dir, `${baseSlug}-${counter}.md`))) {
    counter++
  }
  return `${baseSlug}-${counter}`
}

/**
 * Build the copy-pasteable retry command for error messages.
 */
function buildRetryCommand(source, runKey) {
  return `bash skills/strategy-knowledge/scripts/run.sh compile --source ${source} --run ${runKey}`
}
