import { readFile } from 'node:fs/promises'
import { validateSourceObligations } from './sourceObligations.mjs'

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

export async function ensureSourceObligationReview({ manifestPath, ledgerPath, reviewPath, sourcePathsById }) {
  const [manifestBytes, ledgerBytes, review] = await Promise.all([
    readFile(manifestPath, 'utf8'), readFile(ledgerPath, 'utf8'), readJson(reviewPath),
  ])
  const manifest = JSON.parse(manifestBytes)
  const ledger = JSON.parse(ledgerBytes)
  const entries = await Promise.all(Object.entries(sourcePathsById).map(async ([id, path]) => [id, await readFile(path, 'utf8')]))
  const result = validateSourceObligations({ manifest, manifestBytes, ledger, ledgerBytes, review, sourceBytesById: Object.fromEntries(entries) }, { allowPending: true })
  if (!result.ok) throw new Error(`SPINE_SOURCE_REVIEW_INVALID: ${result.failures.join('; ')}`)
  return { manifest, ledger, review }
}
