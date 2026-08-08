#!/usr/bin/env node
import { readFile, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createVerificationReceipt, REVIEW_CENTER_EVIDENCE_PATHS } from './verificationReceipt.mjs'

const requiredArguments = Object.freeze(['--root', '--commit', '--command'])

export const parseVerificationReceiptArguments = argv => {
  if (argv.length !== requiredArguments.length * 2) throw new Error('Receipt arguments must include exactly --root, --commit, and --command')
  const entries = requiredArguments.map(name => {
    const index = argv.indexOf(name)
    if (index === -1 || !argv[index + 1] || argv.indexOf(name, index + 1) !== -1) throw new Error(`Receipt arguments require ${name}`)
    return [name.slice(2), argv[index + 1]]
  })
  const values = Object.fromEntries(entries)
  if (!/^[a-f0-9]{40}$/.test(values.commit)) throw new Error('Receipt commit must be a 40-character lowercase hexadecimal digest')
  return Object.freeze(values)
}

const readRequiredEvidence = async root => Object.fromEntries(await Promise.all(REVIEW_CENTER_EVIDENCE_PATHS.map(async path => {
  const absolutePath = join(root, path)
  const metadata = await stat(absolutePath).catch(() => null)
  if (!metadata?.isFile() || metadata.size === 0) throw new Error(`Required evidence is missing or empty: ${path}`)
  return [path, await readFile(absolutePath)]
})))

const readVitestCounts = evidenceFiles => {
  const results = JSON.parse(evidenceFiles['unit-results.json'].toString('utf8'))
  if (results?.success !== true || !Number.isInteger(results.numPassedTests)
    || !Number.isInteger(results.numFailedTests) || results.numFailedTests !== 0) {
    throw new Error('Vitest unit-results.json must report a successful zero-failure run')
  }
  return Object.freeze({ passed: results.numPassedTests, failed: results.numFailedTests })
}

export const writeReviewCenterVerificationReceipt = async ({ root, commit, command, timestamp = new Date().toISOString() }) => {
  const absoluteRoot = resolve(root)
  const evidenceFiles = await readRequiredEvidence(absoluteRoot)
  const counts = readVitestCounts(evidenceFiles)
  const receipt = createVerificationReceipt({
    commit,
    command,
    exitStatus: 0,
    passed: counts.passed,
    failed: counts.failed,
    timestamp,
    evidenceFiles,
  })
  await writeFile(join(absoluteRoot, 'verification-receipt.json'), `${JSON.stringify(receipt, null, 2)}\n`)
  return receipt
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const receipt = await writeReviewCenterVerificationReceipt(parseVerificationReceiptArguments(process.argv.slice(2)))
    console.log(JSON.stringify({ ok: true, commit: receipt.commit, counts: receipt.counts }, null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
