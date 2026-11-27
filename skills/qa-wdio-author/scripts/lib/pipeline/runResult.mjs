// The result shapes runSkill returns (exit code, streams, halt text, run identity) — PURE.
const HALT_EXIT = 5

export const fail = (exitCode, stderr) => ({
  exitCode, stdout: '', stderr, haltText: '', runDir: '', runId: '',
})

export const haltResult = ({ runDir, runId, haltText }) => ({
  exitCode: HALT_EXIT, stdout: '', stderr: haltText, haltText, runDir, runId,
})

export const spawnResult = ({ runDir, runId, manifestPath }) => ({
  exitCode: 0, stdout: `SPAWN_MANIFEST: ${manifestPath}`, stderr: '', haltText: '', runDir, runId,
})
