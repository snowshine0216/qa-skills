import { join } from 'node:path'

export const PILOT_ADDR = '127.0.0.1:3445'

export function pilotEnv(processEnv, home) {
  return {
    ...processEnv,
    XDG_CONFIG_HOME: join(home, '.config', 'qa-skills-magpie-pilot'),
    XDG_CACHE_HOME: join(home, '.cache', 'qa-skills-magpie-pilot'),
    MAGPIE_ADDR: PILOT_ADDR,
    MAGPIE_NO_STATS: '1',
  }
}
