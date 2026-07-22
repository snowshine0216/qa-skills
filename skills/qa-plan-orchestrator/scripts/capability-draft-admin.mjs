#!/usr/bin/env node
// Safe promote/demote CLI for capability-matrix drafts (plan Item 5.2, ADR
// 0025 §5). Operator promotion — not machine re-verification — is the ONLY
// trust gate a draft article crosses: promote flips exactly one frontmatter
// field, demote removes exactly one feature's association and deletes the
// article only when no shard references it anymore. Both refuse with NO
// mutation on any identity mismatch — a wrong feature/slug/provenance must
// never partially apply.
//
// The actual promote/demote logic lives in lib/capability/capabilityDraftAdmin.mjs
// (extracted batch 9 — capabilityDraftReview.mjs, a domain module, needed
// promoteCapabilityDraft without importing this CLI entrypoint, the
// domain->entrypoint reverse dependency the plan requires at zero). This file
// is now just the CLI wrapper: arg parsing + the operator-facing exit codes.
import { join } from 'node:path'
import { resolveParityMapDir } from './lib/capability/parityMapStore.mjs'
import { promoteCapabilityDraft, demoteCapabilityDraft } from './lib/capability/capabilityDraftAdmin.mjs'
import { getSkillRoot } from './lib/workflowState/runStateIO.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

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

if (isMainModule(import.meta.url)) {
  runCapabilityDraftAdminCli(process.argv.slice(2)).then((code) => { process.exitCode = code })
}
