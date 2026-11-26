// I/O edge: the profile files of skills/automation-review/profiles/*.json
// (`{ id, sources: [{ kind: 'jenkins-view', name }] }`) → Map view → pipeline id (pipelineViews.mjs viewPipelines).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { viewPipelines } from './pipelineViews.mjs'

const PROFILES_DIR = fileURLToPath(new URL('../../../../automation-review/profiles/', import.meta.url))

const readProfile = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

const viewsOf = (profile) => (typeof profile?.id === 'string' && Array.isArray(profile.sources)
  ? profile.sources.filter((s) => s?.kind === 'jenkins-view' && typeof s.name === 'string').map((s) => [s.name, profile.id])
  : [])

const namesIn = (dir) => {
  try {
    return readdirSync(dir).filter((n) => n.endsWith('.json')).sort()
  } catch {
    return []
  }
}

/** dir: the profiles folder. A missing folder gives the known views only. */
export const loadViewPipelines = (dir = PROFILES_DIR) =>
  viewPipelines(new Map(namesIn(dir).flatMap((name) => viewsOf(readProfile(join(dir, name))))))
