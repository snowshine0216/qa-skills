// I/O at edge: scan knowledge/cross_functional/ for existing pattern_id + status.
// AC-P0-3. OQ-1: direct fs scan (not strategy-knowledge retrieve CLI shell-out). Rationale:
//   (a) pure-ish I/O with one place to test; (b) avoids subprocess test fragility;
//   (c) gap-miner is itself a writer of the namespace, so symmetric read/write paths;
//   (d) Phase 0 only needs ID/status set, not the keyword-overlap math.
// Excludes _-prefixed files per item 001's underscore-prefix exclusion convention.
import { parse } from '../../../strategy-knowledge/scripts/lib/article-schema/articleFrontmatter.mjs'
import { join } from 'node:path'

export function loadExistingPatterns(knowledgeDir, fs) {
  if (!fs.existsSync(knowledgeDir)) return { patternIds: [], statuses: {} }
  const files = fs.readdirSync(knowledgeDir)
    .filter(f => f.endsWith('.md') && !f.startsWith('_'))
    .sort()
  const entries = files
    .map(f => {
      const { frontmatter } = parse(fs.readFileSync(join(knowledgeDir, f), 'utf8'))
      return frontmatter && frontmatter.pattern_id ? frontmatter : null
    })
    .filter(Boolean)
  const patternIds = entries.map(e => e.pattern_id)
  const statuses = Object.fromEntries(entries.map(e => [e.pattern_id, e.status ?? 'draft']))
  return { patternIds, statuses }
}
