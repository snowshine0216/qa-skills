export function withdrawField({ previous, reason, evidenceChange, scope }) {
  return {
    currentlyVerified: false,
    history: [
      previous,
      {
        type: 'withdrawn',
        reason,
        evidenceChange,
        scope,
        currentlyVerified: false,
      },
    ],
  }
}

const groupId = (group) => (typeof group === 'string' ? group : group.id)

export function suspendGroups({ groups = [], reason, unbounded = false }) {
  return {
    suspended: groups.map(groupId),
    reason,
    broadened: unbounded === true,
    currentlyVerified: false,
  }
}
