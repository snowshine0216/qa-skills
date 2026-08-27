// Pure: build the prompt and dispatch manifest for the qa-standalone-file-creator subagent.
//
// Stage 5 calls buildStandaloneFileCreatorRequest once per standalone_file entry in
// objects_to_create.json. Each call is independent; the orchestrator spawns them in parallel.

import { join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { stampDispatchAttempt } from '../dispatch-control/dispatchRequestIdentity.mjs'

export function buildStandaloneFileCreatorPrompt(fileEntry, runDir, opts = {}) {
  const { strategyTestRunDir } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildStandaloneFileCreatorPrompt: strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const absolutePath = join(runDir, fileEntry.target_path)
  const specJson = JSON.stringify(fileEntry.creation_spec || {}, null, 2)

  return `You are a test data file creator. Create the file described below and write it to the exact path specified.

${preamble}

## File to Create

**Name:** ${fileEntry.name}
**Format:** ${fileEntry.format || 'text'}
**Absolute path:** ${absolutePath}

## Content Specification

${specJson}

## Purpose

${fileEntry.when_to_use || 'Required for test execution.'}

## Instructions

1. Create the file content according to the specification above.
2. For CSV files: write header row + data rows, comma-separated.
3. For Excel (.xlsx) files: write CSV-compatible content (the test executor handles Excel imports).
4. For text files: write the specified content as plain text.
5. Write the file to the exact path: ${absolutePath}
6. The directory already exists; do not create it.
7. The file must contain raw content only — no markdown fences or commentary inside the data file.
`
}

export function buildStandaloneFileCreatorRequest(fileEntry, runDir, index, opts = {}) {
  const prompt = buildStandaloneFileCreatorPrompt(fileEntry, runDir, opts)
  const filePath = join(runDir, fileEntry.target_path)
  const usagePath = `${filePath}.usage.json`
  const generation = opts.generation ?? 1
  const request = {
    ...buildDispatchRequest({
    agentName: 'qa-standalone-file-creator',
    args: {
      label: `create-file-${index + 1}-${fileEntry.name}`,
      task: prompt,
      output_file: filePath,
      output_format: 'text',
    },
    env: {
      QA_BROWSER_USAGE_PATH: usagePath,
      QA_BROWSER_UNIT_ID: fileEntry.name,
    },
    }),
    generation,
  }
  return stampDispatchAttempt(request, {
    kind: 'standalone', unitId: fileEntry.name, generation, runDir,
  })
}
