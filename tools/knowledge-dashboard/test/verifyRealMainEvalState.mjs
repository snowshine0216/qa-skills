import { lstat, mkdir, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'

const option = (args, name) => {
  const index = args.indexOf(name)
  return index === -1 ? null : args[index + 1]
}

export async function probeMainEvaluationState({ mainRoot }) {
  const evaluationRoot = resolveAuthoritativeOutputPath(mainRoot, 'knowledge-corpus')
  let entries = []
  let before = null
  try {
    before = await lstat(evaluationRoot)
    if (!before.isDirectory()) throw new Error('Evaluation root exists but is not a directory')
    entries = await readdir(evaluationRoot)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const state = before ? entries.length ? 'non-empty' : 'empty' : 'absent'
  return {
    schema_version: 1,
    state,
    entry_count: entries.length,
    entries: entries.toSorted(),
    main_root: mainRoot,
    output_root: resolveAuthoritativeOutputPath(mainRoot),
    evaluation_root: evaluationRoot,
    evaluation_root_created: false,
  }
}

async function main(args) {
  const expected = option(args, '--expect') ?? 'absent'
  const evidence = option(args, '--evidence')
  if (!evidence) throw new Error('--evidence is required')
  const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
  const result = { ...await probeMainEvaluationState({ mainRoot }), checked_at: new Date().toISOString() }
  if (result.state !== expected) throw new Error(`Expected evaluation root ${expected}, found ${result.state}`)
  const evidencePath = resolveAuthoritativeOutputPath(mainRoot, 'verification', evidence)
  await mkdir(dirname(evidencePath), { recursive: true })
  await writeFile(evidencePath, `${JSON.stringify(result, null, 2)}\n`)
  console.log(JSON.stringify({ ...result, evidence: evidencePath }, null, 2))
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1 })
}
