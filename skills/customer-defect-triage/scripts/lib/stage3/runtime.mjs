import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { optionValue } from '../cli-options.mjs'
import { loadDefaultLifecycleDeps, replayLifecycle } from '../lifecycle/command.mjs'
import { reduceFixtureProjection } from '../lifecycle/fixtureReduce.mjs'
import { renderLifecycleReview } from '../lifecycle/review.mjs'

export const STAGE3_DOMAIN_COMMANDS = Object.freeze([
  'replay-lifecycle', 'render-lifecycle-review',
])

const failure = (error) => ({
  exitCode: error.type === 'USAGE_ERROR' ? 1 : 3, stdout: '', stderr: `${error.message}\n`,
})

const required = (args, names, usage) => {
  const values = Object.fromEntries(names.map((name) => [name, optionValue(args, name)]))
  if (Object.values(values).some((value) => !value)) {
    throw Object.assign(new Error(usage), { type: 'USAGE_ERROR' })
  }
  return values
}

const handleReplay = (runtime) => async (args) => {
  try {
    const options = required(args, ['--fixture', '--crash-matrix', '--output-dir'],
      'replay-lifecycle requires --fixture <path> --crash-matrix <path> --output-dir <dir>')
    const [fixture, crashMatrix] = await Promise.all([
      runtime.readJson(options['--fixture']), runtime.readJson(options['--crash-matrix']),
    ])
    if (!fixture) throw new Error(`Fixture not found: ${options['--fixture']}`)
    if (!crashMatrix) throw new Error(`Crash matrix not found: ${options['--crash-matrix']}`)
    const deps = await loadDefaultLifecycleDeps()
    deps.candidateCommit = runtime.currentCommit
    deps.candidateTree = runtime.currentTree
    const result = await replayLifecycle({
      fixture, crashMatrix, outputDir: options['--output-dir'], deps,
    })
    const failed = result.residualFindingCount !== 0
    return {
      exitCode: failed ? 3 : 0,
      stdout: `replayMismatchCount: ${result.replayMismatchCount}\n`,
      stderr: failed ? 'lifecycle replay is not green\n' : '',
    }
  } catch (error) { return failure(error) }
}

const handleReview = (runtime) => async (args) => {
  try {
    const options = required(args, ['--fixture', '--output-dir'],
      'render-lifecycle-review requires --fixture <path> --output-dir <dir>')
    const fixture = await runtime.readJson(options['--fixture'])
    if (!fixture) throw new Error(`Fixture not found: ${options['--fixture']}`)
    const replayPath = optionValue(args, '--replay-result')
    const replayResult = replayPath ? await runtime.readJson(replayPath) : null
    if (replayPath && !replayResult) throw new Error(`Replay result not found: ${replayPath}`)
    const projection = reduceFixtureProjection(fixture)
    const markdown = renderLifecycleReview({
      fixture, projection, journals: fixture.journals,
      highWaterMarks: replayResult?.segmentHighWaterMarks ?? fixture.segmentHighWaterMarks,
      deltas: projection.deltas, outbox: projection.outbox,
      candidateCommit: runtime.currentCommit(), candidateTree: runtime.currentTree(),
    })
    await mkdir(options['--output-dir'], { recursive: true })
    const path = join(options['--output-dir'], 'lifecycle-review.md')
    await writeFile(path, `${markdown}\n`)
    return { exitCode: 0, stdout: `review: ${path}\n`, stderr: '' }
  } catch (error) { return failure(error) }
}

export const stage3DomainHandlers = (runtime) => ({
  'replay-lifecycle': handleReplay(runtime),
  'render-lifecycle-review': handleReview(runtime),
})
