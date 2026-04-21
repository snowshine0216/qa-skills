// guardrails.mjs — code-based checks (the "hard" grader in Anthropic's taxonomy).
//
// Each guardrail spec is `{ id, check(ctx) -> { ok, failure? } }`. `runGuardrails`
// executes them serially (cheap) and normalizes failures. Built-in checks cover
// the common cases (file presence, non-empty, required sections, JSON validity,
// banned phrases, line count). Adapters can mix these with domain-specific
// closures.

import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

export async function runGuardrails({ specs, ctx }) {
  const out = []
  for (const spec of specs) {
    try {
      const raw = await spec.check(ctx)
      if (!raw || typeof raw !== 'object') {
        out.push({ id: spec.id, ok: false, failure: 'check must return { ok, failure? } object' })
        continue
      }
      if (raw.ok) out.push({ id: spec.id, ok: true })
      else out.push({ id: spec.id, ok: false, failure: raw.failure || 'unspecified failure' })
    } catch (e) {
      out.push({ id: spec.id, ok: false, failure: e?.message || String(e) })
    }
  }
  return out
}

async function statOrNull(p) {
  try { return await stat(p) } catch { return null }
}

async function readOrNull(p) {
  try { return await readFile(p, 'utf8') } catch { return null }
}

export const builtInChecks = {
  fileExists: ({ path }) => async (ctx) => {
    const full = join(ctx.runDir, path)
    const s = await statOrNull(full)
    return s ? { ok: true } : { ok: false, failure: `file missing: ${path}` }
  },

  nonEmptyFile: ({ path }) => async (ctx) => {
    const full = join(ctx.runDir, path)
    const s = await statOrNull(full)
    if (!s) return { ok: false, failure: `file missing: ${path}` }
    return s.size > 0 ? { ok: true } : { ok: false, failure: `empty file: ${path}` }
  },

  containsSections: ({ path, sections }) => async (ctx) => {
    const body = await readOrNull(join(ctx.runDir, path))
    if (body === null) return { ok: false, failure: `file missing: ${path}` }
    const missing = sections.filter((s) => !body.includes(s))
    return missing.length === 0
      ? { ok: true }
      : { ok: false, failure: `missing sections in ${path}: ${missing.join(', ')}` }
  },

  jsonValid: ({ path }) => async (ctx) => {
    const body = await readOrNull(join(ctx.runDir, path))
    if (body === null) return { ok: false, failure: `file missing: ${path}` }
    try { JSON.parse(body); return { ok: true } }
    catch (e) { return { ok: false, failure: `JSON parse error in ${path}: ${e.message}` } }
  },

  bannedPhrases: ({ path, phrases }) => async (ctx) => {
    const body = await readOrNull(join(ctx.runDir, path))
    if (body === null) return { ok: false, failure: `file missing: ${path}` }
    const hits = phrases.filter((p) => body.includes(p))
    return hits.length === 0
      ? { ok: true }
      : { ok: false, failure: `banned phrase(s) in ${path}: ${hits.join(', ')}` }
  },

  lineCountAtLeast: ({ path, min }) => async (ctx) => {
    const body = await readOrNull(join(ctx.runDir, path))
    if (body === null) return { ok: false, failure: `file missing: ${path}` }
    const lines = body.split('\n').filter(Boolean).length
    return lines >= min
      ? { ok: true }
      : { ok: false, failure: `line count ${lines} < ${min} in ${path}` }
  },
}
