import { readFile, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { writeFileAtomic, writeJsonAtomic } from '../../../../lib/json-io.mjs'
import { normalizeObjectsManifest } from './execution/fixtureFeasibilityContract.mjs'
import { classifierDependencyCoverageFailures } from './classifierDependencyCoverage.mjs'

const isClassifierManifest = (manifest) => manifest && typeof manifest === 'object'
  && Array.isArray(manifest.standalone_files)
  && Array.isArray(manifest.strategy_objects)

export async function normalizeManifestFile(outputPath) {
  let raw
  try {
    raw = await readFile(outputPath, 'utf8')
  } catch (err) {
    console.warn(`[objectsManifestEmitter] normalizeManifestFile: failed to read ${outputPath}: ${err.message}`)
    return false
  }
  let manifest
  try {
    manifest = JSON.parse(raw)
  } catch {
    return false
  }
  if (!isClassifierManifest(manifest)) return false
  try {
    const normalized = normalizeObjectsManifest(manifest)
    if (normalized !== manifest) await writeJsonAtomic(outputPath, normalized)
    return true
  } catch (err) {
    console.warn(`[objectsManifestEmitter] normalizeManifestFile: failed to normalize/write ${outputPath}: ${err.message}`)
    return false
  }
}

function parseClassifierManifest(text) {
  try {
    const manifest = JSON.parse(text)
    if (!isClassifierManifest(manifest)) return null
    return normalizeObjectsManifest(manifest)
  } catch {
    return null
  }
}

export async function promoteStagedClassifierOutput({ stagedPath, outputPath, responseLog }) {
  let stagedOutput
  try {
    stagedOutput = await readFile(stagedPath, 'utf8')
  } catch (err) {
    return { written: false, error: `qa-dep-classifier staging output could not be read: ${err.message}` }
  }
  const manifest = parseClassifierManifest(stagedOutput)
  if (!manifest) return { written: false, error: 'qa-dep-classifier staging output is not a valid objects manifest' }
  await writeJsonAtomic(outputPath, manifest)
  await writeFileAtomic(responseLog, stagedOutput)
  return { written: true }
}

export function parseInlineClassifierManifest(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1] : text
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  return parseClassifierManifest(candidate.slice(start, end + 1))
}

export async function rejectInvalidClassifierDependencyCoverage({ planText, outputPath }) {
  const manifest = JSON.parse(await readFile(outputPath, 'utf8'))
  const failures = classifierDependencyCoverageFailures(planText, manifest)
  const stagedPath = join(dirname(outputPath), '.staging', 'objects-to-create', 'classifier-output.json')
  const feedbackPath = join(dirname(stagedPath), 'classifier-validation-feedback.md')
  if (failures.length === 0) {
    await unlink(feedbackPath).catch(() => undefined)
    return null
  }
  await writeFileAtomic(feedbackPath, `# Classifier dependency validation feedback\n\n${failures.map((failure) => `- ${failure}`).join('\n')}\n`)
  await Promise.all([outputPath, stagedPath].map((path) => unlink(path).catch(() => undefined)))
  return `classifier dependency coverage is invalid: ${failures.slice(0, 8).join('; ')}`
}

export async function classifierValidationError({ classifyDependencies, planText, outputPath }) {
  const usable = await normalizeManifestFile(outputPath)
  if (classifyDependencies && !usable) {
    const stagedPath = join(dirname(outputPath), '.staging', 'objects-to-create', 'classifier-output.json')
    const feedbackPath = join(dirname(stagedPath), 'classifier-validation-feedback.md')
    await writeFileAtomic(feedbackPath, '# Classifier dependency validation feedback\n\n- Classifier output is missing or malformed; emit one valid JSON objects manifest.\n')
    await Promise.all([outputPath, stagedPath].map((path) => unlink(path).catch(() => undefined)))
    return 'classifier output is missing or malformed'
  }
  return classifyDependencies
    ? rejectInvalidClassifierDependencyCoverage({ planText, outputPath })
    : null
}
