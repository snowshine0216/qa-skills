// I/O module: raw collector for strategy-knowledge ingest pipeline.
// Copies source skill output files into knowledge/raw/<source>/<key>/.
// No LLM involved — pure file copy with validation.
//
// Task 8 Step 6: alongside top-level and context/ Markdown, the collector
// takes EXACTLY ONE JSON basename — knowledge_feedback_results.json, the
// browser run's sanitized feedback sidecar — and only after it passes
// validateFeedbackEvidence (typed fields, relative result refs, alias/hashed
// environment, clean secret scan). Every other JSON is ignored; a sidecar
// that fails validation is refused with a visible warning, never collected.

import { mkdirSync, readdirSync, statSync, copyFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateFeedbackEvidence } from './feedbackEvidenceValidator.mjs'

// Allowed source skills (allowlist)
const ALLOWED_SOURCES = new Set(['qa-plan-orchestrator', 'qa-browser-test', 'defects-analysis'])

// The ONLY JSON basename the collector may take, validated before collection.
const FEEDBACK_BASENAME = 'knowledge_feedback_results.json'

// Jira key regex: PROJECT-number (uppercase letters + digits, hyphen, number)
const JIRA_KEY_REGEX = /^[A-Z][A-Z0-9]+-\d+$/

/**
 * Collect raw output files from a source skill run into knowledge/raw/.
 *
 * @param {string} outputDir - Path to repo output/ directory
 * @param {string} source - Source skill name (allowlisted)
 * @param {string} runKey - Jira issue key (e.g., 'BCIN-2681')
 * @param {string} rawDir - Path to knowledge/raw/ staging directory
 * @param {{ sourceRunDir?: string }} [opts] - sourceRunDir overrides the derived
 *   output/<source>/<runKey> path. Needed since S0 made qa-plan-orchestrator
 *   run-scoped: its artifacts live at output/<source>/<key>/runs/<run-id>/, so
 *   the derived path now resolves to a directory holding only `latest` and
 *   `runs` and collects nothing. Opt-in on purpose — callers that still use the
 *   flat layout (cmd-collect.mjs, qa-browser-test) pass nothing and are
 *   unaffected.
 * @returns {Promise<{ collected: string[], warnings: string[] }>}
 */
export async function collect(outputDir, source, runKey, rawDir, opts = {}) {
  // Validate source
  if (!ALLOWED_SOURCES.has(source)) {
    throw new Error(
      `Invalid source '${source}'. Allowed: ${[...ALLOWED_SOURCES].join(', ')}`
    )
  }

  // Validate runKey
  if (!JIRA_KEY_REGEX.test(runKey)) {
    throw new Error(
      `Invalid run key '${runKey}'. Expected Jira key format (e.g., BCIN-2681)`
    )
  }

  const sourceRunDir = opts.sourceRunDir || join(outputDir, source, runKey)

  // Non-fatal: source run dir doesn't exist
  if (!existsSync(sourceRunDir)) {
    return {
      collected: [],
      warnings: [`No output found for ${source}/${runKey}: directory not found`],
    }
  }

  // Gather .md files from top-level and context/ subdirectory, plus the one
  // allowlisted feedback sidecar (validated first — reject means not gathered).
  const mdFiles = gatherMdFiles(sourceRunDir)
  const feedback = gatherFeedbackSidecar(sourceRunDir)
  const files = [...mdFiles, ...feedback.files]

  if (files.length === 0) {
    return {
      collected: [],
      warnings: [...feedback.warnings, `No output files found for ${source}/${runKey}`],
    }
  }

  // Create destination directory
  const destDir = join(rawDir, source, runKey)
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

  return { collected, warnings: feedback.warnings }
}

/**
 * Gather the single allowlisted feedback sidecar, if present AND valid.
 * Fail-closed: parse or validation failure refuses collection with a warning —
 * unrestricted runtime payloads never enter strategy-knowledge.
 * @param {string} runDir
 * @returns {{ files: Array<{srcPath: string, relativeName: string}>, warnings: string[] }}
 */
function gatherFeedbackSidecar(runDir) {
  const srcPath = join(runDir, FEEDBACK_BASENAME)
  if (!existsSync(srcPath)) return { files: [], warnings: [] }
  let document
  try {
    document = JSON.parse(readFileSync(srcPath, 'utf8'))
  } catch {
    return { files: [], warnings: [`Refused ${FEEDBACK_BASENAME}: not parseable JSON`] }
  }
  const { ok, errors } = validateFeedbackEvidence(document)
  if (!ok) {
    return {
      files: [],
      warnings: [`Refused ${FEEDBACK_BASENAME}: failed feedback evidence validation (${errors.slice(0, 3).join('; ')})`],
    }
  }
  return { files: [{ srcPath, relativeName: FEEDBACK_BASENAME }], warnings: [] }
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
        if (stat.isFile() && entry.endsWith('.md')) {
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
