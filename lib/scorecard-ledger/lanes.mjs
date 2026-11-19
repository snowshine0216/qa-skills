// The scorecard ledger's lanes (SPEC-ledger-core §Data contracts). rowId and the row schema share
// this list; it lives in lib/ because automation-review builds pipeline-tc row ids too.
export const LANES = Object.freeze(['pipeline-tc', 'fix', 'defect', 'verify', 'plan-scenario', 'run-finding', 'author-pr', 'escape', 'session-usage', 'feature'])
