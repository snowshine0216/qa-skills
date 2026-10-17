import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('source pin: postValidatePhase6 is wired through buildSpineValidationChecks, not an inline ternary spread', () => {
  const mappingSource = readFileSync(new URL('../../lib/spine/coverageLedgerMapping.mjs', import.meta.url), 'utf8')
  const phaseSource = readFileSync(new URL('../../lib/postValidate/postValidatePhase6.mjs', import.meta.url), 'utf8')
  expect(mappingSource).toMatch(/export function buildSpineValidationChecks\(/)
  const call = phaseSource.match(/\.\.\.buildSpineValidationChecks\(spine,\s*parsedScenarios,\s*spineMappingTable,\s*advisoryCtx6(?:,\s*(\{[^}]*\}))?\)/)
  expect(call).not.toBeNull()
  expect(call?.[1]).toMatch(/projection:\s*ctx\.projection/)
  expect(call?.[1]).toMatch(/strictProof:\s*ctx\.strictProof/)
  expect(phaseSource).not.toMatch(/\.\.\.\s*\(\s*spine\.platform_matrix\s*\?/)
})
