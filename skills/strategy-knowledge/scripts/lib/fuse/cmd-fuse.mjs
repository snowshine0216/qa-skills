#!/usr/bin/env node
// CLI command: fuse
// One-shot same-source consolidation: finds all catalog entries sharing the same
// `source` key, picks the oldest as the fuse target, and emits a spawn manifest.
//
// Usage: cmd-fuse.mjs <knowledge-dir> --source <skill> --run <key> [--fuse-output <file>]
//
// Modes:
//   SPAWN_BRIDGE=orchestrator (no --fuse-output): scan catalog, emit SPAWN_MANIFEST_FUSE
//   SPAWN_BRIDGE=orchestrator + --fuse-output <file>: apply LLM fuse output

import { join, dirname } from 'node:path'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { buildFuseManifest } from './fuseManifestBuilder.mjs'
import { buildFuseCompilePrompt } from './fusePromptBuilder.mjs'
import { writeFusedArticle, loadCatalogEntries } from '../compile/articleCompiler.mjs'
import { expectValue, RequiredValueError } from '../cli-argparse/expectValue.mjs'
import { isCapabilityMatrixEntry } from '../capability-guard/capabilityMatrixGuard.mjs'

function usage() {
  console.log('Usage: cmd-fuse.mjs <knowledge-dir> --source <skill> --run <key> [--fuse-output <file>]')
}

const knowledgeDir = process.argv[2]
if (!knowledgeDir || process.argv.includes('--help') || process.argv.includes('-h')) {
  usage()
  process.exit(process.argv.includes('--help') || process.argv.includes('-h') ? 0 : 1)
}

const args = process.argv.slice(3)
let source = null, runKey = null, fuseOutputFile = null
try {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--source') { const r = expectValue(args, i, '--source'); source = r.value; i = r.nextIndex }
    else if (args[i] === '--run') { const r = expectValue(args, i, '--run'); runKey = r.value; i = r.nextIndex }
    else if (args[i] === '--fuse-output') { const r = expectValue(args, i, '--fuse-output'); fuseOutputFile = r.value; i = r.nextIndex }
  }
} catch (err) {
  if (err instanceof RequiredValueError) {
    console.error(err.message)
    process.exit(err.exitCode)
  }
  throw err
}
if (!source || !runKey) { console.error('Error: --source and --run required'); usage(); process.exit(2) }

const sourceKey = `${source}/${runKey}`
const catalog = loadCatalogEntries(knowledgeDir)
// Item 3.6 (ADR 0025 incident note): a capability-matrix-tagged entry must never be
// selected as the fuse target NOR as a duplicate-to-archive — even when it is the
// oldest same-source match, which is exactly the shape of the original incident.
const matches = catalog
  .filter(e => e.source === sourceKey && e.status !== 'reviewed' && !isCapabilityMatrixEntry(e))
  .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))

// --fuse-output resume path: apply LLM fuse output
if (fuseOutputFile) {
  if (!existsSync(fuseOutputFile)) { console.error(`Missing --fuse-output ${fuseOutputFile}`); process.exit(1) }
  const manifestPath = join(dirname(fuseOutputFile), 'spawn_manifest_fuse.json')
  if (!existsSync(manifestPath)) {
    console.error(`Missing manifest at ${manifestPath} (expected alongside --fuse-output)`)
    process.exit(1)
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const fusedLlmOutput = readFileSync(fuseOutputFile, 'utf8')
  const result = await writeFusedArticle({
    knowledgeDir,
    target: manifest._target,
    fusedLlmOutput,
    sourcesToArchive: manifest._archives,
  })
  if (result.error) { console.error(`[fuse] ${result.error}`); process.exit(1) }
  console.log(`[fuse] Wrote ${result.articlePath}`)
  for (const a of result.archived) console.log(`[fuse] Archived ${a}`)
  console.log('[fuse] Next: bash skills/strategy-knowledge/scripts/run.sh reindex')
  process.exit(0)
}

// No duplicates: nothing to do
if (matches.length < 2) {
  console.log(`[fuse] no duplicates for source=${sourceKey}; nothing to do.`)
  process.exit(0)
}

// Emit path: build fuse manifest
const target = matches[0]
const duplicates = matches.slice(1)

const readArticle = (slug, type) => readFileSync(join(knowledgeDir, type, `${slug}.md`), 'utf8')
const existingArticle = readArticle(target.slug, target.type)
const othersBlock = duplicates.map(d => `### Article: ${d.slug}\n\n${readArticle(d.slug, d.type)}`).join('\n\n---\n\n')

const nowIso = new Date().toISOString()
const fusePrompt = buildFuseCompilePrompt({
  existingArticle, newRawContent: othersBlock, target, source: sourceKey, runKey, nowIso,
})

const rawRunDir = join(knowledgeDir, 'raw', source, runKey)
mkdirSync(rawRunDir, { recursive: true })
const outFile = join(rawRunDir, 'llm_fuse_output.md')
const manifest = {
  ...buildFuseManifest({ source, runKey, prompt: fusePrompt, outputFile: outFile }),
  _target: { slug: target.slug, type: target.type },
  _archives: duplicates.map(d => ({ slug: d.slug, type: d.type })),
}
const manifestPath = join(rawRunDir, 'spawn_manifest_fuse.json')
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
console.log(`SPAWN_MANIFEST_FUSE: ${manifestPath}`)
process.exit(0)
