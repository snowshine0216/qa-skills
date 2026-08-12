import { execFileSync } from 'node:child_process'
import { chmod, mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { createProductionRealEvidenceAdapters } from '../../lib/realEvidence/adapters/index.mjs'
import { resumeRealEvidence } from '../../lib/realEvidence/lifecycle.mjs'
import { verifyRealEvidence } from '../../lib/realEvidence/verification.mjs'
import { validDispatch, validManifest, validResult } from '../../lib/realEvidence/v2/publication.mjs'
import { createStageTrustFs } from '../../lib/stageTrust/fs.mjs'
import { validateStage2RelocatedStorage } from '../../lib/realEvidence/adapters/governedStorage.mjs'
import { relocatedArtifactTree } from '../stageTrust/profileFixtures.mjs'
import { dispatch, durable, manifest, rate, result } from './v2/fixture.mjs'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const root = () => realpathSync(mkdtempSync(join(tmpdir(), 'real-e2-adapter-')))
const namespace = 'customer-defect-triage-outer-dispatch-v1'
const principal = 'customer-defect-triage-outer-dispatch'

const storedDurable = (item, response) => Object.fromEntries(Object.entries(durable(item, response)).map(([stream, value]) => {
  const record = { ...value.record, recordIdentity: { ...value.record.recordIdentity,
    path: `gates/stage-2/attempts/v2/real/durable-records/${item.attemptId}/${stream}.json` } }
  return [stream, { ...value, record, receipt: { ...value.receipt, recordHash: sha256(canonicalJson(record)) } }]
}))

const signedDispatch = async (directory, item) => {
  const privateKey = `${directory}/outer-dispatch`
  execFileSync('/usr/bin/ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', '', '-f', privateKey], { stdio: 'ignore', timeout: SMALL_BINARY_TIMEOUT_MS })
  const publicKey = (await readFile(`${privateKey}.pub`, 'utf8')).trim().split(' ').slice(0, 2).join(' ')
  const allowedSigners = `${directory}/allowed-signers`
  await writeFile(allowedSigners, `${principal} namespaces="${namespace}" ${publicKey}\n`, { mode: 0o600 })
  const receipt = dispatch(item)
  const documents = storedDurable(item, result(item, receipt))
  receipt.externalDispatchAuthority.payload.streamRecordHashes = Object.fromEntries(Object.entries(documents)
    .map(([stream, value]) => [stream, value.receipt.recordHash]))
  const attestationPayload = receipt.externalDispatchAuthority.payload
  const message = `${directory}/payload.json`
  await writeFile(message, canonicalJson(attestationPayload), { mode: 0o600 })
  execFileSync('/usr/bin/ssh-keygen', ['-Y', 'sign', '-f', privateKey, '-n', namespace, message], { stdio: 'ignore', timeout: SMALL_BINARY_TIMEOUT_MS })
  receipt.externalDispatchAuthority = { ...receipt.externalDispatchAuthority, keyId: namespace, signature: (await readFile(`${message}.sig`)).toString('base64') }
  return { allowedSigners, documents, receipt, response: result(item, receipt) }
}

const writeDurable = async (canonicalRoot, item, documents) => {
  const directory = `${canonicalRoot}/gates/stage-2/attempts/v2/real/durable-records/${item.attemptId}`
  await mkdir(directory, { recursive: true, mode: 0o700 }); await chmod(directory, 0o700)
  await Promise.all(Object.entries(documents).map(async ([stream, document]) => {
    const path = `${directory}/${stream}.json`
    await writeFile(path, `${JSON.stringify(document)}\n`, { mode: 0o400 }); await chmod(path, 0o400)
  }))
}

