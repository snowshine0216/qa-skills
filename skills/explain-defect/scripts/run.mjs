import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { getJiraConfig, loadDotenv, mergeConfig } from '../../../lib/env.mjs'
import { resolveSkillRunDir } from '../../../lib/output.mjs'
import { callBridge, detectBridge } from '../../../lib/spawn-bridge.mjs'
import { fetchDefectContext } from './lib/fetch-defect-context.mjs'
import { buildExplanationPrompt } from './lib/build-explanation-prompt.mjs'

async function main() {
  const rawInput = process.argv[2]
  if (!rawInput) {
    console.error('Usage: node run.mjs <ISSUE_KEY|jira_browse_url>')
    process.exit(1)
  }

  // Accept bare issue key or Jira browse URL
  const issueKey = rawInput.match(/\/browse\/([A-Za-z0-9]+-\d+)/)?.[1]?.toUpperCase()
    ?? rawInput.toUpperCase()

  const config = getJiraConfig(mergeConfig(process.env, loadDotenv()))

  console.log(`[explain-defect] Fetching context for ${issueKey}...`)
  const context = await fetchDefectContext(config, issueKey)

  const outputDir = resolveSkillRunDir('explain-defect', issueKey)
  await writeFile(resolve(outputDir, 'context.json'), JSON.stringify(context, null, 2))

  const prompt = buildExplanationPrompt(context)
  const bridge = process.env.SPAWN_BRIDGE ?? detectBridge()
  console.log(`[explain-defect] Calling bridge: ${bridge}`)

  const outputFile = resolve(outputDir, 'explanation.md')

  if (bridge === 'orchestrator') {
    const manifestPath = resolve(outputDir, 'spawn_manifest.json')
    const manifest = {
      requests: [{
        openclaw: {
          args: {
            task: prompt,
            label: issueKey,
            mode: 'run',
            runtime: 'subagent',
            output_file: 'explanation.md',
            agentName: 'explain-defect-writer',
          },
        },
      }],
    }
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2))
    console.log(`SPAWN_MANIFEST: ${manifestPath}`)
    process.exit(0)
  }

  const explanation = await callBridge(prompt, { bridge })

  await writeFile(outputFile, explanation)

  console.log(`\n[explain-defect] Done. Output: ${outputFile}\n`)
  console.log(explanation)
}

main().catch(err => {
  console.error(`[explain-defect] Error: ${err.message}`)
  process.exit(1)
})
