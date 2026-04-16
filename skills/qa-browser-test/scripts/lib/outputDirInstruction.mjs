// Pure: build the output directory instruction for subagent prompts.
// Ensures subagents create the directory and write files using absolute paths.

export function buildOutputDirInstruction(outputDir) {
  if (!outputDir) throw new Error('outputDir is required')
  return `\nIMPORTANT: First run \`mkdir -p ${outputDir}\` via Bash to ensure the output directory exists. Write all output files to \`${outputDir}/\` using absolute paths.\n`
}
