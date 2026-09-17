import { freezeDeep, planRefOf } from './coverageCellIdentity.mjs'

function listed(value) {
  return Array.isArray(value) ? value : []
}

function error(type, path, detail) {
  return { type, path, detail }
}

function evidenceIndex(testEvidence) {
  const ids = [
    ...listed(testEvidence.requirementInventory?.evidenceIds),
    ...listed(testEvidence.requirementInventory?.admission?.evidenceIds),
    ...listed(testEvidence.requirementInventory?.requirements).flatMap((row) => listed(row.evidenceIds)),
    ...listed(testEvidence.plans).flatMap((row) => listed(row.evidenceIds)),
    ...listed(testEvidence.assertions).flatMap((row) => listed(row.evidenceIds)),
    ...listed(testEvidence.attempts).flatMap((row) => listed(row.evidenceIds)),
    ...listed(testEvidence.acquisitionReceiptIds),
  ]
  return new Set(ids.filter(Boolean))
}

function planByRef(plans, planRef) {
  return listed(plans).find((plan) => (plan.planRef ?? planRefOf(plan.identity)?.planRef) === planRef)
}

export function validateTestEvidence(testEvidence = {}) {
  const errors = []
  const inventoryIds = new Set(listed(testEvidence.requirementInventory?.requirements).map((row) => row.requirementCellId))
  const assertions = new Map(listed(testEvidence.assertions).map((row) => [row.assertionRef, row]))
  const attempts = new Map(listed(testEvidence.attempts).map((row) => [row.attemptRef, row]))
  const evidence = evidenceIndex(testEvidence)
  listed(testEvidence.cells).forEach((cell, index) => {
    const path = `cells[${index}]`
    if (cell.requirementCellId && !inventoryIds.has(cell.requirementCellId)) {
      errors.push(error('dangling-reference', `${path}.requirementCellId`, cell.requirementCellId))
    }
    listed(cell.assertionIds).forEach((id) => {
      if (!assertions.has(id)) errors.push(error('dangling-reference', `${path}.assertionIds`, id))
    })
    listed(cell.attemptIds).forEach((id) => {
      if (!attempts.has(id)) errors.push(error('dangling-reference', `${path}.attemptIds`, id))
    })
    listed(cell.evidenceIds).forEach((id) => {
      if (!evidence.has(id)) errors.push(error('dangling-reference', `${path}.evidenceIds`, id))
    })
    listed(cell.assertionIds).forEach((id) => {
      const assertion = assertions.get(id)
      const plan = planByRef(testEvidence.plans, assertion?.planRef)
      if (assertion && !plan && listed(testEvidence.plans).length > 0) {
        errors.push(error('identity-mismatch', `${path}.assertionIds`, id))
      }
      listed(cell.attemptIds).forEach((attemptRef) => {
        const attempt = attempts.get(attemptRef)
        if (!assertion || !attempt) return
        const digest = plan?.identity?.digest
        if (digest && attempt.planDigest && attempt.planDigest !== digest) {
          errors.push(error('identity-mismatch', `${path}.attemptIds`, attemptRef))
        }
      })
    })
  })
  return freezeDeep({ ok: errors.length === 0, errors })
}
