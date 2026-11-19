// The data-root registry lock (Checkpoint D 10): one lib/processMutex.mjs lock in
// <dataRoot>/output/automation-review/registry/ around every read-modify-write of a shared registry
// file (approvals.jsonl append, outcomes.jsonl dedupe + append), so two profiles (each under its own
// profile lock) can never lose an approval or write an event twice. It waits for the holder (short
// critical sections) instead of failing. Never nest it: the second acquire in one process waits on
// the first.
import { dirname } from 'node:path'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { registryPath } from './registryIo.mjs'

export const REGISTRY_LOCK = 'automation-review-registry'

/** Run `operation()` holding the registry lock of `dataRoot`; resolves to its value. */
export const withRegistryLock = (dataRoot, operation) => {
  const mutex = createProcessMutex(dirname(registryPath(dataRoot)), REGISTRY_LOCK, { lockAttempts: 3000, retryMs: 10, busyLabel: `${REGISTRY_LOCK} lock` })
  return mutex.run(() => operation())
}
