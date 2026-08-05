#!/usr/bin/env node
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadCorpusCases } from '../lib/corpusLoader.mjs'
import { buildAdmissionResult, stableStringify } from '../lib/suite.mjs'
import { writeAdmissionArtifacts } from '../lib/admissionReport.mjs'
import { runOfflineSuite, writeEvaluationArtifacts } from '../lib/suiteRunner.mjs'

const args = process.argv.slice(2)
const valueAfter = (flag) => args[args.indexOf(flag) + 1]
const requested = valueAfter('--suite')
const supported = ['admission', 'phase0', 'phase45', 'golden', 'retrieval-all', 'all']
if (!supported.includes(requested)) throw new Error(`supported suites: ${supported.join(', ')}`)
if (!args.includes('--offline')) throw new Error('--offline is required')
const outputDir = resolve(valueAfter('--output') || `output/knowledge-corpus/${requested}`)
const corpusRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

if (requested === 'admission') {
  const cases = await loadCorpusCases(corpusRoot)
  const result = buildAdmissionResult(cases)
  const digest = await writeAdmissionArtifacts(outputDir, result, cases)
  process.stdout.write(stableStringify({ output: outputDir, digest, summary: result.summary }))
  if (result.summary.approved !== 5 || result.summary.admitted !== 5 || result.summary.candidates !== 3 || result.summary.rejectedApproved) process.exitCode = 1
} else {
  const result = await runOfflineSuite(corpusRoot, requested)
  const digest = await writeEvaluationArtifacts(outputDir, result)
  process.stdout.write(stableStringify({ output: outputDir, digest, passed: result.passed, suites: result.suites.map(({ suite, summary }) => ({ suite, summary })), mutation_count: result.mutations.length, network_attempts: result.network_attempts.length }))
  if (!result.passed) process.exitCode = 1
}
