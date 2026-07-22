// Batch-8 extraction from runPhase.mjs (postValidate service, step 2 of N):
// the phase-3 deep-research artifact validator (Tavily-first / Confluence-
// fallback contract) and its two pure helpers. Moved verbatim, no behavior
// change. See scripts/test/postValidate/deepResearchArtifacts.test.mjs.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { readRequiredText } from './requiredTextReader.mjs'

export async function validateDeepResearchArtifacts(featureId, runDir, task) {
  const failures = []
  const executionLog = []
  let fallbackUsed = false
  const topics = Array.isArray(task.deep_research_topics) && task.deep_research_topics.length > 0
    ? task.deep_research_topics
    : []
  if (topics.length === 0) return { ok: true, failures, executionLog, fallbackUsed }

  const planPath = join(runDir, 'context', `deep_research_plan_${featureId}.md`)
  if (!(await fileExists(planPath))) failures.push(`Deep research plan is missing: ${planPath}`)

  const executionPath = join(runDir, 'context', `deep_research_execution_${featureId}.json`)
  if (!(await fileExists(executionPath))) {
    failures.push(`Deep research execution log is missing: ${executionPath}`)
    return { ok: failures.length === 0, failures, executionLog, fallbackUsed }
  }
  const executionDocument = JSON.parse(await readFile(executionPath, 'utf8'))
  const steps = Array.isArray(executionDocument.steps) ? executionDocument.steps : []
  for (const topic of topics) {
    const topicResult = await validateTopicResearchArtifacts(topic, { runDir, featureId, steps })
    failures.push(...topicResult.failures)
    executionLog.push(...topicResult.executionLog)
    if (topicResult.fallbackUsed) fallbackUsed = true
  }
  const synthesisPath = join(runDir, 'context', `deep_research_synthesis_report_editor_${featureId}.md`)
  if (!(await fileExists(synthesisPath))) {
    failures.push(`Deep research synthesis is missing: ${synthesisPath}`)
  }
  return { ok: failures.length === 0, failures, executionLog, fallbackUsed }
}

// One topic's Tavily-first / Confluence-fallback check — split out of
// validateDeepResearchArtifacts (batch-8) purely to bring it under the
// 50-line function limit. No behavior change: same failures, same
// executionLog entries, in the same order, for the same inputs.
async function validateTopicResearchArtifacts(topic, { runDir, featureId, steps }) {
  const failures = []
  const executionLog = []
  let fallbackUsed = false
  const tavilyPath = join(runDir, 'context', researchArtifactFilename('tavily', topic, featureId))
  const confluencePath = join(runDir, 'context', researchArtifactFilename('confluence', topic, featureId))
  const topicSteps = steps
    .filter((step) => String(step.topic_slug || '').trim() === topic)
    .sort((left, right) => Number(left.step || 0) - Number(right.step || 0))
  const tavilyStep = topicSteps.find((step) => String(step.tool || '').trim().toLowerCase() === 'tavily-search')
  const confluenceStep = topicSteps.find((step) => String(step.tool || '').trim().toLowerCase() === 'confluence')
  if (!(await fileExists(tavilyPath))) {
    failures.push(`Tavily-first artifact is missing for ${topic}: ${tavilyPath}`)
    return { failures, executionLog, fallbackUsed }
  }
  // The per-topic Tavily artifact is the deliverable; its presence proves the
  // Tavily step ran. The steps[] log is bookkeeping the research subagent
  // sometimes writes with a drifted/missing topic_slug — which previously
  // raised a spurious "missing Tavily step" hard failure even though run.json
  // recorded the topic as satisfied (BCVE-8234 #8). Recover the step from a
  // looser match (slug-normalized topic or artifact reference), then synthesize
  // a satisfied entry as a last resort so the artifact is still credited.
  const tavilyRel = tavilyPath.replace(`${runDir}/`, '')
  const effectiveTavilyStep = tavilyStep
    || recoverResearchStep(steps, 'tavily-search', topic, tavilyRel)
    || { step: topicSteps.length + 1, status: 'satisfied' }
  executionLog.push({
    phase: 'phase3',
    topic_slug: topic,
    tool: 'tavily-search',
    status: effectiveTavilyStep.status || 'satisfied',
    artifacts: Array.isArray(effectiveTavilyStep.artifacts) ? effectiveTavilyStep.artifacts : [tavilyRel],
    step: effectiveTavilyStep.step,
  })
  if (await fileExists(confluencePath)) {
    fallbackUsed = true
    const confluenceCheck = await checkConfluenceFallback(topic, {
      runDir, tavilyPath, confluencePath, tavilyStep, confluenceStep,
    })
    failures.push(...confluenceCheck.failures)
    executionLog.push(confluenceCheck.executionLogEntry)
  }
  return { failures, executionLog, fallbackUsed }
}

