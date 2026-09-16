import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJsonOrFailure } from '../../../../../lib/json-io.mjs'
import {
  classifyRunInvalidation,
  invalidationMarkerNames,
  runsLayoutOf,
} from './runInvalidation.mjs'

async function readDirNames(dir) {
  try {
    return await readdir(dir)
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

async function directoryNames(root, names) {
  const entries = await readdir(root, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const wanted = new Set(names)
  return entries.filter((entry) => entry.isDirectory() && wanted.has(entry.name)).map((entry) => entry.name)
}

export async function listInvalidationMarkerNames(runDir) {
  return invalidationMarkerNames(await readDirNames(runDir))
}

export async function readRunInvalidation(runDir) {
  const layout = runsLayoutOf(runDir)
  const taskRead = await readJsonOrFailure(join(runDir, 'task.json'), null)
  const runRead = await readJsonOrFailure(join(runDir, 'run.json'), null)
  const entryNames = await listInvalidationMarkerNames(runDir)
  const failures = [taskRead.failure, runRead.failure].filter(Boolean)
  const run = runRead.value
  const task = taskRead.value
  return {
    run,
    task,
    entryNames,
    layout,
    classification: classifyRunInvalidation({
      run, task, entryNames, dirName: layout.dirName, underRuns: layout.underRuns,
    }),
    failures,
  }
}

function rowFrom(dirName, location, classification) {
  return {
    dir_name: dirName,
    location,
    state: classification.state,
    source: classification.source,
    detail: classification.detail,
    invalidated_at: classification.invalidated_at,
    original_run_id: classification.original_run_id,
  }
}

async function candidatesOf(featureRoot) {
  const featureNames = await readDirNames(featureRoot)
  const runNames = await readDirNames(join(featureRoot, 'runs'))
  const featureDirs = await directoryNames(featureRoot, featureNames.filter((name) => name.startsWith('invalidated-')))
  const runDirs = await directoryNames(join(featureRoot, 'runs'), runNames)
  return [
    ...featureDirs.map((dirName) => ({ dirName, location: 'feature', runDir: join(featureRoot, dirName) })),
    ...runDirs.map((dirName) => ({ dirName, location: 'runs', runDir: join(featureRoot, 'runs', dirName) })),
  ]
}

export async function listInvalidatedRuns(featureRoot) {
  const rows = []
  for (const candidate of await candidatesOf(featureRoot)) {
    const { classification } = await readRunInvalidation(candidate.runDir)
    if (classification.state === 'active') continue
    rows.push(rowFrom(candidate.dirName, candidate.location, classification))
  }
  return rows.sort((a, b) => a.dir_name.localeCompare(b.dir_name))
}
