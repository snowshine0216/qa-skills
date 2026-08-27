import { join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'

export function haltMarkdown(stage, structuredHalt) {
  return `# Halt — ${stage}\n\n\`\`\`\n${structuredHalt}\n\`\`\`\n`
}

export async function writeInputsHalt(runDir, structuredHalt) {
  await writeFileAtomic(join(runDir, 'halt_inputs.md'), haltMarkdown('inputs', structuredHalt))
}

export async function writeBindHalt(runDir, markdown) {
  await writeFileAtomic(join(runDir, 'halt_bind.md'), markdown)
}

export async function writePlanHalt(runDir, markdown) {
  await writeFileAtomic(join(runDir, 'halt_plan.md'), markdown)
}

export async function writeCiJobHalt(runDir, markdown) {
  await writeFileAtomic(join(runDir, 'halt_ci_job.md'), markdown)
}

export async function writeAnalyzeHalt(runDir, markdown) {
  await writeFileAtomic(join(runDir, 'halt_analyze.md'), markdown)
}
