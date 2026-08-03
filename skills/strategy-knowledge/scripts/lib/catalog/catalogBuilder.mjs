// Pure-ish module: builds _catalog.json from wiki articles on disk.
// Scans knowledge/domain/ and knowledge/operational/, parses each article's
// frontmatter, and produces a catalog with search_text for keyword retrieval.
//
// Side effect: reads files. Returns a plain { catalog, warnings } object.

import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { parse, isValidArticleType, ARTICLE_TYPES } from '../article-schema/articleFrontmatter.mjs'
import { normalizeTags } from '../article-schema/tagRegistry.mjs'
import { facetsFromFrontmatter, hasStructuredFacets } from '../article-schema/articleFacets.mjs'
import { projectFacetTags } from '../article-schema/tagProjection.mjs'
import { normalizeAppliesToKeywords } from '../xf-reservoir/xfArticleFrontmatter.mjs'

/**
 * Build the search catalog from all articles in knowledge/domain/ and
 * knowledge/operational/.
 *
 * @param {string} knowledgeDir - Path to the knowledge/ root directory
 * @returns {Promise<{ catalog: object, warnings: string[] }>}
 */
export async function buildCatalog(knowledgeDir) {
  const warnings = []
  const entries = []

  for (const type of ARTICLE_TYPES) {
    const dir = join(knowledgeDir, type)
    if (!existsSync(dir)) continue

    let files
    try {
      files = readdirSync(dir).filter(f => f.endsWith('.md') && !f.startsWith('_')).sort()
    } catch (err) {
      warnings.push(`Cannot read ${type}/ directory: ${err.message}`)
      continue
    }

    for (const file of files) {
      const slug = file.replace(/\.md$/, '')
      const filePath = join(dir, file)
      const bodyPath = `${type}/${file}`

      let content
      try {
        content = readFileSync(filePath, 'utf-8')
      } catch (err) {
        warnings.push(`${bodyPath}: cannot read file — ${err.message}`)
        continue
      }

      const { frontmatter, body } = parse(content)

      if (!frontmatter) {
        warnings.push(`${bodyPath}: missing frontmatter — skipped`)
        continue
      }

      // AC-CB-3: warn on unrecognized frontmatter type; fall back to subdir name
      if (frontmatter.type && !isValidArticleType(frontmatter.type)) {
        warnings.push(`${bodyPath}: unrecognized frontmatter type '${frontmatter.type}' — falling back to subdir-derived type '${type}'`)
      }

      const tags = normalizeTags(frontmatter.tags)
      const facets = facetsFromFrontmatter(frontmatter)
      const bodyText = extractBodyText(body)

      // search_text: title + tags + first 500 chars of body text
      const searchText = [
        String(frontmatter.title || slug),
        tags.join(' '),
        bodyText.slice(0, 500),
      ].join(' ').toLowerCase()

      const entry = {
        slug,
        title: frontmatter.title || slug,
        type: isValidArticleType(frontmatter.type) ? String(frontmatter.type) : type,
        tags,
        status: String(frontmatter.status || 'draft'),
        search_text: searchText,
        body_path: bodyPath,
        created_at: frontmatter.created_at || null,
        updated_at: frontmatter.updated_at || null,
        source: frontmatter.source || null,
      }

      // AC-CB-1 (002), AC-CB-2 (002), AC-CB-3 (002): append XF fields only when present
      // and well-formed. Field-order matters because JSON.stringify(entries) drives content_hash.
      // XF compatibility normalization: only applies to cross_functional articles.
      // Canonical `applies_to_keywords` wins; otherwise derive from
      // `applies_to_feature_keywords`. Malformed shapes produce warnings + omitted field.
      const isXf = (isValidArticleType(frontmatter.type) ? String(frontmatter.type) : type) === 'cross_functional'
      if (isXf) {
        const norm = normalizeAppliesToKeywords(frontmatter)
        if (norm.error) {
          warnings.push(`${bodyPath}: ${norm.error}`)
        } else if (norm.source !== 'absent') {
          entry.applies_to_keywords = norm.keywords
        }
      } else if (Array.isArray(frontmatter.applies_to_keywords)) {
        entry.applies_to_keywords = frontmatter.applies_to_keywords.map(String)
      }
      if (typeof frontmatter.tier === 'string' && frontmatter.tier !== '') {
        entry.tier = frontmatter.tier
      }
      if ('minimum_keyword_overlap' in frontmatter) {
        const n = Number(frontmatter.minimum_keyword_overlap)
        if (Number.isFinite(n) && Number.isInteger(n) && n > 0) {
          entry.minimum_keyword_overlap = n
        } else {
          warnings.push(`${bodyPath}: minimum_keyword_overlap is not a positive integer — falling back to per-call --min-overlap`)
        }
      }
      entry.available_at = frontmatter.available_at || frontmatter.created_at || null
      if (frontmatter.source_snapshot) entry.source_snapshot = String(frontmatter.source_snapshot)
      if (frontmatter.semantic_digest) entry.semantic_digest = String(frontmatter.semantic_digest)
      if (Array.isArray(frontmatter.source_artifacts)) entry.source_artifacts = frontmatter.source_artifacts.map(String)
      if (hasStructuredFacets(facets)) {
        entry.facets = facets
        entry.compatibility_tags = projectFacetTags(facets)
      }

      entries.push(entry)
    }
  }

  // AC-CB-5: warn on slug collisions across subdirs; both entries remain in the catalog
  // because each has a distinct body_path. Scan order (domain → operational → cross_functional)
  // already produced a deterministic ordering above.
  const slugCounts = new Map()
  for (const e of entries) {
    const list = slugCounts.get(e.slug) || []
    list.push(e.body_path)
    slugCounts.set(e.slug, list)
  }
  for (const [slug, paths] of slugCounts) {
    if (paths.length > 1) {
      warnings.push(`slug collision: '${slug}' appears in multiple subdirs — ${paths.join(', ')}`)
    }
  }

  // Stable content hash over entries (slug order is deterministic — sorted above)
  const contentHash = createHash('md5')
    .update(JSON.stringify(entries))
    .digest('hex')

  const catalog = {
    schema_version: 1,
    content_hash: contentHash,
    entries,
  }

  return { catalog, warnings }
}

/**
 * Strip markdown formatting from body text for indexing.
 * Removes headings, wikilinks, code fences, HTML, excess whitespace.
 *
 * @param {string} body
 * @returns {string}
 */
function extractBodyText(body) {
  return (body || '')
    .replace(/```[\s\S]*?```/g, ' ')   // code fences
    .replace(/`[^`]+`/g, ' ')          // inline code
    .replace(/^\s*#{1,6}\s+/gm, ' ')   // headings
    .replace(/\[\[([^\]]+)\]\]/g, '$1') // wikilinks → slug text
    .replace(/!\[.*?\]\(.*?\)/g, ' ')  // images
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // markdown links → text
    .replace(/<[^>]+>/g, ' ')          // HTML tags
    .replace(/\s+/g, ' ')
    .trim()
}
