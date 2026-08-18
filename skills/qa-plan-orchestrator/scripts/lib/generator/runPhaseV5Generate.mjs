// Stage 2 halt: the four v5 run_phase ids are reserved until Stage 3 wraps
// Dynamic-template-v5. Do not no-op into 4.5.
export const HALT_V5_GENERATE_NOT_WIRED = 'HALT_V5_GENERATE_NOT_WIRED'

export async function runPhaseV5Generate(phaseId) {
  throw new Error(`${HALT_V5_GENERATE_NOT_WIRED}: ${phaseId}`)
}
