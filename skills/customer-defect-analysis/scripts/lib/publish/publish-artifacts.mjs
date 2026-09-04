import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

const MAX_PUBLISH_ARTIFACT_BYTES = 5 * 1024 * 1024

function readBoundedArtifact(path, label) {
  if (statSync(path).size > MAX_PUBLISH_ARTIFACT_BYTES) {
    throw new Error(`${label} artifact exceeds the 5 MiB limit`)
  }
  return readFileSync(path)
}

export function readCausationArtifacts({ findingsPath, causationPath }) {
  const findingsBytes = readBoundedArtifact(findingsPath, 'findings')
  const causationBytes = readBoundedArtifact(causationPath, 'causation')
  const markdown = findingsBytes.toString('utf8')
  const ledger = JSON.parse(causationBytes.toString('utf8'))
  const lockPath = join(dirname(findingsPath), 'complaint-lock.json')
  const lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : null
  return { findingsBytes, markdown, ledger, lock }
}

export function deriveRunRoot({ findingsPath, causationPath, runRoot }) {
  const findingsDirectory = dirname(resolve(findingsPath))
  const causationDirectory = dirname(resolve(causationPath))
  if (findingsDirectory !== causationDirectory) {
    throw new Error('findings and causation must share the same analysis directory')
  }
  const physicalFindingsDirectory = dirname(realpathSync(resolve(findingsPath)))
  const physicalCausationDirectory = dirname(realpathSync(resolve(causationPath)))
  if (physicalFindingsDirectory !== physicalCausationDirectory) {
    throw new Error('findings and causation must share the same physical analysis directory')
  }
  if (basename(physicalFindingsDirectory) !== 'analysis') {
    throw new Error('findings and causation must be inside a directory named analysis')
  }
  const derivedRoot = dirname(physicalFindingsDirectory)
  if (runRoot && realpathSync(resolve(runRoot)) !== derivedRoot) {
    throw new Error('explicit runRoot must equal the parent of the analysis directory')
  }
  return derivedRoot
}
