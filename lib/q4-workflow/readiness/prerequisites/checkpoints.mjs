export function projectCheckpoints(snapshot, readiness) {
  const blocked = [...readiness.prospectiveFC.blockers, ...readiness.comparison.blockers]
  return structuredClone(snapshot.checkpoints).map(checkpoint => ({ ...checkpoint,
    declaredCompletedGates: checkpoint.completedGates,
    completedGates: checkpoint.completedGates.filter(id => !blocked.some(gate => gate.id === id) &&
      snapshot.gates.find(gate => gate.id === id)?.status === 'verified'),
    blockers: [...new Set([...checkpoint.blockers, ...blocked.map(gate => gate.id + ':' + gate.status)])],
    conditional: true, promisedDate: null, sourceIds: snapshot.sources.map(source => source.sourceId), asOf: snapshot.asOf }))
}
