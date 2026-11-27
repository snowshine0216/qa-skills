import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'

import { diffGroups, expectedGroups, parseGroupsListing, planSync } from '../../group-diff.mjs'
import { GROUPS } from '../../groups.mjs'
import { pilotEnv } from '../../pilot-env.mjs'

export const GROUPS_USAGE = 'Usage: cc-magpie groups sync|check'

function magpie(spawnSyncImpl, env, args) {
  return spawnSyncImpl('magpie', args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

function readLive(spawnSyncImpl, env) {
  const child = magpie(spawnSyncImpl, env, ['groups'])
  if (child.error || child.status !== 0) throw new Error('Could not read Magpie pilot groups')
  return parseGroupsListing(child.stdout ?? '')
}

function formatDrift({ id, problem, expected, live }) {
  const parts = [expected && `expected ${expected}`, live && `live ${live}`].filter(Boolean)
  return `${id} ${problem}: ${parts.join(', ')}\n`
}

function check({ spawnSyncImpl, env, writeImpl, groups }) {
  const drift = diffGroups(expectedGroups(groups), readLive(spawnSyncImpl, env))
  if (drift.length === 0) {
    writeImpl('Magpie qa-* groups match the repository definitions.\n')
    return { status: 0, signal: null }
  }
  drift.map(formatDrift).forEach((line) => writeImpl(line))
  return { status: 1, signal: null }
}

function sync(context) {
  const { spawnSyncImpl, env, writeImpl, groups } = context
  planSync(groups, readLive(spawnSyncImpl, env)).forEach((args) => {
    const child = magpie(spawnSyncImpl, env, args)
    if (child.error || child.status !== 0) throw new Error(`magpie ${args.slice(0, 3).join(' ')} failed`)
    writeImpl(`✓ magpie ${args.slice(0, 3).join(' ')}\n`)
  })
  return check(context)
}

const ACTIONS = Object.freeze({ sync, check })

export function runGroups({
  args,
  processEnv = process.env,
  home = homedir(),
  spawnSyncImpl = spawnSync,
  writeImpl = (text) => process.stdout.write(text),
  groups = GROUPS,
}) {
  const action = args.length === 1 ? ACTIONS[args[0]] : undefined
  if (!action) throw new Error(GROUPS_USAGE)
  return action({ spawnSyncImpl, env: pilotEnv(processEnv, home), writeImpl, groups })
}
