export const RCA_LABELS = Object.freeze({
  'missed-test': 'Missed existing test',
  'no-test': 'No coverage',
  'spec-gap': 'Spec gap',
  'environment-bound': 'Environment bound',
  unsupported: 'Unsupported',
  'upgrade-path': 'Upgrade path',
  'process-gap': 'Process gap',
})

export const RCA_MIX_CAPTION =
  'Missed existing test = a suite existed and this case was not in it (extend or fix). No coverage = no suite existed (add a test).'

export function rcaLabel(token) {
  return RCA_LABELS[token] ?? token
}
