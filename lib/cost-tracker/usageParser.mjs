// I/O boundary: collect ## Usage blocks and usage_<stage>.json sidecars off
// disk. The PARSING itself is pure and lives in usageParsers.mjs, so a pure
// consumer (lib/run-trace/llm.mjs) can apply the identical rules without
// inheriting this module's `node:fs` import. Every parser is re-exported here,
// so importers of this path are unchanged.

import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
import {
  parseAgentUsageBlock,
  parseUsageBlock,
  parseUsageSidecar,
  tokensAllZero,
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
      const tokens = parseUsageSidecar(raw)
      if (tokens) reports.push({ stage, attempt: 1, tokens, source: 'usage.json' })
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

function parseUsageCandidate(relPath, raw, { allowAgentUsageBlocks = true, estimator, priorZeroOnly = false }) {
  let sawZeroOnlyUsage = priorZeroOnly

  if (extname(relPath) === '.json') {
    const tokens = parseUsageSidecar(raw)
    if (tokens) {
      if (!tokensAllZero(tokens)) return { tokens, source: structuredSidecarSource(raw) || 'usage.json', sawZeroOnlyUsage }
      sawZeroOnlyUsage = true
      // Fall through to estimator when sidecar exists but reports all zeros.
    }
  } else {
    const parsed = parseUsageBlock(raw)
    if (parsed) {
      if (!tokensAllZero(parsed)) return { tokens: parsed, source: 'block', sawZeroOnlyUsage }
      sawZeroOnlyUsage = true
      // Zero-only ## Usage block → treat as subagent failed to report; fall through.
    }

    if (allowAgentUsageBlocks !== false) {
      const agentParsed = parseAgentUsageBlock(raw)
      if (agentParsed) {
        if (!tokensAllZero(agentParsed)) {
          return { tokens: agentParsed, source: 'agent_usage', sawZeroOnlyUsage }
        }
        sawZeroOnlyUsage = true
      }
    }
  }

  if (typeof estimator === 'function') {
    // estimated_fallback: triggered because at least one prior artifact reported
    // a zero-only usage block (subagent failed to capture true usage).
    // estimated: no usage block of any kind was present in any candidate artifact.
    const source = sawZeroOnlyUsage ? 'estimated_fallback' : 'estimated'
    return { tokens: estimator(raw, { role: 'output' }), source, sawZeroOnlyUsage }
  }

  return { unresolved: true, sawZeroOnlyUsage }
}

function structuredSidecarSource(raw) {
  try {
    const source = JSON.parse(raw)?.source
    return source === 'exact' || source === 'estimated' ? source : null
  } catch {
    return null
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

export async function collectUsageReportsWithFallback(runDir, {
  stageFiles,
  estimator,
  allowAgentUsageBlocks = true,
  onWarning = () => {},
}) {
  const reports = []

  for (const [stageKey, entry] of Object.entries(stageFiles)) {
    const normalized = normalizeStageFileEntry(entry, stageKey)
    const isObjectCandidate = typeof entry?.candidates?.[0] === 'object'
    let priorZeroOnly = false
    // Track every candidate path we actually read for this stage so the prompt
    // sidecar lookup can search earlier candidates' sidecars when a later
    // candidate became the estimator target.
    const visitedPaths = []

    for (const candidate of normalized.candidates) {
      const abs = join(runDir, candidate.path)
      let raw

      try {
        raw = await readFile(abs, 'utf8')
      } catch {
        continue
      }
      visitedPaths.push(candidate.path)

      const parsed = parseUsageCandidate(candidate.path, raw, {
        allowAgentUsageBlocks,
        estimator: candidate.estimate ? estimator : undefined,
        priorZeroOnly,
      })

      if (parsed && parsed.sawZeroOnlyUsage) priorZeroOnly = true

      if (parsed && !parsed.unresolved) {
        const { tokens, source } = parsed
        const augmentedTokens = await augmentInputFromPromptSidecar(
          runDir, visitedPaths, tokens, source, estimator,
        )
        reports.push({ stage: normalized.stage, attempt: normalized.attempt, tokens: augmentedTokens, source })
        break
      } else if (!candidate.estimate && !isObjectCandidate) {
        // strict string-candidate mode: warn and stop on first readable-but-malformed file
        onWarning(`[cost-tracker] malformed usage artifact: ${candidate.path}`)
        break
      }
      // object candidate with estimate:false and no parse result → fall through to next candidate
    }
  }

  return reports
}
