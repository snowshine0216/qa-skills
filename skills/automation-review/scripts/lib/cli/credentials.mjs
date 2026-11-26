// `credentials list` and `credentials forget --key <K>` (SPEC D7), owner-run. list prints the value-free index only.
import { forgetCredential, listCredentials } from '../../../../../lib/credential-store/storeIo.mjs'
import { credentialPaths } from '../credentials/saveRun.mjs'
import { dataRootOf } from '../runstate/dataRoot.mjs'

export const CREDENTIALS_USAGE = 'run.sh credentials list | credentials forget --key <AREVIEW_CRED_..._PASS>'
const KEY = /^AREVIEW_CRED_[A-Z0-9_]+_PASS$/

const usage = (errors) => ({ exitCode: 1, error: 'USAGE', errors, usage: CREDENTIALS_USAGE })

/** Pure: { ok, verb, key? } or { ok: false, errors }. */
export const parseCredentialsArgs = ([verb, ...rest]) => {
  if (verb === 'list') return rest.length === 0 ? { ok: true, verb } : { ok: false, errors: ['list takes no arguments'] }
  if (verb !== 'forget') return { ok: false, errors: [`unknown credentials verb ${verb ?? ''} (list or forget)`] }
  if (rest.length !== 2 || rest[0] !== '--key') return { ok: false, errors: ['forget needs --key <key>'] }
  return KEY.test(rest[1]) ? { ok: true, verb, key: rest[1] } : { ok: false, errors: ['--key must look like AREVIEW_CRED_<HOST>_<USER>_PASS'] }
}

export const credentialsCommand = async (argv, deps = {}) => {
  const parsed = parseCredentialsArgs(argv)
  if (!parsed.ok) return usage(parsed.errors)
  const paths = credentialPaths(dataRootOf(deps.env ?? process.env))
  if (parsed.verb === 'list') return { exitCode: 0, command: 'credentials list', credentials: await listCredentials(paths) }
  const { removed } = await forgetCredential({ ...paths, key: parsed.key })
  return { exitCode: 0, command: 'credentials forget', key: parsed.key, removed }
}
