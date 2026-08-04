import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
const readOptionalJson = async path => {
  try { return await readJson(path) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

async function loadCase(directory) {
  const [record, source, coverage, referencePlan, hierarchy, glossaryExpansions] = await Promise.all([
    readJson(join(directory, 'case.json')),
    readJson(join(directory, 'source-manifest.json')),
    readJson(join(directory, 'coverage-obligations.json')),
    readFile(join(directory, 'reference-plan.md'), 'utf8'),
    readOptionalJson(join(directory, 'source-hierarchy.json')),
    readOptionalJson(join(directory, 'glossary-expansions.json')),
  ])
  return {
    ...record,
    source,
    coverage,
    hierarchy,
    glossaryExpansions,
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
