// Pure: the one-line counts of a run's `round` (run.json) for the `run` result and `status`.
export const roundCounts = (round) => ({
  roundId: round.roundId ?? null,
  platformVersion: round.platformVersion ?? null,
  reviewed: (round.reviewed ?? []).length,
  pending: (round.pending ?? []).length,
  stragglers: (round.stragglers ?? []).length,
  excluded: (round.excluded ?? []).length,
})
