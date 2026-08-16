#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { frozenTreeDigest } from '../skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/qpoCommitRepin.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '..')
const campaignRel = 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1'
const campaignRoot = join(repoRoot, campaignRel)
const frozenRel = `${campaignRel}/frozen-inputs`
const frozenRoot = join(repoRoot, frozenRel)
const outputRoot = '/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1'
const CASE = 'BCED-5432'
const LANE = 'unified'
const SHARED = '0e26901337dd6cf14b56b5c9f05f3c3159cea42b5b2663c001573b5a35d7a482'
const OLD_SOURCE = `research-bodies/${SHARED}.txt`
const NEW_SOURCE = `research-bodies/supplemental-${SHARED}.txt`
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const canonical = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const parseJson = bytes => JSON.parse(Buffer.from(bytes).toString('utf8'))

const walkFiles = async root => {
  const rows = []
  const visit = async directory => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) await visit(path)
      else if (entry.isFile()) rows.push(path)
      else throw new Error(`unsafe corpus entry: ${path}`)
    }
  }
  await visit(root)
  return rows.toSorted((left, right) => left.localeCompare(right))
}

const rewriteManifest = bytes => {
  const value = structuredClone(parseJson(bytes))
  const files = value?.families?.supplemental_research?.files
  if (!Array.isArray(files)) throw new Error('manifest is missing supplemental_research files')
  const matches = files.filter(file => file.source_path === OLD_SOURCE)
  if (matches.length !== 1) throw new Error(`expected one supplemental source_path collision, found ${matches.length}`)
  matches[0].source_path = NEW_SOURCE
  return canonical(value)
}

const rewriteLaneLock = ({ bytes, digests }) => {
  const value = structuredClone(parseJson(bytes))
  const files = value?.families?.supplemental_research?.files
  if (!Array.isArray(files)) throw new Error('lane-lock is missing supplemental_research files')
  const matches = files.filter(file => file.source_path === OLD_SOURCE)
  if (matches.length !== 1) throw new Error(`expected one lane-lock supplemental collision, found ${matches.length}`)
  matches[0].source_path = NEW_SOURCE
  matches[0].path = `${frozenRel}/${CASE}/${LANE}/source/${NEW_SOURCE}`
  for (const row of value.manifest_ledger ?? []) {
    if (digests.has(row.manifest_path)) row.manifest_digest = digests.get(row.manifest_path)
  }
  return { bytes: canonical(value), value: parseJson(canonical(value)) }
}

const main = async () => {
  const sourceDir = join(frozenRoot, CASE, LANE, 'source')
  const oldPath = join(sourceDir, OLD_SOURCE)
  const newPath = join(sourceDir, NEW_SOURCE)
  await copyFile(oldPath, newPath)
  const oldBytes = await readFile(oldPath)
  const newBytes = await readFile(newPath)
  if (!oldBytes.equals(newBytes) || sha(newBytes) !== SHARED) {
    throw new Error('copied supplemental research body drifted')
  }

  const manifestPaths = [1, 2, 3].map(trial => `${frozenRel}/${CASE}/${LANE}/source/trial-${trial}.manifest.json`)
  const rewritten = new Map()
  const digests = new Map()
  for (const rel of manifestPaths) {
    const bytes = rewriteManifest(await readFile(join(repoRoot, rel)))
    rewritten.set(rel, bytes)
    digests.set(rel, sha(bytes))
    await writeFile(join(repoRoot, rel), bytes)
  }

  const laneLockRel = `${frozenRel}/${CASE}/${LANE}/ledger/lane-lock.json`
  const lane = rewriteLaneLock({ bytes: await readFile(join(repoRoot, laneLockRel)), digests })
  rewritten.set(laneLockRel, lane.bytes)
  await writeFile(join(repoRoot, laneLockRel), lane.bytes)

  const lockPath = join(campaignRoot, 'inputs.lock.json')
  const lock = parseJson(await readFile(lockPath))
  if (lock.frozen_root !== frozenRel) throw new Error('unexpected frozen_root')
  const laneRecord = lock.cases?.[CASE]?.lanes?.[LANE]
  if (!laneRecord) throw new Error('lock is missing BCED unified lane')
  lock.cases[CASE].lanes[LANE] = { ...lane.value, frozen_root: laneRecord.frozen_root }

  const treeFiles = new Map()
  for (const absolute of await walkFiles(frozenRoot)) {
    treeFiles.set(relative(repoRoot, absolute), await readFile(absolute))
  }
  lock.files = [...treeFiles.entries()]
    .map(([path, bytes]) => ({ path, sha256: sha(bytes), byte_size: bytes.length }))
    .toSorted((left, right) => left.path.localeCompare(right.path))
  lock.corpus_tree_digest = frozenTreeDigest({ frozenRoot: frozenRel, files: treeFiles })

  const lockBytes = canonical(lock)
  const receipt = {
    schema_version: 2,
    issuer: 'plan-quality-node-lock',
    campaign: lock.campaign_id,
    path: `${campaignRel}/inputs.lock.json`,
    digest: sha(lockBytes),
    corpus_tree_digest: lock.corpus_tree_digest,
    status: 'issued',
    no_replace: true,
  }
  const ledger = {
    schema_version: 2,
    campaign: lock.campaign_id,
    corpus_tree_digest: lock.corpus_tree_digest,
    files: lock.files,
  }
  await writeFile(lockPath, lockBytes)
  await writeFile(`${lockPath}.receipt.json`, canonical(receipt))
  await writeFile(join(campaignRoot, 'input-digest-ledger.json'), canonical(ledger))

  const outputLock = join(outputRoot, 'inputs.lock.json')
  const supersededLock = `${outputLock}.superseded-488f9638`
  const supersededReceipt = `${outputLock}.receipt.json.superseded-488f9638`
  await copyFile(outputLock, supersededLock).catch(error => {
    if (error?.code !== 'ENOENT') throw error
  })
  await copyFile(`${outputLock}.receipt.json`, supersededReceipt).catch(error => {
    if (error?.code !== 'ENOENT') throw error
  })
  await writeFile(outputLock, lockBytes)
  await writeFile(`${outputLock}.receipt.json`, canonical({
    schema_version: 1,
    issuer: 'plan-quality-node-lock',
    campaign: lock.campaign_id,
    path: outputLock,
    digest: sha(lockBytes),
    status: 'issued',
    no_replace: true,
  }))
  await writeFile(join(outputRoot, 'input-digest-ledger.json'), canonical(ledger))

  process.stdout.write(`${JSON.stringify({
    old_source: OLD_SOURCE,
    new_source: NEW_SOURCE,
    lock_digest: receipt.digest,
    corpus_tree_digest: lock.corpus_tree_digest,
    files: lock.files.length,
    manifest_digests: Object.fromEntries(digests),
    qpo_commit: lock.cases[CASE].lanes[LANE].qpo_commit,
  }, null, 2)}\n`)
}

main().catch(error => {
  process.stderr.write(`${error.stack || error.message}\n`)
  process.exitCode = 1
})
