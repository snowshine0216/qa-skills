import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'

export function buildFuseManifest({ source, runKey, prompt, outputFile }) {
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'qa-wiki-compiler',
        args: {
          label: `wiki-fuse-${source}-${runKey}`,
          task: prompt,
          output_file: outputFile,
          output_format: 'markdown',
        },
      }),
    ],
  }
}
