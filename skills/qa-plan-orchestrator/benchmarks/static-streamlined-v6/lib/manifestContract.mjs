import { readFile } from 'node:fs/promises'
import { isAbsolute, join, normalize } from 'node:path'
import { sha256 } from './runContext.mjs'

const IDENTITY_FIELDS = Object.freeze([
  'profile_id', 'profile_revision', 'cohort_generation', 'profile_sha256',
])
const stable = (value) => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}

export function validateManifestIdentity(profile, trialId, manifest, sequenceIndex, responsibility) {
  const violations = []
  for (const field of IDENTITY_FIELDS) if (manifest?.[field] !== profile?.[field]) violations.push(`manifest ${field} mismatch`)
  if (manifest?.trial_id !== trialId) violations.push('manifest trial_id mismatch')
  if (manifest?.sequence_index !== sequenceIndex) violations.push('manifest sequence_index mismatch')
  if (manifest?.responsibility !== responsibility) violations.push('manifest responsibility mismatch')
  return violations
}

export async function validateManifestInputs(runDir, manifest) {
  const violations = []
  for (const row of manifest?.input_paths ?? []) {
    const path = String(row?.path ?? '')
    if (!path || isAbsolute(path) || normalize(path).startsWith('..')) { violations.push(`unsafe input path: ${path}`); continue }
    try {
      const actual = sha256(await readFile(join(runDir, path)))
      if (actual !== row.sha256) violations.push(`input digest mismatch: ${path}`)
    } catch {
      violations.push(`missing manifest input: ${path}`)
    }
  }
  return violations
}

export async function validatePersistedManifest(runDir, pending) {
  try {
    const persisted = JSON.parse(await readFile(join(runDir, pending.manifest_path), 'utf8'))
    return stable(persisted) === stable(pending) ? [] : ['persisted call manifest differs from pending state']
  } catch {
    return ['persisted call manifest is missing or malformed']
  }
}

export async function validateRenderedPrompt(runDir, manifest) {
  try {
    const actual = sha256(await readFile(join(runDir, manifest.prompt_path)))
    return actual === manifest.rendered_prompt_sha256 ? [] : ['rendered prompt digest mismatch']
  } catch {
    return ['rendered prompt is missing']
  }
}
