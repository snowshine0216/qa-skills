// Criterion 5 (docs/2026-07-13-parity-recall-fix/items/001-verify-setup.md): the
// feature-keyed article for BCIN-8337 backlinks to its capability matrix.
//
// RESOLVED BY PROVENANCE, NOT BY FILENAME. This test used to read one hardcoded
// path, and it went red the moment the knowledge base did an ordinary thing to
// it: commit 06ff25c3 CONSOLIDATED the BCIN-8337 article into the BCIN-8729 one
// (which declares both keys in `source_history` and carries the backlink
// forward) and archived the original to `...md.archived-20260724`. Nothing was
// lost — only the filename moved — but the assertion could not see that.
//
// Re-pinning to the archived path would not survive either: `.archived-*` files
// are purged wholesale as housekeeping (commit 8fa156cc deleted eleven of them,
// including an EARLIER `...BCIN-8337.md.archived-20260714`). Consolidation and
// archiving are both normal lifecycle events in this store, so the article is
// located the way the store itself records provenance — the `source_history`
// frontmatter key — and archived copies are excluded.
//
// The criterion is unchanged and still fails loudly on a real regression: if no
// LIVE article claims BCIN-8337, the knowledge genuinely was lost rather than
// merged, and that is a finding, not a rename.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const DOMAIN_DIR = resolve(REPO_ROOT, 'knowledge', 'domain')
const FEATURE_KEY = 'BCIN-8337'
const EXPECTED_BACKLINK = '[[capability-matrix-advanced-sort]]'

const isLiveArticle = (name) => name.endsWith('.md') && !name.includes('.archived-')

// The `## Related` section ONLY — bounded at the next `## ` heading, so a link
// that merely appears under `## Evidence` further down cannot satisfy this.
function relatedSection(raw) {
  const afterHeading = raw.split('## Related')[1]
  if (afterHeading === undefined) return ''
  return afterHeading.split(/\n## /)[0]
}

function liveArticlesClaiming(featureKey) {
  return readdirSync(DOMAIN_DIR)
    .filter(isLiveArticle)
    .map((name) => ({ name, raw: readFileSync(join(DOMAIN_DIR, name), 'utf8') }))
    .filter(({ raw }) => (/^source_history:\s*(.*)$/m.exec(raw)?.[1] ?? '').includes(featureKey))
}

describe('feature-keyed article backlink (criterion 5)', () => {
  // Split from the backlink assertion deliberately: "no article claims this
  // feature" and "the article dropped the backlink" are different failures with
  // different fixes, and one assertion would report them identically.
  it(`finds a live article claiming ${FEATURE_KEY} in its source_history`, () => {
    const claiming = liveArticlesClaiming(FEATURE_KEY).map(({ name }) => name)

    expect(
      claiming,
      `No live knowledge/domain article declares ${FEATURE_KEY} in source_history. `
      + 'Either it was archived without its content being consolidated into a live '
      + 'article, or source_history was dropped during a merge.',
    ).not.toEqual([])
  })

  it(`links to ${EXPECTED_BACKLINK} in its Related section`, () => {
    const claiming = liveArticlesClaiming(FEATURE_KEY)
    const withBacklink = claiming.filter(({ raw }) => relatedSection(raw).includes(EXPECTED_BACKLINK))

    expect(
      withBacklink.map(({ name }) => name),
      `${claiming.length} live article(s) claim ${FEATURE_KEY} `
      + `(${claiming.map(({ name }) => name).join(', ') || 'none'}) but none links to `
      + `${EXPECTED_BACKLINK} under ## Related.`,
    ).not.toEqual([])
  })
})
