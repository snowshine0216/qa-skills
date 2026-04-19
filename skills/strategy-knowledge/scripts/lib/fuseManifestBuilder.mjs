export function buildFuseManifest({ source, runKey, prompt, outputFile }) {
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-wiki-compiler',
          args: {
            label: `wiki-fuse-${source}-${runKey}`,
            task: prompt,
            output_file: outputFile,
            output_format: 'markdown',
          },
        },
      },
    ],
  }
}
