import { isAbsolute, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getJiraConfig } from '../../../../../lib/jira/client.mjs'
import { acceptIntroduction } from '../introduction/accept.mjs'
import { resumeTagIntroductions, tagIntroductions } from '../introduction/spawn.mjs'
import { loadFixtureAdapter } from '../source/fixture.mjs'
import { createLiveAdapter } from '../source/search.mjs'
import { resolveTrendsOutputRoot } from './outputRoot.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const resolvePath = (value) => (value && !isAbsolute(value) ? resolve(value) : value)

function jiraFor(args) {
  const fixturePath = resolvePath(args.jiraFixture)
  if (fixturePath) return { adapter: loadFixtureAdapter(fixturePath), jiraConfig: {} }
  return { adapter: createLiveAdapter(), jiraConfig: getJiraConfig() }
}

async function resumeTag(outputRoot, io) {
  try {
    const result = await resumeTagIntroductions({ outputRoot })
    io.stdout(`wrote ${result.written.length} draft(s)\n`)
    return 0
  } catch (error) {
    io.stderr(`${error.message}\n`)
    return 1
  }
}

export async function dispatchTagIntroductions(args, io) {
  const outputRoot = resolveTrendsOutputRoot({ outputDir: args.outputDir })
  if (args.resume) return resumeTag(outputRoot, io)
  const result = await tagIntroductions({
    outputRoot,
    release: args.release,
    key: args.key,
    regressionOnly: args.regressionOnly === true,
  })
  io.stdout(`SPAWN_MANIFEST: ${result.manifestPath}\n`)
  return 0
}

export async function dispatchAcceptIntroduction(args, io) {
  if (!args.key || args.feature == null) {
    io.stderr('accept-introduction requires --release, --key, and --feature\n')
    return 2
  }
  const { adapter, jiraConfig } = jiraFor(args)
  await acceptIntroduction({
    outputRoot: resolveTrendsOutputRoot({ outputDir: args.outputDir }),
    release: args.release,
    key: args.key,
    feature: args.feature,
    gist: args.gist,
    sourceKind: args.sourceKind,
    sourceId: args.sourceId,
    sourceRelease: args.sourceRelease,
    skillDir: SKILL_DIR,
    jiraAdapter: adapter,
    jiraConfig,
  })
  io.stdout(`accepted introduction for ${args.key} → ${args.feature}\n`)
  return 0
}
