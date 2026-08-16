import { createHash } from 'node:crypto'
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FROZEN_EVIDENCE_FAMILIES } from '../../lib/frozenEvidence/manifestSchema.mjs'
import { buildGithubPrCatalog } from '../../lib/evidence/githubPrCatalog.mjs'

const tempDirs = []
export const digest = (value) => createHash('sha256').update(value).digest('hex')
export const ARCHIVE_ROOT = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'stage2-acceptance')

function writeFixtureFile(root, relativePath, contents) {
  const path = join(root, relativePath)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, contents)
  return {
    source_path: relativePath.replace(/^inputs\//, ''),
    target_path: relativePath.replace(/^inputs\//, ''),
    byte_size: Buffer.byteLength(contents),
    sha256: digest(contents),
  }
}

function completeSearch(key, candidateIds) {
  return {
    key, status: 'complete', candidateIds,
    query: { surface: 'pull_request_title_body_commit_branch', value: key },
    sourceUrl: `https://github.com/search?q=${encodeURIComponent(key)}`,
    capturedAt: '2026-08-08T00:00:00.000Z',
    fetch: { status: 'complete', completedAt: '2026-08-08T00:00:00.000Z' },
    resultCount: candidateIds.length,
  }
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function prMetadata(number, keys) {
  return {
    repository: 'example/product', number, url: `https://github.com/example/product/pull/${number}`,
    title: `Implement ${keys.join(' and ')}`, body: '', headRefName: `feature/${keys.join('-and-')}`,
    baseRefName: 'main', commits: [{ oid: String(number).padStart(40, '0'), message: `${keys.join(' ')} implementation` }],
    linkedJiraComments: [],
  }
}

function completeFetch(metadata, diff) {
  return {
    status: 'complete', metadataDigest: digest(canonicalJson(metadata)), diffDigest: digest(diff),
  }
}

export function githubCapture() {
  const diff = 'diff --git a/plan.md b/plan.md\n+frozen output\n'
  const includedMetadata = prMetadata(10, ['STORY-2'])
  const defectMetadata = prMetadata(11, ['DEF-3'])
  const mixedMetadata = prMetadata(12, ['STORY-2', 'DEF-3'])
  return buildGithubPrCatalog({
    jiraInventory: { rows: [
      { key: 'FEAT-1', type: 'Feature', excluded: false },
      { key: 'STORY-2', type: 'Story', excluded: false },
      { key: 'DEF-3', type: 'Defect', excluded: false },
    ] },
    searchLedger: [completeSearch('FEAT-1', []), completeSearch('STORY-2', ['PR-10', 'PR-11', 'PR-12'])],
    candidates: [
      { id: 'PR-10', matchedKeys: ['STORY-2'], state: 'merged', fetchStatus: completeFetch(includedMetadata, diff), metadata: includedMetadata, diff: { content: diff, sha256: digest(diff) } },
      { id: 'PR-11', matchedKeys: ['STORY-2', 'DEF-3'], state: 'merged', fetchStatus: completeFetch(defectMetadata, diff), metadata: defectMetadata },
      { id: 'PR-12', matchedKeys: ['STORY-2', 'DEF-3'], state: 'merged', fetchStatus: completeFetch(mixedMetadata, diff), metadata: mixedMetadata },
    ],
  })
}

export function fixture({ materializedCapture = githubCapture() } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'qpo-frozen-acceptance-'))
  tempDirs.push(root)
  const featureId = 'BCVE-6124'
  const runDir = join(root, 'run')
  const manifestPath = join(root, 'inputs', 'frozen-evidence-manifest.json')
  const phase0Diff = JSON.stringify({ phase: 'phase0', scope: 'trial_local', added: ['phase0 knowledge note'] }, null, 2)
  const phase7Diff = JSON.stringify({ phase: 'phase7', scope: 'trial_local', added: ['phase7 knowledge note'] }, null, 2)
  const sources = {
    jira: [writeFixtureFile(root, 'inputs/jira.md', '# frozen Jira evidence\n')],
    github: [
      writeFixtureFile(root, 'inputs/github/search-ledger.json', JSON.stringify(materializedCapture.searchLedger, null, 2)),
      writeFixtureFile(root, 'inputs/github/catalog.json', JSON.stringify(materializedCapture.catalog, null, 2)),
      writeFixtureFile(root, 'inputs/github/excluded-ledger.json', JSON.stringify(materializedCapture.excludedLedger, null, 2)),
    ],
    wiki_knowledge: [
      writeFixtureFile(root, 'inputs/context/knowledge_diff_phase0.json', phase0Diff),
      writeFixtureFile(root, 'inputs/context/knowledge_diff_phase7.json', phase7Diff),
    ],
  }
  const families = Object.fromEntries(FROZEN_EVIDENCE_FAMILIES.map((family) => [family,
    sources[family]
      ? { status: 'frozen', files: sources[family] }
      : { status: 'not_applicable', reason: `${family} is not required by this fixture-only acceptance run` },
  ]))
  families.jira.files = sources.jira.map((file) => ({ ...file, target_path: `context/jira_issue_${featureId}.md` }))
  families.github.files = sources.github.map((file) => ({
    ...file, target_path: `context/github/${file.source_path.replace(/^github\//, '')}`,
  }))
  const manifest = {
    schema_version: 1, manifest_path: manifestPath, feature_id: featureId, lane: 'fixture_only', trial: 2,
    as_of: '2026-08-01T00:00:00.000Z', qpo_commit: 'c'.repeat(40),
    captured_at: '2026-08-08T00:00:00.000Z', families,
  }
  mkdirSync(dirname(manifestPath), { recursive: true })
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  return { featureId, runDir, manifestPath, manifest, materializedCapture }
}

