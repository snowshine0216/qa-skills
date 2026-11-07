// I/O module: raw collector for strategy-knowledge ingest pipeline.
// Copies source skill output files into knowledge/raw/<source>/<key>/.
// Validated closed_defect_record.json dests to <key>/<closureRevision>/.
// No LLM involved — pure file copy with validation.
// Allowlisted JSON: knowledge_feedback_results.json and closed_defect_record.json.
// The `rca` source copies rca.md + meta.json to rca/<key>/<jiraCommentId>/ (rcaSource.mjs).
// Each is validated before copy; a failed sidecar is refused, never collected.

import { mkdirSync, readdirSync, statSync, copyFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CLOSED_DEFECT_RECORD_BASENAME,
  CLOSED_DEFECT_SUMMARY_BASENAME,
  validateCustomerDefectRecord,
} from './customerDefectRecordValidator.mjs'
import { validateFeedbackEvidence } from './feedbackEvidenceValidator.mjs'
import { QA_PLANS_SOURCE, collectQaPlans, isQaPlansFeature } from './qaPlansSource.mjs'
import { RCA_SOURCE, collectRca } from './rcaSource.mjs'

// Allowed source skills (allowlist)
const ALLOWED_SOURCES = new Set([
  'qa-plan-orchestrator', 'qa-browser-test', 'defects-analysis', 'customer-defect-triage', RCA_SOURCE, QA_PLANS_SOURCE,
])

// The ONLY JSON basename the collector may take, validated before collection.
const FEEDBACK_BASENAME = 'knowledge_feedback_results.json'

// Jira key regex: PROJECT-number (uppercase letters + digits, hyphen, number)
const JIRA_KEY_REGEX = /^[A-Z][A-Z0-9]+-\d+$/

// qa-plans runs are keyed by feature folder, which may carry a platform slug; other sources by Jira key.
const validRunKey = (source, runKey) => source === QA_PLANS_SOURCE ? isQaPlansFeature(runKey) : JIRA_KEY_REGEX.test(runKey)

/**
 * Collect raw output files from a source skill run into knowledge/raw/.
 *
 * @param {string} outputDir - Path to repo output/ directory
 * @param {string} source - Source skill name (allowlisted)
 * @param {string} runKey - Jira issue key (e.g., 'BCIN-2681'); for qa-plans, the feature folder (e.g., 'BCIN-2681-web')
 * @param {string} rawDir - Path to knowledge/raw/ staging directory
 * @param {{ sourceRunDir?: string }} [opts] - explicit source directory (required for qa-plans)
 * @returns {Promise<{ collected: string[], warnings: string[], refused?: boolean, compileRun?: string }>}
 *   `refused` and `compileRun` (the `<KEY>/<commentId>` that compile takes) are set only by the `rca`
 *   source (see rcaSource.mjs).
 */
export async function collect(outputDir, source, runKey, rawDir, opts = {}) {
  if (!ALLOWED_SOURCES.has(source)) {
    throw new Error(
      `Invalid source '${source}'. Allowed: ${[...ALLOWED_SOURCES].join(', ')}`
    )
  }
  if (!validRunKey(source, runKey)) {
    throw new Error(
      `Invalid run key '${runKey}'. Expected Jira key format (e.g., BCIN-2681${source === QA_PLANS_SOURCE ? ' or BCIN-2681-web' : ''})`
    )
  }

  if (source === QA_PLANS_SOURCE) return collectQaPlans({ runDir: opts.sourceRunDir, runKey, rawDir })
  const sourceRunDir = opts.sourceRunDir || join(outputDir, source, runKey)

  // An approved, posted RCA has its own contract (rcaSource.mjs); a refusal, including a missing run dir,
  // sets `refused`.
  if (source === RCA_SOURCE) return collectRca({ runDir: sourceRunDir, runKey, rawDir })

  // Non-fatal: source run dir doesn't exist
  if (!existsSync(sourceRunDir)) {
    return {
      collected: [],
      warnings: [`No output found for ${source}/${runKey}: directory not found`],
    }
  }

  const { files, warnings, destSegment } = gatherCollectableFiles(sourceRunDir)

  if (files.length === 0) {
    return {
      collected: [],
      warnings: [...warnings, `No output files found for ${source}/${runKey}`],
    }
  }

  const destDir = destDirOf(rawDir, source, runKey, destSegment)
  mkdirSync(destDir, { recursive: true })

  // Copy files
  const collected = []
  for (const { srcPath, relativeName } of files) {
    const destPath = join(destDir, relativeName)
    // Ensure parent dir exists (handles context/ subdirectory)
    const parentDir = join(destPath, '..')
    mkdirSync(parentDir, { recursive: true })
    copyFileSync(srcPath, destPath)
    collected.push(destPath)
  }

  return { collected, warnings }
}

