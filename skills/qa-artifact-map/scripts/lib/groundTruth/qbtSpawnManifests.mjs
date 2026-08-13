// skills/qa-artifact-map/scripts/lib/groundTruth/qbtSpawnManifests.mjs
//
// Enumerates a qa-browser-test run's spawn_manifest_*.json files and indexes
// every dispatch request inside them by `label`, so a later rendering step
// can resolve an artifact's promptRef (a spawn_manifest_*.json path — often
// shared many-to-one across every object/scenario in a batch, see
// targets/qa-browser-test.mjs) back to the specific {agentName, task} text
// that produced it.
//
// Shape on disk (every spawn manifest in this repo's convention — see
// CLAUDE.md "Spawn Subagent Pattern"): `{ requests: [{ dispatch: { agentName,
// args: { label, task, ... } } }] }`. Readers still accept the legacy
// envelope via dispatchOf.

import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'

const MANIFEST_NAME_RE = /^spawn_manifest_.*\.json$/

function extractRequests(manifestJson) {
  const requests = Array.isArray(manifestJson?.requests) ? manifestJson.requests : []
  return requests
    .map((request) => dispatchOf(request))
    .filter((envelope) => envelope && envelope.args && typeof envelope.args.label === 'string' && envelope.args.label.length > 0)
    .map((envelope) => ({
      label: envelope.args.label,
      agentName: envelope.agentName || '',
      task: envelope.args.task || '',
    }))
}

// Pure: given already-read `{ filename, json }` pairs, build the label index.
// A later manifest file overwrites an earlier one's entry for the same label
// (last-write-wins), matching how this repo re-dispatches a shared manifest
// file across batches.
export function indexSpawnManifestEntries(manifestFiles) {
  const index = new Map()
  const files = Array.isArray(manifestFiles) ? manifestFiles : []
  for (const { filename, json } of files) {
    for (const entry of extractRequests(json)) {
      index.set(entry.label, { ...entry, manifestFile: filename })
    }
  }
  return index
}

async function safeReadDir(dir) {
  try {
    return await readdir(dir)
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

async function readJsonSafe(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    return null
  }
}

// I/O at edge: enumerate + parse every spawn_manifest_*.json in a run
// directory (sorted, so last-write-wins ties break deterministically) and
// return the label index.
export async function readSpawnManifestIndex(runDirAbsPath) {
  const names = (await safeReadDir(runDirAbsPath))
    .filter((name) => MANIFEST_NAME_RE.test(name))
    .sort()
  const manifestFiles = await Promise.all(
    names.map(async (filename) => ({ filename, json: await readJsonSafe(join(runDirAbsPath, filename)) })),
  )
  return indexSpawnManifestEntries(manifestFiles)
}
