// Pure: categorize results by classification
export function categorizeResults(results) {
  const groups = {
    needs_human_review: [],
    real_regression: [],
    environment_flake: [],
    false_alarm: [],
  }
  for (const r of results) {
    const key = groups[r.classification] ? r.classification : 'needs_human_review'
    groups[key].push(r)
  }
  // Sort each group by confidence descending
  for (const key of Object.keys(groups)) {
    groups[key].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))
  }
  return groups
}

// Pure: build overview stats
export function buildOverview(results, metadata = {}) {
  const groups = categorizeResults(results)
  return {
    totalJobs: metadata.totalJobs ?? 0,
    failedJobs: metadata.failedJobs ?? 0,
    imagesAnalyzed: results.length,
    realRegressions: groups.real_regression.length,
    flakes: groups.environment_flake.length,
    falseAlarms: groups.false_alarm.length,
    needsReview: groups.needs_human_review.length,
  }
}

// Pure: build a markdown table row with Jenkins link
function tableRow(r, jobUrl) {
  const link = jobUrl ? `[${r.jobName ?? 'Job'}](${jobUrl})` : (r.jobName ?? 'Job')
  return `| ${link} | ${r.testName} | ${r.classification} | ${r.confidence?.toFixed(2) ?? 'N/A'} | ${r.reasoning ?? ''} | ${jobUrl ? `[Build](${jobUrl})` : ''} |`
}

// Pure: build the full markdown report
export function buildReport(results, metadata = {}) {
  if (results.length === 0) {
    return [
      `# Jenkins Analysis Report`,
      `Generated: ${metadata.timestamp ?? new Date().toISOString()}`,
      `CI: ${metadata.ci ?? 'unknown'} | View: ${metadata.view ?? 'unknown'}`,
      ``,
      `## Overview`,
      `No failures found. All tests passing.`,
      ``,
    ].join('\n')
  }

  const overview = buildOverview(results, metadata)
  const groups = categorizeResults(results)

  const lines = [
    `# Jenkins Analysis Report`,
    `Generated: ${metadata.timestamp ?? new Date().toISOString()}`,
    `CI: ${metadata.ci ?? 'unknown'} | View: ${metadata.view ?? 'unknown'} | Run Key: ${metadata.runKey ?? 'unknown'}`,
    ``,
    `## Overview`,
    `- Total jobs analyzed: ${overview.totalJobs}`,
    `- Failed jobs: ${overview.failedJobs}`,
    `- Image comparisons analyzed: ${overview.imagesAnalyzed} (${overview.realRegressions} real regressions, ${overview.flakes} flakes, ${overview.falseAlarms} false alarms)`,
    `- Needs human review: ${overview.needsReview}`,
    ``,
  ]

  if (groups.needs_human_review.length > 0) {
    lines.push(`## Needs Human Review`, ``, `| Job | Test Scenario | Classification | Confidence | Reasoning | Link |`, `|-----|--------------|----------------|------------|-----------|------|`)
    for (const r of groups.needs_human_review) lines.push(tableRow(r, r.jobUrl))
    lines.push(``)
  }

  if (groups.real_regression.length > 0) {
    lines.push(`## Real Regressions`, ``, `| Job | Test Scenario | Classification | Confidence | Reasoning | Link |`, `|-----|--------------|----------------|------------|-----------|------|`)
    for (const r of groups.real_regression) lines.push(tableRow(r, r.jobUrl))
    lines.push(``)
  }

  if (groups.environment_flake.length > 0 || groups.false_alarm.length > 0) {
    lines.push(`## Environment Failures / False Alarms`, ``, `| Job | Test Scenario | Classification | Confidence | Reasoning | Link |`, `|-----|--------------|----------------|------------|-----------|------|`)
    for (const r of [...groups.environment_flake, ...groups.false_alarm]) lines.push(tableRow(r, r.jobUrl))
    lines.push(``)
  }

  return lines.join('\n')
}
