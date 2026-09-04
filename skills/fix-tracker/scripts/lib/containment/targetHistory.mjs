const matchesOf = (target) => target?.matches ?? []

function keyOf(match) {
  if (match.number !== null && match.number !== undefined) return `number:${match.number}`
  return `location:${match.url ?? ''}:${match.job ?? match.jobName ?? ''}`
}

function historicalMatch(match, observedAt) {
  const firstObservedAt = match.first_observed_at ?? match.observed_at ?? observedAt
  const lastObservedAt = match.last_observed_at ?? match.observed_at ?? observedAt
  return {
    ...match,
    ...(firstObservedAt ? { first_observed_at: firstObservedAt } : {}),
    ...(lastObservedAt ? { last_observed_at: lastObservedAt } : {}),
    retained: false,
  }
}

function retainedMatch(match, cached, observedAt) {
  const evidence = match.evidence ?? cached?.evidence
  const embeddedArtifact = match.embedded_artifact ?? cached?.embedded_artifact
  const firstObservedAt = cached?.first_observed_at ?? cached?.observed_at
    ?? match.first_observed_at ?? match.observed_at ?? observedAt
  const lastObservedAt = observedAt ?? match.last_observed_at ?? match.observed_at
    ?? cached?.last_observed_at ?? cached?.observed_at
  return {
    ...cached, ...match,
    ...(evidence ? { evidence } : {}),
    ...(embeddedArtifact ? { embedded_artifact: embeddedArtifact } : {}),
    ...(firstObservedAt ? { first_observed_at: firstObservedAt } : {}),
    ...(lastObservedAt ? { last_observed_at: lastObservedAt } : {}),
    retained: true,
  }
}

function mergedMatches(fresh, cached, observedAt) {
  const cachedByKey = new Map(matchesOf(cached).map((match) => [keyOf(match), historicalMatch(match, observedAt)]))
  for (const match of matchesOf(fresh)) {
    const key = keyOf(match)
    cachedByKey.set(key, retainedMatch(match, cachedByKey.get(key), observedAt))
  }
  return [...cachedByKey.values()].sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
}

function targetIds(freshTargets, cachedTargets) {
  return [...new Set([...freshTargets, ...cachedTargets].map((target) => target.id))]
}

export function mergeTargetHistory(freshTargets = [], cachedTargets = [], { observedAt } = {}) {
  const freshById = new Map(freshTargets.map((target) => [target.id, target]))
  const cachedById = new Map(cachedTargets.map((target) => [target.id, target]))
  return targetIds(freshTargets, cachedTargets).map((id) => {
    const fresh = freshById.get(id) ?? { id, matches: [] }
    const cached = cachedById.get(id)
    const matches = mergedMatches(fresh, cached, observedAt)
    return { ...cached, ...fresh, matches, ...targetSummary(matches) }
  })
}

export function normalizeLegacyTerminalTargets(terminal = {}, routeTargets = [], observedAt) {
  if (Array.isArray(terminal.targets)) {
    return {
      ...terminal,
      targets: terminal.targets.map((target) => ({ ...target, ...targetSummary(target.matches ?? []) })),
    }
  }
  const { war, image, ...base } = terminal
  const legacy = { build: war, image }
  const targets = routeTargets.map((target) => {
    const match = legacy[target.kind]
    const normalized = match ? { ...match, version: match.version ?? match.warVersion } : null
    return { ...target, matches: normalized ? [historicalMatch(normalized, observedAt)] : [] }
  })
  return { ...base, targets: targets.map((target) => ({ ...target, ...targetSummary(target.matches) })) }
}

export function targetSummary(matches = []) {
  const successful = matches.filter((match) => match.result === 'SUCCESS')
  const retained = matches.filter((match) => match.retained !== false)
  const historical = matches.filter((match) => match.retained === false)
  return {
    first_seen: matches[0] ?? null,
    latest_successful: successful.at(-1) ?? null,
    running: matches.filter((match) => match.result === 'RUNNING' || match.result === null),
    failed: matches.filter((match) => ['FAILURE', 'ABORTED', 'UNSTABLE'].includes(match.result)),
    retained_count: retained.length,
    historical_count: historical.length,
    retention_gap: historical.length > 0,
  }
}
