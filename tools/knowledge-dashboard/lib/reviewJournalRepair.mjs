import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { preflightDurableJsonl, readDurableJsonl } from './durableJsonl.mjs'

export const repairJournal = async ({ journalPath, quarantineRoot }) => {
  const bytes = await readFile(journalPath)
  const tailOffset = bytes.lastIndexOf(0x0a) + 1
  const hasTail = tailOffset < bytes.length
  let quarantinePath = null
  if (hasTail) {
    quarantinePath = join(quarantineRoot, `${Date.now()}-tail.jsonl`)
    await mkdir(quarantineRoot, { recursive: true })
    await writeFile(quarantinePath, bytes.subarray(tailOffset))
  }
  try {
    const journal = await preflightDurableJsonl(journalPath, { safeRoot: dirname(journalPath) })
    return { mode: hasTail ? 'quarantined-tail' : 'clean', restoredPath: journalPath, quarantinePath, diagnostics: { records: journal.length } }
  } catch (error) {
    quarantinePath ??= join(quarantineRoot, `${Date.now()}-invalid.jsonl`)
    await mkdir(quarantineRoot, { recursive: true })
    try { await copyFile(journalPath, quarantinePath) } catch {}
    try { await readDurableJsonl(journalPath, { safeRoot: dirname(journalPath) }) } catch (readError) {
      throw Object.assign(new Error(`Journal repair failed closed: ${readError.message}`), { cause: readError, quarantinePath })
    }
    return { mode: 'quarantined-tail', restoredPath: journalPath, quarantinePath, diagnostics: { error: error.message } }
  }
}
