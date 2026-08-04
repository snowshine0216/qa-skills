import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

export async function loadGlossaryCandidateMatches(repoRoot) {
  const corpusRoot = join(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus')
  const manifest = await readJson(join(corpusRoot, 'cases', 'golden-plans.json'))
  if (manifest.schema_version !== 2) return {}
  const rows = await Promise.all(manifest.cases.map(async record => ({
    bundleId: `golden:${record.case_id}`,
    matches: (await readJson(join(repoRoot, record.path, 'glossary-expansions.json'))).matches ?? [],
  })))
  return rows.reduce((index, row) => row.matches.reduce((next, match) => ({
    ...next,
    [match.abbreviation.toUpperCase()]: [...new Set([...(next[match.abbreviation.toUpperCase()] ?? []), row.bundleId])],
  }), index), {})
}
