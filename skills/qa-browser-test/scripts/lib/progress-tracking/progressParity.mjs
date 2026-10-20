import { progressError } from './progressErrors.mjs'
import { renderUnitScaffold } from '../test-plan/progressScaffold.mjs'
import { hasUnitAccess } from '../test-plan/planAccess.mjs'
import { validateProgressEdit } from './progressEditPolicy.mjs'
const PROGRESS_UNIT_PARITY_VIOLATION = 'PROGRESS_UNIT_PARITY_VIOLATION'
const READ_TOLERATED_VIOLATIONS = new Set(['unauthorized_setup_change', 'unauthorized_notes_change'])
const browserUnitsOf = (manifest) => (manifest.execution_units || []).filter((unit) => unit.kind === 'browser')

export function assertUnitAccess(text, unit, planAccess) {
  if (!hasUnitAccess(text, unit, planAccess)) {
    throw progressError('PROGRESS_UNIT_ACCESS_MISMATCH',
      `unit "${unit.id}" must retain its configured Library lane access in Setup`, { unitId: unit.id })
  }
}

export function assertUnitParity(structural, coverageManifest, planAccess, checkpointPresentation) {
  const blocksById = new Map(structural.shards.flatMap((s) => s.blocks).map((b) => [b.id, b.text]))
  for (const unit of browserUnitsOf(coverageManifest)) {
    assertUnitAccess(blocksById.get(unit.id), unit, planAccess)
    const fresh = renderUnitScaffold(unit, coverageManifest, { checkpointPresentation })
    const { violations } = validateProgressEdit({
      before: fresh, after: blocksById.get(unit.id), actor: 'runtime', allowedUnitIds: [unit.id],
    })
    const parityViolations = violations.filter((v) => !READ_TOLERATED_VIOLATIONS.has(v.kind))
    if (parityViolations.length > 0) {
      throw progressError(
        PROGRESS_UNIT_PARITY_VIOLATION,
        `unit "${unit.id}" diverges from its manifest-owned scaffold: ${parityViolations.map((v) => v.kind).join(', ')}`,
        { unitId: unit.id, violations: parityViolations },
      )
    }
  }
}
