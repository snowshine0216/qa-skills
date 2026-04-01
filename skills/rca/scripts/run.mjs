import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { getJiraConfig, loadDotenv, mergeConfig } from '../../../lib/env.mjs'
import { resolveSkillRunDir } from '../../../lib/output.mjs'
import { callBridge, detectBridge } from '../../../lib/spawn-bridge.mjs'
import { fetchRcaContext } from './lib/fetch-rca-context.mjs'
import { buildRcaPrompt } from './lib/build-rca-prompt.mjs'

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

  console.log(`[rca] Fetching context for ${issueKey}...`)
  const context = await fetchRcaContext(config, issueKey)

  const prCount = context.prUrls.length
  const commentCount = context.comments.length
  console.log(`[rca] Found ${commentCount} comments, ${prCount} PR(s)`)

  const outputDir = resolveSkillRunDir('rca', issueKey)
  await writeFile(resolve(outputDir, 'context.json'), JSON.stringify(context, null, 2))

  const prompt = buildRcaPrompt(context)
  const bridge = process.env.SPAWN_BRIDGE ?? detectBridge()
  console.log(`[rca] Calling bridge: ${bridge}`)

  const rcaFile = resolve(outputDir, 'rca.md')
  const runMeta = {
    issueKey,
    bridge,
    prCount,
    commentCount,
    generatedAt: new Date().toISOString(),
    outputFile: rcaFile,
  }
  await writeFile(resolve(outputDir, 'run.json'), JSON.stringify(runMeta, null, 2))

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
            output_file: 'rca.md',
            agentName: 'rca-writer',
          },
        },
      }],
    }
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2))
    console.log(`SPAWN_MANIFEST: ${manifestPath}`)
    process.exit(0)
  }

  const rca = await callBridge(prompt, { bridge })

  await writeFile(rcaFile, rca)

  console.log(`\n[rca] Done. Output: ${rcaFile}\n`)
  console.log(rca)
}

main().catch(err => {
  console.error(`[rca] Error: ${err.message}`)
  process.exit(1)
})
