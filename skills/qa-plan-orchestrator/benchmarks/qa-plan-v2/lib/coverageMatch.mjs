// coverageMatch.mjs — pure helper to compare QA plan heading coverage.
//
// Extracts top-level (##) and sub-level (###) headings from a golden plan and a
// generated plan, normalises them through an optional labelMap alias table, then
// computes coverage ratios and returns structured validator results.

export const DEFAULT_THRESHOLDS = { top_level: 1.0, sub_level: 1.0 }

export const DEFAULT_ALIASES = {
  'e2e': 'endtoend',
  'end-to-end': 'endtoend',
  'endtoend': 'endtoend',
  'acc': 'core functional flows',
  'fun': 'core functional flows',
  'core functional flows': 'core functional flows',
  'error handling': 'error handling / recovery',
  'error handling / recovery': 'error handling / recovery',
  'regression': 'regression / known risks',
  'regression / known risks': 'regression / known risks',
  'compatibility': 'compatibility',
  'upgrade and compatibility': 'compatibility',
  'upgrade': 'upgrade',
  'security': 'security',
  'i18n': 'i18n',
  'accessibility': 'accessibility',
  'performance': 'performance / resilience',
  'performance / resilience': 'performance / resilience',
  'stability': 'performance / resilience',
  'platform': 'platform',
  'platform certification': 'platform',
}

function extractHeadings(content, level) {
  const prefix = '#'.repeat(level) + ' '
  return content
    .split('\n')
    .filter((line) => line.startsWith(prefix) && !line.startsWith(prefix + '#'))
    .map((line) => line.slice(prefix.length).trim().toLowerCase())
}

// Step 1: apply the user-supplied labelMap (project-specific alias takes priority).
// Step 2: apply DEFAULT_ALIASES to normalise to the global canonical form.
// Keeping the two maps separate prevents user entries from corrupting
// DEFAULT_ALIASES destinations (e.g. { endtoend: 'X' } in labelMap redirects
// explicit 'endtoend' headings to 'X' but does NOT reroute 'e2e' → 'endtoend',
// since that hop happens at step 2 through DEFAULT_ALIASES, not the merged map).
function normalize(label, userLabelMap) {
  const step1 = userLabelMap[label] ?? label
  return DEFAULT_ALIASES[step1] ?? step1
}

function coverageRatio(goldenLabels, generatedLabels, userLabelMap) {
  if (goldenLabels.length === 0) return 1.0
  const generatedNorm = new Set(generatedLabels.map((l) => normalize(l, userLabelMap)))
  const matched = goldenLabels.filter((l) => generatedNorm.has(normalize(l, userLabelMap)))
  return matched.length / goldenLabels.length
}

function pct(ratio) {
  return `${Math.round(ratio * 100)}%`
}

/**
 * Compare heading coverage between a golden and generated QA plan.
 *
 * @param {object}   opts
 * @param {string}   opts.goldenPlan      Raw markdown of the reference/golden plan.
 * @param {string}   opts.generatedPlan   Raw markdown of the generated plan under eval.
 * @param {object}  [opts.labelMap={}]    Alias table { alias: canonical } (lower-case keys).
 * @param {object}  [opts.thresholds]     Pass fractions { top_level, sub_level } (0–1).
 * @returns {{ quantitative: object, validators: Array<{id, ok, failure?}> }}
 */
export function computeCoverageMatch({
  goldenPlan,
  generatedPlan,
  labelMap = {},
  thresholds = DEFAULT_THRESHOLDS,
}) {
  const goldenTop = extractHeadings(goldenPlan, 2)
  const genTop = extractHeadings(generatedPlan, 2)
  const goldenSub = extractHeadings(goldenPlan, 3)
  const genSub = extractHeadings(generatedPlan, 3)

  const topRatio = coverageRatio(goldenTop, genTop, labelMap)
  const subRatio = coverageRatio(goldenSub, genSub, labelMap)

  const topOk = topRatio >= thresholds.top_level
  const subOk = subRatio >= thresholds.sub_level

  return {
    quantitative: {
      top_level_ratio: topRatio,
      sub_level_ratio: subRatio,
      golden_top_count: goldenTop.length,
      generated_top_count: genTop.length,
      golden_sub_count: goldenSub.length,
      generated_sub_count: genSub.length,
    },
    validators: [
      {
        id: 'coverage_match_top',
        ok: topOk,
        ...(topOk ? {} : {
          failure: `top-level coverage ${pct(topRatio)} < ${pct(thresholds.top_level)} threshold`,
        }),
      },
      {
        id: 'coverage_match_sub',
        ok: subOk,
        ...(subOk ? {} : {
          failure: `sub-level coverage ${pct(subRatio)} < ${pct(thresholds.sub_level)} threshold`,
        }),
      },
    ],
  }
}
