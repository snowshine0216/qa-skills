#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeCodeHash } from './evalFixtures.mjs'

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))
const DEFAULT_SKILL_ROOT = resolve(MODULE_DIR, '..', '..')
const PHASE_IDS = ['phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6', 'phase7']
const EVIDENCE_SOURCE_FILES = [
  'scripts/lib/runPhase.mjs',
  'scripts/lib/runtimeEnv.mjs',
  'scripts/lib/workflowState.mjs',
  'scripts/lib/wikiHelpers.mjs',
  'scripts/lib/artifactLookup.mjs',
  'scripts/lib/contextRules.mjs',
]
const DEFECT_SECTION_RE = /\bopen defects?\b|\bdefects?\b|\bbugs?\b/i
const ISSUE_KEY_RE = /^[A-Z][A-Z0-9]+-\d+$/

function getSkillRoot(skillRoot = process.env.SKILL_ROOT_OVERRIDE || DEFAULT_SKILL_ROOT) {
  return skillRoot
}

async function fileExists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

async function listRelativeFiles(rootDir, currentDir = rootDir) {
  const entries = await readdir(currentDir, { withFileTypes: true }).catch(() => [])
  const nested = await Promise.all(entries.map(async (entry) => {
    const fullPath = join(currentDir, entry.name)
    if (entry.isDirectory()) {
      return listRelativeFiles(rootDir, fullPath)
    }
    return [relative(rootDir, fullPath).replace(/\\/g, '/')]
  }))
  return nested.flat().sort((left, right) => left.localeCompare(right))
}

async function sha256File(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex')
}

function uniquePaths(paths = []) {
  return [...new Set(paths)]
}

function isExcludedIssueBullet(line) {
  const match = line.match(/\bissuetype\s*:\s*([^|\n]+)/i)
  return match ? match[1].trim().toLowerCase() === 'defect' : false
}

function isExcludedIssueTableRow(line) {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|')) return false
  const cells = trimmed.split('|').slice(1, -1).map((cell) => cell.trim())
  const lowerCells = cells.map((cell) => cell.toLowerCase())
  return cells.some((cell) => ISSUE_KEY_RE.test(cell)) && lowerCells.includes('defect')
}

function hasDefectIssueNoise(content) {
  let inDefectSection = false
  for (const line of content.split('\n')) {
    const sectionMatch = line.match(/^##\s+(.+)$/)
    if (sectionMatch) {
      inDefectSection = DEFECT_SECTION_RE.test(sectionMatch[1].trim())
      if (inDefectSection) return true
      continue
    }
    if (isExcludedIssueBullet(line) || isExcludedIssueTableRow(line)) return true
  }
  return false
}

async function assertNonEmptyFile(path, label) {
  const content = await readFile(path, 'utf8').catch(() => null)
  if (content === null || content.trim() === '') {
    throw new Error(`${label} not found or empty: ${path}`)
  }
}

export function buildRepoGoldenPath({ skillRoot = getSkillRoot(), featureId }) {
  return join(skillRoot, 'benchmarks', 'qa-plan-v2', 'goldens', `${featureId}.md`)
}

function buildFixtureRoot(skillRoot, featureId) {
  return join(skillRoot, 'benchmarks', 'qa-plan-v2', 'fixtures', featureId)
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

export async function assertCanonicalRunReady({ featureId, sourceRunDir }) {
  const taskPath = join(sourceRunDir, 'task.json')
  const runPath = join(sourceRunDir, 'run.json')
  const [task, run] = await Promise.all([readJson(taskPath), readJson(runPath)])

  if (task.current_phase !== 'phase_7_finalization' || task.overall_status !== 'completed' || !run.finalized_at) {
    throw new Error(`Canonical run is not complete: ${sourceRunDir}`)
  }

  const provenance = run.eval_fixture_provenance
  const excludedIssueTypes = Array.isArray(provenance?.excluded_issue_types) ? provenance.excluded_issue_types : []
  if (provenance?.eval_fixture_mode !== true || !excludedIssueTypes.includes('Defect')) {
    throw new Error(
      `Canonical run at ${sourceRunDir} is missing eval_fixture_provenance. ` +
      `Re-run: EVAL_FIXTURE_MODE=1 EVAL_EXCLUDE_ISSUE_TYPES=Defect bash skills/qa-plan-orchestrator/scripts/run.sh ${featureId}`
    )
  }

  const relatedIssuesPath = join(sourceRunDir, 'context', `jira_related_issues_${featureId}.md`)
  if (!(await fileExists(relatedIssuesPath))) return
  const relatedIssuesContent = await readFile(relatedIssuesPath, 'utf8')
  if (!relatedIssuesContent.trim()) return
  if (hasDefectIssueNoise(relatedIssuesContent)) {
    throw new Error(
      `Canonical run at ${sourceRunDir} was not produced with EVAL_FIXTURE_MODE=1. ` +
      `Re-run: EVAL_FIXTURE_MODE=1 EVAL_EXCLUDE_ISSUE_TYPES=Defect bash skills/qa-plan-orchestrator/scripts/run.sh ${featureId}`
    )
  }
}

async function copyRelativeFile({ sourceRoot, relPath, targetRoot, targetRelPath = relPath }) {
  const sourcePath = join(sourceRoot, relPath)
  const targetPath = join(targetRoot, targetRelPath)
  try {
    await mkdir(dirname(targetPath), { recursive: true })
    await copyFile(sourcePath, targetPath)
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`Missing required fixture source file: ${sourcePath}`)
    }
    throw error
  }
}

