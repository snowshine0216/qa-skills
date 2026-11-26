// The files a package holds (by packageRules), its content digest, and the zip itself (jszip, already a dependency).
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import JSZip from 'jszip'
import { isPackaged, secretFindings } from './packageRules.mjs'

const sha256 = (data) => createHash('sha256').update(data).digest('hex')

/** Pure: one digest over every (path, sha) pair, independent of order. */
export const contentDigest = (files) =>
  sha256(files.map(({ rel, sha }) => `${rel}\0${sha}`).sort().join('\n'))

// Regular files only: a symlink is neither followed nor packaged.
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(entries.map((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return walk(path)
    return entry.isFile() ? [path] : []
  }))
  return nested.flat()
}

/** [{ rel, abs, sha, bytes, secrets }] of the packaged files under `dir`, sorted by path. */
export async function collectFiles(dir, rules) {
  const paths = await walk(dir)
  const rels = paths.map((abs) => ({ abs, rel: relative(dir, abs).split(sep).join('/') }))
  const kept = rels.filter(({ rel }) => isPackaged(rel, rules))
  const files = await Promise.all(kept.map(async (f) => {
    const data = await readFile(f.abs)
    return { ...f, sha: sha256(data), bytes: data.length, secrets: secretFindings(f.rel, data.toString('utf8')) }
  }))
  return files.sort((a, b) => a.rel.localeCompare(b.rel))
}

export async function writeZip({ files, rootName, outFile }) {
  const zip = new JSZip()
  const contents = await Promise.all(files.map(async (f) => [f.rel, await readFile(f.abs)]))
  contents.forEach(([rel, data]) => zip.file(`${rootName}/${rel}`, data))
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  await mkdir(dirname(outFile), { recursive: true })
  await writeFile(outFile, buffer)
  return { file: outFile, bytes: buffer.length }
}
