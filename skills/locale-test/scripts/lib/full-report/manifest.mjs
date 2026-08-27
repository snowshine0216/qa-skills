import { join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { buildConsolidatedSummaryPrompt, buildLocaleSummaryPrompt } from './prompts.mjs'

function summaryRequest({ label, task, outputFile }) {
  return buildDispatchRequest({
    agentName: 'locale-summary-generator',
    args: {
      label,
      task,
      mode: 'run',
      runtime: 'subagent',
      output_file: outputFile,
      output_format: 'markdown',
    },
  })
}

function localeRequest(artifact, outputDir) {
  const outputFile = join(outputDir, artifact.locale, 'summary.md')
  return summaryRequest({
    label: `locale-test-full-summary-${artifact.locale}`,
    task: buildLocaleSummaryPrompt(artifact, outputFile),
    outputFile,
  })
}

export function buildFullSummaryManifest({ artifacts, outputDir }) {
  const finalOutput = join(outputDir, 'summary.md')
  return {
    sequential: true,
    requests: [
      ...artifacts.map(artifact => localeRequest(artifact, outputDir)),
      summaryRequest({
        label: 'locale-test-full-summary',
        task: buildConsolidatedSummaryPrompt(artifacts, outputDir),
        outputFile: finalOutput,
      }),
    ],
  }
}
