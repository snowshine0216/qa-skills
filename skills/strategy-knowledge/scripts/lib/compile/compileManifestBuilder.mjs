// Pure: build the spawn manifest the orchestrator dispatches to qa-wiki-compiler.
// Subagent reads its prompt (which embeds raw QA output + catalog slugs) and writes
// a single markdown article body to outputFile. cmd-compile.mjs picks the file up
// on --resume and feeds it to compileFromLlmOutput.

import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'

export function buildCompileManifest({ source, runKey, prompt, outputFile }) {
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'qa-wiki-compiler',
        args: {
          label: `wiki-compile-${source}-${runKey}`,
          task: prompt,
          output_file: outputFile,
          output_format: 'markdown',
        },
      }),
    ],
  }
}
