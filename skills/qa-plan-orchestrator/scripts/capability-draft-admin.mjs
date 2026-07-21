#!/usr/bin/env node
// Safe promote/demote CLI for capability-matrix drafts (plan Item 5.2, ADR
// 0025 §5). Operator promotion — not machine re-verification — is the ONLY
// trust gate a draft article crosses: promote flips exactly one frontmatter
// field, demote removes exactly one feature's association and deletes the
// article only when no shard references it anymore. Both refuse with NO
// mutation on any identity mismatch — a wrong feature/slug/provenance must
// never partially apply.
import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readParityShard, removeCapabilityAssociationIfUnreferenced, resolveParityMapDir } from './lib/capability/parityMapStore.mjs'
import { getSkillRoot } from './lib/workflowState/runStateIO.mjs'
import { isSafeCapabilitySlug } from './lib/featureRouting/referenceHashing.mjs'
import { isCapabilityMatrixEntry } from '../../strategy-knowledge/scripts/lib/capabilityMatrixGuard.mjs'

const fail = (code, detail) => ({ ok: false, code, detail })

// Pure: <knowledgeDir>/domain/<slug>.md, refusing traversal — a feature key or
// slug is never trusted to stay inside the directory it names without a check.
function articlePathFor(knowledgeDir, slug) {
  const domainDir = resolve(knowledgeDir, 'domain')
  const path = resolve(domainDir, `${slug}.md`)
  if (path !== `${domainDir}${sep}${slug}.md`) return null
  return path
}

// Pure: parse a frontmatter block's `tags:` into an array — inline
// (`tags: [a, b]`) or YAML-list form — so the shared capabilityMatrixGuard can
// judge it the same way it judges a catalog entry.
function parseFrontmatterTags(fm) {
  const inline = String(fm).match(/^tags:\s*\[([^\]]*)\]/m)
  if (inline) return inline[1].split(',').map((s) => s.trim()).filter(Boolean)
  const list = []
  const lines = String(fm).split('\n')
  const start = lines.findIndex((l) => /^tags:\s*$/.test(l))
  if (start >= 0) {
    for (let i = start + 1; i < lines.length; i += 1) {
      const m = lines[i].match(/^\s*-\s*(.+?)\s*$/)
      if (!m) break
      list.push(m[1])
    }
  }
  return list
}

// Pure: does this article's OWN frontmatter identify it as the capability
// article for `slug`? Consults the shared capabilityMatrixGuard
// (isCapabilityMatrixEntry) for the tag check — Step 6 (2026-07-18): the guard
// exists to block a bad flip to `reviewed`, so the ONE sanctioned promote path
// must consult the SAME gate that excludes capability articles from automated
// promotion, rather than a private regex that could drift from it. `promote`
// must not trust the map's claim alone; the file itself must agree.
function articleIdentityMatches(articleText, slug) {
  const fm = String(articleText || '').split('---')[1] || ''
  const hasTag = isCapabilityMatrixEntry({ tags: parseFrontmatterTags(fm) })
  const sourceMatch = fm.match(/^source:\s*(.+)$/m)
  const source = sourceMatch ? sourceMatch[1].trim() : ''
  return hasTag && /^legacy-capability-research\//.test(source) && source.includes(slug.replace(/^capability-matrix-/, ''))
}

// I/O edge: read the shard and refuse (no mutation) unless it is CURRENTLY
// bound to exactly this slug. Shared by promote and demote — both are
// identity-gated the same way.
async function requireBoundShard(mapDir, featureId, slug) {
  let entry
  try {
    entry = await readParityShard(mapDir, featureId)
  } catch (err) {
    return fail('CAPABILITY_DRAFT_ADMIN_SHARD_UNREADABLE', err.message)
  }
  if (!entry) return fail('CAPABILITY_DRAFT_ADMIN_FEATURE_UNMAPPED', `${featureId} has no persisted decision`)
  if (entry.capability_matrix !== slug) {
    return fail('CAPABILITY_DRAFT_ADMIN_NOT_BOUND', `${featureId} is bound to ${JSON.stringify(entry.capability_matrix ?? null)}, not ${JSON.stringify(slug)}`)
  }
  return { ok: true, entry }
}

