// Item 5.1/5.2 (plan 2026-07-16-parity-capability-gaps-remediation.md; ADR 0025
// §4/§5). Two independent halves of one trust boundary:
//
//   `validateCapabilityDraft` — the ONCE-ONLY, build-time grounding check.
//   Batch 2B moved its implementation to capabilityDraftGrounding.mjs and
//   re-exports it here so every existing import path keeps working (facade
//   removal is Batch 9). See that module's header for the full trust-boundary
//   rationale (it re-reads the run's OWN manifest/artifacts from disk — never
//   trusts a caller-supplied manifest object — and is called exactly once, by
//   the caller, before persisting).
//
//   `persistCapabilityDraft` — the no-overwrite publish boundary, defined
//   here. `writeFileAtomicExclusive` (lib/json-io.mjs) is the ONLY
//   no-overwrite mechanism; there is deliberately no lock module (ADR 0025
//   §6), and this function never calls `validateCapabilityDraft` — grounding
//   was already proven once, by the caller, before this was invoked.
import { lstat, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomicExclusive } from '../../../../../lib/json-io.mjs'
import { isSafeCapabilitySlug, isReferenceHash } from '../featureRouting/referenceHashing.mjs'
import { validateCapabilityDraft } from './capabilityDraftGrounding.mjs'
import { associateCapabilityArticle } from './parityMapStore.mjs'
import { splitFrontmatter, frontmatterSourceSlug, isPathInside } from './capabilityDraftPersistHelpers.mjs'

export { validateCapabilityDraft }

// ---- persistCapabilityDraft ----------------------------------------------

// Pure-ish (no I/O beyond what the caller already read): does `existingText`
// carry the SAME provenance (source: legacy-capability-research/<slug>) as
// the target slug. Used only to shape a clearer error message — either way
// the outcome is CAPABILITY_ARTICLE_CONFLICT (revision 6: never overwrite).
function hasMatchingProvenance(existingText, slug) {
  const fm = splitFrontmatter(existingText)
  if (!fm) return false
  return frontmatterSourceSlug(fm.frontmatter) === slug
}

async function statOrNull(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

// I/O edge: the no-overwrite publish step. Returns without writing when the
// target is already byte-identical (idempotent recovery); throws
// CAPABILITY_ARTICLE_CONFLICT for any byte-different existing target,
// regardless of matching or non-matching provenance (revision 6 — never
// overwrite either way, the provenance check only shapes the message).
async function publishArticleExclusive(articlePath, draftText, slug) {
  const existingStat = await statOrNull(articlePath)
  if (existingStat) {
    if (!existingStat.isFile()) {
      throw Object.assign(new Error(`CAPABILITY_ARTICLE_NOT_REGULAR_FILE: ${articlePath} is a symlink or non-regular file — refusing to touch it`), { code: 'CAPABILITY_ARTICLE_NOT_REGULAR_FILE' })
    }
    const existingText = await readFile(articlePath, 'utf8')
    if (existingText === draftText) return
    const matching = hasMatchingProvenance(existingText, slug)
    throw Object.assign(new Error(
      `CAPABILITY_ARTICLE_CONFLICT: ${articlePath} already exists with different content ` +
      `(${matching ? 'matching' : 'non-matching'} provenance) — never overwritten; operator resolves`,
    ), { code: 'CAPABILITY_ARTICLE_CONFLICT' })
  }

  try {
    await writeFileAtomicExclusive(articlePath, draftText)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    // Raced with a concurrent writer between our stat and the exclusive
    // create. Re-read the winner and revalidate identical-or-conflict —
    // never assume our own bytes "should have" won.
    const winnerText = await readFile(articlePath, 'utf8')
    if (winnerText === draftText) return
    throw Object.assign(new Error(
      `CAPABILITY_ARTICLE_CONFLICT: ${articlePath} was created by a concurrent writer with different content`,
    ), { code: 'CAPABILITY_ARTICLE_CONFLICT' })
  }
}

// I/O edge: idempotent, never-overwrite publish + shard association. Never
// calls validateCapabilityDraft — grounding was already proven once, by the
// caller, before this ran (see module header).
export async function persistCapabilityDraft({ draftText, slug, referenceHash, knowledgeDir, mapDir, featureId }) {
  if (!isSafeCapabilitySlug(slug)) {
    throw Object.assign(new Error(`CAPABILITY_ARTICLE_INVALID_SLUG: ${JSON.stringify(slug)} is not a safe capability slug`), { code: 'CAPABILITY_ARTICLE_INVALID_SLUG' })
  }
  if (!isReferenceHash(referenceHash)) {
    throw Object.assign(new Error('CAPABILITY_ARTICLE_INVALID_REFERENCE_HASH: referenceHash must be a lowercase 64-hex sha256'), { code: 'CAPABILITY_ARTICLE_INVALID_REFERENCE_HASH' })
  }

  const domainDir = join(knowledgeDir, 'domain')
  const articlePath = join(domainDir, `${slug}.md`)
  if (!isPathInside(domainDir, articlePath)) {
    throw Object.assign(new Error(`CAPABILITY_ARTICLE_PATH_ESCAPE: ${articlePath} resolves outside ${domainDir}`), { code: 'CAPABILITY_ARTICLE_PATH_ESCAPE' })
  }

  await mkdir(domainDir, { recursive: true })
  await publishArticleExclusive(articlePath, draftText, slug)

  const mapEntry = await associateCapabilityArticle(mapDir, featureId, { slug, expectedReferenceHash: referenceHash })

  return { slug, articlePath, status: 'draft', mapEntry }
}
