import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'

import { pilotEnv } from '../../pilot-env.mjs'

export const MAGPIE_USAGE = 'Usage: cc-magpie magpie <args...>'

export function runMagpie({
  args,
  processEnv = process.env,
  home = homedir(),
  spawnSyncImpl = spawnSync,
}) {
  if (args.length === 0) throw new Error(MAGPIE_USAGE)
  const child = spawnSyncImpl('magpie', args, {
    env: pilotEnv(processEnv, home),
    stdio: 'inherit',
  })
  if (child.error) throw new Error('Magpie shortcut launch failed')
  return { status: child.status, signal: child.signal }
}
