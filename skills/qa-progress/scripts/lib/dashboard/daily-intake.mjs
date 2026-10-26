import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { appendIntake, reviewPaths } from './registry.mjs'
import { sha256 } from './source.mjs'
export async function indexPublishedDaily(root, result, fault) {
  const paths = reviewPaths(root)
  try {
    const specs = [['collection', join(result.paths.runDir, 'source/collection.json')], ['daily-report', result.paths.reportPath]]
    const sources = specs.map(([type, path]) => {
      const digest = sha256(readFileSync(path))
      return { id: `${type}:${result.runId}:${digest}`, type, path: relative(root, path), sha256: digest }
    })
    return await appendIntake({ root, sources, ...paths, fault })
  } catch (error) {
    return { ...paths, status: 'pending', code: /^[A-Z_]+$/.test(error.message) ? error.message : 'INDEX_UPDATE_FAILED',
      action: 'Retry the completed daily operation to rebuild the review index without recollecting or republishing.' }
  }
}
