// Aggregator for per-phase description builders. Each module exports one
// buildPhase<X>Description function. This module re-exports them under
// a single map so promptBuilders.mjs can dispatch by phaseId without a
// switch statement.
import { buildPhase3Description } from './phase3.mjs'
import { buildPhase4aDescription } from './phase4a.mjs'
import { buildPhase4bDescription } from './phase4b.mjs'
import { buildPhase5aDescription } from './phase5a.mjs'
import { buildPhase5bDescription } from './phase5b.mjs'
import { buildPhase6Description } from './phase6.mjs'

export { buildPhase3Description }

export const PHASE_DESCRIPTION_BUILDERS = {
  phase4a: buildPhase4aDescription,
  phase4b: buildPhase4bDescription,
  phase5a: buildPhase5aDescription,
  phase5b: buildPhase5bDescription,
  phase6: buildPhase6Description,
}
