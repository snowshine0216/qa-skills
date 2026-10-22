import { join } from 'node:path'
import { editedPlanDir } from './store.mjs'

export const outputFile = (runDir, shard, id, attempt) => join(
  runDir, 'scenarios', id, 'edited-plan', 'shards', shard.replace(/\.md$/, ''),
  'attempts', String(attempt), 'result.json',
)

export const stagingDir = (owner, id, shard, attempt) => join(
  owner, '.playwright-cli', id, `edited-plan-${shard.replace(/\.md$/, '')}-attempt-${attempt}`,
)

export const manifestPathFor = (runDir, shard) => join(
  editedPlanDir(runDir), `spawn-manifest-${shard.replace(/\.md$/, '')}.json`,
)
