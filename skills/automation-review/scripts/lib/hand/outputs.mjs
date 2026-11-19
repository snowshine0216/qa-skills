// Hand-check outputs at hand-resume (SPEC-hand-check "Validation"), I/O edge.
//   readHandOutputs   each request's agent output: hand/<slug>/output.json when a previous resume
//                     already kept it there (crash-safe re-run), else the agent's hand/<slug>.json;
//                     missing → { missing: true }; not JSON → { parseError: true }. Also the file
//                     names in hand/<slug>/ (the screenshots validation checks).
//   writeHandRecords  first the agent output, scrubbed, kept as hand/<slug>/output.json; then
//                     hand/<slug>.json replaced by the final record (finalRecord: the verdict after
//                     validation and audit), the file run history and R-HAND read.
//   handSecretValues  every secret value to scrub: the hand/secrets passwords and the secret
//                     fields of each checked case's file.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { secretValues } from '../judgment/scrub.mjs'
import { scrubHand } from './scrub.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { listNames, writeJsonAtomic } from '../runstate/runFolder.mjs'
import { caseFileOf } from './inputs.mjs'
import { finalRecord } from './results.mjs'
import { readSecretValues } from './secrets.mjs'

const keptPath = (runDir, slug) => join(runDir, 'hand', slug, 'output.json')

const readText = async (path) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

const parse = (text) => {
  try {
    return { output: JSON.parse(text) }
  } catch {
    return { parseError: true }
  }
}

const readOne = (runDir) => async (request) => {
  const files = await listNames(join(runDir, 'hand', request.slug))
  const text = (await readText(keptPath(runDir, request.slug))) ?? (await readText(join(runDir, request.output)))
  return text === null ? { request, files, missing: true } : { request, files, ...parse(text) }
}

/** @returns {Promise<{ request, files, missing?, output?, parseError? }[]>} */
export const readHandOutputs = (runDir, requests) => Promise.all(requests.map(readOne(runDir)))

/** The distinct secret values the hand files must never hold. */
export const handSecretValues = async (runDir, caseIds) => {
  const kases = await Promise.all(caseIds.map((id) => readJsonOrNull(caseFileOf(runDir, id))))
  return [...new Set([...(await readSecretValues(runDir)), ...kases.filter(Boolean).flatMap(secretValues)])]
}

/**
 * @param {{ read: object, result: object }[]} entries one per request (readHandOutputs entry + its result)
 * @param {string[]} secrets values scrubbed from every written file
 */
export const writeHandRecords = async (runDir, entries, secrets) => {
  for (const { read, result } of entries) {
    const output = read.output === undefined ? null : scrubHand(read.output, secrets)
    if (output !== null) await writeJsonAtomic(keptPath(runDir, read.request.slug), output)
    await writeJsonAtomic(join(runDir, read.request.output), scrubHand(finalRecord(result, output), secrets))
  }
}
