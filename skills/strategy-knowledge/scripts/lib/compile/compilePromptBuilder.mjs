// Pure: prompt construction + LLM-output validation for strategy-knowledge compile.
// No I/O and no dispatch — the subagent call lives in cmd-compile.mjs.

import { parse } from '../article-schema/articleFrontmatter.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'

const VALID_TYPES = new Set(['domain', 'operational'])
const ALLOWED_FM_FIELDS = new Set([
  'title', 'type', 'tags', 'source', 'source_files', 'source_history',
  'created_at', 'updated_at', 'status',
])
const WORD_LIMIT = 6000
const FIRST_WORDS = 500
const LAST_WORDS = 2000

export function truncateRawContent(content) {
  const words = content.split(/\s+/)
  if (words.length <= WORD_LIMIT) return content
  const firstPart = words.slice(0, FIRST_WORDS).join(' ')
  const lastPart = words.slice(-LAST_WORDS).join(' ')
  return `${firstPart}\n\n[... truncated ...]\n\n${lastPart}`
}

export function buildCompilePrompt(source, runKey, rawContent, catalogSlugs, nowIso, knowledgeGaps) {
  const wikilinkContext = catalogSlugs.length > 0
    ? `\nExisting wiki articles (use these slugs in [[wikilinks]]):\n${catalogSlugs.map(s => `- ${s}`).join('\n')}\n`
    : ''

  let coverageSection = ''
  if (knowledgeGaps && (Array.isArray(knowledgeGaps.covered_seeds) || Array.isArray(knowledgeGaps.uncovered_seeds))) {
    const covered = knowledgeGaps.covered_seeds || []
    const uncovered = knowledgeGaps.uncovered_seeds || []
    const coveredBullets = covered.length > 0 ? covered.map(s => `- ${s}`).join('\n') : '- (none)'
    const uncoveredBullets = uncovered.length > 0 ? uncovered.map(s => `- ${s}`).join('\n') : '- (none — if nothing new was learned, prefer to skip writing a new article)'
    const guidance = uncovered.length === 0
      ? 'Nothing new to document — if the raw input only reinforces existing articles, output the single line "SKIP: already covered" instead of a new article.'
      : 'Focus the new article on the Not-yet-covered list. Do NOT restate guidance that already lives in the Covered articles above; link to them with [[wikilinks]] instead.'
    coverageSection = `
## Coverage Context

Already covered by existing wiki articles — do not duplicate:
${coveredBullets}

Not yet covered — focus the new article here:
${uncoveredBullets}

${guidance}
`
  }

  return `You are a technical wiki editor. Synthesize the raw QA output below into a wiki article.

${wikilinkContext}${coverageSection}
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

${USAGE_REPORTING_INSTRUCTION}
`
}

export function validateAndPrepareArticle(md) {
  const { frontmatter, body } = parse(md)
  if (!frontmatter) return { ok: false, reason: 'No valid YAML frontmatter found' }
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

export function whitelistFrontmatter(frontmatter) {
  const clean = {}
  for (const key of ALLOWED_FM_FIELDS) {
    if (key in frontmatter) clean[key] = frontmatter[key]
  }
  return clean
}

export function buildSlug(title, runKey) {
  const titlePart = String(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  // An RCA revision run path (<KEY>/<commentId>) stays one flat file name.
  return `${titlePart}-${runKey.replaceAll('/', '-')}`
}

export function stripCodeFences(text) {
  return text.trim()
    .replace(/^```(?:markdown|md)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim()
}
