import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'

export function wikiArticleSnapshotPath(runDir, featureId) {
  return join(runDir, 'context', `wiki_article_${featureId}.md`)
}

export function extractArticleTitle(bytes) {
  const text = Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes ?? '')
  const frontmatter = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  const titled = frontmatter?.[1].match(/^title:\s*(.+)$/m)
  if (titled) return titled[1].trim().replace(/^['"]|['"]$/g, '')
  const heading = text.match(/^#\s+(.+)$/m)
  return heading ? heading[1].trim() : null
}

export async function persistWikiArticleSnapshot({ runDir, featureId, articlePath }) {
  const bytes = await readFile(articlePath)
  await writeFileAtomic(wikiArticleSnapshotPath(runDir, featureId), bytes)
  return {
    article_snapshot_path: `context/wiki_article_${featureId}.md`,
    article_sha256: createHash('sha256').update(bytes).digest('hex'),
    article_title: extractArticleTitle(bytes),
    canonical_article_path: articlePath,
  }
}
