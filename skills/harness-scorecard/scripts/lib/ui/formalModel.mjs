// One model plan's integration visuals (SPEC formal-integration S3). Pure: the formal rows → { heatmap, rules,
// stories, walks } for the plan folder. check: the plan's latest check run row (formalTab.mjs), or null; bases: the
// base rules by surface (metrics/formalAble.mjs). Surfaces are the base's current state, read from all rows.
import { heatmapOf } from './formalArrows.mjs'
import { heldRunsOf, ruleBoardOf, storiesOf } from './formalRules.mjs'
import { walksOf } from './formalWalks.mjs'

const formalOf = (rows, kind) => rows.filter((r) => r.lane === 'formal' && r.facts?.kind === kind)

// The surface of the check run, else the only one registered.
const surfaceOf = (surfaces, id) => surfaces.find((s) => s.facts.id === id) ?? (surfaces.length === 1 ? surfaces[0] : null)

export const planModelOf = ({ rows, allRows, folder, check, bases }) => {
  const mine = (kind) => formalOf(rows, kind).filter((r) => r.facts.folder === folder).map((r) => r.facts)
  const model = mine('model')[0] ?? null
  const surface = surfaceOf(formalOf(allRows, 'surface'), check?.facts.surface)
  const checkFacts = check?.facts ?? null
  const module = checkFacts?.module ?? model?.module ?? null
  const rules = ruleBoardOf({
    check: checkFacts, heldRuns: heldRunsOf(formalOf(rows, 'tlc-run').map((r) => r.facts), module), results: mine('result'),
    featureNotes: model?.ruleNotes ?? null, baseNotes: surface?.facts.ruleNotes ?? null, baseRules: surface ? bases.get(surface.facts.id) ?? null : null,
  })
  return {
    heatmap: heatmapOf(mine('arrow'), mine('compare')[0] ?? null),
    rules, stories: storiesOf(checkFacts, rules), walks: walksOf(mine('walks')[0] ?? null),
  }
}
