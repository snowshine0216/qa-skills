import { el, tag } from '../core/dom.mjs'
import { artifactAnchor } from './artifact-links.mjs'

const STATUS_TONE = Object.freeze({
  compiled: 'green',
  pending: 'amber',
  skipped: 'cyan',
  failed: 'red',
})

export function wikiGenerationBlock(ctx, run) {
  const gen = run.wiki_generation
  if (!gen || gen.status === 'not_started') return null
  return el(ctx, 'div', { cls: 'blk wiki-generation' }, [
    el(ctx, 'h4', { text: 'wiki generation' }),
    tag(ctx, gen.status, STATUS_TONE[gen.status] || null),
    compiledMeta(ctx, gen),
    pendingNote(ctx, gen),
    failedNote(ctx, gen),
    skippedNote(ctx, gen),
    compiledLink(ctx, run, gen),
  ])
}

function compiledMeta(ctx, gen) {
  if (gen.status !== 'compiled') return null
  const title = gen.article_title
    ? el(ctx, 'div', { cls: 'wiki-meta', text: gen.article_title })
    : null
  const sha = gen.article_sha256
    ? el(ctx, 'div', { cls: 'wiki-meta muted', text: 'sha256 ' + gen.article_sha256 })
    : null
  return title || sha ? el(ctx, 'div', { cls: 'wiki-compiled-meta' }, [title, sha]) : null
}

function pendingNote(ctx, gen) {
  if (gen.status !== 'pending') return null
  return el(ctx, 'p', { cls: 'note', text: 'The compiler output has not yet been consumed.' })
}

function failedNote(ctx, gen) {
  if (gen.status !== 'failed') return null
  return el(ctx, 'div', {}, [
    gen.reason ? el(ctx, 'p', { cls: 'note', text: 'Retry: ' + gen.reason }) : null,
    gen.error ? el(ctx, 'pre', { text: gen.error }) : null,
  ])
}

function skippedNote(ctx, gen) {
  if (gen.status !== 'skipped' || !gen.reason) return null
  return el(ctx, 'p', { cls: 'note', text: gen.reason })
}

function compiledLink(ctx, run, gen) {
  if (gen.status !== 'compiled' || !gen.article_snapshot_path) return null
  return el(ctx, 'p', {}, [
    artifactAnchor(ctx, run, gen.article_snapshot_path, 'View generated article'),
  ])
}
