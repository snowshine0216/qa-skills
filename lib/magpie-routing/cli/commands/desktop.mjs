// `cc-magpie desktop groups|direct|status`: Claude Magpie.app's opus, sonnet
// and haiku tiers on the QA routing groups, or back on the V1 subscription
// models. Changes only the pilot profile and the separate Desktop launcher's
// folder; the regular Claude Desktop config is never touched. Magpie only
// accepts a tier model the agent is shown, so `groups` widens what Desktop
// is shown first and `direct` narrows it back after. `sync` lives in
// desktop-sync.mjs.

import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'

import { TIER_DEFAULTS } from '../../agent-routes.mjs'
import { PILOT_ADDR, pilotEnv } from '../../pilot-env.mjs'
import { runDesktopSync } from './desktop-sync.mjs'

export const DESKTOP_USAGE = 'Usage: cc-magpie desktop groups|direct|status|sync'

const TIERS = ['opus', 'sonnet', 'haiku']
const DIRECT = Object.freeze({
  opus: 'claude/claude-opus-5-5',
  sonnet: 'claude/claude-sonnet-5-5',
  haiku: 'claude/claude-haiku-5-5',
})
const DIRECT_VISIBLE = 'claude'

export function desktopTargets(mode) {
  if (mode === 'direct') return { ...DIRECT }
  return Object.fromEntries(TIERS.map((tier) => [tier, TIER_DEFAULTS[tier]]))
}

export function parseDesktopTiers(text) {
  return Object.fromEntries(
    TIERS.map((tier) => [tier, new RegExp(`·\\s+${tier} (\\S+)`).exec(text)?.[1] ?? null]),
  )
}

const groupId = (ref) => ref.slice('group/'.length)

function magpie(io, args) {
  const child = io.spawnSyncImpl('magpie', args, {
    env: pilotEnv(io.processEnv, io.home),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 30_000,
  })
  if (child.error || child.status !== 0) throw new Error(`magpie ${args.join(' ')} failed`)
  return child.stdout ?? ''
}

async function liveGroups(fetchImpl) {
  const response = await fetchImpl(`http://${PILOT_ADDR}/v1/models`, {
    method: 'GET',
    headers: { 'x-api-key': 'magpie' },
    signal: AbortSignal.timeout(2000),
  })
  if (!response.ok) throw new Error('Magpie pilot catalog preflight failed')
  return new Set(((await response.json()).data ?? []).map(({ id }) => id))
}

const setTiers = (io, targets) => TIERS.forEach((tier) => magpie(io, ['claude-desktop', tier, targets[tier]]))

function report(io) {
  const tiers = parseDesktopTiers(magpie(io, ['claude-desktop']))
  const onGroups = TIERS.every((tier) => tiers[tier]?.startsWith('group/'))
  const mode = onGroups ? 'groups' : TIERS.every((tier) => tiers[tier] === DIRECT[tier]) ? 'direct' : 'mixed'
  io.writeImpl([...TIERS.map((tier) => `${tier.padEnd(8)}${tiers[tier] ?? '—'}`), `${'mode'.padEnd(8)}${mode}`, ''].join('\n'))
  return { status: 0, signal: null }
}

async function groups(io) {
  const targets = desktopTargets('groups')
  const live = await liveGroups(io.fetchImpl)
  const missing = TIERS.map((tier) => targets[tier]).find((group) => !live.has(group))
  if (missing) throw new Error(`Not switching Desktop: ${missing} is not live in the pilot`)
  magpie(io, ['visible', 'claude-desktop', [DIRECT_VISIBLE, ...TIERS.map((tier) => groupId(targets[tier]))].join(',')])
  setTiers(io, targets)
  return report(io)
}

function direct(io) {
  setTiers(io, desktopTargets('direct'))
  magpie(io, ['visible', 'claude-desktop', DIRECT_VISIBLE])
  return report(io)
}

const sync = ({ home, writeImpl }) => runDesktopSync({ home, writeImpl })

const ACTIONS = Object.freeze({ groups, direct, status: report, sync })

export async function runDesktop({
  args,
  processEnv = process.env,
  home = homedir(),
  spawnSyncImpl = spawnSync,
  fetchImpl = fetch,
  writeImpl = (text) => process.stdout.write(text),
}) {
  const action = args.length === 1 ? ACTIONS[args[0]] : undefined
  if (!action) throw new Error(DESKTOP_USAGE)
  return action({ processEnv, home, spawnSyncImpl, fetchImpl, writeImpl })
}
