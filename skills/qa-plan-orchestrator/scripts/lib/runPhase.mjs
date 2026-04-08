import { runSourceFamilyAgents, OrchestratorSpawnSignal } from './spawnAgents.mjs';

/**
 * CLI entry point for running a single phase.
 * Propagates OrchestratorSpawnSignal to the orchestrator by writing
 * SPAWN_MANIFEST to stdout and exiting 0.
 */
export async function runPhaseCli(argv, agents = []) {
  const [phaseId, issueKey, runDir] = argv;
  try {
    // agents is populated by the caller with the phase-specific agent descriptors.
    // The default [] is a placeholder until this function is wired into a real phase runner.
    await runSourceFamilyAgents(agents, { phaseId, issueKey, runDir });
  } catch (err) {
    if (err instanceof OrchestratorSpawnSignal) {
      process.stdout.write(`SPAWN_MANIFEST: ${err.manifestPath}\n`);
      process.exit(0);
    }
    throw err;
  }
}
