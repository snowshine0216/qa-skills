import { join } from 'node:path'

export const LAUNCH_AGENT_LABEL = 'com.qa-skills.magpie-pilot'

export const gatewayLogPath = (home) => join(home, '.cache', 'qa-skills-magpie-pilot', 'gateway.log')
export const launchAgentPath = (home) => join(home, 'Library', 'LaunchAgents', `${LAUNCH_AGENT_LABEL}.plist`)
