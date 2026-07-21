// Scenario 7 (plan Item 6.3, #7): malformed required article (unparseable
// machine block) -> fresh hard failure; refine retains the prior spine with a
// typed diagnostic. Both legs, one shared malformed-article fixture.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import { runRefine } from '../../../scripts/lib/refine.mjs'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'malformed-required-article'
export const number = 7
export const description = 'malformed required article (no machine block) -> fresh hard failure; refine retains the prior spine with a typed diagnostic'

function writeMalformedArticle(knowledgeDir, slug) {
  const domainDir = join(knowledgeDir, 'domain')
  mkdirSync(domainDir, { recursive: true })
  const path = join(domainDir, `${slug}.md`)
  writeFileSync(path, ['---', 'title: Broken', `source: legacy-capability-research/${slug}`, 'status: reviewed', '---', '', 'No machine block here at all.'].join('\n'))
  return path
}

function seedMap(mapDir, featureId) {
  F.writeShard(mapDir, featureId, {
    feature_type: 'parity-port',
    legacy_reference: F.REFERENCE,
    capability_applicability: 'required',
    capability_matrix: F.SLUG,
    capability_reference_hash: hashCapabilityReference(F.REFERENCE),
  })
}

async function freshHalf(check) {
  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S07F'
  seedMap(mapDir, featureId)
  writeMalformedArticle(knowledgeDir, F.SLUG)
  const runDir = F.makeRunDir(base, featureId)
  const candidate = F.baseSpineConsuming(featureId, F.SLUG)
  F.writeSpine(runDir, candidate)
  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))
  check(!outcome.ok, 'fresh authoring must hard-fail on a malformed required article')
  check(!outcome.exited, 'this is a thrown error, not a halt')
  check(/PHASE_2_5_CAPABILITY_ARTICLE_MALFORMED/.test(outcome.error?.message || ''),
    `expected PHASE_2_5_CAPABILITY_ARTICLE_MALFORMED, got: ${outcome.error?.message}`)
  check(JSON.stringify(F.readSpine(runDir)) === JSON.stringify(candidate), 'coverage_spine.json must be byte-unchanged after a fresh hard failure')
}

async function refineHalf(check) {
  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S07R'
  seedMap(mapDir, featureId)
  writeMalformedArticle(knowledgeDir, F.SLUG)
  const priorSpine = F.withV2Stamp(F.baseSpineConsuming(featureId, F.SLUG))
  const runDir = F.seedRefineRunDir(base, featureId, { priorSpine, withEvidenceManifest: false })
  F.writeRefineSpineResolution(runDir, F.baseSpineConsuming(featureId, F.SLUG))
  F.writeRefineDispositions(runDir, F.NO_CHANGE_DISPOSITIONS)
  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  const outcome = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
  check(outcome.ok && !outcome.exited, `refine must not crash or halt on a malformed article -- it degrades: ${outcome.error?.stack}`)
  check(outcome.warns.some((w) => /REFINE_SPINE_CONTEXT_FAILED/.test(w) && /CAPABILITY_ARTICLE_MALFORMED/.test(w)),
    `expected a typed REFINE_SPINE_CONTEXT_FAILED diagnostic naming the malformed article, got: ${JSON.stringify(outcome.warns)}`)
  check(JSON.stringify(F.readSpine(runDir)) === JSON.stringify(priorSpine), 'refine must retain the prior spine byte-for-byte')
}

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }
  try {
    await freshHalf(check)
    await refineHalf(check)
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }
  return { id, number, description, pass: failures.length === 0, failures }
}
