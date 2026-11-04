import { defaultAttribution } from '../quality/attribution-capability.mjs'
import { defaultFeature } from '../feature-execution/capability.mjs'
import { defaultRca } from '../rca/capability.mjs'
import { defaultGithub } from '../pr-measures/capability.mjs'
import { defaultRtt } from '../rtt/capability.mjs'

// Boundary only: reads the environment and local config to build the live provider set for `serve`.
// The executor never calls this itself, so a library caller (or a test) gets no live provider unless it passes one.
export const liveSyncCapabilities = root => ({
  rtt: defaultRtt(), github: defaultGithub(root), rca: defaultRca(),
  feature: defaultFeature(), attribution: defaultAttribution(root),
})
