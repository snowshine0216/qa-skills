// skills/qa-artifact-map/scripts/lib/dispatchSummarizer.mjs
//
// I/O at edge: build the prompt + manifest from already-classified rows, write
// spawn_manifest_qa_artifact_map_summary.json + _meta.json into `runDir`, log
// SPAWN_MANIFEST: <path>. No LLM dispatch here — the orchestrator handles it.
// Modeled directly on
// skills/qa-plan-gap-miner/scripts/lib/dispatchGapAnalyzer.mjs.
//
// `runDir` is intentionally NOT the mapped output folder being analyzed (the
// caller passes a dedicated
// output/qa-artifact-map/<target.id>-<issueKey>-<folder-hash>/ directory,
// namespaced by target and canonical folder path) — writing these scratch
// files into the mapped folder
// itself would make them show up as spurious "unclassified" rows on the next
// walk/classify pass, the exact self-pollution problem walk.mjs's
// RUN_STATE_SIDECAR/NARRATIVE_SIDECAR exclusions exist to prevent for the
// run-state + narrative sidecars.
import { join } from 'node:path'
import { writeJsonAtomicSync } from '../../../../lib/json-io.mjs'
import { buildSummarizerPrompt } from './buildSummarizerPrompt.mjs'
import { buildSummarizerManifest } from './buildSummarizerManifest.mjs'

export function dispatchSummarizer({ issueKey, target, classifiedRows, outputFile, runDir, inputDigest }) {
  const rows = Array.isArray(classifiedRows) ? classifiedRows : []
  const prompt = buildSummarizerPrompt({ issueKey, target, classifiedRows: rows, outputFile, inputDigest })
  const manifest = buildSummarizerManifest({ issueKey, outputFile, prompt })
  const manifestPath = join(runDir, 'spawn_manifest_qa_artifact_map_summary.json')
  writeJsonAtomicSync(manifestPath, manifest)

  const subagentRuntime = process.env.SUBAGENT_RUNTIME || 'copilot'
  const meta = {
    subagent_runtime: subagentRuntime,
    agent_name: 'qa-artifact-map-summarizer',
    model: 'sonnet',
    manifest_path: manifestPath,
    expected_output: outputFile,
    input_digest: inputDigest,
    non_final_row_count: rows.filter((row) => row.status !== 'final').length,
    total_row_count: rows.length,
  }
  writeJsonAtomicSync(join(runDir, '_meta.json'), meta)
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  if (subagentRuntime === 'claude') {
    console.log(`Note: SUBAGENT_RUNTIME=claude detected — parent must invoke the Agent tool with this manifest's task; output should land at ${outputFile}.`)
  }
}
