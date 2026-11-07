import { readFileSync, readdirSync, lstatSync } from 'node:fs'
import { dirname, relative, resolve, isAbsolute } from 'node:path'
import { assertNoLinks, assertSafeContent } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { candidateTable } from '../../../../../../lib/qa-plans/results/candidates.mjs'
import { sha256 } from '../source.mjs'
import { featureFolderMatcher } from './definition.mjs'
export function localReference(root, directory, target) {
  const path = resolve(directory, target), local = relative(root, path)
  if (isAbsolute(target) || local === '..' || local.startsWith('../') || target.includes('\\')) throw new Error('FEATURE_UNSAFE_REFERENCE')
  return local
}
export function nativeInputs(root, definition) {
  const featureFolder = featureFolderMatcher(definition)
  const boundary = resolve(assertNoLinks(root)), entries = []
  if (!lstatSync(boundary).isDirectory()) throw new Error('FEATURE_ROOT_DIRECTORY_REQUIRED')
  const target = path => assertNoLinks(resolve(boundary, path))
  const optional = (path, kind) => {
    try { return kind(target(path)) }
    catch (error) { if (error.code !== 'ENOENT') throw error; entries.push({ path, kind: 'absent' }); return null }
  }
  const file = path => optional(path, actual => {
    if (!lstatSync(actual).isFile()) throw new Error('FEATURE_FILE_REQUIRED')
    const bytes = readFileSync(actual), text = bytes.toString('utf8')
    if (!bytes.equals(Buffer.from(text))) throw new Error('FEATURE_UTF8_REQUIRED')
    assertSafeContent(text)
    entries.push({ path, kind: 'file', text, sha256: sha256(text) }); return text
  })
  const listing = path => optional(path, actual => {
    const names = readdirSync(actual, { withFileTypes: true }).map(entry => ({ name: entry.name,
      type: entry.isDirectory() ? 'directory' : entry.isSymbolicLink() ? 'symlink' : 'file' })).sort((a, b) => a.name.localeCompare(b.name))
    assertSafeContent(names); entries.push({ path, kind: 'listing', names }); return names
  }) ?? []
  for (const feature of listing('').filter(entry => featureFolder(entry.name))) {
    target(feature.name)
    if (feature.type !== 'directory') continue
    for (const run of listing(`${feature.name}/runs`).filter(entry => ['directory', 'symlink'].includes(entry.type))) {
      const dir = `${feature.name}/runs/${run.name}`; target(dir)
      const text = file(`${dir}/test-results.md`)
      file(`${dir}/RECLASSIFICATION.md`); file(`${dir}/run-context.json`)
      for (const entry of listing(`${dir}/audit`).filter(entry => /^I-\d+\.md$/.test(entry.name))) file(`${dir}/audit/${entry.name}`)
      let parsed
      try { parsed = candidateTable({ text: text ?? '', filePath: `${dir}/test-results.md` }) } catch { continue }
      for (const row of parsed.rows) {
        const link = [...row.finding.matchAll(/\]\(([^)\s]+)\)/g)].map(match => match[1]).find(value => value.startsWith('findings/issues/'))
        if (!link) continue
        const path = localReference(boundary, resolve(boundary, dir), link), finding = file(path)
        for (const match of (finding ?? '').matchAll(/\]\(([^)\s]+)\)/g)) {
          if (!/^[a-z][a-z0-9+.-]*:/i.test(match[1]) && !match[1].startsWith('#')) localReference(boundary, dirname(resolve(boundary, path)), match[1])
        }
      }
    }
  }
  return entries.filter((entry, index) => entries.findIndex(other => other.path === entry.path && other.kind === entry.kind) === index)
}
