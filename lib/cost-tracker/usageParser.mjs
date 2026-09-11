// I/O boundary: collect ## Usage blocks and usage_<stage>.json sidecars off
// disk. The PARSING itself is pure and lives in usageParsers.mjs, so a pure
// consumer (lib/run-trace/llm.mjs) can apply the identical rules without
// inheriting this module's `node:fs` import. Every parser is re-exported here,
// so importers of this path are unchanged.

import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
import {
  collectedUsageReport,
  parseAgentUsageBlock,
  parseUsageBlock,
  parseUsageCandidate,
  parseUsageSidecar,
  sidecarProvenance,
  tokensAllZero,
  usageTokensAndTiming,
} from './usageParsers.mjs'

export { parseAgentUsageBlock, parseUsageBlock, parseUsageSidecar, tokensAllZero }

const PROMPT_SIDECAR_SUFFIX = '.prompt.txt'

async function readPromptSidecar(runDir, relPath) {
  try {
    return await readFile(join(runDir, `${relPath}${PROMPT_SIDECAR_SUFFIX}`), 'utf8')
  } catch {
    return null
  }
}

export async function collectUsageReports(runDir, { stageFiles }) {
  const reports = []
  for (const [stage, relPath] of Object.entries(stageFiles)) {
    const abs = join(runDir, relPath)
    let raw
    try { raw = await readFile(abs, 'utf8') } catch { continue }
    if (extname(relPath) === '.json') {
      const parsed = parseUsageSidecar(raw)
      if (parsed) {
        reports.push(collectedUsageReport({
          stage,
          attempt: 1,
          source: sidecarProvenance(raw) || 'usage.json',
          ...usageTokensAndTiming(parsed),
        }))
      }
    } else {
      const tokens = parseUsageBlock(raw)
      if (tokens) reports.push({ stage, attempt: 1, tokens, source: 'block' })
    }
  }
  return reports
}

function normalizeCandidate(candidate, fallbackEstimate) {
  if (typeof candidate === 'string') return { path: candidate, estimate: fallbackEstimate }
  return {
    path: candidate.path,
    estimate: candidate.estimate !== false,
  }
}

function normalizeStageFileEntry(entry, stageKey) {
  if (typeof entry === 'string') {
    return { stage: stageKey, candidates: [normalizeCandidate(entry, true)], attempt: 1 }
  }

  if (Array.isArray(entry?.candidates)) {
    return {
      stage: entry.stage || stageKey,
      candidates: entry.candidates.map((candidate) => normalizeCandidate(candidate, false)),
      attempt: Number(entry.attempt || 1),
    }
  }

  return {
    stage: entry.stage || stageKey,
    candidates: [normalizeCandidate(entry.path, true)],
    attempt: Number(entry.attempt || 1),
  }
}

// When the subagent fails to report usage and we fall back to estimation,
// we lose input token visibility entirely (estimator only counts output bytes).
// spawnAgents writes the prompt to `<outputFile>.prompt.txt` next to the
// originally-dispatched output artifact. In the BCIN-7624 flow that's an
// earlier candidate (e.g. `phase6_output_rN.md`) whose zero-only usage block
// caused us to fall through to a draft for estimation — so the sidecar is NOT
// at the estimator candidate's path. Walk every candidate we visited for this
// stage so the augmenter finds the sidecar regardless of where it lives.
async function augmentInputFromPromptSidecar(runDir, visitedPaths, tokens, source, estimator) {
  if (source !== 'estimated' && source !== 'estimated_fallback') return tokens
  if (typeof estimator !== 'function') return tokens
  if (tokens.input) return tokens

  for (const relPath of visitedPaths) {
    const promptRaw = await readPromptSidecar(runDir, relPath)
    if (promptRaw == null) continue
    const inputEstimate = estimator(promptRaw, { role: 'input' })
    return { ...tokens, input: inputEstimate.input }
  }
  return tokens
}

async function collectStageUsage(runDir, stageKey, entry, { estimator, allowAgentUsageBlocks, onWarning }) {
  const normalized = normalizeStageFileEntry(entry, stageKey)
  const isObjectCandidate = typeof entry?.candidates?.[0] === 'object'
  let priorZeroOnly = false
  const visitedPaths = []

  for (const candidate of normalized.candidates) {
    const abs = join(runDir, candidate.path)
    let raw
    try { raw = await readFile(abs, 'utf8') } catch { continue }
    visitedPaths.push(candidate.path)

    const parsed = parseUsageCandidate(candidate.path, raw, {
      allowAgentUsageBlocks,
      estimator: candidate.estimate ? estimator : undefined,
      priorZeroOnly,
    })
    if (parsed?.sawZeroOnlyUsage) priorZeroOnly = true
    if (parsed && !parsed.unresolved) {
      const { tokens, source, duration_ms, timing_source } = parsed
      const augmentedTokens = await augmentInputFromPromptSidecar(
        runDir, visitedPaths, tokens, source, estimator,
      )
      return collectedUsageReport({
        stage: normalized.stage,
        attempt: normalized.attempt,
        tokens: augmentedTokens,
        source,
        duration_ms,
        timing_source,
      })
    }
    if (!candidate.estimate && !isObjectCandidate) {
      onWarning(`[cost-tracker] malformed usage artifact: ${candidate.path}`)
      return null
    }
  }
  return null
}

export async function collectUsageReportsWithFallback(runDir, {
  stageFiles,
  estimator,
  allowAgentUsageBlocks = true,
  onWarning = () => {},
}) {
  const reports = []
  for (const [stageKey, entry] of Object.entries(stageFiles)) {
    const report = await collectStageUsage(runDir, stageKey, entry, {
      estimator, allowAgentUsageBlocks, onWarning,
    })
    if (report) reports.push(report)
  }
  return reports
}
