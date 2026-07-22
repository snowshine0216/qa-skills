// I/O module: draft promotion for the strategy-knowledge curation lifecycle.
// Composes the pure selector (promoteCandidateSelector) with the fuse machinery
// (fusePromptBuilder, fuseManifestBuilder, articleCompiler.writeFusedArticle).
// Side effects (fs reads/writes) are isolated here; no env, no LLM dispatch.
//
// Two promotion modes per draft:
//   * refactor-into-target  → LLM fuse draft into a related reviewed article,
//                             written back as `reviewed`, draft archived.
//   * novel (no target)     → deterministic in-place status flip draft→reviewed.

import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { parse, serialize } from '../article-schema/articleFrontmatter.mjs'
import { buildFuseCompilePrompt } from '../fuse/fusePromptBuilder.mjs'
import { buildFuseManifest } from '../fuse/fuseManifestBuilder.mjs'
import { writeFusedArticle, loadCatalogEntries } from '../compile/articleCompiler.mjs'
import { planPromotions } from './promoteCandidateSelector.mjs'
import { isCapabilityMatrixEntry, formatPromoteSkipMessage } from '../capability-guard/capabilityMatrixGuard.mjs'

const articlePath = (knowledgeDir, entry) => join(knowledgeDir, entry.type, `${entry.slug}.md`)

/**
 * Flip a novel draft's status to reviewed in place (no LLM). Preserves
 * created_at and body; bumps updated_at. Atomic write via tmp+rename.
 *
 * @param {string} knowledgeDir
 * @param {{slug: string, type: string}} entry
 * @param {string} nowIso
 * @returns {Promise<{articlePath: string}|{error: string}>}
 */
export async function flipDraftToReviewed(knowledgeDir, entry, nowIso) {
  const path = articlePath(knowledgeDir, entry)
  if (!existsSync(path)) {
    return { error: `Cannot promote ${entry.slug}: article file not found at ${path}` }
  }
  const { frontmatter, body } = parse(readFileSync(path, 'utf8'))
  if (!frontmatter) {
    return { error: `Cannot promote ${entry.slug}: ${path} has no parseable frontmatter` }
  }
  // Item 3.6 (ADR 0025 incident note): this IS the "auto-flip" operation the
  // incident named ("the fuse flipped it to status: reviewed"). Defense-in-depth —
  // planPromotions already excludes capability-matrix drafts upstream, but this
  // rereads the file itself so a direct/forged call can never bypass the exclusion.
  if (isCapabilityMatrixEntry(frontmatter)) {
    return { error: `FUSE_CAPABILITY_MATRIX_FORBIDDEN: ${path} is a hand-curated capability article and cannot be auto-flipped to reviewed.` }
  }
  const updated = { ...frontmatter, status: 'reviewed', updated_at: nowIso }
  const tmpPath = `${path}.tmp`
  writeFileSync(tmpPath, serialize(updated, body), 'utf8')
  renameSync(tmpPath, path)
  return { articlePath: path }
}

/**
 * Build the qa-wiki-compiler spawn manifest that folds a draft into a related
 * reviewed article. The target article is the fuse base; the draft body is the
 * new material. The merged result is written back as reviewed by applyPromotion.
 *
 * @param {{knowledgeDir: string, draft: object, target: object, nowIso: string}} args
 * @returns {{manifest: object, prompt: string, outputFile: string}}
 */
export function buildPromoteManifest({ knowledgeDir, draft, target, nowIso }) {
  const existingArticle = readFileSync(articlePath(knowledgeDir, target), 'utf8')
  const draftBody = readFileSync(articlePath(knowledgeDir, draft), 'utf8')
  const source = draft.source || `promote/${draft.slug}`
  const runKey = draft.slug
  const prompt = buildFuseCompilePrompt({
    existingArticle,
    newRawContent: `### Promoted draft: ${draft.slug}\n\n${draftBody}`,
    target,
    source,
    runKey,
    nowIso,
    targetStatus: 'reviewed',
  })
  const outputFile = join(knowledgeDir, 'raw', '_promote', draft.slug, 'llm_promote_output.md')
  const manifest = {
    ...buildFuseManifest({ source, runKey, prompt, outputFile }),
    _target: { slug: target.slug, type: target.type },
    _draft: { slug: draft.slug, type: draft.type },
  }
  return { manifest, prompt, outputFile }
}

/**
 * One promotion pass over the catalog. Novel drafts (no related reviewed
 * article) are flipped to reviewed in place; the first draft that DOES have a
 * target is returned as `pending` for the caller to dispatch an LLM merge.
 * Callers loop (re-reindex + re-run) until `pending` is null.
 *
 * @param {{knowledgeDir: string, nowIso: string, flipNovel?: boolean}} args
 * @returns {Promise<{flipped: string[], errors: string[], pending: {draft: object, target: object}|null, draftCount: number, skippedCapabilityMatrix: string[]}>}
 */
export async function runPromotePass({ knowledgeDir, nowIso, flipNovel = true }) {
  const entries = loadCatalogEntries(knowledgeDir)
  // Item 3.6 (ADR 0025 incident note): selectDraftEntries (via planPromotions) already
  // excludes capability-matrix drafts from the plan, but silent-skip is the exact
  // failure mode this remediation exists to kill (§5 "consume + surface loudly").
  // Report every capability-matrix draft the pass saw and declined to touch.
  const skippedCapabilityMatrix = entries
    .filter((e) => e && e.status === 'draft' && isCapabilityMatrixEntry(e))
    .map(formatPromoteSkipMessage)

  const plan = planPromotions(entries)
  const flipped = []
  const errors = []
  if (flipNovel) {
    for (const { draft, target } of plan) {
      if (target) continue
      const r = await flipDraftToReviewed(knowledgeDir, draft, nowIso)
      if (r.error) errors.push(r.error)
      else flipped.push(draft.slug)
    }
  }
  const pending = plan.find((p) => p.target) || null
  return { flipped, errors, pending, draftCount: plan.length, skippedCapabilityMatrix }
}

/**
 * Apply an LLM merge output: write the fused article to the target slug as
 * reviewed and archive the consumed draft.
 *
 * @param {{knowledgeDir: string, target: object, draft: object, llmOutput: string}} args
 * @returns {Promise<{articlePath: string, archived: string[]}|{error: string}>}
 */
export async function applyPromotion({ knowledgeDir, target, draft, llmOutput }) {
  return writeFusedArticle({
    knowledgeDir,
    target: { slug: target.slug, type: target.type },
    fusedLlmOutput: llmOutput,
    sourcesToArchive: [{ slug: draft.slug, type: draft.type }],
    status: 'reviewed',
  })
}
