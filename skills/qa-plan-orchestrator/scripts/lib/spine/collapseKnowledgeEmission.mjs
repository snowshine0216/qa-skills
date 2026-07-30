// I/O edge: write one strategy-knowledge wiki article per collapse decision
// this invocation just recorded (Stage 6 step 5). Deterministic — see
// collapseKnowledgeArticle.mjs's header for why no subagent is dispatched.
//
// Retrieval self-heals: wikiRetrieval.retrieve() rebuilds _catalog.json
// whenever its content_hash drifts from what is on disk (wikiRetrieval.mjs's
// staleness check), so writing the article file here is sufficient — no
// reindex call is needed before the NEXT feature's phase-0 retrieval sees it.
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { getSkillRoot } from '../workflowState/runStateIO.mjs'
import { buildCollapseKnowledgeArticle } from './collapseKnowledgeArticle.mjs'

/**
 * Pure: injectable knowledge dir — the SAME `KNOWLEDGE_DIR` convention
 * lib/wiki-retrieval.mjs (the read path) and knowledgeInjector.mjs (the
 * phase-7 write path) both honour, so a redirected knowledge base is
 * redirected for every writer and reader alike, never just one.
 */
export function resolveKnowledgeDir(env = process.env) {
  return env.KNOWLEDGE_DIR
    ? resolve(env.KNOWLEDGE_DIR)
    : join(getSkillRoot(), '..', '..', 'knowledge')
}

/**
 * I/O: write one article per `[key, decision]` entry in `justDecided`,
 * enriched with its matching proposal from `proposals` when one exists (a
 * decision can be recorded pre-emptively, before the proposal that would
 * have triggered it is ever seen).
 */
export async function emitCollapseKnowledgeArticles({ featureId, justDecided, proposals = [], env = process.env }) {
  const entries = Object.entries(justDecided ?? {})
  if (entries.length === 0) return []
  const domainDir = join(resolveKnowledgeDir(env), 'domain')
  await mkdir(domainDir, { recursive: true })
  const written = []
  for (const [key, decision] of entries) {
    const proposal = proposals.find((p) => p.key === key) ?? null
    const { slug, markdown } = buildCollapseKnowledgeArticle({ featureId, key, decision, proposal })
    const path = join(domainDir, `${slug}.md`)
    await writeFile(path, markdown, 'utf8')
    written.push(path)
  }
  return written
}
