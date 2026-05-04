import { join } from 'node:path'
import { buildPreamble } from './strategyTestPreamble.mjs'
import { objectContainerDir, unitResultPath, unitUsagePath, unitScreenshotsDir } from './unitContainer.mjs'

function screenshotBlock() {
  return `## Screenshot Location

All screenshots MUST be written under \`$QA_BROWSER_SCREENSHOT_DIR\` with a 3-digit prefix and a kebab-case slug:

\`\`\`
$QA_BROWSER_SCREENSHOT_DIR/001-login.png
$QA_BROWSER_SCREENSHOT_DIR/002-add-data.png
\`\`\`

Pass the full absolute path to every \`playwright-cli screenshot --filename=...\` call. Strays at the run-dir root will be swept into your unit's screenshots folder by the orchestrator's audit, but do NOT rely on the audit — write to \`$QA_BROWSER_SCREENSHOT_DIR\` directly.`
}

function usageSidecarBlock() {
  return `## Usage Sidecar

As your **final filesystem action**, write \`$QA_BROWSER_USAGE_PATH\` with the JSON shape:

\`\`\`json
{
  "agent": "qa-object-creator",
  "object_name": "$QA_BROWSER_UNIT_ID",
  "input_tokens": <int>,
  "output_tokens": <int>,
  "cache_read_tokens": <int>,
  "cache_creation_tokens": <int>,
  "tool_uses": <int>,
  "duration_ms": <int>,
  "model": "<model id>"
}
\`\`\`

Use 0 for any field you cannot determine. Do NOT append a \`## Usage\` markdown block — the run usage aggregator reads the sidecar.`
}

export function buildObjectCreatorPrompt(obj, runDir, opts = {}) {
  const { strategyTestRunDir } = opts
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

${usageSidecarBlock()}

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
      },
    },
  }
}
