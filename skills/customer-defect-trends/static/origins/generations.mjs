export function bumpGeneration(generations, key) {
  return { ...generations, [key]: (generations[key] ?? 0) + 1 }
}

export function originListSelection(state) {
  return { reportBuild: state?.reportBuild ?? null }
}

export function originMembersSelection(state) {
  return {
    reportBuild: state?.reportBuild ?? null,
    origin: state?.origin ?? null,
    sourceRelease: state?.sourceRelease ?? null,
  }
}

export function caseSelection(state) {
  return { ...originMembersSelection(state), selectedCase: state?.selectedCase ?? null }
}

export function sameOriginList(left, right) {
  return (left?.reportBuild ?? null) === (right?.reportBuild ?? null)
}

export function sameOriginMembers(left, right) {
  return sameOriginList(left, right)
    && (left?.origin ?? null) === (right?.origin ?? null)
    && (left?.sourceRelease ?? null) === (right?.sourceRelease ?? null)
}

export function sameCaseSelection(left, right) {
  return sameOriginMembers(left, right)
    && (left?.selectedCase ?? null) === (right?.selectedCase ?? null)
}

export function shouldCommit({ generation, current, requested, actual, same }) {
  return generation === current && same(requested, actual)
}
