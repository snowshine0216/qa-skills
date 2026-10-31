import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256 } from '../../../../lib/dashboard/source.mjs'
import { projectedSource } from '../../../../lib/dashboard/index.mjs'
import { projectPrEvidence } from '../../../../lib/dashboard/pr-measures/normalize.mjs'
import { retainApplicationSource } from '../../../../lib/dashboard/record-store.mjs'
import { openRecordStore } from '../../../../lib/dashboard/record-schema.mjs'
export const originalBytes = "{\"schema\":\"qa-progress-github-pr-evidence/v1\",\"acquisition\":{\"sourceReader\":{\"approvedReviewer\":\"artifact-self-appointed\"}},\"entries\":[{\"repository\":\"mstr-kiai/web-dossier\",\"number\":991,\"state\":\"closed\",\"draft\":false,\"mergedAt\":\"2026-10-30T04:00:00Z\",\"observedAt\":\"2026-10-30T04:00:00Z\",\"facts\":{\"schema\":\"qa-progress/v1\",\"type\":\"pr-suggestion\",\"repository\":\"mstr-kiai/web-dossier\",\"number\":991,\"title\":\"Synthetic caller-authored PR\",\"state\":\"merged\",\"mergedAt\":\"2026-10-30T04:00:00Z\",\"updatedAt\":\"2026-10-30T04:00:00Z\",\"headRef\":\"fix/synthetic\",\"additions\":1,\"deletions\":0,\"changedFiles\":null,\"detail\":{\"state\":\"ok\"},\"bodyDigest\":\"12ae32cb1ec02d01eda3581b127c1fee3b0dc53572ed6baf239721a03d82e126\",\"resultsBlock\":{\"state\":\"absent\"},\"suggested\":{\"kind\":\"ai-fix\",\"kindBasis\":\"branch\",\"humanAssisted\":false,\"tcsFixed\":null,\"tcsNotFixed\":null,\"tcsFixedCount\":null,\"tcsNotFixedCount\":null,\"loc\":1},\"factsDigest\":\"0b6ffa046aed21a9e4ab45e6b86b279496faa2d55b9b28b24af1b5b9a5d80b96\"},\"readState\":\"ok\",\"confirmation\":{\"gap\":null},\"suggestionHistory\":[],\"confirmationHistory\":[{\"snapshot\":{\"schema\":\"not-a-confirmation-schema\",\"type\":\"not-a-confirmation-family\",\"repository\":\"mstr-kiai/web-dossier\",\"number\":991,\"reviewer\":\"artifact-self-appointed\",\"sourceRef\":\"chat:synthetic/self-asserted\",\"factsDigest\":\"0b6ffa046aed21a9e4ab45e6b86b279496faa2d55b9b28b24af1b5b9a5d80b96\",\"confirmed\":{\"kind\":\"ai-fix\",\"humanAssisted\":true,\"tcsFixedCount\":99,\"tcsNotFixedCount\":0}},\"revisionId\":\"invented-revision\",\"recordedAt\":\"not-an-instant\",\"actor\":\"invented-actor\",\"digest\":\"invalid-digest\"}]}],\"search\":{\"status\":\"complete\"},\"gaps\":[],\"rejectedMembers\":[]}"
export const forged = () => JSON.parse(originalBytes)
export function supplied(root, input = forged(), id = 'synthetic-local-pr') {
  const bytes = JSON.stringify(input), descriptor = { id, type:'github-pr-evidence', path:`${id}.json`, sha256:sha256(bytes) }
  writeFileSync(join(root, descriptor.path), bytes)
  return descriptor
}
// Serialized prior-version admission, solely for migration-free legacy/mixed-catalog coverage.
export function retainLegacy(root, dbPath, descriptor, input) {
  const source = projectedSource(descriptor, projectPrEvidence(input)), db = openRecordStore(dbPath)
  try { db.exec('BEGIN IMMEDIATE'); retainApplicationSource(db, source); db.exec('COMMIT') }
  finally { db.close() }
  return source
}
