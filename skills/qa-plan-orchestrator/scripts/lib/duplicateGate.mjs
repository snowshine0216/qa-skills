// Pure: mechanical pre-pass that lists candidate duplicate scenario pairs by
// token overlap (spec §4 duplicate gate). Hints only — the qa-reviewer rubric
// resolves each flagged pair via merge dispositions; accumulation now costs.
import { overlapRatio } from './scenarioEquivalence.mjs'

const tokenize = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

export function findDuplicateCandidates(scenarios, threshold = 0.6) {
  const list = scenarios || []
  const pairs = []
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const ratio = overlapRatio(tokenize(list[i].block || list[i].title), tokenize(list[j].block || list[j].title))
      if (ratio > threshold) pairs.push({ a: list[i].title, b: list[j].title, ratio })
    }
  }
  return pairs
}