const publisher = async (payload) => {
  const directory = `${payload.root}/${payload.parts.join('/')}`
  if (payload.action === 'publish') {
    await Promise.all(payload.documents.map(async ([name, text]) => {
      await writeFile(`${directory}/${name}`, text, { flag: 'wx', mode: 0o400 }); await chmod(`${directory}/${name}`, 0o400)
    }))
  }
  return { identities: payload.documents?.map(() => [0, 0]) ?? [] }
}
const writeE2 = async (canonicalRoot, item, receipt, response) => {
  const directory = `${canonicalRoot}/gates/stage-2/attempts/v2/real/E2`
  await mkdir(directory, { recursive: true, mode: 0o700 }); await chmod(directory, 0o700)
  await Promise.all([['manifest.json', item], ['dispatch-receipt.json', receipt], ['validated-result.json', response]].map(async ([name, value]) => {
    await writeFile(`${directory}/${name}`, `${JSON.stringify(value)}\n`, { mode: 0o400 }); await chmod(`${directory}/${name}`, 0o400)
  }))
  return directory
}

describe('production real-E2 public adapters', () => {
  it('loads only the exact structured durable records and verifies an SSHSIG dispatch', async () => {
    const canonicalRoot = root(), item = manifest(), signed = await signedDispatch(canonicalRoot, item)
    await writeDurable(canonicalRoot, item, signed.documents)
    const adapters = createProductionRealEvidenceAdapters({ canonicalRoot, allowedSignersPath: signed.allowedSigners, allowUnprivilegedSigners: true })
    await expect(adapters.verifyDispatchAuthority({ manifest: item, dispatch: signed.receipt, result: signed.response, durable: signed.documents })).resolves.toBe(true)
    await expect(adapters.loadDurableRecord({ stream: 'trace', manifest: item })).resolves.toMatchObject({ record: { recordIdentity: {
      path: `gates/stage-2/attempts/v2/real/durable-records/${item.attemptId}/trace.json` } } })
    await expect(adapters.loadDurableRecord({ stream: 'trace/../../journal', manifest: item })).rejects.toThrow('REAL_E2_DURABLE_RECORD_MISSING')
    const forged = structuredClone(signed.response); forged.resultHash = sha256('replaced')
    await expect(adapters.verifyDispatchAuthority({ manifest: item, dispatch: signed.receipt, result: forged, durable: signed.documents })).resolves.toBe(false)
    const replaced = structuredClone(signed.documents); replaced.journal.record.recordIdentity.recordSha256 = sha256('replaced')
    replaced.journal.receipt.recordHash = sha256(canonicalJson(replaced.journal.record))
    await expect(adapters.verifyDispatchAuthority({ manifest: item, dispatch: signed.receipt,
      result: signed.response, durable: replaced })).resolves.toBe(false)
  })

  it('resumes and verifies from production adapters at a canonical-injected root', async () => {
    const canonicalRoot = root(), item = manifest(), signed = await signedDispatch(canonicalRoot, item)
    const e2 = await writeE2(canonicalRoot, item, signed.receipt, signed.response)
    await writeDurable(canonicalRoot, item, signed.documents)
    const adapters = createProductionRealEvidenceAdapters({ canonicalRoot, allowedSignersPath: signed.allowedSigners, allowUnprivilegedSigners: true })
    const effects = { canonicalRoot, publisher, currentCommit: () => item.authority.candidateCommit, loadRateAuthority: async () => rate, ...adapters }
    expect(validManifest(item)).toBe(true)
    expect(validDispatch(dispatch(item), item)).toBe(true)
    expect(Object.keys(signed.receipt).sort()).toEqual(Object.keys(dispatch(item)).sort())
    expect(signed.receipt.externalDispatchAuthority.payload).toEqual({ candidateCommit: item.authority.candidateCommit, candidateTree: item.authority.candidateTree,
      attemptId: item.attemptId, requestSha256: item.requestHash, manifestHash: signed.receipt.manifestHash, modelCallId: signed.receipt.modelCallId, timestamps: signed.receipt.timestamps,
      timing: signed.receipt.timing, tokens: signed.receipt.tokens, resultHash: signed.response.resultHash,
      streamRecordHashes: Object.fromEntries(Object.entries(signed.documents).map(([stream, value]) => [stream, value.receipt.recordHash])) })
    expect(validDispatch(signed.receipt, item)).toBe(true)
    expect(validResult(signed.response, item, signed.receipt)).toBe(true)
    await resumeRealEvidence({ manifest: `${e2}/manifest.json`, dispatchReceipt: `${e2}/dispatch-receipt.json`, result: `${e2}/validated-result.json`, outputDir: e2 }, effects)
    await expect(verifyRealEvidence({ evidenceDir: e2, expectedCommit: item.authority.candidateCommit, output: `${e2}/verification.json` }, effects)).resolves.toMatchObject({ status: 'green' })
  })
})

