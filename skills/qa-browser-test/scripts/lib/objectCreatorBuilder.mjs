// Pure: build the prompt and openclaw manifest for the qa-object-creator subagent.
//
// Stage 5 calls buildObjectCreatorRequest once per object entry in
// objects_to_create.json. The orchestrator dispatches them sequentially to avoid JSON write races.
// Unlike standaloneFileCreatorBuilder, this builder appends USAGE_REPORTING_INSTRUCTION
// so the subagent's JSON output includes a Usage block for cost tracking.

import { join } from 'node:path'
import { buildPreamble } from './strategyTestPreamble.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'

function objectResultPath(obj, runDir) {
  return join(runDir, `object_result_${obj.name}.json`)
}

export function buildObjectCreatorPrompt(obj, runDir, opts = {}) {
  const { strategyTestRunDir } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildObjectCreatorPrompt: strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const objectsToCreatePath = join(runDir, 'objects_to_create.json')
  const outputFile = objectResultPath(obj, runDir)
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

## Instructions

1. Follow the creation steps above to create the object in the target application.
2. Use the environment credentials provided above to authenticate.
3. After successful creation, write a JSON result to: ${outputFile}
4. The result JSON must include: { "name": "${obj.name}", "status": "created", "location": "<actual location>", "started_at": "<ISO-8601 when you began>", "completed_at": "<ISO-8601 when you finished>" }
5. If creation fails, write: { "name": "${obj.name}", "status": "failed", "error": "<reason>", "started_at": "<ISO-8601>", "completed_at": "<ISO-8601>" }

${USAGE_REPORTING_INSTRUCTION}`
}

export function buildObjectCreatorRequest(obj, runDir, index, opts = {}) {
  const prompt = buildObjectCreatorPrompt(obj, runDir, opts)
  const outputFile = objectResultPath(obj, runDir)
  return {
    openclaw: {
      agentName: 'qa-object-creator',
      args: {
        label: `create-object-${index + 1}-${obj.name}`,
        task: prompt,
        output_file: outputFile,
        output_format: 'json',
      },
    },
  }
}
