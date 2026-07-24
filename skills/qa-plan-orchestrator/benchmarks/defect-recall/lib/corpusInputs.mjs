// Corpus I/O helpers kept separate from the pure scoring core.
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { scanSealedKeys } from './contamination.mjs'
import { scanForSecrets } from '../sanitizeFixture.mjs'

async function listFilesRecursive(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const nested = await Promise.all(entries.map((entry) => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? listFilesRecursive(path) : Promise.resolve([path])
  }))
  return nested.flat()
}

async function loadTrials(featureDir) {
  const trialsDir = join(featureDir, 'trials')
  const entries = await readdir(trialsDir, { withFileTypes: true }).catch(() => [])
  const names = entries.filter((entry) => entry.isDirectory() && entry.name.startsWith('trial-'))
    .map((entry) => entry.name).sort()
  return Promise.all(names.map(async (name) => {
    const markdown = await readFile(join(trialsDir, name, 'qa_plan_final.md'), 'utf8')
    const provenance = await readFile(join(trialsDir, name, 'provenance.json'), 'utf8')
      .then(JSON.parse).catch(() => null)
    return {
      id: name, markdown, provenance,
      sha256: createHash('sha256').update(markdown, 'utf8').digest('hex'),
    }
  }))
}

export async function loadFeatureInputs({ fixtureRoot, benchmarkDir, featureDef }) {
  const featureDir = join(fixtureRoot, featureDef.feature_key)
  const sealed = featureDef.sealed_classification
    ? JSON.parse(await readFile(join(benchmarkDir, featureDef.sealed_classification), 'utf8'))
    : null
  const paths = await listFilesRecursive(featureDir)
  const files = await Promise.all(paths.map(async (path) => ({ path, text: await readFile(path, 'utf8') })))
  const inputs = files.filter(({ path }) => relative(featureDir, path).startsWith('inputs'))
    .map(({ path, text }) => ({ path: relative(benchmarkDir, path), text }))
  const provenanceLeaks = files.flatMap(({ path, text }) => scanForSecrets(text)
    .map((finding) => ({ path: relative(benchmarkDir, path), ...finding })))
  return { featureDef, sealed, trials: await loadTrials(featureDir), inputs, provenanceLeaks }
}

export function sealedTokensOf(sealed, featureKey) {
  const prTokens = (sealed?.pr_keys ?? []).flatMap((key) => [key, key.replace('#', '/pull/')])
  return [featureKey, ...(sealed?.defects ?? []).map((defect) => defect.defect_key), ...prTokens]
}

export async function scanActiveKnowledge(activeKnowledge, sealedTokens, repoRoot) {
  const findings = []
  for (const entry of activeKnowledge?.entries ?? []) {
    const path = join(repoRoot, entry.path)
    const text = await readFile(path, 'utf8').catch(() => null)
    if (text === null) {
      findings.push({ path: entry.path, key: 'missing_file', kind: 'knowledge_drift' })
      continue
    }
    if (createHash('sha256').update(text, 'utf8').digest('hex') !== entry.sha256) {
      findings.push({ path: entry.path, key: 'sha256_mismatch', kind: 'knowledge_drift' })
    }
    findings.push(...scanSealedKeys([{ path: entry.path, text }], sealedTokens, 'active_knowledge'))
  }
  return findings
}
