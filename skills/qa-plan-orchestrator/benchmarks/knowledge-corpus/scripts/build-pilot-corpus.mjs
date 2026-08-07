#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPilotModel, candidateFiles } from '../lib/pilotBuilder.mjs'
import { stableStringify } from '../lib/suite.mjs'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const corpusRoot = resolve(scriptDir, '..')
const repoRoot = resolve(scriptDir, '../../../../..')
const option = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null
const release = option('--release') ?? '26.08'
const verify = process.argv.includes('--verify')
const digest = content => `sha256:${createHash('sha256').update(content).digest('hex')}`
const migrationPath = join(corpusRoot, 'migrations', '2026-08-04-xmind-only-pilot.json')

const activeManifest = pilot => ({
  schema_version: 2, suite: 'golden', policy: 'xmind-only-hierarchical-v2', release,
  source_snapshot_id: pilot.source_snapshot_id,
  glossary_snapshot_digest: pilot.glossarySnapshot.digest,
  migration: relative(repoRoot, migrationPath),
  gates: { p0_p1_recall: 1, unsupported_scenario_rate_max: 0.05, duplicate_rate_max: 0.05, leakage_violations: 0 },
  cases: pilot.candidates.map(candidate => ({
    case_id: candidate.case.case_id, status: 'candidate', baseline: null,
    source_kind: 'xmindmark',
    attachment_roots: candidate.hierarchy.roots.length,
    terminal_nodes: candidate.coverage.leaves.length,
    roots: candidate.hierarchy.roots.length,
    leaves: candidate.coverage.leaves.length,
    path: relative(repoRoot, join(corpusRoot, 'candidates', candidate.case.case_id)),
  })),
  skips: pilot.skips.map(skip => ({ case_id: skip.case_id, page_id: skip.page_id, status: 'skipped', skip_reason: skip.skip_reason })),
})

const fileDigests = async directory => {
  const names = await readdir(directory)
  return Object.fromEntries(await Promise.all(names.sort().map(async name => [name, digest(await readFile(join(directory, name)))])))
}

const writeMigrationIfAbsent = async newManifest => {
  try {
    const existing = JSON.parse(await readFile(migrationPath, 'utf8'))
    await writeFile(migrationPath, stableStringify({ ...existing, new_manifest_digest: digest(stableStringify(newManifest)) }))
    return
  } catch (error) { if (error.code !== 'ENOENT') throw error }
  const oldPath = join(corpusRoot, 'cases', 'golden-plans.json')
  const oldBytes = await readFile(oldPath)
  const old = JSON.parse(oldBytes)
  const retained = await Promise.all(old.cases.map(async record => {
    const group = record.status === 'approved' ? 'corpus' : 'candidates'
    const directory = join(corpusRoot, group, record.case_id)
    return {
      case_id: record.case_id, previous_status: record.status,
      retained_path: relative(repoRoot, directory), files: await fileDigests(directory),
      disposition: record.case_id === 'BCFR-3801' ? 'outside-pilot-release' : 'no-xmind-source',
    }
  }))
  await mkdir(dirname(migrationPath), { recursive: true })
  await writeFile(migrationPath, stableStringify({
    schema_version: 1, migration_id: '2026-08-04-xmind-only-pilot',
    old_manifest_digest: digest(oldBytes), new_manifest_digest: digest(stableStringify(newManifest)), retained,
  }))
}

const expectedFiles = pilot => new Map(pilot.candidates.flatMap(candidate => {
  const directory = join(corpusRoot, 'candidates', candidate.case.case_id)
  return Object.entries(candidateFiles(candidate)).map(([name, content]) => [join(directory, name), content])
}))

const verifyBytes = async (path, expected) => {
  const actual = await readFile(path, 'utf8')
  if (actual !== expected) throw new Error(`Pilot verification mismatch: ${relative(repoRoot, path)}`)
}

async function main() {
  const pilot = await buildPilotModel({ repoRoot, release })
  const manifest = activeManifest(pilot)
  const files = expectedFiles(pilot)
  const manifestPath = join(corpusRoot, 'cases', 'golden-plans.json')
  if (verify) {
    await Promise.all([...files].map(([path, content]) => verifyBytes(path, content)))
    await verifyBytes(manifestPath, stableStringify(manifest))
    await readFile(migrationPath)
  } else {
    await writeMigrationIfAbsent(manifest)
    await Promise.all([...files].map(async ([path, content]) => {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, content)
    }))
    await writeFile(manifestPath, stableStringify(manifest))
  }
  process.stdout.write(stableStringify({
    verified: verify, release, candidates: pilot.candidates.length, skips: pilot.skips.length,
    roots: pilot.candidates.reduce((total, candidate) => total + candidate.hierarchy.roots.length, 0),
    leaves: pilot.candidates.reduce((total, candidate) => total + candidate.coverage.leaves.length, 0),
  }))
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })
