// I/O edge: write report.html atomically with report.sha256 and review-summary.json.
// A different existing report.html is kept as versions/report-<sha8>.html first (then the
// new page atomically replaces it, so report.html never disappears);
// identical content is a no-op (nothing is touched).
import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { writeJsonAtomic, writeTextAtomic } from '../runstate/runFolder.mjs'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

const readIfExists = async (path) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

const keepPrevious = async (runDir, oldHtml) => {
  const rel = `versions/report-${sha256(oldHtml).slice(0, 8)}.html`
  await mkdir(join(runDir, 'versions'), { recursive: true })
  await copyFile(join(runDir, 'report.html'), join(runDir, rel))
  return rel
}

/** @returns {Promise<{ action: 'written'|'versioned'|'unchanged', sha256, bytes, previous: string|null }>} */
export const writeRendered = async (runDir, { html, summary }) => {
  const sha = sha256(html)
  const bytes = Buffer.byteLength(html)
  const old = await readIfExists(join(runDir, 'report.html'))
  if (old === html) return { action: 'unchanged', sha256: sha, bytes, previous: null }
  const previous = old === null ? null : await keepPrevious(runDir, old)
  await writeTextAtomic(join(runDir, 'report.html'), html)
  await writeTextAtomic(join(runDir, 'report.sha256'), `${sha}  report.html\n`)
  await writeJsonAtomic(join(runDir, 'review-summary.json'), summary)
  return { action: previous ? 'versioned' : 'written', sha256: sha, bytes, previous }
}
