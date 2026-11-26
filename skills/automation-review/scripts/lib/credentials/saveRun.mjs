// I/O edge: save a run's credential values to the main checkout's .env managed block (SPEC D7).
// Call after the extract phase: `await saveRunCredentials({ dataRoot, cases: all, env })`. A failure never fails the run.
import { join } from 'node:path'
import { saveCredentials } from '../../../../../lib/credential-store/storeIo.mjs'
import { credentialRecordsOf } from './fromCases.mjs'

export const credentialPaths = (dataRoot) => ({
  envPath: join(dataRoot, '.env'),
  indexPath: join(dataRoot, 'output', 'automation-review', 'registry', 'credentials.json'),
})

/** @returns {Promise<{ changed: {key, action}[], error?: string }>} key names only, never values */
export const saveRunCredentials = async ({ dataRoot, cases, env: _env, now }) => {
  try {
    return await saveCredentials({ ...credentialPaths(dataRoot), records: credentialRecordsOf(cases), now })
  } catch (error) {
    return { changed: [], error: String(error.code ?? 'credential store write failed') }
  }
}
