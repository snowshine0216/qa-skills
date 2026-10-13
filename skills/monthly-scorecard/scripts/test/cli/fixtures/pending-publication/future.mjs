import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { setup } from '../../../../../../../lib/q4-workflow/tests/reporting/weekly/fixtures/accepted-preview.mjs'
import { request } from '../../../../../../../lib/q4-workflow/tests/reporting/monthly/fixtures/workflow.mjs'
import { runCli } from '../../../../lib/cli/workflow.mjs'
import { cliDependencies } from '../../../../lib/cli/io.mjs'
import { tree, retainReceipt } from './history.mjs'

export async function futureFixture() {
  const f = await setup(), directory = join(f.root, 'inputs'), input = join(directory, 'request.json')
  mkdirSync(directory)
  const dependencies = { ...cliDependencies({ fixtureRoot: f.root }), emit: () => {} }
  const execute = async argv => {
    const before = tree(f.root), startedAt = new Date().toISOString(), result = await runCli(argv, dependencies)
    retainReceipt({ boundary: 'runCli with real filesystem/store', argv, cwd: f.root, startedAt,
      endedAt: new Date().toISOString(), result, before, after: tree(f.root) })
    return result
  }
  const run = (mode, supplied) => {
    writeFileSync(input, JSON.stringify(supplied))
    return execute([mode, '--input', input])
  }
  const read = revision => execute(['read', '--id', 'monthly-fixture', ...(revision ? ['--revision', revision] : [])])
  return { ...f, dependencies, run, read, startRequest: request(f.inventoryRef) }
}
