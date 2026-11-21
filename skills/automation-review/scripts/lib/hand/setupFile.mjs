// hand/<slug>/setup.json (SPEC-hand-check F1 shape (b)), pure: what `hand-setup.sh` runs for a check
// whose open URL comes from the script's own REST setup. Written by `hand` next to the screenshots
// (the agent passes its path to hand-setup.sh and never writes it). No credential: hand-setup logs
// in from hand/secrets/<slug>.json (its setupAccount when present, F1d; else the case's account).
//   { apiVersion, kind: 'HandSetup', caseId, baseUrl, proxy, specFiles, testRepo: { path, specRoot },
//     setup: [{ recipe, args, source }], cleanup: [...] }
// specFiles is the run-relative folder of the spec sources saved at the failing commit
// (evidence/_spec/<sha8>, the sha8 of the step's spec source); hand-setup evaluates
// web-dossier's own getCustomAppBody from there, with lodash from the test repo checkout.
// H1: `hand` pins the file in the secrets file (setupPin); hand-setup refuses any other bytes.
import { createHash } from 'node:crypto'
import { isResolved } from '../../../../../lib/qa-review/index.mjs'
import { expandHome } from '../runstate/profile.mjs'
import { usesSetup } from './unresolved.mjs'

const SHA8_OF_SOURCE = /@([0-9a-f]{8})(?::L\d+)?$/

/** The setup file content of a selected check, or null when the check has no REST setup to run. */
export const handSetupFile = ({ group, profile, home }) => {
  const { kase, packet } = group
  if (!usesSetup(kase, packet) || !isResolved(kase.baseUrl)) return null
  const sha8 = SHA8_OF_SOURCE.exec(String(packet.setup[0].source))?.[1]
  if (!sha8) return null
  return {
    apiVersion: 'automation-review/v1',
    kind: 'HandSetup',
    caseId: group.caseId,
    baseUrl: kase.baseUrl.value,
    proxy: profile.network?.proxy ?? null,
    specFiles: `evidence/_spec/${sha8}`,
    testRepo: { path: expandHome(profile.testRepo.path, home), specRoot: profile.testRepo.specRoot },
    setup: packet.setup,
    cleanup: Array.isArray(packet.cleanup) ? packet.cleanup : [],
  }
}

/** The exact bytes `hand` writes for a setup file. */
export const setupText = (file) => `${JSON.stringify(file, null, 2)}\n`

/**
 * Security audit H1: the setup file lies in the agent's writable hand/ folder, so `hand` pins it in the 0600
 * secrets file: the sha256 of its bytes and the fields hand-setup takes from the pin, never from the file.
 * Null for a check without a setup file.
 */
export const setupPin = (file) => (file === null ? null : {
  sha256: createHash('sha256').update(setupText(file)).digest('hex'),
  baseUrl: file.baseUrl, proxy: file.proxy, specFiles: file.specFiles, testRepo: file.testRepo,
})
