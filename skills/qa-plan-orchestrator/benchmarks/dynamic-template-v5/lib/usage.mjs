import { readFile, writeFile } from 'node:fs/promises'
import { buildUsageSidecarDocument, classifyTokens, usageSidecarPath } from '../../../../../lib/run-trace/llm.mjs'
import { measured } from '../../../../../lib/run-trace/schema.mjs'

const FIELDS = Object.freeze(['input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens'])

async function readOptional(path) {
  try { return await readFile(path, 'utf8') } catch { return null }
}

function exactClassification(runtimeUsage) {
  if (!runtimeUsage || typeof runtimeUsage !== 'object') return null
  const valid = FIELDS.every((field) => Number.isFinite(runtimeUsage[field]) && runtimeUsage[field] >= 0)
  const measuredAny = FIELDS.some((field) => runtimeUsage[field] > 0)
  if (!valid || !measuredAny) return null
  return {
    tokens: measured({
      input: runtimeUsage.input_tokens,
      output: runtimeUsage.output_tokens,
      cache_read: runtimeUsage.cache_read_tokens,
      cache_creation: runtimeUsage.cache_creation_tokens,
    }),
    tokenSource: 'exact',
  }
}

export async function writeUsageSidecar({ promptPath, outputPath, runtimeUsage } = {}) {
  const outputText = await readOptional(outputPath)
  const promptText = await readOptional(promptPath)
  const classification = exactClassification(runtimeUsage) ?? classifyTokens({ outputText, promptText })
  const document = buildUsageSidecarDocument(classification)
  const path = usageSidecarPath(outputPath)
  if (document) await writeFile(path, `${JSON.stringify(document, null, 2)}\n`, 'utf8')
  return { document, classification, path: document ? path : null }
}
