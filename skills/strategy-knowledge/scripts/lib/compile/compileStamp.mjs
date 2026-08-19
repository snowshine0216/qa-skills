// Durable compile stamp: which raw content produced the current article.
// Collect and digest stay on the caller's rawDir (often per-run staging).
// The stamp lives under knowledgeDir/raw/<source>/<runKey> so a later run with
// a fresh staging tree still sees it. When rawDir already is knowledgeDir/raw,
// that path equals today's join(rawDir, source, runKey).

import { join } from 'node:path'
import { mkdirSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs'
import {
  COMPILE_STAMP_BASENAME,
  digestRawContent,
  isCollectedEvidence,
} from './compileSkipContract.mjs'

export function compileStampDir({ knowledgeDir, source, runKey }) {
  return join(knowledgeDir, 'raw', source, runKey)
}

// I/O: unreadable or malformed reads as absent, which decideCompile turns into
// a compile — the safe direction.
export function readCompileStamp(stampDir) {
  try {
    return JSON.parse(readFileSync(join(stampDir, COMPILE_STAMP_BASENAME), 'utf8'))
  } catch {
    return null
  }
}

// I/O: best-effort. A stamp that fails to write costs one redundant compile next
// run; a compile refused because the stamp write failed would cost the lessons.
export function writeCompileStamp(stampDir, stamp) {
  try {
    mkdirSync(stampDir, { recursive: true })
    writeFileSync(join(stampDir, COMPILE_STAMP_BASENAME), `${JSON.stringify(stamp, null, 2)}\n`)
  } catch { /* non-fatal by design */ }
}

export function loadCompileStamp({ knowledgeDir, source, runKey }) {
  return readCompileStamp(compileStampDir({ knowledgeDir, source, runKey }))
}

// Pure: `…/operational/my-article-BCIN-1.md` -> `my-article-BCIN-1`. The compile
// result reports a path; the catalog keys on the slug, and the stamp has to
// speak the catalog's language for decideCompile to compare them.
export function slugOfArticlePath(articlePath) {
  const base = String(articlePath ?? '').split('/').pop() ?? ''
  return base.endsWith('.md') ? base.slice(0, -3) : base
}

// I/O: raw content as {name, content} rows, for the digest. `readRawFiles`
// returns one concatenated blob, which cannot distinguish a rename from an edit.
export function readRawRows(rawRunDir) {
  try {
    return readdirSync(rawRunDir)
      .filter(isCollectedEvidence)
      .filter((name) => {
        try { return statSync(join(rawRunDir, name)).isFile() } catch { return false }
      })
      .map((name) => {
        try { return { name, content: readFileSync(join(rawRunDir, name), 'utf8') } }
        catch { return { name, content: '' } }
      })
  } catch {
    return []
  }
}

export function recordCompileStamp({ knowledgeDir, source, runKey, articlePath, rawRunDir }) {
  writeCompileStamp(compileStampDir({ knowledgeDir, source, runKey }), {
    source,
    run_key: runKey,
    article_slug: slugOfArticlePath(articlePath),
    raw_digest: digestRawContent(readRawRows(rawRunDir)),
    compiled_at: new Date().toISOString(),
  })
}
