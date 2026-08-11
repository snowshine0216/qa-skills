import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'

const failure = message => { throw new Error(`IMMUTABLE_PUBLICATION: ${message}`) }
const bytesEqual = (left, right) => Buffer.from(left).equals(Buffer.from(right))
const exists = async (fs, path) => fs.readFile(path).then(value => ({ exists: true, value }), error => error?.code === 'ENOENT' ? ({ exists: false }) : Promise.reject(error))
const noReplace = async ({ fs, temporary, destination }) => {
  try { await fs.link(temporary, destination); return true } catch (error) { if (error?.code === 'EEXIST') return false; throw error } finally { await fs.unlink(temporary).catch(() => {}) }
}
const temporaryPath = ({ destination, token }) => `${destination}.tmp-${token()}`
const sync = async ({ fs, destination }) => { await fs.syncFile(destination); await fs.syncDirectory(dirname(destination)) }
const publishOne = async ({ fs, destination, bytes, token }) => {
  const current = await exists(fs, destination)
  if (current.exists) return bytesEqual(current.value, bytes) ? { reused: true } : failure(`permanent drift at ${destination}`)
  await fs.mkdir(dirname(destination), { recursive: true })
  const temporary = temporaryPath({ destination, token })
  await fs.writeFile(temporary, bytes, { flag: 'wx' })
  const created = await noReplace({ fs, temporary, destination })
  if (created) { await sync({ fs, destination }); return { reused: false } }
  const adopted = await exists(fs, destination)
  if (adopted.exists && bytesEqual(adopted.value, bytes)) return { reused: true }
  failure(`permanent drift at ${destination}`)
}

export const createImmutablePublisher = ({ fs, hashBytes, canonicalJson, token = randomUUID, afterDestination = async () => {}, afterReceipt = async () => {} }) => {
  if (!fs || !['readFile', 'writeFile', 'mkdir', 'link', 'unlink', 'syncFile', 'syncDirectory'].every(name => typeof fs[name] === 'function') || ![hashBytes, canonicalJson, token, afterDestination, afterReceipt].every(fn => typeof fn === 'function')) failure('filesystem, byte digest, canonical JSON, token, and sync boundaries are required')
  const publish = async ({ destination, receiptPath, expectedBytes, receipt }) => {
    if (typeof destination !== 'string' || typeof receiptPath !== 'string' || !(expectedBytes instanceof Uint8Array) || !receipt || typeof receipt !== 'object') failure('destination, receipt path, bytes, and receipt are required')
    const digest = hashBytes(expectedBytes)
    if (!/^[0-9a-f]{64}$/.test(digest) || receipt.destination !== destination || receipt.destination_digest !== digest) failure('permanent drift: receipt destination and digest must match published bytes')
    const currentReceipt = await exists(fs, receiptPath)
    const currentDestination = await exists(fs, destination)
    if (currentReceipt.exists && !currentDestination.exists) failure('receipt without destination is permanent drift')
    const destinationResult = await publishOne({ fs, destination, bytes: expectedBytes, token })
    await afterDestination({ destination, receiptPath, digest })
    const receiptBytes = Buffer.from(canonicalJson(receipt))
    const receiptResult = await publishOne({ fs, destination: receiptPath, bytes: receiptBytes, token })
    await afterReceipt({ destination, receiptPath, digest })
    return Object.freeze({ destination, receiptPath, digest, reused: destinationResult.reused, receipt_reused: receiptResult.reused })
  }
  return Object.freeze({ publish })
}
