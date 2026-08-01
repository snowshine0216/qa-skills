import { readFile } from 'node:fs/promises'
import { writeFileAtomic, writeJsonAtomic } from '../../../../lib/json-io.mjs'
import { normalizeObjectsManifest } from './execution/fixtureFeasibilityContract.mjs'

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