describe('production real-E2 public adapters', () => {
  it('passes the amendment authority relocation boundary before reading one exact durable stream set', async () => {
    const fixture = await relocatedArtifactTree(), canonicalRoot = realpathSync(fixture.root)
    const item = manifest(), receipt = dispatch(item), response = result(item, receipt)
    await writeDurable(canonicalRoot, item, storedDurable(item, response))
    const fs = createStageTrustFs()
    await expect(validateStage2RelocatedStorage(canonicalRoot, canonicalRoot, fs, fixture.expected)).resolves.toBeUndefined()
    const adapters = createProductionRealEvidenceAdapters({ canonicalRoot })
    await expect(adapters.loadDurableRecord({ stream: 'journal', manifest: item })).resolves.toMatchObject({ record: {
      stream: 'journal', attemptId: item.attemptId } })
    const unexpected = `${canonicalRoot}/gates/stage-2/attempts/v2/real/durable-records/${item.attemptId}/notes.json`
    await writeFile(unexpected, '{}\n', { mode: 0o400 }); await chmod(unexpected, 0o400)
    await expect(validateStage2RelocatedStorage(canonicalRoot, canonicalRoot, fs, fixture.expected))
      .rejects.toThrow('RELOCATED_ARTIFACT_TREE_INVALID')
    await unlink(unexpected)
    await unlink(`${canonicalRoot}/gates/stage-2/attempts/v2/real/durable-records/${item.attemptId}/journal.json`)
    await expect(validateStage2RelocatedStorage(canonicalRoot, canonicalRoot, fs, fixture.expected))
      .rejects.toThrow('RELOCATED_ARTIFACT_TREE_INVALID')
  })

  it('rejects descriptor mode drift and dynamic replacement across relocation scans', async () => {
    const fixture = await relocatedArtifactTree(), canonicalRoot = realpathSync(fixture.root), item = manifest()
    const documents = storedDurable(item, result(item, dispatch(item)))
    await writeDurable(canonicalRoot, item, documents)
    const adapters = createProductionRealEvidenceAdapters({ canonicalRoot })
    const trace = `${canonicalRoot}/gates/stage-2/attempts/v2/real/durable-records/${item.attemptId}/trace.json`
    await chmod(trace, 0o444)
    await expect(adapters.loadDurableRecord({ stream: 'trace', manifest: item })).rejects.toThrow('REAL_E2_DURABLE_RECORD_MISSING')
    await chmod(trace, 0o400)
    const originalOpen = open
    const racedRead = createProductionRealEvidenceAdapters({ canonicalRoot, open: async (...args) => {
      const handle = await originalOpen(...args); await chmod(trace, 0o444); return handle
    } })
    await expect(racedRead.loadDurableRecord({ stream: 'trace', manifest: item })).rejects.toThrow('REAL_E2_DURABLE_RECORD_MISSING')
    await chmod(trace, 0o400)
    const fs = createStageTrustFs(), originalValidate = fs.validateBoundSnapshot; let validations = 0
    const raced = { ...fs, validateBoundSnapshot: async (snapshot) => {
      await originalValidate(snapshot); validations += 1
      if (validations === 3) {
        const replacement = `${trace}.replacement`
        await writeFile(replacement, `${JSON.stringify(documents.trace)}\n`, { mode: 0o400 })
        await rename(replacement, trace)
      }
    } }
    await expect(validateStage2RelocatedStorage(canonicalRoot, canonicalRoot, raced, fixture.expected))
      .rejects.toThrow(/BOUND_ANCESTOR_RACED|RELOCATED_ARTIFACT_TREE_INVALID/)
  })
})
