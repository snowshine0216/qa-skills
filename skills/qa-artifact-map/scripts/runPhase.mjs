#!/usr/bin/env node
// skills/qa-artifact-map/scripts/runPhase.mjs
//
// CLI dispatcher modeled on skills/qa-plan-gap-miner/scripts/runPhase.mjs.
// Every invocation always runs the full deterministic pipeline
// (walk -> classify -> status -> summary -> legend -> render) and writes
// artifact_map_<issueKey>.xlsx directly into the mapped output folder — the
// same folder walk.mjs's SELF_OUTPUT_XLSX_RE / RUN_STATE_SIDECAR exclusions
// already assume it lives in (Task 1). `--no-summary` stops right after that
// render, with no run-state sidecar and no manifest ever written. Otherwise:
// if the narrative sidecar (.qa-artifact-map-narrative.json, also written
// directly into the mapped folder) already exists and parses to a plain
// object, it is merged into the re-rendered workbook and the run-state is
// marked 'complete'; otherwise a fresh render happens with narrative: null,
// the summarizer subagent is dispatched (spawn manifest written to a SEPARATE
// output/qa-artifact-map/<target.id>-<issueKey>-<folder-hash>/ scratch dir,
// namespaced by target and canonical folder path — see
// dispatchSummarizer.mjs's header comment for why that must not be the mapped
// folder itself), and the run-state is marked 'manifest_emitted'.
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { resolveInputs } from './lib/resolveInputs.mjs'
import { walkOutputFolder } from './lib/walk.mjs'
import { classifyAll } from './lib/classify.mjs'
import { deriveStatus } from './lib/status.mjs'
import { buildLegendRows } from './lib/legend.mjs'
import { computeRunSummary } from './lib/runSummaryCompute.mjs'
import { buildWorkbook, writeWorkbookAtomic } from './lib/render.mjs'
import { ensureRunState, markPhase } from './lib/runState.mjs'
import { dispatchSummarizer } from './lib/dispatchSummarizer.mjs'
import { readNarrativeSidecar } from './lib/narrativeSidecar.mjs'
import { outputFolderIdentity, snapshotDigest } from './lib/snapshotIdentity.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { buildSkillRunPath } from '../../../lib/output.mjs'
import qaPlanOrchestratorTarget from '../targets/qa-plan-orchestrator.mjs'
import qaBrowserTestTarget from '../targets/qa-browser-test.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const TARGETS = [qaPlanOrchestratorTarget, qaBrowserTestTarget]

// Must match walk.mjs's NARRATIVE_SIDECAR literal exactly — see that file's
// header comment for why it is excluded from the next walk pass.
const NARRATIVE_SIDECAR_FILENAME = '.qa-artifact-map-narrative.json'

// Pure-ish aggregation of the deterministic pipeline's five stages, given
// already-resolved inputs. No LLM, no narrative — that is layered on above.
async function runDeterministicPipeline(outputFolderAbsPath, target) {
  const fileRows = await walkOutputFolder(outputFolderAbsPath)
  const allRelPaths = fileRows.map((row) => row.relPath)
  const classifiedRows = classifyAll(fileRows, target, new Map()).map((row) => ({
    ...row,
    status: deriveStatus(row.relPath, allRelPaths),
  }))
  const legendRows = buildLegendRows(target, classifiedRows)
  const summary = computeRunSummary(classifiedRows, target)
  return { classifiedRows, legendRows, summary }
}

function resolveRepoRoot() {
  return process.env.QA_ARTIFACT_MAP_REPO_ROOT
    ?? execFileSync('git', ['-C', SCRIPT_DIR, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
}

async function main() {
  const { outputFolderAbsPath, target, noSummary, issueKey } = resolveInputs(process.argv.slice(2), { targets: TARGETS })

  const { classifiedRows, legendRows, summary } = await runDeterministicPipeline(outputFolderAbsPath, target)
  const inputDigest = snapshotDigest(classifiedRows)
  const destPath = join(outputFolderAbsPath, `artifact_map_${issueKey}.xlsx`)

  if (noSummary) {
    const workbook = buildWorkbook({ legendRows, mapRows: classifiedRows, summary, narrative: null })
    await writeWorkbookAtomic(workbook, destPath)
    console.log(`[render] wrote ${destPath} (--no-summary; narrative dispatch skipped)`)
    return
  }

  ensureRunState({ outputFolderAbsPath, target, issueKey, inputDigest })

  const narrativePath = join(outputFolderAbsPath, NARRATIVE_SIDECAR_FILENAME)
  const { present, narrative } = await readNarrativeSidecar(narrativePath, inputDigest)

  if (present) {
    const workbook = buildWorkbook({ legendRows, mapRows: classifiedRows, summary, narrative })
    await writeWorkbookAtomic(workbook, destPath)
    markPhase(outputFolderAbsPath, 'narrative', 'complete')
    console.log(`[render] wrote ${destPath} (narrative merged from ${narrativePath})`)
    return
  }

  const workbook = buildWorkbook({ legendRows, mapRows: classifiedRows, summary, narrative: null })
  await writeWorkbookAtomic(workbook, destPath)

  const repoRoot = resolveRepoRoot()
  // Namespaced by target.id, issueKey, and canonical folder identity: this
  // skill's own dual-target design means a qa-plan-orchestrator run and a
  // qa-browser-test run for the same feature commonly share the identical
  // Jira key (e.g. BCIN-8194 exists as both output/qa-plan-orchestrator/BCIN-8194
  // and output/qa-browser-test/BCIN-8194 in real usage) — keying on issueKey
  // alone would let a second dispatch silently clobber the first's still-
  // pending manifest/_meta.json in the shared scratch directory; the folder
  // identity also separates custom paths with the same target + basename.
  const folderId = outputFolderIdentity(outputFolderAbsPath)
  const dispatchRunDir = buildSkillRunPath(repoRoot, 'qa-artifact-map', `${target.id}-${issueKey}-${folderId}`)
  mkdirSync(dispatchRunDir, { recursive: true })
  dispatchSummarizer({
    issueKey,
    target,
    classifiedRows,
    outputFile: narrativePath,
    runDir: dispatchRunDir,
    inputDigest,
  })
  markPhase(outputFolderAbsPath, 'narrative', 'manifest_emitted')
  console.log(`[narrative] manifest emitted; awaiting subagent output at ${narrativePath}`)
}

if (isMainModule(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message)
    process.exit(err.exitCode ?? 1)
  })
}

export { runDeterministicPipeline }
