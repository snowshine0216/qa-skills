// Pure: build one legend row per target stage, with counts derived purely by
// filtering the already-classified rows. No Excel formulas — every number is
// computed here so the renderer (a later task) only ever writes literals.

const REJECTED_OR_HALTED_STATUSES = new Set(['rejected', 'halted'])

export function buildLegendRows(target, classifiedRows) {
  const stages = target && Array.isArray(target.stages) ? target.stages : []
  return stages.map((stage) => {
    const rowsForStage = classifiedRows.filter((row) => row.stageId === stage.stageId)
    const rejectedOrHaltedCount = rowsForStage.filter((row) => REJECTED_OR_HALTED_STATUSES.has(row.status)).length
    return {
      stageId: stage.stageId,
      name: stage.name,
      description: stage.description,
      agents: stage.agents,
      artifactCount: rowsForStage.length,
      rejectedOrHaltedCount,
    }
  })
}
