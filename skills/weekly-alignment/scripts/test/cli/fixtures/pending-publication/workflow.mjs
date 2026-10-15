import { cpSync, mkdtempSync, realpathSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../../test-support/childTimeouts.mjs'
import { tree, retainReceipt } from '../../../../../../monthly-scorecard/scripts/test/cli/fixtures/pending-publication/history.mjs'
import { setup, request } from '../../../../../../../lib/q4-workflow/tests/reporting/weekly/fixtures/accepted-preview.mjs'
import { cliDependencies } from '../../../../lib/cli/io.mjs'
import { runCli } from '../../../../lib/cli/workflow.mjs'

export { tree }
export const id = 'weekly-fixture'
export const revision = 'revision-a10d9bae3025e2a1343d4af18439af2ad6af8ba05b98eaa724e32e35a93d42b7'
export const digest = '7a150597a8642d5252dfa8a84904df30ce2ef2aa7f42d0cf2fad91cfa314614c'
const bin = fileURLToPath(new URL('../../../../../../../bin/qa-skills', import.meta.url))
export function historicalFixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'q4-weekly-history-'))), records = join(root, 'records')
  cpSync(fileURLToPath(new URL('./ac8/records/', import.meta.url)), records, { recursive: true })
  return { root, records, publication: join(records, 'authoring', id, revision),
    input: join(records, 'inputs/request.json'), cleanup: () => rmSync(root, { recursive: true, force: true }) }
}
export function invoke(f, args, input) {
  const path = join(f.root, 'input.json')
  if (input !== undefined) writeFileSync(path, JSON.stringify(input))
  const before = tree(f.records), startedAt = new Date().toISOString()
  const argv = [bin, 'run', 'weekly-alignment', ...args, ...(input === undefined ? [] : ['--input', path]), '--fixture-root', f.records]
  const child = spawnSync('bash', argv, { cwd: f.root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, CI: '1', QA_SKILLS_TELEMETRY: 'off', QA_SKILLS_QUIET: '1' } })
  const result = JSON.parse(child.stdout.trim().split('\n').at(-1) || '{}')
  const receipt = { argv: ['bash', ...argv], cwd: f.root, startedAt, endedAt: new Date().toISOString(),
    exit: child.status, result, stderr: child.stderr, before, after: tree(f.records) }
  retainReceipt(receipt)
  return receipt
}
export async function futureFixture() {
  const f = await setup(), directory = join(f.root, 'inputs'), input = join(directory, 'request.json')
  mkdirSync(directory)
  const dependencies = { ...cliDependencies({ fixtureRoot: f.root }), emit: () => {} }
  const execute = async argv => {
    const before = tree(f.root), startedAt = new Date().toISOString(), result = await runCli(argv, dependencies)
    retainReceipt({ boundary: 'weekly runCli with real filesystem/store', argv, cwd: f.root, startedAt,
      endedAt: new Date().toISOString(), result, before, after: tree(f.root) })
    return result
  }
  const run = (mode, supplied) => { writeFileSync(input, JSON.stringify(supplied)); return execute([mode, '--input', input]) }
  const read = selected => execute(['read', '--id', id, ...(selected ? ['--revision', selected] : [])])
  return { ...f, dependencies, run, read, startRequest: request(f.inventoryRef) }
}
