/**
 * Immutable pre-phase-5a fixture snapshots from archived source runs.
 * Never mutates the source; refuses fixture roots outside gitignored output.
 */
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const GENERATOR_PATH = fileURLToPath(import.meta.url)

const PHASE5A_OR_LATER = Object.freeze([
  /(^|\/)phase5a_/i,
  /(^|\/)phase5b_/i,
  /(^|\/)phase6_/i,
  /(^|\/)phase7_/i,
  /(^|\/)halt_phase5/i,
  /(^|\/)qa_plan_final/i,
  /coverage_preservation_audit_phase5/i,
  /coverage_preservation_audit_phase6/i,
  /review_notes_.*_phase5a_/i,
  /review_delta_.*_phase5a_/i,
  /checkpoint_.*_phase5b_/i,
  /(^|\/)drafts\/qa_plan_phase5/i,
  /(^|\/)drafts\/qa_plan_phase6/i,
  /(^|\/)seeds\//i,
  /validator_feedback_phase5/i,
  /phase5a_round_feedback/i,
])

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const portableRelative = (root, path) => relative(root, path).split(sep).join('/')

export function isAllowedFixtureRoot(fixtureDir, mainRoot) {
  const root = resolve(mainRoot)
  const target = resolve(fixtureDir)
  const rel = portableRelative(root, target)
  if (rel.startsWith('..') || rel === '') return false
  return rel === 'output/eval-harness/phase5a-review-seed/fixtures'
    || rel.startsWith('output/eval-harness/phase5a-review-seed/fixtures/')
}

export function shouldExcludeFromPrePhase5a(relativePath) {
  const path = String(relativePath).split(sep).join('/')
  return PHASE5A_OR_LATER.some((pattern) => pattern.test(path))
}

async function filesBelow(root, current = root) {
  const entries = await readdir(current, { withFileTypes: true })
  const rows = await Promise.all(entries.map(async (entry) => {
    const path = join(current, entry.name)
    if (entry.isDirectory()) return filesBelow(root, path)
    return [portableRelative(root, path)]
  }))
  return rows.flat().sort()
}

async function readSourceMeta(sourceRunDir, mainRoot) {
  const runJson = JSON.parse(await readFile(join(sourceRunDir, 'run.json'), 'utf8').catch(() => '{}'))
  const versionPath = join(mainRoot, 'VERSION')
  const version = await readFile(versionPath, 'utf8').then((t) => t.trim()).catch(() => null)
  return {
    source_run_id: basename(sourceRunDir),
    source_commit: runJson?.provenance?.git_commit
      || runJson?.git_commit
      || runJson?.commit
      || null,
    version,
  }
}

function rewriteTaskForPrePhase5a(task, runDir) {
  const draftCandidates = [
    join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'),
    join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'),
  ]
  const next = { ...task }
  next.current_phase = 'phase_5a_review_refactor'
  next.phase5a_round = 0
  next.phase5a_disk_round = 0
  next.phase5a_attempts = 0
  next.phase5b_round = 0
  next.phase5b_disk_round = 0
  next.phase5b_attempts = 0
  next.phase6_round = 0
  next.phase6_disk_round = 0
  next.phase6_attempts = 0
  delete next.phase5a_failure_signature
  delete next.phase5a_preservation_audit_written
  delete next.phase5b_preservation_audit_written
  delete next.phase6_preservation_audit_written
  delete next.phase5a_review_seed_enabled
  delete next.halt_reason
  delete next.return_to_phase
  // Prefer phase4_5 draft when present; path rewritten after copy.
  next._fixture_draft_candidates = draftCandidates.map((p) => portableRelative(runDir, p))
  return next
}

async function finalizeTask(fixtureDir, taskTemplate) {
  const task = { ...taskTemplate }
  delete task._fixture_draft_candidates
  const candidates = taskTemplate._fixture_draft_candidates || []
  let chosen = null
  for (const rel of candidates) {
    try {
      await readFile(join(fixtureDir, rel))
      chosen = join(fixtureDir, rel)
      break
    } catch { /* try next */ }
  }
  if (chosen) {
    task.latest_draft_path = chosen
    task.latest_draft_phase = chosen.includes('phase4_5') ? 'phase4_5' : 'phase4b'
  }
  await writeFile(join(fixtureDir, 'task.json'), `${JSON.stringify(task, null, 2)}\n`, 'utf8')
  return task
}

/**
 * @param {{ sourceRunDir: string, fixtureDir: string, mainRoot: string }} args
 */
export async function snapshotPrePhase5aRun({ sourceRunDir, fixtureDir, mainRoot }) {
  if (!isAllowedFixtureRoot(fixtureDir, mainRoot)) {
    throw new Error(
      `FIXTURE_ROOT_FORBIDDEN: fixtures must live under output/eval-harness/phase5a-review-seed/fixtures (got ${fixtureDir})`,
    )
  }

  const sourceFiles = await filesBelow(sourceRunDir)
  const selected = sourceFiles.filter((path) => !shouldExcludeFromPrePhase5a(path))
  await mkdir(fixtureDir, { recursive: true })

  // Stage into a temp sibling then rename for atomicity of the fixture dir contents.
  const staging = `${fixtureDir}.staging-${Date.now()}`
  await rm(staging, { recursive: true, force: true })
  await mkdir(staging, { recursive: true })

  const files = []
  for (const rel of selected) {
    if (rel === 'task.json') continue
    const bytes = await readFile(join(sourceRunDir, rel))
    const target = join(staging, rel)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, bytes)
    files.push({ path: rel, sha256: digest(bytes), bytes: bytes.length })
  }

  const sourceTask = JSON.parse(await readFile(join(sourceRunDir, 'task.json'), 'utf8'))
  const taskTemplate = rewriteTaskForPrePhase5a(sourceTask, staging)
  await finalizeTask(staging, taskTemplate)
  const taskBytes = await readFile(join(staging, 'task.json'))
  files.push({ path: 'task.json', sha256: digest(taskBytes), bytes: taskBytes.length })
  files.sort((a, b) => a.path.localeCompare(b.path))

  const meta = await readSourceMeta(sourceRunDir, mainRoot)
  const generatorBytes = await readFile(GENERATOR_PATH)
  const unsigned = {
    schema_version: '1.0.0',
    feature_id: sourceTask.feature_id || 'BCIN-8194',
    source_run_id: meta.source_run_id,
    source_commit: meta.source_commit,
    version: meta.version,
    generator_sha256: digest(generatorBytes),
    files,
  }
  const manifest = { ...unsigned, fixture_digest: digest(JSON.stringify(unsigned)) }
  await writeFile(join(staging, 'fixture_manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

  await rm(fixtureDir, { recursive: true, force: true })
  await rename(staging, fixtureDir)
  return manifest
}

export async function assertFixtureUnchanged(fixtureDir, manifest) {
  for (const file of manifest.files) {
    const bytes = await readFile(join(fixtureDir, file.path))
    if (digest(bytes) !== file.sha256) {
      throw new Error(`fixture digest mismatch: ${file.path}`)
    }
  }
  return true
}

/** Prove source was not mutated by comparing a precomputed source file list digest. */
export async function hashSourceTree(sourceRunDir) {
  const files = await filesBelow(sourceRunDir)
  const rows = []
  for (const rel of files) {
    const bytes = await readFile(join(sourceRunDir, rel))
    rows.push(`${rel}:${digest(bytes)}`)
  }
  return digest(rows.join('\n'))
}
