// I/O at edge: read both plan files, build prompt + manifest, write manifest and _meta.json,
// log SPAWN_MANIFEST: <path>. No LLM dispatch here — orchestrator handles it.
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { buildPlanComparatorPrompt } from './buildPlanComparatorPrompt.mjs'
import { buildPlanComparatorManifest } from './buildPlanComparatorManifest.mjs'

export function dispatchPlanComparator({ planAPath, planBPath, labelA, labelB, runDir }) {
  const planAMarkdown = readFileSync(planAPath, 'utf8')
  const planBMarkdown = readFileSync(planBPath, 'utf8')
  const outputFile = join(runDir, 'plan_comparison.json')
  const prompt = buildPlanComparatorPrompt({
    labelA, labelB, planAMarkdown, planBMarkdown, outputFile,
  })
  const labelSlug = `${labelA}-vs-${labelB}`.replace(/[^A-Za-z0-9._-]+/g, '-')
  const manifest = buildPlanComparatorManifest({ label: labelSlug, outputFile, prompt })
  const manifestPath = join(runDir, 'spawn_manifest_plan_comparator.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))

  const subagentRuntime = process.env.SUBAGENT_RUNTIME || 'copilot'
  const meta = {
    subagent_runtime: subagentRuntime,
    agent_name: 'qa-plan-comparator',
    model: 'opus',
    manifest_path: manifestPath,
    expected_output: outputFile,
    input_byte_counts: {
      plan_a_md: statSync(planAPath).size,
      plan_b_md: statSync(planBPath).size,
    },
    plan_a_label: labelA,
    plan_b_label: labelB,
  }
  writeFileSync(join(runDir, '_meta.json'), JSON.stringify(meta, null, 2))
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  if (subagentRuntime === 'claude') {
    console.log(`Note: SUBAGENT_RUNTIME=claude detected — parent must invoke the Agent tool with this manifest's task; output should land at ${outputFile}.`)
  }
}
