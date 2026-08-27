import { copyStagedScreenshots, screenshotHopPaths } from './screenshotHop.mjs'
import { auditScreenshots } from './screenshotAuditor.mjs'
import { isAttemptResultPath } from './unitContainer.mjs'
import { canonicalResultSha256 } from './currentGenerationFence.mjs'

export async function commitUnitScreenshots({
  sessionOwnerDir, runDir, kind, unitId, generation, admittedPath, parallel, projectedResult,
}) {
  const { writeDir, canonicalDir } = screenshotHopPaths({
    sessionOwnerDir, runDir, kind, unitId,
  })
  const hop = await copyStagedScreenshots({ writeDir, canonicalDir })
  const attemptScoped = isAttemptResultPath(admittedPath, { runDir, kind, unitId, generation })
  const audit = await auditScreenshots(
    runDir,
    { kind, name: unitId },
    { parallel, admittedResult: attemptScoped ? projectedResult : undefined },
  )
  return Object.freeze({
    screenshotsCount: hop.copied + audit.moved,
    copiedBasenames: hop.basenames,
    canonicalResultDigest: attemptScoped ? canonicalResultSha256(audit.result) : undefined,
  })
}
