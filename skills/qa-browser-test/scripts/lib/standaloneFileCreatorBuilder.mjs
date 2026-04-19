// Pure: build subagent prompt for Stage 6 standalone file creation.
//
// The qa-standalone-file-creator subagent receives a single file entry from
// objects_to_create.json and writes the file to the specified target_path.

import { join } from 'node:path'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'

/**
 * Pure: build the prompt for the qa-standalone-file-creator subagent.
 *
 * @param {object} fileEntry  - Entry from objects_to_create.json standalone_files[]
 * @param {string} runDir     - Absolute path to the run directory
 * @returns {string} Prompt for the subagent
 */
export function buildStandaloneFileCreatorPrompt(fileEntry, runDir) {
  const absolutePath = join(runDir, fileEntry.target_path)
  const specJson = JSON.stringify(fileEntry.creation_spec || {}, null, 2)

  return `You are a test data file creator. Create the file described below and write it to the exact path specified.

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
7. Write ONLY the file content — no markdown, no commentary.

${USAGE_REPORTING_INSTRUCTION}
`
}

/**
 * Pure: build a spawn manifest entry for one standalone file creator subagent.
 *
 * @param {object} fileEntry  - Entry from objects_to_create.json standalone_files[]
 * @param {string} runDir     - Absolute path to the run directory
 * @param {number} index      - 0-based index (used for label)
 * @returns {object} Single openclaw request object
 */
export function buildStandaloneFileCreatorRequest(fileEntry, runDir, index) {
  const prompt = buildStandaloneFileCreatorPrompt(fileEntry, runDir)
  return {
    openclaw: {
      agentName: 'qa-standalone-file-creator',
      args: {
        label: `create-file-${index + 1}-${fileEntry.name}`,
        task: prompt,
        output_file: join(runDir, fileEntry.target_path),
        output_format: 'text',
      },
    },
  }
}