function destDirOf(rawDir, source, runKey, destSegment) {
  return destSegment
    ? join(rawDir, source, runKey, destSegment)
    : join(rawDir, source, runKey)
}

function gatherCollectableFiles(sourceRunDir) {
  const mdFiles = gatherMdFiles(sourceRunDir)
  const feedback = gatherFeedbackSidecar(sourceRunDir)
  const closed = gatherClosedDefectSidecar(sourceRunDir)
  return {
    files: [...mdFiles, ...feedback.files, ...closed.files],
    warnings: [...feedback.warnings, ...closed.warnings],
    destSegment: closed.closureRevision ?? null,
  }
}

function gatherValidatedJson(runDir, basename, validate, label) {
  const srcPath = join(runDir, basename)
  if (!existsSync(srcPath)) return { files: [], warnings: [] }
  let document
  try {
    document = JSON.parse(readFileSync(srcPath, 'utf8'))
  } catch {
    return { files: [], warnings: [`Refused ${basename}: not parseable JSON`] }
  }
  const { ok, errors } = validate(document)
  if (!ok) {
    return {
      files: [],
      warnings: [`Refused ${basename}: failed ${label} (${errors.slice(0, 3).join('; ')})`],
    }
  }
  return { files: [{ srcPath, relativeName: basename }], warnings: [], document }
}

function gatherClosedDefectSidecar(runDir) {
  const result = gatherValidatedJson(
    runDir, CLOSED_DEFECT_RECORD_BASENAME, validateCustomerDefectRecord, 'closed-defect validation',
  )
  if (result.files.length === 0) return result
  const mdPath = join(runDir, CLOSED_DEFECT_SUMMARY_BASENAME)
  const files = existsSync(mdPath)
    ? [...result.files, { srcPath: mdPath, relativeName: CLOSED_DEFECT_SUMMARY_BASENAME }]
    : result.files
  return {
    files,
    warnings: result.warnings,
    closureRevision: result.document?.closureRevision ?? null,
  }
}

function gatherFeedbackSidecar(runDir) {
  return gatherValidatedJson(runDir, FEEDBACK_BASENAME, validateFeedbackEvidence, 'feedback evidence validation')
}

/**
 * Gather .md files from top-level and context/ subdirectory of a run dir.
 * @param {string} runDir
 * @returns {Array<{srcPath: string, relativeName: string}>}
 */
function gatherMdFiles(runDir) {
  const results = []

  // Top-level .md files
  try {
    const entries = readdirSync(runDir)
    for (const entry of entries) {
      const srcPath = join(runDir, entry)
      try {
        const stat = statSync(srcPath)
        if (stat.isFile() && entry.endsWith('.md') && entry !== CLOSED_DEFECT_SUMMARY_BASENAME) {
          results.push({ srcPath, relativeName: entry })
        }
      } catch {
        // Skip unreadable entries
      }
    }
  } catch {
    // Can't read run dir
  }

  // context/ subdirectory .md files (flat — no deeper recursion needed)
  const contextDir = join(runDir, 'context')
  if (existsSync(contextDir)) {
    try {
      const entries = readdirSync(contextDir)
      for (const entry of entries) {
        const srcPath = join(contextDir, entry)
        try {
          const stat = statSync(srcPath)
          if (stat.isFile() && entry.endsWith('.md')) {
            results.push({ srcPath, relativeName: join('context', entry) })
          }
        } catch {
          // Skip unreadable entries
        }
      }
    } catch {
      // Can't read context dir
    }
  }

  return results
}
