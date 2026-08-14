import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { optionValue } from '../cli-options.mjs'
import { replayClosures } from '../knowledge/replay.mjs'
import { writeReplayArtifacts } from '../knowledge/replayReport.mjs'
import { syncKnowledge } from '../knowledge/sync.mjs'

export const STAGE5_DOMAIN_COMMANDS = Object.freeze(['replay-closures', 'sync-knowledge'])

const DEFAULT_SEAL_DIR = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/promotion-seals/stage-5'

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

const loadEntrySeal = async (runtime, args) => {
  if (runtime.entrySeal) return runtime.entrySeal()
  const directory = optionValue(args, '--entry-seal-dir') ?? DEFAULT_SEAL_DIR
  const names = (await readdir(directory)).filter((name) => name.endsWith('.json'))
  if (names.length !== 1) throw new Error('STAGE5_ENTRY_INVALID')
  const seal = await runtime.readJson(join(directory, names[0]))
  if (!seal) throw new Error(`Entry seal not found: ${directory}`)
  return { sha256: seal.contentHash, anchorCommit: seal.anchorCommit, anchorTree: seal.anchorTree }
}

const handleReplay = (runtime) => async (args) => {
  try {
    const options = required(args, ['--fixture', '--output-dir'],
      'replay-closures requires --fixture <path> --output-dir <dir>')
    const fixture = await runtime.readJson(options['--fixture'])
    if (!fixture) throw new Error(`Fixture not found: ${options['--fixture']}`)
    const outputDir = options['--output-dir']
    const knowledgeDir = optionValue(args, '--knowledge-dir') ?? join(outputDir, 'knowledge')
    const result = await replayClosures({ fixture, outputRoot: outputDir, knowledgeDir })
    const report = await writeReplayArtifacts({
      result, outputDir,
      commit: runtime.currentCommit(),
      tree: runtime.currentTree(),
      entrySeal: await loadEntrySeal(runtime, args),
    })
    const failed = result.residualFindingCount !== 0
    return {
      exitCode: failed ? 3 : 0,
      stdout: `operationalCount: ${report.metrics.operationalCount}\nrawCount: ${report.metrics.rawCount}\ndraftCount: ${report.metrics.draftCount}\n`,
      stderr: failed ? 'closure replay is not green\n' : '',
    }
  } catch (error) { return failure(error) }
}

const handleSync = (runtime) => async (args) => {
  try {
    const options = required(args, ['--issue', '--closure-revision', '--output-dir'],
      'sync-knowledge requires --issue <key> --closure-revision <sha256> --output-dir <dir>')
    const outputDir = options['--output-dir']
    const knowledgeDir = optionValue(args, '--knowledge-dir') ?? join(outputDir, 'knowledge')
    const synced = await syncKnowledge({
      issueKey: options['--issue'],
      closureRevision: options['--closure-revision'],
    }, { outputRoot: outputDir, knowledgeDir })
    return {
      exitCode: 0,
      stdout: `rawCollected: ${synced.rawCollected}\ndraftCompiled: ${synced.draftCompiled}\nreadiness: ${synced.readiness}\n`,
      stderr: '',
    }
  } catch (error) { return failure(error) }
}

export const stage5DomainHandlers = (runtime) => ({
  'replay-closures': handleReplay(runtime),
  'sync-knowledge': handleSync(runtime),
})
