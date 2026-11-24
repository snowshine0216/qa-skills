// `delivery-release list | add <r> | remove <r>` — the tracked Feature delivery releases from the CLI
// (SPEC-feature-delivery §3.1, CLI parity with the page's Releases panel). Same validation
// (delivery/releaseChange.mjs), same Jira feature check and the same delivery-releases.jsonl as the page.
// The CLI never syncs: an add prints the collect command to run. Exit codes: 0 ok · 1 validation · 2 environment.
import { loadLedger } from './statusCommand.mjs'
import { byNewestRelease } from '../delivery/releases.mjs'
import { featureCheckRefusal, releaseChangeLine, validateReleaseChange } from '../delivery/releaseChange.mjs'
import { releaseStates } from '../delivery/releaseState.mjs'
import { appendReleaseChange } from '../ledger/deliveryReleasesFile.mjs'
import { createReleaseCheck } from '../readers/delivery/featureCheck.mjs'
import { loadDeliveryInputs } from '../readers/delivery/inputsRead.mjs'

const USAGE = 'delivery-release list | add <release> | remove <release>'
const todayInShanghai = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
const sorted = (list) => [...list].sort(byNewestRelease)


const list = (paths, tracked, asOf) => {
  const { rows, receipts } = loadLedger(paths)
  return { exitCode: 0, releases: releaseStates({ tracked, rows, receipts, asOf }) }
}

const change = async (paths, request, { configPath, releaseCheck, now }) => {
  const trackedNow = () => loadDeliveryInputs({ configPath, dataDir: paths.dir }).tracked
  const checked = validateReleaseChange(request, trackedNow())
  if (!checked.ok) return { exitCode: 1, error: checked.error }
  if (request.action === 'add') {
    const refusal = featureCheckRefusal(await releaseCheck(request.release), request.release)
    if (refusal) return { exitCode: refusal.error === 'NO_FEATURES' ? 1 : 2, ...refusal }
  }
  appendReleaseChange(paths.dir, releaseChangeLine(request, now()))
  const releases = sorted(trackedNow())
  if (request.action === 'remove') return { exitCode: 0, removed: request.release, releases }
  return { exitCode: 0, added: request.release, releases, hint: `Not synced yet. Run: run.sh collect --sources delivery --release ${request.release}` }
}

// deps: releaseCheck (Jira seam), now, asOf, configPath — injectable for tests.
export const deliveryReleaseCommand = async (paths, args, {
  configPath, releaseCheck = createReleaseCheck({ configPath }), now = () => new Date().toISOString(), asOf = todayInShanghai,
} = {}) => {
  const [verb, release, ...rest] = args
  const inputs = loadDeliveryInputs({ configPath, dataDir: paths.dir })
  if (!inputs.config) return { exitCode: 2, error: 'CONFIG_INVALID', fields: inputs.configErrors }
  if (verb === 'list' && release === undefined) return list(paths, inputs.tracked, asOf())
  if (!['add', 'remove'].includes(verb) || release === undefined || rest.length) return { exitCode: 1, error: 'USAGE', usage: USAGE }
  return change(paths, { action: verb, release }, { configPath, releaseCheck, now })
}
