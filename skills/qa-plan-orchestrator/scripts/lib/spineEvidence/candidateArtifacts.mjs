import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'

export async function validateSpineSourceCandidateArtifacts(runDir, families) {
  const paths = families.map((family) => join(runDir, 'context', `spine_source_candidates_${family}.json`))
  const present = await Promise.all(paths.map(fileExists))
  const failures = families.flatMap((family, index) => present[index] ? [] : [`Missing spine source candidate artifact for ${family}: ${paths[index]}`])
  for (const [index, path] of paths.entries()) {
    if (!present[index]) continue
    try {
      const candidate = JSON.parse(await readFile(path, 'utf8'))
      if (!Array.isArray(candidate.sources) || !Array.isArray(candidate.obligations)) failures.push(`Malformed spine source candidate artifact: ${path}`)
    } catch (error) {
      failures.push(`Unreadable spine source candidate artifact ${path}: ${error.message}`)
    }
  }
  return failures
}
