#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { authorizeBaselineUpdate } from '../lib/baselineGovernance.mjs'

const args = process.argv.slice(2)
const valueAfter = (flag) => args[args.indexOf(flag) + 1]
if (args.includes('--accept-all')) throw new Error('accept_all_forbidden')
const adjudicationPath = valueAfter('--adjudication')
const inputPath = valueAfter('--input')
const outputPath = valueAfter('--output')
if (!adjudicationPath || !inputPath || !outputPath) throw new Error('usage: --adjudication FILE --input FILE --output FILE')

const [adjudication, baseline] = await Promise.all([
  readFile(resolve(adjudicationPath), 'utf8').then(JSON.parse),
  readFile(resolve(inputPath), 'utf8').then(JSON.parse),
])
const caseIds = baseline.approved_cases || baseline.cases?.map(({ case_id: caseId }) => caseId) || []
const authorization = authorizeBaselineUpdate(adjudication, caseIds)
await writeJsonAtomic(resolve(outputPath), { ...baseline, adjudication_id: authorization.adjudication_id })
process.stdout.write(`${JSON.stringify({ updated: resolve(outputPath), ...authorization }, null, 2)}\n`)
