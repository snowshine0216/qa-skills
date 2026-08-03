import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))

async function loadCase(directory) {
  const [record, source, coverage, referencePlan] = await Promise.all([
    readJson(join(directory, 'case.json')),
    readJson(join(directory, 'source-manifest.json')),
    readJson(join(directory, 'coverage-obligations.json')),
    readFile(join(directory, 'reference-plan.md'), 'utf8'),
  ])
  return {
    ...record,
    source,
    leaves: coverage.leaves,
    obligations: coverage.obligations,
    dispositions: coverage.dispositions,
    referencePlan,
  }
}

async function loadGroup(root) {
  const entries = await readdir(root, { withFileTypes: true })
  return Promise.all(entries.filter((entry) => entry.isDirectory()).map(({ name }) => loadCase(join(root, name))))
}

export async function loadCorpusCases(corpusRoot) {
  const [approved, candidates] = await Promise.all([
    loadGroup(join(corpusRoot, 'corpus')),
    loadGroup(join(corpusRoot, 'candidates')),
  ])
  return [...approved, ...candidates]
}
