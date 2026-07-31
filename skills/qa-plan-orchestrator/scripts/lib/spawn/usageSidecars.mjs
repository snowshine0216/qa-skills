import { readFile, writeFile } from 'node:fs/promises'
import {
  buildUsageSidecarDocument,
  classifyTokens,
  promptSidecarPath,
  usageSidecarPath,
} from '../../../../../lib/run-trace/llm.mjs'

async function readOptional(path) {
  try { return await readFile(path, 'utf8') } catch { return null }
}

const TOKEN_FIELDS = Object.freeze([
  'input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens',
])

function parseValidUsageSidecar(text) {
  if (typeof text !== 'string') return null
  let document
  try { document = JSON.parse(text) } catch { return null }
  if (document?.schema_version !== 1 || !['exact', 'estimated'].includes(document?.source)) return null
  const validCounters = TOKEN_FIELDS.every((field) => Number.isFinite(document[field]) && document[field] >= 0)
  const hasMeasuredTokens = TOKEN_FIELDS.some((field) => document[field] > 0)
  return validCounters && hasMeasuredTokens ? document : null
}

export async function ensureUsageSidecar(entry) {
  if (!entry?.outputFile || typeof entry.output !== 'string') return null
  const path = usageSidecarPath(entry.outputFile)
  const existing = await readOptional(path)
  const promptText = await readOptional(promptSidecarPath(entry.outputFile))
  const existingDocument = parseValidUsageSidecar(existing)
  if (existingDocument) return existingDocument

  const classification = classifyTokens({ outputText: entry.output, promptText })
  const document = buildUsageSidecarDocument(classification)
  if (!document) return null
  await writeFile(path, `${JSON.stringify(document, null, 2)}\n`, 'utf8')
  return document
}

export const ensureUsageSidecars = (entries = []) => Promise.all(entries.map(ensureUsageSidecar))
