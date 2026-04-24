/**
 * Shared I/O helpers for per-phase evaluators.
 *
 * Each helper returns either the file contents or `null` when the artifact is
 * absent. Per-phase evaluators distinguish "missing" from "malformed" so the
 * dashboard can show a stable signal — a fixture that hasn't yet produced a
 * draft is not the same kind of failure as a draft that is structurally wrong.
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { isAbsolute, join, relative } from 'node:path'

export async function readTextIfExists(path) {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

export async function readJsonIfExists(path) {
  const raw = await readTextIfExists(path)
  if (raw === null) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export async function statIfExists(path) {
  try {
    return await stat(path)
  } catch {
    return null
  }
}

/**
 * Find the highest-numbered draft for a phase under `<runDir>/drafts/`.
 * Mirrors the production resolver in runPhase.mjs:findLatestPhaseDraftPath
 * but returns null instead of throwing when nothing matches.
 *
 * The fixture pattern uses `<runDir>/expected/drafts/` — when the standard
 * drafts/ directory yields nothing, fall back to `expected/drafts/` so the
 * same evaluator works on both real run dirs and committed fixtures.
 */
export async function findLatestDraft(runDir, phaseId) {
  const candidates = [join(runDir, 'drafts'), join(runDir, 'expected', 'drafts')]
  const prefix = `qa_plan_${phaseId}_r`
  for (const dir of candidates) {
    const entries = await readdir(dir).catch(() => [])
    const matches = entries
      .filter((name) => name.startsWith(prefix) && name.endsWith('.md'))
      .map((name) => {
        const round = Number(name.slice(prefix.length).replace(/\.md$/, ''))
        return Number.isFinite(round) ? { name, round } : null
      })
      .filter(Boolean)
      .sort((a, b) => b.round - a.round)
    if (matches.length > 0) {
      return { path: join(dir, matches[0].name), round: matches[0].round, fileName: matches[0].name }
    }
  }
  return null
}

export function contextPath(runDir, fileName) {
  return join(runDir, 'context', fileName)
}

/**
 * Read the golden QA plan from expectedDir, trying golden_qa_plan.md first,
 * then qa_plan_final.md as a fallback. Returns null when neither exists or
 * expectedDir is absent.
 */
export async function readGoldenPlan(expectedDir) {
  if (!expectedDir) return null
  const candidates = [
    join(expectedDir, 'golden_qa_plan.md'),
    join(expectedDir, 'qa_plan_final.md'),
  ]
  for (const p of candidates) {
    const content = await readFile(p, 'utf8').catch(() => null)
    if (content) return content
  }
  return null
}

/**
 * Read and parse label_map.json from expectedDir. Returns {} when absent,
 * unreadable, or not a plain object.
 */
export async function readLabelMap(expectedDir) {
  if (!expectedDir) return {}
  try {
    const raw = await readFile(join(expectedDir, 'label_map.json'), 'utf8')
    const parsed = JSON.parse(raw)
    return typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Convert an absolute path to a path relative to runDir, suitable for use in
 * the dashboard's artifact_links field. Returns the original path when it is
 * not under runDir (defensive — should not happen in practice).
 */
export function relativeTo(runDir, absolutePath) {
  if (typeof absolutePath !== 'string') return absolutePath
  const rel = relative(runDir, absolutePath)
  // If the relative path escapes runDir (starts with ..) or is itself absolute,
  // the path is not inside runDir — return the original to avoid incorrect links.
  if (rel.startsWith('..') || isAbsolute(rel)) return absolutePath
  return rel
}
