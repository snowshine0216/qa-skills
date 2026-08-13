import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { getJiraConfig, loadDotenv, mergeConfig } from '../../../lib/env.mjs'
import { resolveSkillRunDir } from '../../../lib/output.mjs'
import { buildDispatchRequest } from '../../../lib/dispatchEnvelope.mjs'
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

  const rcaFile = resolve(outputDir, 'rca.md')
  const runMeta = {
    issueKey,
    prCount,
    commentCount,
    generatedAt: new Date().toISOString(),
    outputFile: rcaFile,
  }
  await writeFile(resolve(outputDir, 'run.json'), JSON.stringify(runMeta, null, 2))

  // The rca-writer subagent writes rca.md; the orchestrating agent dispatches
  // it. There is no in-process alternative (CLAUDE.md "Spawn Bridge").
  const manifestPath = resolve(outputDir, 'spawn_manifest.json')
  const manifest = {
    requests: [
      buildDispatchRequest({
        args: {
          task: prompt,
          label: issueKey,
          mode: 'run',
          runtime: 'subagent',
          output_file: 'rca.md',
          agentName: 'rca-writer',
        },
      }),
    ],
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2))
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}

main().catch(err => {
  console.error(`[rca] Error: ${err.message}`)
  process.exit(1)
})
