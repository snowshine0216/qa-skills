// Shared corpus-loading + ranker/hydrator construction (spec sec 9, plan
// Task 19). Both run-eval.mjs and scripts/test/sibling/evaluate.integration.test.mjs
// import from here so they exercise the exact same frozen fixtures built the
// exact same way -- no duplicated wiring, no drift between "what run-eval.mjs
// checked" and "what the Vitest gate actually asserted".
//
// Deterministic, no network: catalog.json/cases.json/pages/*.md are read from
// disk; attachments/*.xmind are converted through the REAL
// scripts/lib/sibling/xmindConvert.mjs (real archive inspection + a real
// worker-thread XMindMark parse), never a shortcut read of the frozen
// `.xmind.md` expectation fixture (that fixture exists only so the
// integration test can assert conversion correctness separately).
import { readFileSync, existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { RANKER_CONFIG } from '../../scripts/lib/sibling/rankerConfig.mjs'
import { buildSiblingQueries, rankSiblingCandidates, rerankHydratedCandidates } from '../../scripts/lib/sibling/ranker.mjs'
import { convertXMindToMarkdown } from '../../scripts/lib/sibling/xmindConvert.mjs'

export const BENCHMARK_DIR = dirname(fileURLToPath(import.meta.url))

export async function loadCorpus() {
  const catalogDoc = JSON.parse(readFileSync(join(BENCHMARK_DIR, 'catalog.json'), 'utf8'))
  const casesDoc = JSON.parse(readFileSync(join(BENCHMARK_DIR, 'cases.json'), 'utf8'))
  return { catalog: catalogDoc.rows, cases: casesDoc.cases }
}

export function buildRanker({ indexPageId = '4895441192' } = {}) {
  return { config: RANKER_CONFIG, buildSiblingQueries, rankSiblingCandidates, rerankHydratedCandidates, indexPageId }
}

function readPageBodySync(pageBodyFixture) {
  if (!pageBodyFixture) return ''
  const path = join(BENCHMARK_DIR, pageBodyFixture)
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}

// Runs the real convertXMindToMarkdown once per distinct attachment across
// the whole catalog, ahead of scoring. evaluateSiblingRetrieval's hydrator
// contract is synchronous (`{ ...candidate, ...hydrator(candidate) }`,
// never awaited -- see scripts/lib/sibling/evaluate.mjs), so the real async
// conversion (archive inspection + worker-thread parse) has to complete
// before evaluation runs, not inside the per-candidate callback. Returns
// { convertedByFixture, conversions } -- the Map the sync hydrator reads
// from, plus a flat list of per-attachment conversion outcomes for the
// XMind-conversion-correctness assertion in the integration test and for
// the report's XMind section.
export async function convertAllAttachments(catalog, conversionDir) {
  const convertedByFixture = new Map()
  const conversions = []
  for (const row of catalog) {
    for (const attachment of row.attachments || []) {
      const inputPath = join(BENCHMARK_DIR, attachment.xmind_binary_fixture)
      const outputPath = join(conversionDir, attachment.attachment_id + '.md')
      const result = await convertXMindToMarkdown({ inputPath, outputPath })
      const text = result.status === 'usable' ? readFileSync(outputPath, 'utf8') : ''
      convertedByFixture.set(attachment.xmind_binary_fixture, text)
      conversions.push({
        page_id: row.page_id,
        attachment_id: attachment.attachment_id,
        xmind_binary_fixture: attachment.xmind_binary_fixture,
        xmind_markdown_fixture: attachment.xmind_markdown_fixture,
        status: result.status,
        text,
      })
    }
  }
  return { convertedByFixture, conversions }
}

// Builds the synchronous hydrator(candidate) evaluateSiblingRetrieval calls,
// plus the list of real conversion outcomes (for reporting/assertions).
export async function buildHydrator(catalog) {
  const conversionDir = mkdtempSync(join(tmpdir(), 'sibling-xmind-convert-'))
  const { convertedByFixture, conversions } = await convertAllAttachments(catalog, conversionDir)

  const hydrate = (candidate) => {
    const pageBody = readPageBodySync(candidate.page_body_fixture)
    const xmindTexts = (candidate.attachments || [])
      .map((a) => convertedByFixture.get(a.xmind_binary_fixture))
      .filter(Boolean)
    return { page_body: pageBody, xmind_texts: xmindTexts }
  }

  return { hydrate, conversions }
}
