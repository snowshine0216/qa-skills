#!/usr/bin/env node
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import policy from '../config/comment-author-policy.json' with { type: 'json' }
import { collectCommentAuthorFacts } from './lib/comment-author-facts.mjs'
import { canonicalJson } from './lib/canonical-json.mjs'
import { sha256 } from './lib/sha256.mjs'
import { writeExclusiveJson } from './lib/observation-spawn.mjs'

const canonicalRoot = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'
const option = (args, name) => args[args.indexOf(name) + 1] ?? null
const bodyFree = (value) => !/(?:body|displayname|email|avatar)/i.test(JSON.stringify(value))
const sourceHash = (record) => sha256(canonicalJson(record))
const inventory = (records, reconciliation) => {
  const facts = records.flatMap((record) => collectCommentAuthorFacts({ sourceRecord: record, lifecycleGeneration: 1,
    asOfCutoff: reconciliation.asOfCutoff ?? '2026-08-10T01:33:05.412Z', policy }))
  return { schemaVersion: 'customer-defect-triage/full-comment-inventory/v1', reconciliationHash: sha256(canonicalJson(reconciliation)),
    sourceRecordHashes: Object.fromEntries(records.map((record) => [record.issueKey, sourceHash(record)])),
    issueCommentTotals: Object.fromEntries(records.map((record) => [record.issueKey, record.comments.length])), comments: facts }
}
export const renderCommentAuthorFacts = async ({ sourceManifest, sourceRecords, acceptanceOutput, inventoryOutput }, deps = {}) => {
  const effects = { readFile, readdir, writeExclusiveJson, ...deps }
  const expected = `${canonicalRoot}/gates/stage-1/eyeball/E1`
  if (!sourceManifest.startsWith(expected) || !sourceRecords.startsWith(expected) ||
    !acceptanceOutput.startsWith(`${canonicalRoot}/gates/stage-2/automated/A2/`) || !inventoryOutput.startsWith(`${canonicalRoot}/gates/stage-2/automated/A2/`)) throw new Error('A2_CANONICAL_PATH_REQUIRED')
  const reconciliation = JSON.parse(await effects.readFile(sourceManifest, 'utf8'))
  const names = (await effects.readdir(sourceRecords)).filter((name) => name.endsWith('.json')).sort()
  const records = await Promise.all(names.map(async (name) => JSON.parse(await effects.readFile(resolve(sourceRecords, name), 'utf8'))))
  if (records.length !== reconciliation.records?.length) throw new Error('A2_SOURCE_SET_MISMATCH')
  const full = inventory(records, reconciliation)
  if (!bodyFree(full)) throw new Error('A2_BODY_FREE_VIOLATION')
  const acceptance = { schemaVersion: 'customer-defect-triage/comment-author-facts/v1', reconciliationHash: full.reconciliationHash,
    comments: full.comments.filter((fact) => fact.issueKey.startsWith('BCDA-')).slice(0, 16) }
  await effects.writeExclusiveJson(acceptanceOutput, acceptance); await effects.writeExclusiveJson(inventoryOutput, full)
  return { acceptance, full }
}
const args = { sourceManifest: option(process.argv, '--source-manifest'), sourceRecords: option(process.argv, '--source-records'), acceptanceOutput: option(process.argv, '--acceptance-output'), inventoryOutput: option(process.argv, '--inventory-output') }
if (process.argv[1] === new URL(import.meta.url).pathname) renderCommentAuthorFacts(args).catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 3 })
