// I/O module: raw collector for strategy-knowledge ingest pipeline.
// Copies source skill output files into knowledge/raw/<source>/<key>/.
// No LLM involved — pure file copy with validation.

import { mkdirSync, readdirSync, statSync, copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

// Allowed source skills (allowlist)
const ALLOWED_SOURCES = new Set(['qa-plan-orchestrator', 'qa-browser-test', 'defects-analysis'])

// Jira key regex: PROJECT-number (uppercase letters + digits, hyphen, number)
const JIRA_KEY_REGEX = /^[A-Z][A-Z0-9]+-\d+$/

/**
 * Collect raw output files from a source skill run into knowledge/raw/.
 *
 * @param {string} outputDir - Path to repo output/ directory
 * @param {string} source - Source skill name (allowlisted)
 * @param {string} runKey - Jira issue key (e.g., 'BCIN-2681')
 * @param {string} rawDir - Path to knowledge/raw/ staging directory
 * @returns {Promise<{ collected: string[], warnings: string[] }>}
 */
export async function collect(outputDir, source, runKey, rawDir) {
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

  const sourceRunDir = join(outputDir, source, runKey)

  // Non-fatal: source run dir doesn't exist
  if (!existsSync(sourceRunDir)) {
    return {
      collected: [],
      warnings: [`No output found for ${source}/${runKey}: directory not found`],
    }
  }

  // Gather .md files from top-level and context/ subdirectory
  const mdFiles = gatherMdFiles(sourceRunDir)

  if (mdFiles.length === 0) {
    return {
      collected: [],
      warnings: [`No output files found for ${source}/${runKey}`],
    }
  }

  // Create destination directory
  const destDir = join(rawDir, source, runKey)
  mkdirSync(destDir, { recursive: true })

  // Copy files
  const collected = []
  for (const { srcPath, relativeName } of mdFiles) {
    const destPath = join(destDir, relativeName)
    // Ensure parent dir exists (handles context/ subdirectory)
    const parentDir = join(destPath, '..')
    mkdirSync(parentDir, { recursive: true })
    copyFileSync(srcPath, destPath)
    collected.push(destPath)
  }

  return { collected, warnings: [] }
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
