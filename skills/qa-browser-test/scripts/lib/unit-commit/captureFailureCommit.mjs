import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

const DEFAULT_ARTIFACT_IO = Object.freeze({ readFile, readdir })

async function classifyArtifactRead(readArtifact) {
  const [outcome] = await Promise.allSettled([Promise.resolve().then(readArtifact)])
  if (outcome.status === 'fulfilled') return { status: 'readable', value: outcome.value }
  return { status: 'unreadable', error: outcome.reason }
}

function artifactIo(overrides = {}) {
  return {
    readFile: overrides.readFile ?? DEFAULT_ARTIFACT_IO.readFile,
    readdir: overrides.readdir ?? DEFAULT_ARTIFACT_IO.readdir,
  }
}

function readText(path, io) {
  return classifyArtifactRead(() => io.readFile(path, 'utf8'))
}

function parseCliFailure(text) {
  if (text === null) return null
  try {
    const parsed = JSON.parse(text)
    return parsed?.ok === false && typeof parsed.error_code === 'string' ? parsed : null
  } catch {
    return null
  }
}

function captureSequence(name) {
  if (name === 'finding.json.out') return 0
  return Number(name.match(/^finding\.json\.capture-(\d+)\.out$/)?.[1] ?? Number.MAX_SAFE_INTEGER)
}

async function captureOutputNames(scratchDir, io) {
  const outcome = await classifyArtifactRead(() => io.readdir(scratchDir))
  if (outcome.status === 'unreadable') return []
  return outcome.value
    .filter((name) => name === 'finding.json.out' || /^finding\.json\.capture-\d+\.out$/.test(name))
    .sort((left, right) => captureSequence(left) - captureSequence(right))
}

async function readCapturePair(scratchDir, outputName, io) {
  const outputPath = join(scratchDir, outputName)
  const rejectedPath = join(scratchDir, outputName.replace(/\.out$/, '.rejected'))
  const [rejectedRead, outputRead] = await Promise.all([
    readText(rejectedPath, io), readText(outputPath, io),
  ])
  if (rejectedRead.status === 'unreadable' || outputRead.status === 'unreadable') return null
  const cliFailure = parseCliFailure(outputRead.value)
  if (cliFailure === null) return null
  return {
    error_code: cliFailure.error_code,
    message: cliFailure.message ?? '',
    payload: { path: rejectedPath, content: rejectedRead.value },
    evidence: { path: outputPath, content: cliFailure },
  }
}

/**
 * Appends rejected finding-capture evidence without changing the executor's verdict.
 * Missing or unreadable capture artifacts mean there is no complete evidence pair to add.
 */
export async function collectCaptureFailure({ scratchDir, result }, artifactIoOverrides = {}) {
  const io = artifactIo(artifactIoOverrides)
  const outputNames = await captureOutputNames(scratchDir, io)
  const found = (await Promise.all(outputNames.map((name) => readCapturePair(scratchDir, name, io))))
    .filter(Boolean)
  const existingFailures = Array.isArray(result.capture_failures) ? result.capture_failures : []
  const existingPaths = new Set(existingFailures.map((failure) => failure?.evidence?.path))
  const added = found.filter((failure) => !existingPaths.has(failure.evidence.path))
  if (added.length === 0) return result
  return {
    ...result,
    capture_failures: [...existingFailures, ...added],
  }
}
