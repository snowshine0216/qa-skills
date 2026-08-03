import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { inspectXMindArchive } from './archive.mjs'

export async function diagnoseXMindBytes({ bytes, mediaType = null, title = null, limits }) {
  const inspection = await inspectXMindArchive({ bytes, limits })
  const firstError = inspection.errors[0] ?? null
  return {
    schema_version: 1,
    title,
    media_type: mediaType,
    size: bytes.length,
    magic: bytes.subarray(0, 4).toString('hex'),
    sha256: createHash('sha256').update(bytes).digest('hex'),
    representation: inspection.representation,
    entry_count: inspection.entries.length,
    declared_uncompressed_bytes: inspection.uncompressedBytes,
    limit_result: inspection.ok ? 'accepted' : 'rejected',
    failure_code: firstError?.code ?? null,
    reason: firstError?.message ?? 'archive passed safety inspection',
    release_gate_impact: !inspection.ok,
  }
}

export const diagnoseXMindFile = async ({ inputPath, ...options }) => (
  diagnoseXMindBytes({ ...options, bytes: await readFile(inputPath) })
)
