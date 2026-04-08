// Proxy re-export for test isolation — allows vitest to mock spawnAgents.mjs
// independently when runPhase.mjs is imported as the module under test.
export { runPhaseCli } from '../lib/runPhase.mjs';
