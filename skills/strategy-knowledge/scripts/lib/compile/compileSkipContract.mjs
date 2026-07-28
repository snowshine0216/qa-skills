// PURE: should this run compile a wiki article, or is the existing one still the
// article this raw content produces?
//
// Before this contract, phase 7 dispatched qa-wiki-compiler on EVERY finalize.
// A feature therefore rewrote its own article each run and then, on the next
// run, retrieved that rewrite as prior knowledge — the 2026-07-27 BCIN-8194
// pilot's finding #5, where the single article retrieved was the feature's own
// previous output. Recompiling identical inputs also costs a full subagent
// dispatch and produces a churned article whose diff carries no new information.
//
// The predicate is CONTENT, never mtime. `collect` copies raw files, so every
// copy's mtime is "just now" and a freshness comparison against it would never
// skip anything. A digest over the collected content says what actually changed.
//
// Failure direction is deliberate: every uncertain state COMPILES. A missing
// stamp, a stamp naming an article the catalog no longer has, an unreadable
// digest — all fall through to compiling. Compiling when we did not need to
// costs one dispatch; skipping when we needed to compile silently loses a run's
// lessons, which is the failure this whole pipeline exists to prevent.
import { createHash } from 'node:crypto'

export const COMPILE_OUTCOMES = Object.freeze({
  FORCED: 'forced',
  NO_ARTICLE: 'no_article',
  NO_STAMP: 'no_stamp',
  STAMP_MISMATCH: 'stamp_mismatch',
  RAW_CHANGED: 'raw_changed',
  ALREADY_CURRENT: 'article_already_current',
})

/** The basename of the sidecar that records which raw content produced an article. */
export const COMPILE_STAMP_BASENAME = '.compiled_from.json'

/**
 * Files the pipeline itself writes INTO the raw directory. They are not
 * collected evidence and must never reach the digest.
 *
 * Load-bearing: the emit path writes spawn_manifest_compile.json into the very
 * directory it just digested, so a digest that counted it would differ from the
 * one computed on the next pass — every comparison would report "changed" and
 * the gate would never skip anything. Caught by the skip-gate test, which is
 * why the list lives beside the digest rather than in the caller.
 */
export const PIPELINE_ARTIFACT_BASENAMES = Object.freeze([
  COMPILE_STAMP_BASENAME,
  'spawn_manifest_compile.json',
  'spawn_manifest_fuse.json',
  'llm_compile_output.md',
  'llm_fuse_output.md',
])

/** Pure: is this basename collected evidence, or the pipeline's own scratch? */
export function isCollectedEvidence(name) {
  return !PIPELINE_ARTIFACT_BASENAMES.includes(name)
}

/**
 * Pure: a stable digest over collected raw files.
 *
 * Sorted by name and length-delimited, so neither directory-read order nor a
 * content that happens to contain the separator can make two different inputs
 * collide.
 *
 * @param {Array<{name: string, content: string}>} files
 */
export function digestRawContent(files) {
  const hash = createHash('sha256')
  const rows = (Array.isArray(files) ? files : [])
    .filter((f) => f && typeof f.name === 'string')
    .map((f) => ({ name: f.name, content: String(f.content ?? '') }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  for (const { name, content } of rows) {
    hash.update(`${name.length}:${name}:${content.length}:${content}\n`)
  }
  return hash.digest('hex')
}

/**
 * Pure: the catalog entry covering exactly this source/runKey, newest first.
 *
 * Matching is on the whole `<source>/<runKey>` string, not a substring — a
 * substring test would let `qa-plan-orchestrator/BCIN-81940` answer for
 * `BCIN-8194` and skip a compile the feature genuinely needed.
 */
export function selectArticleForRun(catalogEntries, source, runKey) {
  const wanted = `${source}/${runKey}`
  const matches = (Array.isArray(catalogEntries) ? catalogEntries : [])
    .filter((e) => e && typeof e === 'object' && e.source === wanted && e.slug)
  if (matches.length === 0) return null
  return matches.reduce((newest, candidate) =>
    String(candidate.updated_at ?? '') > String(newest.updated_at ?? '') ? candidate : newest
  )
}

const decision = (compile, code, detail, article = null) => ({
  compile,
  code,
  reason: `${code}: ${detail}`,
  articleSlug: article?.slug ?? null,
  articlePath: article?.body_path ?? null,
})

/**
 * Pure: the compile/skip decision.
 *
 * @param {{
 *   catalogEntries: Array<object>, source: string, runKey: string,
 *   rawDigest: string, stamp: ?{raw_digest?: string, article_slug?: string},
 *   force?: boolean
 * }} input
 */
export function decideCompile({ catalogEntries, source, runKey, rawDigest, stamp, force = false }) {
  if (force) {
    return decision(true, COMPILE_OUTCOMES.FORCED, 'compile was forced explicitly, so no skip check was applied')
  }

  const article = selectArticleForRun(catalogEntries, source, runKey)
  if (!article) {
    return decision(true, COMPILE_OUTCOMES.NO_ARTICLE, `no catalog article names ${source}/${runKey} as its source`)
  }
  if (!stamp || typeof stamp.raw_digest !== 'string' || stamp.raw_digest === '') {
    return decision(true, COMPILE_OUTCOMES.NO_STAMP,
      `article ${article.slug} exists but nothing records which raw content produced it`, article)
  }
  if (stamp.article_slug !== article.slug) {
    return decision(true, COMPILE_OUTCOMES.STAMP_MISMATCH,
      `the compile stamp names article ${stamp.article_slug ?? 'null'}, but the catalog's article for ${source}/${runKey} is ${article.slug}`,
      article)
  }
  if (stamp.raw_digest !== rawDigest) {
    return decision(true, COMPILE_OUTCOMES.RAW_CHANGED,
      `raw content changed since ${article.slug} was written (${String(stamp.raw_digest).slice(0, 12)}… -> ${String(rawDigest).slice(0, 12)}…)`,
      article)
  }
  return decision(false, COMPILE_OUTCOMES.ALREADY_CURRENT,
    `article ${article.slug} already covers ${source}/${runKey} and no collected raw file has changed since it was written`,
    article)
}
