import { join } from 'node:path'
import { buildPreamble } from './strategyTestPreamble.mjs'
import { objectContainerDir, unitResultPath, unitUsagePath, unitScreenshotsDir } from './unitContainer.mjs'
import { screenshotBlock } from './unitPromptBlocks.mjs'
import { deriveSessionName } from './sessionName.mjs'
import { buildSessionBootstrapBlock } from './sessionBootstrap.mjs'

export function buildObjectCreatorPrompt(obj, runDir, opts = {}) {
  const { strategyTestRunDir, headless = true } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildObjectCreatorPrompt: strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const containerDir = objectContainerDir(runDir, obj.name)
  const outputFile = unitResultPath(containerDir)
  const objectsToCreatePath = join(runDir, 'objects_to_create.json')
  const envJson = JSON.stringify(obj.env_info || {}, null, 2)

  return `You are a test object creator. Create the object described below in the target application and write the result to the specified output file.

${preamble}

${buildSessionBootstrapBlock({ headless })}
## Object to Create

**Name:** ${obj.name}
**Type:** ${obj.object_type}
**Target Location:** ${obj.target_location}

## Creation Steps

${obj.creation_steps}

## Purpose

${obj.when_to_use || 'Required for test execution.'}

## Environment

\`\`\`json
${envJson}
\`\`\`

## Bookkeeping target

- Objects manifest: ${objectsToCreatePath}
- Output file (write your result here): ${outputFile}

${screenshotBlock()}

## Result format

On success, write JSON like:

\`\`\`json
{
  "object_name": "${obj.name}",
  "status": "created",
  "location": "<actual location or ID>",
  "started_at": "<ISO-8601>",
  "completed_at": "<ISO-8601>"
}
\`\`\`

On partial success (e.g., container created but components failed), write:

\`\`\`json
{
  "object_name": "${obj.name}",
  "status": "partial",
  "errors": [
    {
      "component": "<which component>",
      "code": "<error code or empty>",
      "message": "<short reason>",
      "screenshot": "objects/${obj.name}/screenshots/NNN-<slug>.png",
      "captured_at": "<ISO-8601>"
    }
  ],
  "started_at": "<ISO-8601>",
  "completed_at": "<ISO-8601>"
}
\`\`\`

On failure, use \`"status": "failed"\` with the same \`errors[]\` shape.
`
}

export function buildObjectCreatorRequest(obj, runDir, index, opts = {}) {
  const prompt = buildObjectCreatorPrompt(obj, runDir, opts)
  const containerDir = objectContainerDir(runDir, obj.name)
  return {
    openclaw: {
      agentName: 'qa-object-creator',
      args: {
        label: `create-object-${index + 1}-${obj.name}`,
        task: prompt,
        output_file: unitResultPath(containerDir),
        output_format: 'json',
      },
      env: {
        QA_BROWSER_SCREENSHOT_DIR: unitScreenshotsDir(containerDir),
        QA_BROWSER_USAGE_PATH: unitUsagePath(containerDir),
        QA_BROWSER_UNIT_ID: obj.name,
        QA_BROWSER_PW_SESSION: deriveSessionName(runDir),
      },
    },
  }
}
