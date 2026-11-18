// Render I/O edge: read the Spectre image files the cases' evidence points at, so the pure
// renderer can embed them. Only safe relative paths inside the run folder, only image
// evidence kinds, at most 15 MB each; anything unreadable is skipped (the card notes it).
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { isSafeRelativePath } from '../../../../../lib/qa-review/caseEvidence.mjs'

export const IMAGE_READ_CAP_BYTES = 15 * 1024 * 1024
const IMAGE_KIND = /^spectre-(baseline|test|diff)$/

const imagePaths = (cases) =>
  [...new Set(cases.flatMap((c) => c.evidence.filter((e) => IMAGE_KIND.test(e.kind) && isSafeRelativePath(e.path)).map((e) => e.path)))]

const readCapped = async (path, cap) => {
  try {
    const info = await stat(path)
    return info.isFile() && info.size <= cap ? await readFile(path) : null
  } catch {
    return null
  }
}

/** @returns {Promise<Record<string, Buffer>>} evidence path → bytes */
export const readEvidenceImages = async (runDir, cases, { cap = IMAGE_READ_CAP_BYTES } = {}) => {
  const read = await Promise.all(imagePaths(cases).map(async (path) => [path, await readCapped(join(runDir, path), cap)]))
  return Object.fromEntries(read.filter(([, buf]) => buf !== null))
}
