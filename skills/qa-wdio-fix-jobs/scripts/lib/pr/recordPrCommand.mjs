#!/usr/bin/env node
import { mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseResultsBlock } from '../../../../../lib/ai-qa/resultsBlock.mjs'
import { isSamePr, parsePrUrl, prLinkEvent, prLinkFileName, prSubject } from './prLinkEvent.mjs'

// `run.sh record-pr --run-dir <dir> --url <PR>`: after `gh pr create` in the direct flow, records the PR as one
// <run-dir>/events/pr-link file, so harness-scorecard joins it to the TCs work/PR.md's results block names.
// Calls no service. Prints one JSON line; exit 0 recorded or already on file, 1 usage, 3 refused.
export const RECORD_PR_USAGE = 'Usage: record-pr --run-dir <run-dir> --url <https://github.com/<org>/<repo>/pull/<n>>'
const NO_BLOCK = 'work/PR.md has no ai-qa results block naming the job and TCs; run pr-body first and open the PR from it'

const failure = (exitCode, error) => ({ exitCode, result: { ok: false, errors: [error] } })

/** argv after 'record-pr' → { runDir, url } | { error }. Pure. */
export function parseRecordPrArgs(argv) {
  const names = { '--run-dir': 'runDir', '--url': 'url' }
  const pairs = argv.length % 2 === 0 ? Array.from({ length: argv.length / 2 }, (_, i) => argv.slice(2 * i, 2 * i + 2)) : null
  if (!pairs || pairs.some(([flag, value]) => !names[flag] || !value || value.startsWith('--'))) return { error: RECORD_PR_USAGE }
  const options = Object.fromEntries(pairs.map(([flag, value]) => [names[flag], value]))
  if (pairs.length !== Object.keys(options).length || !options.runDir || !options.url) return { error: RECORD_PR_USAGE }
  return { runDir: resolve(options.runDir), url: options.url }
}

const isDirectory = path => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true
const readText = path => { try { return readFileSync(path, 'utf8') } catch { return null } }
const readJson = path => { try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null } }

const linkedEventOf = (eventsDir, pr) => {
  const names = isDirectory(eventsDir) ? readdirSync(eventsDir).filter(name => name.includes('pr-link') && name.endsWith('.json')) : []
  return names.map(name => join(eventsDir, name)).find(path => isSamePr(readJson(path), pr)) ?? null
}

export function recordPr({ argv, now = () => new Date().toISOString() }) {
  const options = parseRecordPrArgs(argv)
  if (options.error) return failure(1, options.error)
  const pr = parsePrUrl(options.url)
  if (!pr) return failure(1, `--url must be a pull request URL https://github.com/<org>/<repo>/pull/<n>: ${options.url}`)
  if (!isDirectory(options.runDir)) return failure(1, `run dir not found: ${options.runDir}`)
  const eventsDir = join(options.runDir, 'events')
  const done = { ok: true, pr: `${pr.repository}#${pr.number}` }
  const existing = linkedEventOf(eventsDir, pr)
  if (existing) return { exitCode: 0, result: { ...done, status: 'unchanged', event: existing } }
  const subject = prSubject(parseResultsBlock(readText(join(options.runDir, 'work', 'PR.md'))))
  if (!subject) return failure(3, NO_BLOCK)
  const path = join(eventsDir, prLinkFileName(pr))
  mkdirSync(eventsDir, { recursive: true })
  writeFileSync(path, `${JSON.stringify(prLinkEvent({ pr, subject, now: now() }), null, 2)}\n`, { flag: 'wx' })
  return { exitCode: 0, result: { ...done, status: 'recorded', event: path } }
}

const invokedPath = () => {
  try {
    return realpathSync(resolve(process.argv[1]))
  } catch {
    return resolve(process.argv[1])
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === invokedPath()) {
  try {
    const { exitCode, result } = recordPr({ argv: process.argv.slice(2) })
    process.stdout.write(`${JSON.stringify(result)}\n`)
    process.exitCode = exitCode
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ ok: false, errors: [error.message.split('\n')[0]] })}\n`)
    process.exitCode = 3
  }
}
