import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, onTestFinished, test } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(here, '../../../..')
const MANIFEST = resolve(repositoryRoot, 'docs/design/customer-defect-trends/recovery-reference/manifest.json')
const REQUIREMENT_IDS = Array.from({ length: 15 }, (_, index) => `R${String(index + 1).padStart(2, '0')}`)
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

test('final review renders R01-R15 dispositions from the ledger beside the frozen reference', async () => {
  const { renderFinalReview } = await import('../../scripts/lib/evidence/finalReview.mjs')
  const beforeBytes = await readFile(MANIFEST)
  const beforeSha = digest(beforeBytes)
  const referenceManifest = JSON.parse(beforeBytes.toString('utf8'))
  const outputRoot = await mkdtemp(`${tmpdir()}/cdt-s7-final-review-`)
  onTestFinished(() => rm(outputRoot, { recursive: true, force: true }))
  const outputPath = resolve(outputRoot, 'final-review.html')
  const ledger = {
    schemaVersion: 'cdt-stage7-requirement-ledger/v1',
    verificationMdSha256: 'b'.repeat(64),
    rows: REQUIREMENT_IDS.map((requirementId) => ({
      requirementId,
      disposition: requirementId === 'R14' ? 'accepted-with-evidence-limit' : 'accepted',
      sourceLimitation: requirementId === 'R14' ? { code: 'live-snapshot-not-collected' } : undefined,
    })),
  }
  const captureReceipts = [{
    schema: 'cdt-browser-capture/v1',
    sourceMode: 'candidate-isolated',
    realInstanceAcceptance: false,
    url: 'http://127.0.0.1:4327/?view=statistics',
  }]
  const html = renderFinalReview({ ledger, captureReceipts, referenceManifest, outputPath })
  expect(html).toContain('cdt-reference-manifest/v1')
  expect(html).toContain('Customer issue')
  expect(html).toContain('candidate-isolated')
  expect(html).toContain('accepted-with-evidence-limit')
  expect(html).toContain('live-snapshot-not-collected')
  for (const id of REQUIREMENT_IDS) expect(html).toContain(id)
  const written = await readFile(outputPath, 'utf8')
  expect(written).toBe(html)
  expect(digest(await readFile(MANIFEST))).toBe(beforeSha)
  expect(JSON.parse(await readFile(MANIFEST, 'utf8'))).toEqual(referenceManifest)
})
