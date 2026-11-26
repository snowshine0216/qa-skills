// The rule board and the counterexample storyboard (SPEC formal-integration S3). Pure. Inputs are tlc-run facts
// (the plan's latest check run, the newest check run of each cfg of its module), result facts (the coverage.md
// Results table) and the rules' plain words (feature module, base module). A rule breaks when the latest check run
// broke it, holds when a check run held it (over that run's distinct states), and is not checked when the latest
// run says so; anything else is unknown (null, "not recorded").
const KIND_ORDER = { feature: 0, base: 1, reach: 2 }
const names = (list) => (list ?? []).map((x) => x.name)
const unique = (list) => [...new Set(list)]
const byStart = (a, b) => String(a.startedAt ?? '').localeCompare(String(b.startedAt ?? ''))

// The newest check run of each cfg of the module, oldest first.
export const heldRunsOf = (tlcFacts, module) => {
  const mine = tlcFacts.filter((f) => f.module === module && f.purpose === 'check').sort(byStart)
  const newest = new Map(mine.map((f) => [f.cfg, f]))
  return [...newest.values()].sort(byStart)
}

const ruleNameOf = (text) => /^[A-Za-z_]\w*/.exec(String(text ?? '').replace(/`/g, '').trim())?.[0] ?? null

const kindOf = (name, ctx) => {
  if (ctx.reach.has(name) || /^REACH_/.test(name)) return 'reach'
  if (ctx.baseRules?.has(name) || name in ctx.baseNotes) return 'base'
  if (ctx.baseRules || name in ctx.featureNotes || ctx.featureBroken.has(name)) return 'feature'
  return null
}

const resultOf = (name, ctx) => {
  const broken = [...(ctx.check.rulesBroken ?? []), ...(ctx.check.reach ?? [])].find((b) => b.name === name)
  if (broken) return { code: 'breaks', steps: broken.steps }
  const held = ctx.heldRuns.filter((r) => (r.rulesHeld ?? []).includes(name)).sort((a, b) => (b.distinctStates ?? -1) - (a.distinctStates ?? -1))[0]
  if (held) return { code: 'holds', states: held.distinctStates ?? null, cfg: held.cfg ?? null }
  return (ctx.check.rulesNotChecked ?? []).includes(name) ? { code: 'not-checked' } : { code: null }
}

const ruleNamesOf = (check, heldRuns) => unique([
  ...names(check.rulesBroken), ...names(check.reach), ...(check.rulesHeld ?? []), ...(check.rulesNotChecked ?? []),
  ...heldRuns.flatMap((r) => r.rulesHeld ?? []),
])

export const ruleBoardOf = ({ check, heldRuns, results, featureNotes, baseNotes, baseRules }) => {
  if (!check) return []
  const ctx = {
    check, heldRuns, baseRules, featureNotes: featureNotes ?? {}, baseNotes: baseNotes ?? {},
    reach: new Set(names(check.reach)), featureBroken: new Set(names(check.featureRulesBroken)),
  }
  const wentTo = (name) => results.find((r) => ruleNameOf(r.result) === name)?.wentTo ?? null
  const rules = ruleNamesOf(check, heldRuns).map((name) => ({
    name, kind: kindOf(name, ctx), plain: ctx.featureNotes[name] ?? ctx.baseNotes[name] ?? null, result: resultOf(name, ctx), wentTo: wentTo(name),
  }))
  return rules.map((r, i) => ({ r, i })).sort((a, b) => (KIND_ORDER[a.r.kind] ?? 3) - (KIND_ORDER[b.r.kind] ?? 3) || a.i - b.i).map(({ r }) => r)
}

// The broken feature rules (featureRulesBroken, else the broken rules the board calls feature) and reach targets.
const storyNames = (check, board) => {
  const feature = check.featureRulesBroken ? names(check.featureRulesBroken)
    : names(check.rulesBroken).filter((n) => board.find((r) => r.name === n)?.kind === 'feature')
  return unique([...feature, ...names(check.reach)])
}

export const storiesOf = (check, board) => {
  if (!check) return []
  return storyNames(check, board).map((name) => {
    const rule = board.find((r) => r.name === name)
    const found = (check.paths ?? []).find((p) => p.name === name)
    return {
      name, kind: rule?.kind ?? null, plain: rule?.plain ?? null, wentTo: rule?.wentTo ?? null,
      steps: rule?.result.steps ?? found?.steps ?? null, start: found?.start ?? null, path: found ? found.path : null,
    }
  })
}
