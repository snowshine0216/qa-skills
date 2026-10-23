#!/usr/bin/env node
// CLI command: compile
// Two modes:
//   1. no --llm-output: build prompt + manifest, emit
//      SPAWN_MANIFEST: <path>, exit 0. The orchestrator dispatches qa-wiki-compiler
//      and re-runs us with --llm-output <file>.
//   2. --llm-output <file>: read the file, validate,
//      write the article. (Resume path.)

import { join, dirname, resolve } from 'node:path'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileFromLlmOutput, truncateRawContent, readRawFiles, loadCatalogSlugs, loadCatalogEntries, writeFusedArticle } from './articleCompiler.mjs'
import { ARTICLE_TYPES, isValidArticleType } from '../article-schema/articleFrontmatter.mjs'
import { buildCompilePrompt } from './compilePromptBuilder.mjs'
import { buildCompileManifest } from './compileManifestBuilder.mjs'
import { buildFuseManifest } from '../fuse/fuseManifestBuilder.mjs'
import { buildFuseCompilePrompt } from '../fuse/fusePromptBuilder.mjs'
import { expectValue, RequiredValueError } from '../cli-argparse/expectValue.mjs'
import { isCapabilityMatrixEntry } from '../capability-guard/capabilityMatrixGuard.mjs'

import { QA_PLANS_RUN } from '../ingest/qaPlansSource.mjs'

const JIRA_KEY_REGEX = /^[A-Z][A-Z0-9]+-\d+$/
// T13-07 (R4 G1=A): an RCA is compiled one collected revision at a time, raw/rca/<KEY>/<commentId>/.
const RCA_SOURCE = 'rca'
const RCA_REVISION_REGEX = /^[A-Z][A-Z0-9]+-\d+\/[1-9]\d{0,19}$/
const __dirname = dirname(fileURLToPath(import.meta.url))

function usage() {
  console.log('Usage: cmd-compile.mjs <knowledge-dir> --source <skill> --run <key> [--target <type>] [--llm-output <file>]')
  console.log('')
  console.log('Modes:')
  console.log('  (no --llm-output): emit a qa-wiki-compiler spawn manifest, exit 0')
  console.log('  --llm-output <file>: validate the subagent output and write the article')
  console.log('')
  console.log('Options:')
  console.log('  --target <type>   Optional write-target gate: one of domain, operational, cross_functional.')
  console.log('                    --target cross_functional is REJECTED (exit 2); that namespace is owned')
  console.log('                    by qa-plan-gap-miner (see ADR-0001).')
}

const knowledgeDir = process.argv[2]
if (!knowledgeDir || process.argv.includes('--help') || process.argv.includes('-h')) {
  usage()
  process.exit(process.argv.includes('--help') || process.argv.includes('-h') ? 0 : 1)
}

const args = process.argv.slice(3)
let source = null, runKey = null, llmOutputFile = null, fuseOutputFile = null, target = null
try {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--source') { const r = expectValue(args, i, '--source'); source = r.value; i = r.nextIndex }
    else if (args[i] === '--run') { const r = expectValue(args, i, '--run'); runKey = r.value; i = r.nextIndex }
    else if (args[i] === '--llm-output') { const r = expectValue(args, i, '--llm-output'); llmOutputFile = r.value; i = r.nextIndex }
    else if (args[i] === '--fuse-output') { const r = expectValue(args, i, '--fuse-output'); fuseOutputFile = r.value; i = r.nextIndex }
    else if (args[i] === '--target') { const r = expectValue(args, i, '--target'); target = r.value; i = r.nextIndex }
  }
} catch (err) {
  if (err instanceof RequiredValueError) {
    console.error(err.message)
    process.exit(err.exitCode)
  }
  throw err
}

if (!source || !runKey) {
  console.error('Error: --source and --run are required')
  usage()
  process.exit(2)
}
if (source === RCA_SOURCE && JIRA_KEY_REGEX.test(runKey)) {
  // A bare key would compile the key dir, which holds no RCA text (review B1).
  console.error(`Error: --source rca needs --run <KEY>/<commentId> (a collected revision under raw/rca/${runKey}/).`)
  process.exit(1)
}
const isValidRun = source === 'qa-plans' ? QA_PLANS_RUN.test(runKey)
  : source === RCA_SOURCE ? RCA_REVISION_REGEX.test(runKey) : JIRA_KEY_REGEX.test(runKey)
if (!isValidRun) {
  console.error(`Error: invalid run key '${runKey}'. Expected Jira key format${source === RCA_SOURCE ? ' <KEY>/<commentId>' : ''}.`)
  process.exit(2)
}

// AC-CC-1..6: --target gate. Validates the flag and rejects writes into cross_functional/.
// The flag is consumed here and NOT passed through to runOrchestratorEmit() — see OQ-2.
if (target !== null) {
  if (!isValidArticleType(target)) {
    console.error(`Error: --target must be one of ${ARTICLE_TYPES.join(', ')}`)
    process.exit(2)
  }
  if (target === 'cross_functional') {
    console.error('Error: --target cross_functional is not writable via compile. The cross_functional namespace is owned by qa-plan-gap-miner (see ADR-0001).')
    process.exit(2)
  }
  // target === 'domain' or 'operational' → no behavior change today; gate-only per OQ-2.
}

