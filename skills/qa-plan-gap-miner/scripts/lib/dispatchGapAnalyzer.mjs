// I/O at edge: read input files; build prompt + manifest; write manifest and _meta.json;
// log SPAWN_MANIFEST: <path>. No LLM dispatch here — orchestrator handles it.
// AC-P1-3..6. Manifest emit is the same under SUBAGENT_RUNTIME=copilot OR claude (OQ-5).
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { buildGapMinerPrompt } from './buildGapMinerPrompt.mjs'
import { buildGapMinerManifest } from './buildGapMinerManifest.mjs'

export function dispatchGapAnalyzer({ issueKey, planPath, defectsPath, ledgerPath, knowledgeDir, existingPatterns, runDir }) {
  const planMarkdown = readFileSync(planPath, 'utf8')
  const defectsMarkdown = readFileSync(defectsPath, 'utf8')
  const ledgerMarkdown = ledgerPath && existsSafe(ledgerPath) ? readFileSync(ledgerPath, 'utf8') : null
  const outputFile = join(runDir, 'gap_findings.json')
  const prompt = buildGapMinerPrompt({
    issueKey, planMarkdown, defectsMarkdown, ledgerMarkdown, existingPatterns, outputFile,
  })
  const manifest = buildGapMinerManifest({ issueKey, outputFile, prompt })
  const manifestPath = join(runDir, 'spawn_manifest_gap_miner.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))

  const subagentRuntime = process.env.SUBAGENT_RUNTIME || 'copilot'
  const meta = {
    subagent_runtime: subagentRuntime,
    agent_name: 'qa-gap-analyzer',
    model: 'opus',
    manifest_path: manifestPath,
    expected_output: outputFile,
    input_byte_counts: {
      plan_md: statSync(planPath).size,
      defects_md: statSync(defectsPath).size,
      ledger_md: ledgerMarkdown != null ? statSync(ledgerPath).size : null,
    },
    existing_pattern_count: existingPatterns.length,
  }
  writeFileSync(join(runDir, '_meta.json'), JSON.stringify(meta, null, 2))
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  if (subagentRuntime === 'claude') {
    console.log(`Note: SUBAGENT_RUNTIME=claude detected — parent must invoke the Agent tool with this manifest's task; output should land at ${outputFile}.`)
  }
}

function existsSafe(p) {
  try { statSync(p); return true } catch (err) {
    if (err && err.code !== 'ENOENT') {
      console.warn(`[gap-miner] cannot stat ${p}: ${err.code || err.message}; treating as absent`)
    }
    return false
  }
}
