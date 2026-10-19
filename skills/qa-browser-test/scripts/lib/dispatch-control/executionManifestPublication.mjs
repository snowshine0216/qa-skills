import { join } from 'node:path'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { assertLaneAuthenticationIdle } from '../browser-session/laneAuthenticationClaim.mjs'
import { assertProgressRecoveryClear } from '../progress-tracking/progressRecovery.mjs'
import { assertUnitsAdmission } from '../execution-control/scopedAdmission.mjs'

// Publication shares the authentication claim's commit boundary. A new auth owner
// cannot enter between the idle/receipt check and manifest/ledger publication.
export function publishExecutionManifest({ runDir, manifestPath, manifest, unitIds,
  authentication, record }) {
  return withCommitLock(runDir, async (commitClaim) => {
    await assertProgressRecoveryClear(runDir)
    await assertLaneAuthenticationIdle(runDir)
    if (authentication) {
      const current = await readJson(join(runDir, 'lane_auth.json'), null)
      if (canonicalLeanJson(current) !== canonicalLeanJson(authentication)) {
        throw Object.assign(new Error('EXECUTION_AUTHENTICATION_STALE: authenticated pool changed before publication'),
          { code: 'EXECUTION_AUTHENTICATION_STALE' })
      }
    }
    await assertUnitsAdmission(runDir, unitIds, 'scenario')
    await record(commitClaim)
    await writeJson(manifestPath, manifest)
  })
}
