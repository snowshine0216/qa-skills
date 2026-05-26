// Pure: format plan_comparison.json findings into a markdown report.
// No fs I/O. Caller owns writing the result.

const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ')

function renderScenarioBase(m) {
  const steps = Array.isArray(m.recommended_test_steps) && m.recommended_test_steps.length > 0
    ? m.recommended_test_steps.map((s, i) => `  ${i + 1}. ${s}`).join('\n')
    : '_(none provided)_'
  return [
    `### ${m.title || '(no title)'}`,
    `- **ID**: \`${m.scenario_id || ''}\``,
    `- **Reference section**: ${m.section_in_reference || ''}`,
    `- **Feature specificity**: ${m.feature_specificity || 'unspecified'}`,
    ``,
    m.description || '_(no description)_',
    ``,
    `**Recommended test steps:**`,
    steps,
    ``,
  ]
}

function renderMissing(m) {
  return renderScenarioBase(m)
}

function renderPartial(m) {
  const lines = renderScenarioBase(m)
  if (m.if_partially_covered) {
    const insertAt = lines.length - 1
    lines.splice(insertAt, 0,
      `**Existing coverage in plan A:** ${m.if_partially_covered.existing_coverage_in_plan_a || '(unspecified)'}`,
      `**What is missing:** ${m.if_partially_covered.what_is_missing || '(unspecified)'}`,
      ``,
    )
  }
  return lines
}

export function buildPlanComparisonReport(raw, { labelA, labelB, generatedAt }) {
  const missingAll = Array.isArray(raw.missing_scenarios) ? raw.missing_scenarios : []
  const alreadyCovered = Array.isArray(raw.already_covered) ? raw.already_covered : []
  const skipped = Array.isArray(raw.skipped_in_reference) ? raw.skipped_in_reference : []
  const missing = missingAll.filter(m => m.verdict === 'missing')
  const partial = missingAll.filter(m => m.verdict === 'partially_covered')
  const generalizable = missingAll.filter(m => m.feature_specificity === 'potentially_generalizable')

  const lines = [
    `# Plan Comparison Report`,
    ``,
    `| Field | Value |`,
    `|---|---|`,
    `| Plan A (under test) | ${labelA} |`,
    `| Plan B (reference) | ${labelB} |`,
    `| Generated | ${generatedAt} |`,
    `| Missing scenarios | ${missing.length} |`,
    `| Partially-covered scenarios | ${partial.length} |`,
    `| Already-covered (cross-check) | ${alreadyCovered.length} |`,
    `| Skipped (out of scope per plan A) | ${skipped.length} |`,
    `| Potentially generalizable | ${generalizable.length} |`,
    ``,
    `## Missing scenarios (verdict = missing)`,
    ``,
  ]
  if (missing.length === 0) lines.push('_None._', '')
  for (const m of missing) lines.push(...renderMissing(m))

  lines.push(`## Partially-covered scenarios (verdict = partially_covered)`, ``)
  if (partial.length === 0) lines.push('_None._', '')
  for (const m of partial) lines.push(...renderPartial(m))

  lines.push(`## Already-covered (cross-check)`, ``)
  if (alreadyCovered.length === 0) {
    lines.push('_None._', '')
  } else {
    lines.push('| Reference section | Plan A section | Evidence |', '|---|---|---|')
    for (const e of alreadyCovered) {
      lines.push(`| ${esc(e.scenario_in_reference)} | ${esc(e.plan_a_section)} | ${esc(e.evidence_snippet)} |`)
    }
    lines.push('')
  }

  lines.push(`## Skipped in reference (intentional exclusions)`, ``)
  if (skipped.length === 0) {
    lines.push('_None._', '')
  } else {
    lines.push('| Reference section | Reason to skip |', '|---|---|')
    for (const s of skipped) {
      lines.push(`| ${esc(s.scenario_in_reference)} | ${esc(s.reason_to_skip)} |`)
    }
    lines.push('')
  }

  if (generalizable.length > 0) {
    lines.push(`## Potentially generalizable patterns (future XF mining candidates)`, ``)
    for (const m of generalizable) {
      const rationale = m.rationale_for_generalizability || 'no rationale provided'
      lines.push(`- **${m.title || m.scenario_id}** (\`${m.scenario_id}\`) — ${rationale}`)
    }
    lines.push('')
  }

  return lines.join('\n')
}