async function writeBaselineEvidenceManifest({ baselineDir, featureId, generatedAt, skillRoot }) {
  const hashedSourceFiles = []
  for (const relPath of EVIDENCE_SOURCE_FILES) {
    if (await fileExists(join(skillRoot, relPath))) hashedSourceFiles.push(relPath)
  }

  const manifestFiles = []
  for (const relPath of await listRelativeFiles(baselineDir)) {
    if (relPath === 'evidence_manifest.json') continue
    manifestFiles.push({
      path: relPath,
      sha256: await sha256File(join(baselineDir, relPath)),
    })
  }

  const manifest = {
    generated_at: generatedAt,
    source_ticket: featureId,
    generator_version: '2.0.0',
    generator_code_hash: hashedSourceFiles.length > 0 ? await computeCodeHash(skillRoot, hashedSourceFiles) : '',
    source_files_hashed: hashedSourceFiles,
    files: manifestFiles,
  }

  await writeFile(join(baselineDir, 'evidence_manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
}

async function writePhaseFixtureManifest({ phaseDir, featureId, phaseId, sourceRunDir, generatedAt, skillRoot, expectedArtifacts }) {
  const wrapperPath = join(skillRoot, 'scripts', 'generate-fixture.sh')
  const manifest = {
    feature_id: featureId,
    phase_id: phaseId,
    source_run: sourceRunDir,
    generated_at: generatedAt,
    generator_code_hash: await fileExists(wrapperPath) ? await sha256File(wrapperPath) : '',
    expected_artifacts: expectedArtifacts,
  }
  await writeFile(join(phaseDir, 'fixture_manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
}

async function buildBaseContextFiles(sourceRunDir, featureId) {
  const contextRoot = join(sourceRunDir, 'context')
  const excluded = new Set([
    `context/coverage_ledger_${featureId}.md`,
    `context/coverage_ledger_${featureId}.json`,
    `context/review_delta_${featureId}.md`,
    `context/review_notes_${featureId}.md`,
    `context/checkpoint_audit_${featureId}.md`,
    `context/checkpoint_delta_${featureId}.md`,
    `context/quality_delta_${featureId}.md`,
    `context/finalization_record_${featureId}.md`,
    `context/final_plan_summary_${featureId}.md`,
  ])
  return (await listRelativeFiles(contextRoot)).map((relPath) => `context/${relPath}`).filter((relPath) => !excluded.has(relPath))
}

export async function buildPhaseSnapshotPlan({ featureId, sourceRunDir }) {
  const baseContextFiles = await buildBaseContextFiles(sourceRunDir, featureId)
  const phase3Input = uniquePaths(['task.json', 'run.json', 'evidence_manifest.json', ...baseContextFiles])
  const phase3Expected = [`context/coverage_ledger_${featureId}.md`]
  if (await fileExists(join(sourceRunDir, `context/coverage_ledger_${featureId}.json`))) {
    phase3Expected.push(`context/coverage_ledger_${featureId}.json`)
  }

  const phase4aInput = uniquePaths([...phase3Input, ...phase3Expected])
  const phase4aExpected = ['drafts/qa_plan_phase4a_r1.md']

  const phase4bInput = uniquePaths([...phase4aInput, ...phase4aExpected])
  const phase4bExpected = ['drafts/qa_plan_phase4b_r1.md']

  const phase5aInput = uniquePaths([...phase4bInput, ...phase4bExpected])
  const phase5aExpected = [`context/review_delta_${featureId}.md`, `context/review_notes_${featureId}.md`]

  const phase5bInput = uniquePaths([...phase5aInput, ...phase5aExpected])
  const phase5bExpected = [`context/checkpoint_audit_${featureId}.md`, `context/checkpoint_delta_${featureId}.md`]

  const phase6Input = uniquePaths([...phase5bInput, ...phase5bExpected])
  const phase6Expected = ['golden_qa_plan.md']
  if (await fileExists(join(sourceRunDir, 'label_map.json'))) {
    phase6Expected.push('label_map.json')
  }

  const phase7Input = uniquePaths([...phase6Input, 'drafts/qa_plan_phase6_r1.md'])
  const phase7Expected = [
    'qa_plan_final.md',
    `context/finalization_record_${featureId}.md`,
    `context/final_plan_summary_${featureId}.md`,
  ]

  return [
    { phaseId: 'phase3', input: phase3Input, expected: phase3Expected },
    { phaseId: 'phase4a', input: phase4aInput, expected: phase4aExpected },
    { phaseId: 'phase4b', input: phase4bInput, expected: phase4bExpected },
    { phaseId: 'phase5a', input: phase5aInput, expected: phase5aExpected },
    { phaseId: 'phase5b', input: phase5bInput, expected: phase5bExpected },
    { phaseId: 'phase6', input: phase6Input, expected: phase6Expected },
    { phaseId: 'phase7', input: phase7Input, expected: phase7Expected },
  ]
}

async function createBaselineSnapshot({ featureId, sourceRunDir, fixtureRoot, skillRoot, generatedAt, repoGoldenPath }) {
  const baselineDir = join(fixtureRoot, 'baseline')
  await copyRelativeFile({ sourceRoot: sourceRunDir, relPath: 'task.json', targetRoot: baselineDir })
  await copyRelativeFile({ sourceRoot: sourceRunDir, relPath: 'run.json', targetRoot: baselineDir })

  for (const relPath of (await listRelativeFiles(join(sourceRunDir, 'context'))).map((path) => `context/${path}`)) {
    await copyRelativeFile({ sourceRoot: sourceRunDir, relPath, targetRoot: baselineDir })
  }

  await copyRelativeFile({
    sourceRoot: dirname(repoGoldenPath),
    relPath: `${featureId}.md`,
    targetRoot: join(baselineDir, 'expected'),
    targetRelPath: 'golden_qa_plan.md',
  })

  await writeBaselineEvidenceManifest({ baselineDir, featureId, generatedAt, skillRoot })
  return baselineDir
}

async function createPhaseSnapshots({ featureId, sourceRunDir, fixtureRoot, baselineDir, skillRoot, generatedAt, repoGoldenPath }) {
  const phasePlan = await buildPhaseSnapshotPlan({ featureId, sourceRunDir })

  for (const { phaseId, input, expected } of phasePlan) {
    const phaseDir = join(fixtureRoot, 'phases', phaseId)
    const inputDir = join(phaseDir, 'input')
    const expectedDir = join(phaseDir, 'expected')

    for (const relPath of input) {
      if (relPath === 'evidence_manifest.json') {
        await copyRelativeFile({ sourceRoot: baselineDir, relPath, targetRoot: inputDir })
        continue
      }
      await copyRelativeFile({ sourceRoot: sourceRunDir, relPath, targetRoot: inputDir })
    }

    for (const relPath of expected) {
      if (relPath === 'golden_qa_plan.md') {
        await copyRelativeFile({
          sourceRoot: dirname(repoGoldenPath),
          relPath: `${featureId}.md`,
          targetRoot: expectedDir,
          targetRelPath: relPath,
        })
        continue
      }
      await copyRelativeFile({ sourceRoot: sourceRunDir, relPath, targetRoot: expectedDir })
    }

    await writePhaseFixtureManifest({
      phaseDir,
      featureId,
      phaseId,
      sourceRunDir,
      generatedAt,
      skillRoot,
      expectedArtifacts: expected,
    })
  }

  return phasePlan
}

export async function generateFixtureFromSourceRun({
  skillRoot = getSkillRoot(),
  featureId,
  sourceRunDir,
  generatedAt = new Date().toISOString(),
}) {
  await assertCanonicalRunReady({ featureId, sourceRunDir })
  const repoGoldenPath = buildRepoGoldenPath({ skillRoot, featureId })
  await assertNonEmptyFile(repoGoldenPath, 'Repo-local golden')

  const fixtureRoot = buildFixtureRoot(skillRoot, featureId)
  await rm(fixtureRoot, { recursive: true, force: true })

  const baselineDir = await createBaselineSnapshot({
    featureId,
    sourceRunDir,
    fixtureRoot,
    skillRoot,
    generatedAt,
    repoGoldenPath,
  })
  const phasePlan = await createPhaseSnapshots({
    featureId,
    sourceRunDir,
    fixtureRoot,
    baselineDir,
    skillRoot,
    generatedAt,
    repoGoldenPath,
  })

  return {
    featureId,
    fixtureRoot,
    phaseIds: phasePlan.map(({ phaseId }) => phaseId),
  }
}

function usage() {
  return 'Usage: node scripts/lib/generateFixture.mjs --source-run <path> <ISSUE_KEY>'
}

export async function generateFixtureCli(argv = process.argv.slice(2), options = {}) {
  const skillRoot = getSkillRoot(options.skillRoot)
  let featureId = ''
  let sourceRunDir = ''

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') {
      process.stdout.write(`${usage()}\n`)
      return 0
    }
    if (arg === '--source-run') {
      sourceRunDir = String(argv[index + 1] || '').trim()
      index += 1
      continue
    }
    if (!arg.startsWith('-') && !featureId) {
      featureId = arg
      continue
    }
    throw new Error(`Unknown option: ${arg}`)
  }

  if (!sourceRunDir || !featureId) {
    throw new Error(`${usage()}\nError: --source-run and ISSUE_KEY are required`)
  }

  const result = await generateFixtureFromSourceRun({ skillRoot, featureId, sourceRunDir })
  process.stdout.write(`[fixture] Created baseline + ${result.phaseIds.length} phase packs under ${result.fixtureRoot}\n`)
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  generateFixtureCli().then(
    (code) => process.exit(code),
    (error) => {
      process.stderr.write(`${error.message}\n`)
      process.exit(1)
    },
  )
}
