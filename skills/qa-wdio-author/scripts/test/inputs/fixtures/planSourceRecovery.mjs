import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { consumePlanSource } from '../../../lib/inputs/planSource.mjs'

export const SOURCE_TEXT = 'CASE-01: Open a report; expect its saved title.\n'

export async function materializedPlan() {
  const dir = await mkdtemp(join(tmpdir(), 'wdio-plan-recovery-'))
  const path = join(dir, 'original.md')
  const runDir = join(dir, 'run')
  await writeFile(path, SOURCE_TEXT)
  const args = { task: {}, path, runDir }
  const source = await consumePlanSource(args)
  if (source.errors.length) throw new Error(source.errors.join('\n'))
  return { dir, args, input: source.input, manifest: join(runDir, 'context', 'plan_source.json') }
}

export async function frozenBytes(fixture) {
  return Promise.all([fixture.manifest, fixture.input.original_snapshot, fixture.input.text_path]
    .map(path => readFile(path)))
}
