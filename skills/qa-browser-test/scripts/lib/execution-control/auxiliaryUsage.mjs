import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

export async function collectAuxiliaryUsage(runDir, result) {
  const path = join(runDir, 'control', 'auxiliary_usage.jsonl')
  await mkdir(dirname(path), { recursive: true })
  const record = {
    schema_version: 'qbt-auxiliary-usage/v1', aux_id: result.aux_id,
    generation: result.generation, active_seconds: result.active_seconds,
    usage: result.usage,
  }
  const existing = await readFile(path, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return ''
    throw error
  })
  const duplicate = existing.split('\n').filter(Boolean).map(JSON.parse).some((entry) => (
    entry.aux_id === result.aux_id && entry.generation === result.generation
  ))
  if (duplicate) return record
  await appendFile(path, canonicalLeanJson(record), 'utf8')
  return record
}
