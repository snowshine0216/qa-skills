// Pure integrity checks for the frozen three-trial replay contract.

const comparableFields = Object.freeze([
  'model_id',
  'prompt_sha256',
  'evidence_sha256',
  'knowledge_sha256',
])

const stable = (value) => JSON.stringify(value)

function mismatch(trial, field, expected, actual) {
  return { trial: trial.id, field, expected, actual }
}

function trialFailures(config, trial) {
  const provenance = trial.provenance ?? {}
  return [
    ...comparableFields.flatMap((field) => (
      provenance[field] === config[field]
        ? []
        : [mismatch(trial, field, config[field], provenance[field] ?? null)]
    )),
    ...(stable(provenance.generation_settings) === stable(config.generation_settings)
      ? []
      : [mismatch(trial, 'generation_settings', config.generation_settings, provenance.generation_settings ?? null)]),
    ...(provenance.sanitized_sha256 === trial.sha256
      ? []
      : [mismatch(trial, 'sanitized_sha256', trial.sha256, provenance.sanitized_sha256 ?? null)]),
  ]
}

export function validateReplayProvenance(config, trials) {
  return (trials ?? []).flatMap((trial) => trialFailures(config ?? {}, trial))
}
