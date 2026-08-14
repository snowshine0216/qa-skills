import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import { required } from '../stage4/options.mjs'
import { writeJson } from '../stage4/persist.mjs'
import { runAssignmentCase } from './cases.mjs'

const empty = () => ({
  duplicateLogicalMovementCount: 0,
  duplicateCommentWriteCount: 0,
  staleFenceWriteCount: 0,
  unreconciledSuccessCount: 0,
})

const add = (left, right) => Object.fromEntries(
  Object.keys(left).map((key) => [key, left[key] + (right[key] ?? 0)]),
)

const documentOf = ({ commit, tree, metrics, residualFindingCount, hashes, caseCount }) => ({
  schemaVersion: 'customer-defect-triage/assignment-command-replay/v1',
  candidateCommit: commit,
  candidateTree: tree,
  status: residualFindingCount === 0 ? 'green' : 'red',
  residualFindingCount,
  metrics: { caseCount },
  ...metrics,
  commandJournalSha256: hashes.commandJournalSha256,
  reconciliationSha256: hashes.reconciliationSha256,
})

const persistArtifacts = async (outputDir, journal, reconciliation, result) => {
  await mkdir(outputDir, { recursive: true })
  await writeFile(join(outputDir, 'commands.jsonl'), journal)
  await writeFile(join(outputDir, 'reconciliation.json'), `${JSON.stringify(reconciliation, null, 2)}\n`)
  await writeJson(join(outputDir, 'result.json'), result)
}

export const replayAssignmentCommands = async ({ fixture, outputDir, deps = {} }) => {
  const started = empty()
  const ran = await (fixture.cases ?? []).reduce(async (previous, item) => {
    const acc = await previous
    const result = await runAssignmentCase(item)
    return {
      metrics: add(acc.metrics, result.metrics),
      residual: acc.residual + Number(result.failed),
      journal: [...acc.journal, { name: item.name, kind: item.kind, state: result.state }],
    }
  }, Promise.resolve({ metrics: started, residual: 0, journal: [] }))
  const journalText = `${ran.journal.map((row) => JSON.stringify(row)).join('\n')}\n`
  const reconciliation = { cases: ran.journal }
  const metricsResidual = Object.values(ran.metrics).reduce((sum, value) => sum + value, 0)
  const residualFindingCount = ran.residual + metricsResidual
  const result = documentOf({
    commit: deps.candidateCommit?.() ?? null,
    tree: deps.candidateTree?.() ?? null,
    metrics: ran.metrics,
    residualFindingCount,
    hashes: {
      commandJournalSha256: sha256(journalText),
      reconciliationSha256: sha256(canonicalJson(reconciliation)),
    },
    caseCount: (fixture.cases ?? []).length,
  })
  await persistArtifacts(outputDir, journalText, reconciliation, result)
  return result
}

export const runAssignmentReplay = async (args, runtime) => {
  const options = required(args, ['--fixture', '--output-dir'],
    'replay-assignment-commands requires --fixture <path> --output-dir <dir>')
  const fixture = await runtime.readJson(options['--fixture'])
  if (!fixture) throw new Error(`Fixture not found: ${options['--fixture']}`)
  const result = await replayAssignmentCommands({
    fixture,
    outputDir: options['--output-dir'],
    deps: { candidateCommit: runtime.currentCommit, candidateTree: runtime.currentTree },
  })
  if (result.status !== 'green') throw new Error('assignment command replay is not green')
  return { path: join(options['--output-dir'], 'result.json'), document: result }
}
