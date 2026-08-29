import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clearRefineRecaptureRound } from '../../lib/refine/refineRecaptureRound.mjs'

const FID = 'BCIN-1'

function readRefineSource() {
  return readFileSync(new URL('../../lib/refine.mjs', import.meta.url), 'utf8')
}

function extractRunRefine(source) {
  const start = source.indexOf('export async function runRefine(')
  expect(start, 'runRefine not found in refine.mjs').toBeGreaterThan(-1)
  const end = source.indexOf('\nif (isMainModule', start)
  return source.slice(start, end === -1 ? undefined : end)
}

function extractIfBlock(body, header) {
  const start = body.indexOf(header)
  expect(start, `missing ${header} in runRefine`).toBeGreaterThan(-1)
  const open = body.indexOf('{', start)
  expect(open).toBeGreaterThan(start)
  const close = body.indexOf('}', open)
  expect(close).toBeGreaterThan(open)
  return body.slice(open + 1, close)
}

describe('clearRefineRecaptureRound', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('removes the recapture sidecar and handshake files at run-dir root', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-recapture-round-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, `refine_recapture_${FID}.json`), '{"complete":true}\n')
    writeFileSync(join(runDir, `refine_jira_${FID}_output.md`), 'ok\n')
    writeFileSync(join(runDir, `refine_github_${FID}_output.md`), 'ok\n')
    await clearRefineRecaptureRound(runDir, FID)
    expect(existsSync(join(runDir, `refine_recapture_${FID}.json`))).toBe(false)
    expect(existsSync(join(runDir, `refine_jira_${FID}_output.md`))).toBe(false)
    expect(existsSync(join(runDir, `refine_github_${FID}_output.md`))).toBe(false)
  })
})

describe('runRefine recapture-sidecar clear order', () => {
  it('clears on decision.halt before haltRound(decision)', () => {
    const halt = extractIfBlock(extractRunRefine(readRefineSource()), 'if (decision.halt)')
    const clearAt = halt.indexOf('clearRefineRecaptureRound')
    const haltAt = halt.indexOf('haltRound(decision)')
    expect(clearAt).toBeGreaterThan(-1)
    expect(haltAt).toBeGreaterThan(-1)
    expect(clearAt).toBeLessThan(haltAt)
  })

  it('finishes pending wiki compile before clearing on decision.noop', () => {
    const noop = extractIfBlock(extractRunRefine(readRefineSource()), 'if (decision.noop)')
    const wikiAt = noop.indexOf('finishPendingWikiCompile')
    const clearAt = noop.indexOf('clearRefineRecaptureRound')
    expect(wikiAt).toBeGreaterThan(-1)
    expect(clearAt).toBeGreaterThan(-1)
    expect(wikiAt).toBeLessThan(clearAt)
  })

  it('clears after runWikiInjectionHook following commitRefinedRound', () => {
    const body = extractRunRefine(readRefineSource())
    const afterCommit = body.slice(body.lastIndexOf('commitRefinedRound'))
    const wikiAt = afterCommit.indexOf('runWikiInjectionHook')
    const clearAt = afterCommit.lastIndexOf('clearRefineRecaptureRound')
    expect(wikiAt).toBeGreaterThan(-1)
    expect(clearAt).toBeGreaterThan(-1)
    expect(clearAt).toBeGreaterThan(wikiAt)
  })
})
