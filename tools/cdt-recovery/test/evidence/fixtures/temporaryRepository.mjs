import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export async function withTemporaryRepository(run) {
  const root = mkdtempSync(join(tmpdir(), 'cdt-evidence-lineage-'))
  try {
    return await run(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}
