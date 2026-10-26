import { readFile, realpath, readdir } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
export const portable = (root, path) => relative(root, path).split(sep).join('/')
// Every optional source uses the same physical containment boundary as the report.
export async function optionalText(root, path) {
  try {
    const actual = await realpath(path), boundary = await realpath(root)
    const local = relative(boundary, actual)
    if (local === '..' || local.startsWith(`..${sep}`) || isAbsolute(local)) throw new Error('evidence resolves outside run folder')
    return await readFile(actual, 'utf8')
  } catch (error) { if (error.code === 'ENOENT') return null; throw error }
}
export async function auditDossiers(root, runDir) {
  let entries
  try { entries = await readdir(resolve(runDir, 'audit'), { withFileTypes: true }) }
  catch (error) { if (error.code === 'ENOENT') return []; throw error }
  const files = entries.filter(entry => entry.isFile() && /^I-\d+\.md$/.test(entry.name)).map(entry => entry.name).sort()
  const candidates = await Promise.all(files.map(async name => {
    const path = resolve(runDir, 'audit', name), text = await optionalText(runDir, path)
    return /\b(?:rerun|retest)\b/i.test(text ?? '') ? portable(root, path) : null
  }))
  return candidates.filter(Boolean)
}
