export function resolveResponder(env = {}) {
  return env.FQPO_CLARIFICATION_DECIDED_BY
    || env.JIRA_EMAIL
    || env.USER
    || env.LOGNAME
    || 'unknown-operator'
}

export function resolveRole(env = {}) {
  return env.FQPO_CLARIFICATION_ROLE || 'QA'
}

function extraFragments(extras = {}) {
  const fragments = []
  if (extras.other_payload != null && extras.other_payload !== '') {
    fragments.push(`other_payload=${typeof extras.other_payload === 'string'
      ? extras.other_payload
      : JSON.stringify(extras.other_payload)}`)
  }
  if (extras.reject_reason_kind) fragments.push(`reject_reason_kind=${extras.reject_reason_kind}`)
  if (extras.split_coordinates) {
    fragments.push(`split_coordinates=${JSON.stringify(extras.split_coordinates)}`)
  }
  if (extras.correction_hint) fragments.push(`correction_hint=${extras.correction_hint}`)
  return fragments
}

export function decisionBasis({ transport, choiceId, extras = {} } = {}) {
  const prefix = transport === 'workbook' ? 'workbook-ingest' : 'inline-ingest'
  return [`${prefix}: selected ${choiceId}`, ...extraFragments(extras)].join('; ')
}

export function stampEnvelope({ env = {}, now, choiceId, extras = {}, transport } = {}) {
  return {
    responder: resolveResponder(env),
    role: resolveRole(env),
    answered_at: now,
    decision_basis: decisionBasis({ transport, choiceId, extras }),
  }
}
