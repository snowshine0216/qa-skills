import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'
import { selectPromotionSource } from '../../lib/final/phase7PlanPromotion.mjs'
import { buildFinalPlanHeader } from '../../lib/final/finalPlanHeader.mjs'
import { applyCapabilityPendingReviewNotice } from '../../lib/capability/capabilityPendingReviewNotice.mjs'
import { collect } from '../../../../strategy-knowledge/scripts/lib/ingest/rawCollector.mjs'
import {
  COMPILE_STAMP_BASENAME,
  digestRawContent,
  isCollectedEvidence,
} from '../../../../strategy-knowledge/scripts/lib/compile/compileSkipContract.mjs'

async function rawDigestRows(rawRunDir) {
  const rows = []
  for (const name of await readdir(rawRunDir)) {
    const info = await stat(join(rawRunDir, name))
    if (info.isFile() && isCollectedEvidence(name)) {
      rows.push({ name, content: await readFile(join(rawRunDir, name), 'utf8') })
    }
  }
  return rows
}

async function seedCurrentWikiCompile({ knowledgeDir, runDir, featureId }) {
  const rawDir = join(runDir, '.staging', 'wiki')
  await collect('', 'qa-plan-orchestrator', featureId, rawDir, { sourceRunDir: runDir })
  const rawRunDir = join(rawDir, 'qa-plan-orchestrator', featureId)
  const slug = `fixture-${featureId.toLowerCase()}`
  const articlePath = join(knowledgeDir, 'operational', `${slug}.md`)
  await mkdir(dirname(articlePath), { recursive: true })
  await writeFile(articlePath, `---\ntitle: Fixture ${featureId}\ntype: operational\nsource: qa-plan-orchestrator/${featureId}\nstatus: reviewed\n---\n\nSeeded fixture article.\n`)
  await writeFile(join(knowledgeDir, '_catalog.json'), `${JSON.stringify({ entries: [{
    slug, type: 'operational', source: `qa-plan-orchestrator/${featureId}`,
    body_path: articlePath, updated_at: '2026-08-08T00:00:00.000Z',
  }] }, null, 2)}\n`)
  await writeFile(join(rawRunDir, COMPILE_STAMP_BASENAME), `${JSON.stringify({
    source: 'qa-plan-orchestrator', run_key: featureId, article_slug: slug,
    raw_digest: digestRawContent(await rawDigestRows(rawRunDir)),
    compiled_at: '2026-08-08T00:00:00.000Z',
  }, null, 2)}\n`)
}

async function previewFinalPlan({ runDir, featureId }) {
  const state = await loadState(featureId, runDir)
  const sourcePath = await selectPromotionSource(runDir, state.task)
  // Match assembleFinalPlanContent: the header's Plan Generated row is
  // plan_generated_at, stamped here so the collected digest equals the
  // bytes Phase 7 will actually write before injectKnowledge re-collects.
  if (!state.run.plan_generated_at) state.run.plan_generated_at = new Date().toISOString()
  const jiraBody = await readFile(join(runDir, 'context', `jira_issue_${featureId}.md`), 'utf8')
  const header = buildFinalPlanHeader({
    featureId, task: state.task, run: state.run,
    jiraBaseUrl: process.env.JIRA_BASE_URL, jiraIssueArtifactBody: jiraBody,
  })
  const body = (await readFile(sourcePath, 'utf8')).replace(/^#\s+[^\n]*\n+/, '')
  const finalPath = join(runDir, 'qa_plan_final.md')
  await writeFile(finalPath, header + applyCapabilityPendingReviewNotice(
    body, state.task.capability_draft_pending_review ?? null, featureId,
  ))
  return finalPath
}

export async function seedFinalWikiSkip({ knowledgeDir, runDir, featureId }) {
  const previewPath = await previewFinalPlan({ runDir, featureId })
  const responsePreview = join(runDir, 'objects_classifier_output.md')
  const stagedClassifier = join(runDir, '.staging', 'objects-to-create', 'classifier-output.json')
  await writeFile(responsePreview, await readFile(stagedClassifier, 'utf8'))
  await seedCurrentWikiCompile({ knowledgeDir, runDir, featureId })
  await Promise.all([previewPath, responsePreview].map((path) => rm(path)))
}
