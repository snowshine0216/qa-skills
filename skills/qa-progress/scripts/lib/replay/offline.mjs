// Offline proof markers (AC68/AC69). Live qualification stays unexecuted.
export const OFFLINE_PROOF = {
  operationalProof: false,
  liveQualification: {
    selector: 'unexecuted', schema: 'unexecuted', history: 'unexecuted', usage: 'unexecuted',
    principal: 'unexecuted', durableRoot: 'unexecuted', labelPermission: 'unexecuted',
    privateDestination: 'unexecuted', schedule: 'unexecuted', oneWeekRehearsal: 'unexecuted',
  },
  authority: {
    issue935Closure: false, caveatWaiver954955: false, t01t17Reship: false,
    ownershipOverride: false, activationClaim: false, shipClaim: false,
  },
  effects: { networkWrites: 0, repairs: 0, fc: 0, ci: 0, labels: 0, sends: 0, publications: 0 },
}
