import { writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { renderIndex } from './indexRenderer.mjs'

/**
 * Write _catalog.json and _index.md atomically from a catalog object.
 * Uses temp files to ensure atomic updates.
 *
 * @param {string} knowledgeDir
 * @param {object} catalog - shape: { content_hash, entries, ... }
 */
export function writeCatalogAndIndex(knowledgeDir, catalog) {
  const catalogPath = join(knowledgeDir, '_catalog.json')
  const tmpCatalog = catalogPath + '.tmp'
  writeFileSync(tmpCatalog, JSON.stringify(catalog, null, 2) + '\n')
  renameSync(tmpCatalog, catalogPath)

  const indexPath = join(knowledgeDir, '_index.md')
  const tmpIndex = indexPath + '.tmp'
  writeFileSync(tmpIndex, renderIndex(catalog))
  renameSync(tmpIndex, indexPath)
}
