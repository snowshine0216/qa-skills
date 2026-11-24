// Pure: human next-step text for a nextAction, plus every other distinct
// per-PR action, so a mixed key (e.g. env upgrade AND app install) shows both.
import { ACTION_PRECEDENCE } from './verdict.mjs'

const RUN = 'bash skills/build-inclusion/scripts/run.sh'
const MOBILE = 'bash skills/mobile-app/scripts/run.sh'

const why = (record) => record?.reason ?? record?.error ?? 'evidence unavailable'

export function missingEvidence(prs) {
  return prs
    .filter((pr) => pr.action === 'UNKNOWN')
    .map((pr) => `${pr.repo}#${pr.number}: ${why(pr.verdict === 'not-included' ? pr.latest : pr)}`)
}

function upgradeHint({ opts, latest }) {
  const v = latest?.containerVersion
  if (!opts.env) return `latest container ${v} includes it; test on an env running container ${v}`
  return `latest container ${v} includes it; default is to wait for the env's scheduled upgrade; `
    + `on-demand upgrade requires owner approval; plan only: ${RUN} upgrade --env ${opts.env} --version ${v} --branch ${opts.branch}`
}

function installHint({ opts, latest }) {
  const device = opts.iosDevice ? ` --device "${opts.iosDevice}"` : ''
  return `install the latest fetched build: ${MOBILE} ios-install --app "${latest?.iosApp}"${device}`
}

function waitingHint({ opts, prs }) {
  const base = 'no build includes it yet; re-check later (not BLOCKED)'
  if (!prs.some((pr) => pr.mobile)) return base
  return `${base}; refresh the iOS build first: ${MOBILE} ios-fetch --branch ${opts.branch}`
}

function confirmHint({ prs }) {
  const named = (prs ?? []).filter((pr) => pr.action === 'CONFIRM_IN_UI').map((pr) => `${pr.repo}#${pr.number}`)
  return `no build records ${named.join(', ')}; confirm each changed string in the served UI (new text shown, old text gone), `
    + 'then verify; not BLOCKED'
}

const HINTS = Object.freeze({
  VERIFY: () => 'every PR is in the target; proceed to verification',
  INSTALL_APP: installHint,
  CONFIRM_IN_UI: confirmHint,
  AWAIT_ENV_UPGRADE: upgradeHint,
  WAITING_FOR_BUILD: waitingHint,
  UNKNOWN: ({ missing }) => `missing evidence: ${missing.join('; ')}`,
})

const hintFor = (action, input) => (HINTS[action] ?? HINTS.UNKNOWN)(input)

function otherActions(prs, nextAction) {
  const present = new Set((prs ?? []).map((pr) => pr.action))
  return ACTION_PRECEDENCE.filter((a) => a !== nextAction && a !== 'VERIFY' && present.has(a))
}

// "Included" is code ancestry; a property set bump also needs Update Metadata.
const updateHint = (r) => `requires: metadata update to ${r.metadataUpdate} (${r.pr}): a container upgrade does not run it; `
  + 'inclusion says nothing about the env metadata version; run Update Metadata on the env (or confirm it ran) before verifying'

const requiresHint = (r) => [
  ...(r.metadataUpdate ? [updateHint(r)] : []),
  ...(r.unknown ? [`requires: metadata update unknown (${r.pr}): ${r.unknown}`] : []),
]

export function nextActionHint(input) {
  const others = otherActions(input.prs, input.nextAction).map((a) => `also ${a}: ${hintFor(a, input)}`)
  const requires = (input.requires ?? []).flatMap(requiresHint)
  return [hintFor(input.nextAction, input), ...others, ...requires].join(' | ')
}
