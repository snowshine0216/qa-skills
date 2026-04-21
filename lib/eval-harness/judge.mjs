// judge.mjs — LLM-as-judge with decomposed rubrics.
//
// Anthropic's playbook: "Grade each dimension of a task … with an isolated
// LLM-as-judge rather than using one to grade all dimensions." This module
// runs one dispatch call per dimension, rescales weights around "unknown"
// responses (the escape hatch), and never throws.
//
// Two modes:
//   mode: 'stub'     — skip everything, return scores: null. Safe for CI.
//   mode: 'dispatch' — call caller-provided async `dispatch({dimension, prompt,
//                      rubricPath, artifactPaths})` returning `{score, rationale}`.
//
// A third mode — 'manifest' — is provided by the adapter wiring (the adapter
// wraps the existing `spawnLlmGrader` pattern and hands this module a `dispatch`
// that resolves against a SPAWN_MANIFEST).
//
// I/O boundary: `buildJudgePrompt` reads the rubric file and artifact files from
// disk. Pure helpers (`parseJudgeResponse`, `weightedOverall`) have no I/O.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export function parseJudgeResponse(raw, { normalize5 = false } = {}) {
  if (!raw || typeof raw !== 'string') return { score: null, rationale: '' }
  // Try fenced JSON first.
  let jsonText = null
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fence) jsonText = fence[1].trim()
  if (!jsonText) {
    // Greedily match the first { ... } block.
    const idx = raw.indexOf('{')
    const last = raw.lastIndexOf('}')
    if (idx !== -1 && last > idx) jsonText = raw.slice(idx, last + 1)
  }
  if (!jsonText) return { score: null, rationale: '' }
  let parsed
  try { parsed = JSON.parse(jsonText) } catch { return { score: null, rationale: '' } }
  let score = parsed.score
  if (score === 'unknown') return { score: 'unknown', rationale: parsed.rationale || '' }
  if (typeof score !== 'number' || !Number.isFinite(score)) return { score: null, rationale: parsed.rationale || '' }
  if (normalize5) score = score / 5
  if (score < 0) score = 0
  if (score > 1) score = 1
  return { score, rationale: parsed.rationale || '' }
}

export function weightedOverall(scores) {
  const numeric = scores.filter((s) => typeof s.score === 'number' && Number.isFinite(s.score))
  if (numeric.length === 0) return null
  const totalWeight = numeric.reduce((acc, s) => acc + (s.weight || 0), 0)
  if (totalWeight === 0) return null
  const weighted = numeric.reduce((acc, s) => acc + s.score * (s.weight || 0), 0)
  return weighted / totalWeight
}

export async function buildJudgePrompt({ rubricPath, runDir, artifactPaths }) {
  const template = await readFile(rubricPath, 'utf8')
  const parts = []
  for (const p of artifactPaths || []) {
    const body = await readFile(join(runDir, p), 'utf8').catch(() => '(missing)')
    parts.push(`## ${p}\n${body}`)
  }
  return template.replace('{{artifact_content}}', parts.join('\n\n---\n\n'))
}

export async function runJudges({
  stageId, runDir, rubrics, artifactPaths, mode = 'stub', dispatch,
}) {
  if (!rubrics || rubrics.length === 0) {
    return { mode, scores: {}, overall: null, details: [] }
  }
  if (mode === 'stub') {
    return {
      mode,
      scores: Object.fromEntries(rubrics.map((r) => [r.dimension, null])),
      overall: null,
      details: [],
    }
  }
  if (mode === 'dispatch' && typeof dispatch !== 'function') {
    const details = rubrics.map((r) => ({
      dimension: r.dimension,
      weight: r.weight,
      score: null,
      rationale: '',
      error: 'judge mode=dispatch requires a dispatch function',
    }))
    return {
      mode,
      scores: Object.fromEntries(details.map((d) => [d.dimension, d.score])),
      overall: null,
      details,
    }
  }

  const details = await Promise.all(rubrics.map(async (r) => {
    try {
      const prompt = await buildJudgePrompt({
        rubricPath: r.rubricPath, runDir, artifactPaths,
      })
      const response = await dispatch({
        dimension: r.dimension,
        prompt,
        rubricPath: r.rubricPath,
        artifactPaths,
        stageId,
      })
      const normalized = normalizeDispatchResponse(response, r)
      return { dimension: r.dimension, weight: r.weight, ...normalized }
    } catch (e) {
      return { dimension: r.dimension, weight: r.weight, score: null, rationale: '', error: e?.message || String(e) }
    }
  }))

  const scores = Object.fromEntries(details.map((d) => [d.dimension, d.score]))
  const overall = weightedOverall(details)
  return { mode, scores, overall, details }
}

function normalizeDispatchResponse(response, rubric) {
  if (!response || typeof response !== 'object') return { score: null, rationale: '' }
  if (typeof response.raw === 'string' && !('score' in response)) {
    return parseJudgeResponse(response.raw, { normalize5: rubric?.normalize5 })
  }
  if (response.score === 'unknown') return { score: 'unknown', rationale: response.rationale || '' }
  if (typeof response.score === 'number' && Number.isFinite(response.score)) {
    let s = response.score
    if (rubric?.normalize5) s = s / 5
    if (s < 0) s = 0
    if (s > 1) s = 1
    return { score: s, rationale: response.rationale || '' }
  }
  return { score: null, rationale: response.rationale || '' }
}
