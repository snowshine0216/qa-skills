import { bulletIndent, bulletLines } from '../qaPlanGrammar/qaPlanBulletGrammar.mjs'
import { validatePhase4aSubcategoryDraft } from '../layeringContracts/phase4aLayeringContract.mjs'
import { validateExecutableSteps, validateNoDraftUsageSection } from '../reviewContracts/executableStepsContract.mjs'

const SCENARIO_RE = /^\s*\*\s+<P[0-3]>(?:\s|$)/i
const APPLIES_RE = /^\s*-\s+Applies to:/i

function scenarioDepthFailures(content) {
  const failures = []
  const lines = String(content || '').split('\n')
  const scenarios = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => SCENARIO_RE.test(line))
  for (const { line, index } of scenarios) {
    if (bulletIndent(line) !== 4) {
      failures.push(`Phase 4a fragment scenario at line ${index + 1} must be indented exactly 4 spaces.`)
      continue
    }
    const tail = lines.slice(index + 1).findIndex((candidate) => SCENARIO_RE.test(candidate) || /^-\s/.test(candidate))
    const block = tail === -1 ? lines.slice(index + 1) : lines.slice(index + 1, index + 1 + tail)
    const bullets = bulletLines(block.join('\n'))
    if (!bullets.some((candidate) => bulletIndent(candidate) === 8 && APPLIES_RE.test(candidate))) {
      failures.push(`Phase 4a fragment scenario at line ${index + 1} needs an Applies to leaf at indent 8.`)
    }
    if (!bullets.some((candidate) => bulletIndent(candidate) === 12)) {
      failures.push(`Phase 4a fragment scenario at line ${index + 1} needs an action step at indent 12.`)
    }
    if (!bullets.some((candidate) => bulletIndent(candidate) === 16)) {
      failures.push(`Phase 4a fragment scenario at line ${index + 1} needs an expected outcome at indent 16.`)
    }
  }
  return failures
}

function unique(values) {
  return [...new Set(values)]
}

export function validatePhase4aFragment(fragment, options = {}) {
  const structural = validatePhase4aSubcategoryDraft(fragment)
  const executable = validateExecutableSteps(fragment, { ...options, scenarioActionQuality: false })
  const usage = validateNoDraftUsageSection(fragment)
  const failures = unique([
    ...structural.failures,
    ...executable.failures,
    ...usage.failures,
    ...scenarioDepthFailures(fragment),
  ])
  return {
    ok: failures.length === 0,
    failures,
    warnings: unique([...structural.warnings, ...executable.warnings, ...usage.warnings]),
  }
}
