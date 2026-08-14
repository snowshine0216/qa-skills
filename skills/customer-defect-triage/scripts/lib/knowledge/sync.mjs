import { join } from 'node:path'
import { compileFromLlmOutput } from '../../../../strategy-knowledge/scripts/lib/compile/articleCompiler.mjs'
import { collect as collectRaw } from '../../../../strategy-knowledge/scripts/lib/ingest/rawCollector.mjs'
import { withFsDeps } from '../journal/io.mjs'
import { fail } from './identity.mjs'
import { closureDir, recordFile } from './paths.mjs'
import { evaluateKnowledgeReadiness } from './readiness.mjs'
import { validateClosedDefectRecord } from './record.mjs'
import { renderClosedSummary } from './summary.mjs'

const SOURCE = 'customer-defect-triage'
const REVIEWED_STATUS = /^status:\s*reviewed\b/m

const readinessOf = (record) => (
  record.knowledgeReadiness?.status ?? evaluateKnowledgeReadiness(record).status
)

const readStoredRecord = async ({ outputRoot, issueKey, closureRevision }, deps) => {
  const record = JSON.parse(await deps.readFile(recordFile(outputRoot, issueKey, closureRevision), 'utf8'))
  const validation = validateClosedDefectRecord(record)
  if (!validation.ok) fail(validation.errors[0])
  return record
}

const draftMarkdown = (record) => `---
title: "Closed defect ${record.issueKey}"
type: operational
tags: [regression]
source: ${SOURCE}/${record.issueKey}
source_files: []
created_at: ${record.closedAt}
updated_at: ${record.closedAt}
status: draft
---

${renderClosedSummary(record)}
`

const defaultCompile = ({ record, knowledgeDir }) => compileFromLlmOutput({
  source: SOURCE,
  runKey: record.issueKey,
  llmOutput: draftMarkdown(record),
  knowledgeDir,
})

const ensureDraftArticle = async (articlePath, deps) => {
  if (!articlePath) return
  let text
  try {
    text = await deps.readFile(articlePath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return
    throw error
  }
  if (!REVIEWED_STATUS.test(text)) return
  await deps.writeFile(articlePath, text.replace(REVIEWED_STATUS, 'status: draft'))
}

export const syncKnowledge = async ({ issueKey, closureRevision }, deps = {}) => {
  const io = withFsDeps(deps)
  const knowledgeDir = deps.knowledgeDir
  const rawDir = deps.rawDir ?? join(knowledgeDir, 'raw')
  const record = await readStoredRecord({
    outputRoot: deps.outputRoot, issueKey, closureRevision,
  }, io)
  const collectFn = deps.collect ?? collectRaw
  const collectResult = await collectFn(
    deps.outputDir ?? deps.outputRoot,
    SOURCE,
    issueKey,
    rawDir,
    { sourceRunDir: closureDir(deps.outputRoot, issueKey, closureRevision) },
  )
  const rawCollected = collectResult.collected.length > 0
  const readiness = readinessOf(record)
  if (readiness !== 'ready') return { rawCollected, draftCompiled: false, readiness }
  const compiled = await (deps.compile ?? defaultCompile)({
    source: SOURCE, runKey: issueKey, knowledgeDir, record, rawDir,
  })
  const articlePath = compiled?.articlePath
  await ensureDraftArticle(articlePath, io)
  return {
    rawCollected,
    draftCompiled: Boolean(articlePath) || compiled?.compiled === true,
    readiness,
  }
}
