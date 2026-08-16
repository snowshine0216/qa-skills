import { spawn } from 'node:child_process'
import { lstat, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { canonicalJson } from '../../canonical-json.mjs'
import { sha256 } from '../../sha256.mjs'

const allowedSigners = '/usr/local/etc/customer-defect-triage/outer-dispatch-allowed-signers'
const principal = 'customer-defect-triage-outer-dispatch'
const namespace = 'customer-defect-triage-outer-dispatch-v1'
const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')
const streams = Object.freeze(['trace', 'cost', 'journal'])
const owner = (item) => typeof process.getuid !== 'function' || item.uid === 0
const protectedPath = async (path) => {
  const info = await lstat(path)
  if (!info.isFile() || info.isSymbolicLink() || !owner(info) || info.mode & 0o022) return false
  for (let current = dirname(path); current !== dirname(current); current = dirname(current)) {
    const parent = await lstat(current)
    if (!parent.isDirectory() || parent.isSymbolicLink() || !owner(parent) || parent.mode & 0o022) return false
  }
  return true
}
const payload = ({ manifest, dispatch }) => ({ candidateCommit: manifest?.authority?.candidateCommit,
  candidateTree: manifest?.authority?.candidateTree, attemptId: manifest?.attemptId, requestSha256: manifest?.requestHash,
  manifestHash: sha256(canonicalJson(manifest)),
  modelCallId: dispatch?.modelCallId, timestamps: dispatch?.timestamps, timing: dispatch?.timing, tokens: dispatch?.tokens,
  resultHash: dispatch?.externalDispatchAuthority?.payload?.resultHash,
  streamRecordHashes: dispatch?.externalDispatchAuthority?.payload?.streamRecordHashes })
const run = (args, input) => new Promise((resolve) => {
  const child = spawn('/usr/bin/ssh-keygen', args, { stdio: ['pipe', 'ignore', 'ignore'], timeout: 2_000, killSignal: 'SIGKILL' })
  child.once('error', () => resolve(false)); child.once('close', (code) => resolve(code === 0)); child.stdin.end(input)
})
const durableHashes = (durable) => Object.fromEntries(streams.map((stream) => [stream, durable?.[stream]?.receipt?.recordHash]))
const boundDurable = (durable, expected) => streams.every((stream) => hash(durable?.[stream]?.receipt?.recordHash) &&
  durable[stream].receipt.recordHash === sha256(canonicalJson(durable[stream].record))) &&
  canonicalJson(durableHashes(durable)) === canonicalJson(expected)
const valid = ({ manifest, dispatch, result, durable }) => {
  const attestation = dispatch?.externalDispatchAuthority
  return attestation?.schemaVersion === 'customer-defect-triage/outer-dispatch-attestation/v1' &&
    attestation.algorithm === 'sshsig-ed25519' && attestation.keyId === namespace && typeof attestation.signature === 'string' &&
    hash(attestation.payload?.resultHash) && attestation.payload.resultHash === result?.resultHash &&
    boundDurable(durable, attestation.payload?.streamRecordHashes) &&
    canonicalJson(attestation.payload) === canonicalJson(payload({ manifest, dispatch }))
}

export const createOuterDispatchVerifier = ({ allowedSignersPath = allowedSigners, allowUnprivilegedSigners = false } = {}) => async (value) => {
  let directory
  try {
    if (!valid(value) || (!allowUnprivilegedSigners && !await protectedPath(allowedSignersPath))) return false
    directory = await mkdtemp(join(tmpdir(), 'customer-defect-triage-sshsig-'))
    const signature = join(directory, 'dispatch.sig')
    await writeFile(signature, Buffer.from(value.dispatch.externalDispatchAuthority.signature, 'base64'), { mode: 0o600, flag: 'wx' })
    return await run(['-Y', 'verify', '-f', allowedSignersPath, '-I', principal, '-n', namespace, '-s', signature], canonicalJson(value.dispatch.externalDispatchAuthority.payload))
  } catch { return false } finally { if (directory) await rm(directory, { recursive: true, force: true }) }
}