// The Confluence-fallback half of validateTopicResearchArtifacts — split out
// (batch-8) purely to bring the caller under the 50-line function limit. No
// behavior change: same failures, same executionLog entry, for the same
// inputs.
async function checkConfluenceFallback(topic, { runDir, tavilyPath, confluencePath, tavilyStep, confluenceStep }) {
  const failures = []
  const tavilyContent = await readRequiredText(tavilyPath)
  const hasInsufficiencyMarker = /INSUFFICIENT_TAVILY_EVIDENCE/i.test(tavilyContent)
  const lowReferenceCount = /credible_reference_count:\s*([0-2])\b/i.test(tavilyContent)
  const missingCheckpointEvidence = /missing_checkpoints:\s*(?!none\b).+/i.test(tavilyContent)
  if (!confluenceStep) {
    failures.push(`Deep research execution log is missing Confluence fallback step for ${topic}.`)
  } else if (tavilyStep && Number(confluenceStep.step || 0) <= Number(tavilyStep.step || 0)) {
    // Only flag invalid ordering when a real Tavily step exists to compare
    // against. When the Tavily step was recovered/synthesized from the
    // artifact, ordering can't be verified — the insufficiency-marker checks
    // below remain the gate for whether the Confluence fallback was legitimate.
    failures.push(`Deep research execution order is invalid for ${topic}: Tavily must be recorded before Confluence fallback.`)
  }
  if (!hasInsufficiencyMarker) {
    failures.push(`Confluence fallback for ${topic} requires insufficiency to be recorded in the Tavily artifact first.`)
  }
  if (!lowReferenceCount && !missingCheckpointEvidence) {
    failures.push(`Confluence fallback for ${topic} requires machine-checkable Tavily insufficiency evidence.`)
  }
  const executionLogEntry = {
    phase: 'phase3',
    topic_slug: topic,
    tool: 'confluence',
    status: confluenceStep?.status || 'satisfied',
    artifacts: Array.isArray(confluenceStep?.artifacts) ? confluenceStep.artifacts : [confluencePath.replace(`${runDir}/`, '')],
    step: confluenceStep?.step,
  }
  return { failures, executionLogEntry }
}

// Pure: recover a research execution step whose topic_slug drifted from the
// requested topic (case/separator differences) or that only references its
// artifact. Returns the matching step or null. Used so a present artifact is
// still credited when the steps[] log bookkeeping is imperfect (BCVE-8234 #8).
function recoverResearchStep(steps, tool, topic, artifactRel) {
  const norm = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const wantSlug = norm(topic)
  const wantBase = String(artifactRel || '').split('/').pop()
  return (Array.isArray(steps) ? steps : []).find((step) => {
    if (String(step.tool || '').trim().toLowerCase() !== tool) return false
    if (norm(step.topic_slug) === wantSlug) return true
    const artifacts = Array.isArray(step.artifacts) ? step.artifacts : []
    return artifacts.some((entry) => {
      const str = String(entry)
      return str === artifactRel || str.split('/').pop() === wantBase || str.includes(wantBase)
    })
  }) || null
}

function researchArtifactFilename(kind, topic, featureId) {
  if (topic === 'report_editor_workstation_functionality') {
    return `deep_research_${kind}_report_editor_workstation_${featureId}.md`
  }
  if (topic === 'report_editor_library_vs_workstation_gap') {
    return `deep_research_${kind}_library_vs_workstation_gap_${featureId}.md`
  }
  return `deep_research_${kind}_${topic}_${featureId}.md`
}
