#!/usr/bin/env node
// CLI command: promote
// Curates the knowledge base by promoting draft articles into the reviewed
// (canonical) base. Novel drafts (no related reviewed article) are flipped to
// reviewed in place; drafts that match a related reviewed article are merged
// into it via an LLM fuse, then archived.
//
// Usage: cmd-promote.mjs <knowledge-dir> [--promote-output <file>]
//
// Modes:
//   emit  (no --promote-output): flip novel drafts, then emit SPAWN_MANIFEST_PROMOTE
//                                for the first draft-with-target (one per round)
//   apply (--promote-output <file>): apply the LLM merge output for that round

import { join, dirname } from 'node:path'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { runPromotePass, buildPromoteManifest, applyPromotion } from './promote.mjs'
import { expectValue, RequiredValueError } from '../cli-argparse/expectValue.mjs'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'

function usage() {
  console.log('Usage: cmd-promote.mjs <knowledge-dir> [--promote-output <file>]')
}

export async function main(argv) {
  const knowledgeDir = argv[0]
  if (!knowledgeDir || argv.includes('--help') || argv.includes('-h')) {
    usage()
    return argv.includes('--help') || argv.includes('-h') ? 0 : 1
  }

  let promoteOutputFile = null
  try {
    const rest = argv.slice(1)
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--promote-output') { const r = expectValue(rest, i, '--promote-output'); promoteOutputFile = r.value; i = r.nextIndex }
    }
  } catch (err) {
    if (err instanceof RequiredValueError) { console.error(err.message); return err.exitCode }
    throw err
  }

  // Apply mode: a subagent produced the merged article; write it back as reviewed.
  if (promoteOutputFile) {
    if (!existsSync(promoteOutputFile)) { console.error(`Missing --promote-output ${promoteOutputFile}`); return 1 }
    const manifestPath = join(dirname(promoteOutputFile), 'spawn_manifest_promote.json')
    if (!existsSync(manifestPath)) { console.error(`Missing manifest at ${manifestPath} (expected alongside --promote-output)`); return 1 }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const llmOutput = readFileSync(promoteOutputFile, 'utf8')
    const result = await applyPromotion({
      knowledgeDir, target: manifest._target, draft: manifest._draft, llmOutput,
    })
    if (result.error) { console.error(`[promote] ${result.error}`); return 1 }
    console.log(`[promote] Promoted into ${result.articlePath} (status: reviewed)`)
    for (const a of result.archived) console.log(`[promote] Archived ${a}`)
    console.log('[promote] Next: bash skills/strategy-knowledge/scripts/run.sh reindex')
    return 0
  }

  // Emit mode: flip novel drafts, then emit a manifest for the first mergeable draft.
  const nowIso = new Date().toISOString()
  const pass = await runPromotePass({ knowledgeDir, nowIso })
  for (const slug of pass.flipped) console.log(`[promote] Flipped novel draft to reviewed: ${slug}`)
  for (const err of pass.errors) console.warn(`[promote] ${err}`)
  // Item 3.6 (ADR 0025 incident note): surface loudly, never silently — printed
  // verbatim (no [promote] prefix) so it matches the plan's required exact line.
  for (const msg of pass.skippedCapabilityMatrix) console.log(msg)

  if (!pass.pending) {
    console.log(`[promote] No mergeable drafts (${pass.flipped.length} flipped, ${pass.draftCount} draft(s) scanned).`)
    if (pass.flipped.length > 0) console.log('[promote] Next: bash skills/strategy-knowledge/scripts/run.sh reindex')
    return 0
  }

  const { manifest, outputFile } = buildPromoteManifest({
    knowledgeDir, draft: pass.pending.draft, target: pass.pending.target, nowIso,
  })
  mkdirSync(dirname(outputFile), { recursive: true })
  const manifestPath = join(dirname(outputFile), 'spawn_manifest_promote.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  console.log(`[promote] Merging draft '${pass.pending.draft.slug}' into reviewed '${pass.pending.target.slug}'`)
  console.log(`SPAWN_MANIFEST_PROMOTE: ${manifestPath}`)
  return 0
}

// Main guard: only run when invoked directly, not when imported by tests.
if (isMainModule(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code))
}
