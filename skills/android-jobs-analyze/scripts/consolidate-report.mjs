import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

// Pure: escape a value for safe embedding in a Markdown table cell
function mdCell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')
}

// Pure: group verdicts by verdict type
export function groupByVerdict(verdicts) {
  const groups = { real_failure: [], false_alarm: [], update_baseline: [], unknown: [] }
  for (const v of verdicts) {
    if (groups[v.verdict]) {
      groups[v.verdict].push(v)
    } else {
      groups.unknown.push(v)
    }
  }
  return groups
}

// Pure: build the consolidated markdown report
export function buildReport(verdicts, noImagesJobs, meta, consoleVerdicts = []) {
  const grouped = groupByVerdict(verdicts)
  const uniqueJobsWithVerdicts = new Set(verdicts.map(v => v.jobName)).size
  const totalJobs = uniqueJobsWithVerdicts + noImagesJobs.length

  const lines = [
    `# Android Jobs Analysis — ${meta.view} — ${meta.timestamp}`,
    '',
    `CI: ${meta.ciLabel} | View: ${meta.view} | Run Dir: ${meta.runDir}`,
    '',
    '## Overview',
    '',
    '| Metric | Count |',
    '|--------|-------|',
    `| Total Failing Jobs | ${totalJobs} |`,
    `| Real Failures | ${grouped.real_failure.length} |`,
    `| Intentional Changes | ${grouped.update_baseline.length} |`,
    `| False Alarms | ${grouped.false_alarm.length} |`,
    `| Needs Human Review | ${grouped.unknown.length} |`,
    `| Jobs with No Images | ${noImagesJobs.length} |`,
    `| Console Logs Analyzed | ${consoleVerdicts.length} |`,
    '',
    '## Real Failures',
    '',
  ]

  if (grouped.real_failure.length === 0) {
    lines.push('_No real failures detected._', '')
  } else {
    lines.push('| Job | Image Pair | Verdict | Confidence | Reason |')
    lines.push('|-----|------------|---------|------------|--------|')
    for (const v of grouped.real_failure) {
      lines.push(`| ${mdCell(v.jobName)} | ${mdCell(v.label)} | Real failure | ${mdCell(v.confidence)} | ${mdCell(v.reason)} |`)
    }
    lines.push('')
  }

  lines.push('## Intentional Changes — Baseline Updates Required', '')
  if (grouped.update_baseline.length === 0) {
    lines.push('_No intentional changes detected._', '')
  } else {
    lines.push('| Job | Image Pair | Confidence | Reason |')
    lines.push('|-----|------------|------------|--------|')
    for (const v of grouped.update_baseline) {
      lines.push(`| ${mdCell(v.jobName)} | ${mdCell(v.label)} | ${mdCell(v.confidence)} | ${mdCell(v.reason)} |`)
    }
    lines.push('')
  }

  lines.push('## Needs Human Review', '')
  if (grouped.unknown.length === 0) {
    lines.push('_No items need human review._', '')
  } else {
    lines.push('| Job | Image Pair | Confidence | Reason |')
    lines.push('|-----|------------|------------|--------|')
    for (const v of grouped.unknown) {
      lines.push(`| ${mdCell(v.jobName)} | ${mdCell(v.label)} | ${mdCell(v.confidence)} | ${mdCell(v.reason)} |`)
    }
    lines.push('')
  }

  lines.push('## False Alarms', '')
  if (grouped.false_alarm.length === 0) {
    lines.push('_No false alarms._', '')
  } else {
    lines.push('| Job | Image Pair | Confidence | Reason |')
    lines.push('|-----|------------|------------|--------|')
    for (const v of grouped.false_alarm) {
      lines.push(`| ${mdCell(v.jobName)} | ${mdCell(v.label)} | ${mdCell(v.confidence)} | ${mdCell(v.reason)} |`)
    }
    lines.push('')
  }

  lines.push('## No Images Captured', '')
  if (noImagesJobs.length === 0) {
    lines.push('_All jobs had images._', '')
  } else {
    const consoleByJob = new Map(consoleVerdicts.map(v => [v.jobName, v]))
    lines.push('| Job | Build | Failure Category | Reason | Key Errors |')
    lines.push('|-----|-------|-----------------|--------|------------|')
    for (const job of noImagesJobs) {
      const cv = consoleByJob.get(job.jobName)
      if (cv) {
        const keyErrors = cv.key_errors.slice(0, 3).join('; ') || '—'
        lines.push(`| ${mdCell(job.jobName)} | ${mdCell(job.buildUrl)} | ${mdCell(cv.category)} | ${mdCell(cv.failure_reason)} | ${mdCell(keyErrors)} |`)
      } else {
        lines.push(`| ${mdCell(job.jobName)} | ${mdCell(job.buildUrl)} | — | No PNG artifacts found | — |`)
      }
    }
    lines.push('')
  }

  return lines.join('\n')
}

// Effect: load all verdict JSON files for a run
export function loadVerdicts(runDir, jobAnalyses) {
  const verdicts = []
  for (const job of jobAnalyses) {
    if (job.noImages) continue
    const imagesDir = join(runDir, 'jobs', sanitizeJobName(job.jobName), 'images')
    if (!existsSync(imagesDir)) continue
    for (const pair of job.imagePairs) {
      const verdictPath = join(imagesDir, `verdict-${pair.label}.json`)
      if (!existsSync(verdictPath)) {
        console.warn(`[android-jobs-analyze] Missing verdict for ${job.jobName}/${pair.label}`)
        continue
      }
      try {
        const raw = JSON.parse(readFileSync(verdictPath, 'utf8'))
        // Coerce agent-generated fields to strings to avoid [object Object] in report
        verdicts.push({
          ...raw,
          verdict: String(raw.verdict ?? 'unknown'),
          confidence: String(raw.confidence ?? ''),
          reason: String(raw.reason ?? ''),
          image_description: String(raw.image_description ?? ''),
          jobName: job.jobName,
          label: `${job.jobName}/${pair.label}`,
        })
      } catch (err) {
        console.warn(`[android-jobs-analyze] Failed to parse verdict for ${job.jobName}/${pair.label}: ${err.message}`)
      }
    }
  }
  return verdicts
}

// Effect: load console verdict JSON files for noImages jobs
export function loadConsoleVerdicts(runDir, noImagesJobs) {
  const verdicts = []
  for (const job of noImagesJobs) {
    const jobDir = join(runDir, 'jobs', sanitizeJobName(job.jobName))
    const verdictPath = join(jobDir, 'console-verdict.json')
    if (!existsSync(verdictPath)) {
      console.warn(`[android-jobs-analyze] Missing console verdict for ${job.jobName}`)
      continue
    }
    try {
      const raw = JSON.parse(readFileSync(verdictPath, 'utf8'))
      verdicts.push({
        failure_reason: String(raw.failure_reason ?? ''),
        category: String(raw.category ?? 'unknown'),
        key_errors: Array.isArray(raw.key_errors) ? raw.key_errors.map(String) : [],
        confidence: String(raw.confidence ?? ''),
        jobName: job.jobName,
      })
    } catch (err) {
      console.warn(`[android-jobs-analyze] Failed to parse console verdict for ${job.jobName}: ${err.message}`)
    }
  }
  return verdicts
}

function sanitizeJobName(name) {
  return String(name).replace(/[^a-zA-Z0-9_-]/g, '_')
}
