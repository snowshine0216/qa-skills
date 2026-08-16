import { chmod, mkdir, readdir, writeFile } from 'node:fs/promises'
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { prepareRealEvidence, resumeRealEvidence } from '../../lib/realEvidence/lifecycle.mjs'
import { reviewRealEvidence, verifyRealEvidence } from '../../lib/realEvidence/verification.mjs'
import { dispatch, durable, manifest, rate, result } from './v2/fixture.mjs'

const root = () => realpathSync(mkdtempSync(join(tmpdir(), 'real-e2-public-')))
const publisher = async (payload) => {
  const directory = `${payload.root}/${payload.parts.join('/')}`
  if (payload.action === 'prepare') { await mkdir(directory, { recursive: true, mode: 0o700 }); await chmod(directory, 0o700); return { identities: [] } }
  if (payload.action === 'publish') {
    const identities = []
    for (const [name, text] of payload.documents) { const path = `${directory}/${name}`; await writeFile(path, text, { flag: 'wx', mode: 0o400 }); await chmod(path, 0o400); identities.push([0, 0]) }
    return { identities }
  }
  return { identities: [] }
}
const write = async (directory, name, value) => { await writeFile(`${directory}/${name}`, `${JSON.stringify(value)}\n`, { mode: 0o400 }); await chmod(`${directory}/${name}`, 0o400) }

describe('public v2 E2 lifecycle seams', () => {
  it('resumes, verifies, and reviews exactly ten immutable files through injected authenticated authorities', async () => {
    const canonicalRoot = root(), e2 = `${canonicalRoot}/gates/stage-2/attempts/v2/real/E2`, item = manifest(), receipt = dispatch(item), response = result(item, receipt)
    await mkdir(e2, { recursive: true, mode: 0o700 }); await chmod(e2, 0o700)
    await Promise.all([write(e2, 'manifest.json', item), write(e2, 'dispatch-receipt.json', receipt), write(e2, 'validated-result.json', response)])
    const effects = { canonicalRoot, publisher, currentCommit: async () => item.authority.candidateCommit, loadRateAuthority: async () => rate,
      loadDurableRecord: async ({ stream }) => durable(item, response)[stream], verifyDispatchAuthority: async () => true }
    await resumeRealEvidence({ manifest: `${e2}/manifest.json`, dispatchReceipt: `${e2}/dispatch-receipt.json`, result: `${e2}/validated-result.json`, outputDir: e2 }, effects)
    await verifyRealEvidence({ evidenceDir: e2, expectedCommit: item.authority.candidateCommit, output: `${e2}/verification.json` }, effects)
    await reviewRealEvidence({ evidenceDir: e2, verification: `${e2}/verification.json`, approvedBy: 'xuyin', output: `${e2}/approval.json` }, effects)
    expect((await readdir(e2)).sort()).toEqual(['approval.json', 'cost-join.json', 'dispatch-receipt.json', 'journal-join.json', 'manifest.json', 'resume-receipt.json', 'sanitization-result.json', 'trace-join.json', 'validated-result.json', 'verification.json'])
  })

  it('rejects forged self-consistent dispatch evidence and canonical path drift before publication', async () => {
    const canonicalRoot = root(), e2 = `${canonicalRoot}/gates/stage-2/attempts/v2/real/E2`, item = manifest(), receipt = dispatch(item), response = result(item, receipt)
    await mkdir(e2, { recursive: true, mode: 0o700 }); await chmod(e2, 0o700)
    await Promise.all([write(e2, 'manifest.json', item), write(e2, 'dispatch-receipt.json', receipt), write(e2, 'validated-result.json', response)])
    const effects = { canonicalRoot, publisher, currentCommit: async () => item.authority.candidateCommit, loadRateAuthority: async () => rate, loadDurableRecord: async ({ stream }) => durable(item, response)[stream], verifyDispatchAuthority: async () => false }
    await expect(resumeRealEvidence({ manifest: `${e2}/manifest.json`, dispatchReceipt: `${e2}/dispatch-receipt.json`, result: `${e2}/validated-result.json`, outputDir: e2 }, effects)).rejects.toThrow('REAL_E2_EXTERNAL_DISPATCH_AUTHORITY_MISSING')
    await expect(prepareRealEvidence({ sourceManifest: 'wrong', exactCommit: item.authority.candidateCommit, outputDir: e2 }, { ...effects, currentCommit: async () => 'f'.repeat(40) })).rejects.toThrow('REAL_E2_STALE_COMMIT')
  })
})