// I/O edge: atomically flip status:draft -> status:reviewed. Idempotent — an
// already-reviewed article is left byte-unchanged, not rewritten. Every other
// line of the file is untouched: this is a targeted single-field edit, never
// a re-render of the article.
export async function promoteCapabilityDraft({ mapDir, knowledgeDir, featureId, slug }) {
  if (!isSafeCapabilitySlug(slug)) return fail('CAPABILITY_DRAFT_ADMIN_INVALID_SLUG', `${JSON.stringify(slug)} is not a safe capability slug`)
  const bound = await requireBoundShard(mapDir, featureId, slug)
  if (!bound.ok) return bound

  const path = articlePathFor(knowledgeDir, slug)
  if (!path) return fail('CAPABILITY_DRAFT_ADMIN_PATH_ESCAPE', `${slug} does not resolve inside ${knowledgeDir}/domain`)
  let text
  try {
    text = await readFile(path, 'utf8')
  } catch (err) {
    return fail('CAPABILITY_DRAFT_ADMIN_ARTICLE_UNREADABLE', `${path}: ${err.message}`)
  }
  if (!articleIdentityMatches(text, slug)) {
    return fail('CAPABILITY_DRAFT_ADMIN_PROVENANCE_MISMATCH', `${path} does not identify itself as the capability article for ${slug}`)
  }

  if (/^status:\s*reviewed\s*$/m.test(text)) return { ok: true, slug, path, status: 'reviewed', changed: false }
  if (!/^status:\s*draft\s*$/m.test(text)) {
    return fail('CAPABILITY_DRAFT_ADMIN_STATUS_UNRECOGNIZED', `${path} has no recognized status:draft|reviewed frontmatter line`)
  }
  const promoted = text.replace(/^status:\s*draft\s*$/m, 'status: reviewed')
  await writeFile(path, promoted, 'utf8')
  return { ok: true, slug, path, status: 'reviewed', changed: true }
}

// I/O edge: remove ONLY this feature's association group from its own shard
// (parityMapStore's ASSOCIATION_FIELDS boundary — never a partial unbind),
// then delete the article ONLY when the store-reported remaining-user list is
// empty. `allowMissing:true` makes this idempotent against a feature that was
// already unassociated (net-new correction, or a repeat demote).
export async function demoteCapabilityDraft({ mapDir, knowledgeDir, featureId, slug }) {
  if (!isSafeCapabilitySlug(slug)) return fail('CAPABILITY_DRAFT_ADMIN_INVALID_SLUG', `${JSON.stringify(slug)} is not a safe capability slug`)
  let outcome
  try {
    outcome = await removeCapabilityAssociationIfUnreferenced(mapDir, featureId, slug, { allowMissing: true })
  } catch (err) {
    return fail('CAPABILITY_DRAFT_ADMIN_DEMOTE_FAILED', err.message)
  }
  if (outcome.remaining.length > 0) return { ok: true, slug, remaining: outcome.remaining, articleDeleted: false }

  const path = articlePathFor(knowledgeDir, slug)
  if (!path) return { ok: true, slug, remaining: outcome.remaining, articleDeleted: false }
  try {
    const { unlink } = await import('node:fs/promises')
    await unlink(path)
    return { ok: true, slug, remaining: outcome.remaining, articleDeleted: true }
  } catch (err) {
    if (err && err.code === 'ENOENT') return { ok: true, slug, remaining: outcome.remaining, articleDeleted: false }
    return fail('CAPABILITY_DRAFT_ADMIN_ARTICLE_DELETE_FAILED', err.message)
  }
}

// Pure: `promote|demote --feature <KEY> --slug <slug>`.
function parseArgs(argv) {
  const [verb, ...rest] = argv
  const args = { verb }
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--feature') { args.featureId = rest[i + 1]; i += 1; continue }
    if (rest[i] === '--slug') { args.slug = rest[i + 1]; i += 1; continue }
  }
  return args
}

// I/O edge: the CLI entry point. Paths are injectable (tests never touch the
// committed shard dir or a real knowledge dir); resolves to real repo paths
// only when not overridden.
export async function runCapabilityDraftAdminCli(argv, deps = {}) {
  const { verb, featureId, slug } = parseArgs(argv)
  const mapDir = deps.mapDir || resolveParityMapDir(process.env)
  const knowledgeDir = deps.knowledgeDir || join(getSkillRoot(), '..', '..', 'knowledge')

  if (verb !== 'promote' && verb !== 'demote') {
    console.error(`CAPABILITY_DRAFT_ADMIN_UNKNOWN_VERB: ${JSON.stringify(verb)} (expected promote|demote)`)
    return 1
  }
  if (!featureId || !slug) {
    console.error('CAPABILITY_DRAFT_ADMIN_MISSING_ARGS: usage: capability-draft-admin.mjs promote|demote --feature <KEY> --slug <slug>')
    return 1
  }

  const result = verb === 'promote'
    ? await promoteCapabilityDraft({ mapDir, knowledgeDir, featureId, slug })
    : await demoteCapabilityDraft({ mapDir, knowledgeDir, featureId, slug })

  if (!result.ok) {
    console.error(`${result.code}: ${result.detail}`)
    return 1
  }
  console.log(verb === 'promote'
    ? `CAPABILITY_DRAFT_PROMOTED: ${slug} (feature ${featureId})${result.changed ? '' : ' — already reviewed'}`
    : `CAPABILITY_DRAFT_DEMOTED: ${slug} (feature ${featureId}) — remaining users: ${result.remaining.join(', ') || 'none'}${result.articleDeleted ? '; article deleted' : ''}`)
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCapabilityDraftAdminCli(process.argv.slice(2)).then((code) => { process.exitCode = code })
}