export function archivedFixture() {
  const root = mkdtempSync(join(tmpdir(), 'qpo-frozen-archive-'))
  tempDirs.push(root)
  cpSync(ARCHIVE_ROOT, root, { recursive: true })
  const manifestPath = join(root, 'frozen-evidence-manifest.json')
  const boundManifest = { ...JSON.parse(readFileSync(manifestPath, 'utf8')), manifest_path: manifestPath }
  writeFileSync(manifestPath, `${JSON.stringify(boundManifest, null, 2)}\n`)
  return {
    featureId: 'BCVE-6124', runDir: join(root, 'run'), manifestPath, manifest: boundManifest,
    cacheRoot: join(root, 'cached'), knowledgeDir: join(root, 'knowledge'), root,
  }
}

export async function withFixtureEnv(input, fn) {
  const overrides = {
    FQPO_AS_OF: input.manifest.as_of,
    FQPO_DESIGN_MAP_DIR: join(input.root, 'design-map'),
    FQPO_PARITY_MAP_DIR: join(input.root, 'parity-map'),
    FQPO_SEED_CONFLUENCE_URL: 'https://example.invalid/design/BCVE-6124',
    FQPO_DESIGN_DECIDED_BY: 'fixture-operator',
    FQPO_FEATURE_TYPE: 'feature_type=net-new capability_applicability=not-applicable',
    FQPO_ENABLE_CAPABILITY_FETCH: '0', FQPO_ENABLE_SIBLING_PLANS: '0',
    FQPO_EXHAUSTIVE_DRAFT: '0', FQPO_XF_AUDIT_ENABLED: 'true',
    KNOWLEDGE_DIR: input.knowledgeDir, STRATEGY_KNOWLEDGE_AUTO_PROMOTE: 'false',
  }
  const previous = Object.fromEntries(Object.keys(overrides).map((key) => [key, process.env[key]]))
  const previousEvalFixturesDir = process.env.EVAL_FIXTURES_DIR
  Object.assign(process.env, overrides)
  delete process.env.EVAL_FIXTURES_DIR
  try { return await fn() } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    if (previousEvalFixturesDir === undefined) delete process.env.EVAL_FIXTURES_DIR
    else process.env.EVAL_FIXTURES_DIR = previousEvalFixturesDir
  }
}

export function cleanupFixtureDirs() {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }))
}

export function trackFixtureDir(dir) {
  tempDirs.push(dir)
  return dir
}