const rawDir = join(knowledgeDir, 'raw')

async function runOrchestratorEmit() {
  const rawRunDir = join(rawDir, source, runKey)
  if (!existsSync(rawRunDir)) {
    console.error(`Error: raw directory not found at ${rawRunDir}. Run 'collect' first.`)
    process.exit(1)
  }
  const rawContent = truncateRawContent(readRawFiles(rawRunDir, { source }))
  const catalogSlugs = loadCatalogSlugs(knowledgeDir)
  const nowIso = new Date().toISOString()
  const prompt = buildCompilePrompt(source, runKey, rawContent, catalogSlugs, nowIso)
  const outputFile = join(rawRunDir, 'llm_compile_output.md')
  const manifest = buildCompileManifest({ source, runKey, prompt, outputFile })
  const manifestPath = join(rawRunDir, 'spawn_manifest_compile.json')
  mkdirSync(dirname(manifestPath), { recursive: true })
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}

async function runOrchestratorResume() {
  // Path 1: --fuse-output provided (resume-after-fuse)
  if (fuseOutputFile) {
    if (!existsSync(fuseOutputFile)) {
      console.error(`Error: --fuse-output file not found at ${fuseOutputFile}`)
      process.exit(1)
    }
    const fuseOutput = readFileSync(fuseOutputFile, 'utf8')
    const manifestPath = join(dirname(fuseOutputFile), 'spawn_manifest_fuse.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const target = manifest._target
    const archives = manifest._archives || []
    const result = await writeFusedArticle({
      knowledgeDir, target, fusedLlmOutput: fuseOutput, sourcesToArchive: archives,
    })
    if (result.error) {
      console.error(`[compile] Fuse error: ${result.error}`)
      process.exit(1)
    }
    console.log(`[compile] Fused article written: ${result.articlePath.replace(knowledgeDir + '/', 'knowledge/')}`)
    if (result.archived?.length) {
      for (const path of result.archived) console.log(`[compile] Archived: ${path}`)
    }
    console.log('[compile] Next: bash skills/strategy-knowledge/scripts/run.sh reindex')
    return
  }

  // Path 2: --llm-output provided (resume-after-compile)
  if (!existsSync(llmOutputFile)) {
    console.error(`Error: --llm-output file not found at ${llmOutputFile}`)
    process.exit(1)
  }
  const llmOutput = readFileSync(llmOutputFile, 'utf8')
  const result = await compileFromLlmOutput({ source, runKey, llmOutput, knowledgeDir })
  if (result.warnings?.length) {
    for (const w of result.warnings) console.warn(`[compile] Warning: ${w}`)
  }
  if (result.error) {
    console.error(`[compile] Error: ${result.error}`)
    if (result.retryCommand) console.error(`[compile] Retry: ${result.retryCommand}`)
    process.exit(1)
  }
  if (result.needsFuse) {
    const nowIso = new Date().toISOString()
    const newRawContent = readFileSync(llmOutputFile, 'utf8')
    const fusePrompt = buildFuseCompilePrompt({
      existingArticle: result.existingArticle,
      newRawContent,
      target: result.target,
      source: `${source}/${runKey}`,
      runKey,
      nowIso,
    })
    const rawRunDir = join(knowledgeDir, 'raw', source, runKey)
    mkdirSync(rawRunDir, { recursive: true })
    const fuseOutFile = join(rawRunDir, 'llm_fuse_output.md')
    const sourceKey = `${source}/${runKey}`
    const catalogEntries = loadCatalogEntries(knowledgeDir)
    // Item 3.6 (ADR 0025 incident note): a capability-matrix-tagged entry must never
    // be swept into the archive list, even if it happens to share this run's source
    // key — the fused-write boundary in articleCompiler.mjs re-checks this
    // independently, but the archive list itself must not offer it up in the first place.
    const archiveEntries = catalogEntries
      .filter(e => e.source === sourceKey && e.status !== 'reviewed' && e.slug !== result.target.slug && !isCapabilityMatrixEntry(e))
      .map(e => ({ slug: e.slug, type: e.type }))
    const fuseManifest = {
      ...buildFuseManifest({ source, runKey, prompt: fusePrompt, outputFile: fuseOutFile }),
      _target: { slug: result.target.slug, type: result.target.type },
      _archives: archiveEntries,
    }
    const fuseManifestPath = join(rawRunDir, 'spawn_manifest_fuse.json')
    writeFileSync(fuseManifestPath, JSON.stringify(fuseManifest, null, 2))
    console.log(`SPAWN_MANIFEST_FUSE: ${fuseManifestPath}`)
    return
  }
  console.log(`[compile] Article written: ${result.articlePath.replace(knowledgeDir + '/', 'knowledge/')}`)
  console.log('[compile] Status: draft — review before promoting to reviewed')
  console.log('[compile] Next step: run reindex to update the catalog')
  console.log('  bash skills/strategy-knowledge/scripts/run.sh reindex')
}

// Dispatch is a subagent dispatch, always: emit a manifest, then resume with the
// subagent's output file. The third branch this used to carry ran the compile
// in-process against a local LLM CLI and is gone (CLAUDE.md "Spawn Bridge").
if (llmOutputFile || fuseOutputFile) {
  await runOrchestratorResume()
} else {
  await runOrchestratorEmit()
}
