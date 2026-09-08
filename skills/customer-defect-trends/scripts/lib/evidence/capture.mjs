import { evaluateApplicability } from './applicability.mjs'
import { captureKey, sha256Hex } from './identity.mjs'

export function createCaptureStore() {
  return new Map()
}

export function putCapture(store, identity, bytes, extra = {}) {
  const digest = identity.digest ?? sha256Hex(bytes)
  const record = Object.freeze({
    identity,
    bytes: Buffer.from(bytes),
    digest,
    surface: extra.surface ?? null,
  })
  store.set(captureKey(identity), record)
  return record
}

export function getCapture(store, identity) {
  return store.get(captureKey(identity)) ?? null
}

export function applyCapture(capture, complaint, cutoffAt) {
  return evaluateApplicability({
    identity: capture.identity,
    complaint,
    cutoffAt,
    surface: capture.surface ?? null,
  })
}
