#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildAiQaBlock } from './buildAiQaBlock.mjs'
import { runDirLabel, withResultsBlock } from './prBody.mjs'
import { parsePrBodyArgs } from './prBodyArgs.mjs'
import { parseResultsBlock } from '../../../../../lib/ai-qa/resultsBlock.mjs'

// `run.sh pr-body`: writes the ai-qa/v1 results block into the run's PR body (default work/PR.md) from
// work/fix_plan.json and the saved `run.sh scan` output. Opens no PR and calls no service: the PR is
// opened from the finished file with `gh pr create --body-file`.
const readJson = async (path, label) => {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    throw new Refusal(`${label} is unreadable: ${error.message.split('\n')[0]}`)
  }
}
class Refusal extends Error {}

async function readBody(bodyPath) {
  try {
    return await readFile(bodyPath, 'utf8')
  } catch {
    throw new Refusal(`write the PR prose to ${bodyPath} first; pr-body appends the results block to it`)
  }
}

function finalBody(prose, plan, scan, options) {
  let block
  try {
    block = buildAiQaBlock(plan, scan, options.tcs, { ...options.context, runDir: runDirLabel(options.runDir) })
  } catch (error) {
    throw new Refusal(error.message)
  }
  const body = withResultsBlock(prose, block)
  const parsed = parseResultsBlock(body)
  if (parsed.state !== 'valid') throw new Refusal(`the PR body's results block is ${parsed.state}: ${parsed.reason}`)
  return { body, parsed }
}

export async function writePrBody(options) {
  const bodyPath = options.bodyPath ?? join(options.runDir, 'work', 'PR.md')
  try {
    const plan = await readJson(join(options.runDir, 'work', 'fix_plan.json'), 'work/fix_plan.json')
    const scan = await readJson(options.scanPath, 'the safety scan file')
    const { body, parsed } = finalBody(await readBody(bodyPath), plan, scan, options)
    await writeFile(bodyPath, body)
    return { ok: true, body: bodyPath, tcsFixed: parsed.tcsFixed, risky: parsed.risky }
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    return { ok: false, errors: [error.message] }
  }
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
    const result = await writePrBody(parsePrBodyArgs(process.argv.slice(2)))
    process.stdout.write(`${JSON.stringify(result)}\n`)
    process.exitCode = result.ok ? 0 : 3
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
}
