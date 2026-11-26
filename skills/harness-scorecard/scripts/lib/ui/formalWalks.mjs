// The walks summary (SPEC formal-integration S3). Pure: formal-walks/v1 facts → the totals (walks, steps, arrows
// covered of target) and each walk with its step count, the arrows it covers first and the cases it touches.
// No walks record → null ("not recorded").
const walkOf = (w) => ({
  id: w.id, start: w.start, fixture: w.fixture, steps: w.steps, stepCount: w.steps.length,
  newArrows: w.steps.filter((s) => s.newArrow).length,
  cases: [...new Set(w.steps.map((s) => s.case).filter(Boolean))],
})

export const walksOf = (facts) => {
  if (!facts) return null
  const list = facts.walks.map(walkOf)
  return {
    at: facts.at, module: facts.module, target: facts.target, maxSteps: facts.maxSteps, graphStates: facts.graphStates,
    targetArrows: facts.targetArrows, coveredArrows: facts.coveredArrows,
    walks: list.length, steps: list.reduce((sum, w) => sum + w.stepCount, 0), uncovered: facts.uncovered, list,
  }
}
