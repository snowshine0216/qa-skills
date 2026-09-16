// skills/qa-browser-test/scripts/lib/object-provisioning/accessMode.mjs
// Pure: does a plan scenario mutate the fixture it is bound to? A scenario is
// 'mutate' when any step's action or expected text names a persisting
// operation (Save, Save As, save-over, overwrite, rename, delete, certify,
// set as template, subscribe, "persists across reopen", "stays saved");
// everything else — discard, close without saving, plain consumption — is
// 'read'. The pattern is fixed by the S1 packet and consumed by the
// test-object manifest (rows[].access) and, later, Stage 2 exclusivity minting.

export const MUTATING_STEP_PATTERN = /\b(save(?:d|s)?(?:\s+as)?|save-over|overwrit(?:e|es|ten)|renam(?:e|ed)|delet(?:e|ed)|certif(?:y|ied)|set as template|subscri(?:be|ption)|persist(?:s|ed)?\s+(?:across|after)\s+reopen|stays?\s+saved)\b/i

const stepMutates = (step) => MUTATING_STEP_PATTERN.test(String(step?.action ?? ''))
  || MUTATING_STEP_PATTERN.test(String(step?.expected ?? ''))

/** Pure: 'mutate' when any step of `scenario` matches MUTATING_STEP_PATTERN, else 'read'. */
export function deriveAccessMode({ scenario }) {
  const steps = Array.isArray(scenario?.steps) ? scenario.steps : []
  return steps.some(stepMutates) ? 'mutate' : 'read'
}

export const ISOLATION_MODES = ['exclusive', 'shared']

/** Pure: declared fixture_isolation wins; else exclusive iff mutate, else shared. */
export function deriveIsolation({ scenario }) {
  const declared = scenario?.fixture_isolation
  if (ISOLATION_MODES.includes(declared)) return { isolation: declared, source: 'declared' }
  return {
    isolation: deriveAccessMode({ scenario }) === 'mutate' ? 'exclusive' : 'shared',
    source: 'derived',
  }
}
