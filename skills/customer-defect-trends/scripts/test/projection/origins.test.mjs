import { describe, expect, it } from 'vitest'
import { projectCustomerOrigins, originMembers } from '../../lib/projection/origins.mjs'
import { selectAcceptedOrigin } from '../../lib/projection/originDecisions.mjs'
import { EARLIER, EARLIER_IDS, LATER, PROPOSAL_SOURCE, REPORT_BUILD, SAME, SNAPSHOT_ID, acceptedHistory, bucketIds, customer, earlierMatrixIds, originContext, smallInput, snapshot, synthetic67 } from './fixtures/origins.mjs'
describe('projectCustomerOrigins', () => {
  it('accepted source and reviewed unknown use different numerators', () => {
    const input = synthetic67()
    const before = snapshot(input)
    const projection = projectCustomerOrigins(input)
    const earlierMembers = originMembers(projection, 'earlier-release')
    const proposedDecision = selectAcceptedOrigin({
      key: EARLIER[0].key,
      pointer: input.proposed.pointer,
      edges: input.proposed.edges,
      proposals: [input.proposed.proposed],
    })
    expect(snapshot(input)).toBe(before)
    expect(projection.scope.populationIds).toHaveLength(67)
    expect([...projection.scope.populationIds].toSorted()).toEqual([...input.activeKeys].toSorted())
    expect(projection.counts).toEqual({
      population: 67,
      reviewed: 10,
      knownOrigin: 9,
      unknownOrigin: 58,
    })
    expect(bucketIds(projection, 'earlier-release').toSorted()).toEqual(EARLIER_IDS)
    expect(earlierMembers.memberIds.toSorted()).toEqual(EARLIER_IDS)
    expect(earlierMembers.count).toBe(6)
    expect(earlierMatrixIds(projection)).toEqual(EARLIER_IDS)
    expect(bucketIds(projection, 'same-release').toSorted()).toEqual(SAME.map((row) => row.key).toSorted())
    expect(bucketIds(projection, 'later-label').toSorted()).toEqual(LATER.map((row) => row.key))
    expect(projection.scope.populationIds.includes('BCFR-H001')).toBe(false)
    const proposedCase = projection.cases.find((row) => row.key === 'BCDA-9507')
    expect(proposedCase.source).toEqual(EARLIER[0].source)
    expect(proposedCase.originState).toBe('earlier-release')
    expect(proposedCase.decisionState).toBe('accepted')
    expect(proposedCase.proposals).toEqual([
      expect.objectContaining({ decision: 'proposed', source: PROPOSAL_SOURCE }),
    ])
    expect(proposedDecision.source).toEqual(EARLIER[0].source)
    expect(proposedDecision.decisionState).toBe('accepted')
    expect(proposedDecision.proposals).toEqual([
      expect.objectContaining({ decision: 'proposed', source: PROPOSAL_SOURCE }),
    ])
  })

  it('proposal does not replace accepted origin', () => {
    const input = synthetic67()
    const before = snapshot(input)
    const projection = projectCustomerOrigins(input)
    const row = projection.cases.find((item) => item.key === 'BCDA-9507')
    expect(snapshot(input)).toBe(before)
    expect(row.source).toEqual({ kind: 'defect', id: 'DE332316', release: '25.08' })
    expect(row.originState).toBe('earlier-release')
    expect(bucketIds(projection, 'same-release')).not.toContain('BCDA-9507')
    expect(row.proposals.map((item) => item.source)).toEqual([PROPOSAL_SOURCE])
  })

  it('non Feature source survives with no source inventory', () => {
    const input = synthetic67()
    const before = snapshot(input)
    const projection = projectCustomerOrigins(input)
    expect(snapshot(input)).toBe(before)
    expect(projection.cases.find((row) => row.key === 'BCDA-9507').source).toEqual({
      kind: 'defect', id: 'DE332316', release: '25.08',
    })
    expect(projection.cases.find((row) => row.key === 'BCED-4942').source).toEqual({
      kind: 'other', id: 'NDE-iframe', release: '26.02',
    })
    expect(projection.matrix.cells.every((cell) => cell.sourceAvailability === 'not-checked')).toBe(true)
    expect(projection).not.toHaveProperty('featureCount')
    expect(originMembers(projection, { sourceRelease: '25.08', reportBuild: '25.12' }).memberIds)
      .toEqual(['BCDA-9507', 'BCED-4705'].toSorted())
  })

  it('reported build is not silently filled from selected Feature release', () => {
    const history = acceptedHistory('BCFR-U001', { kind: 'feature', id: 'BCIN-9122', release: '25.12' })
    const input = smallInput({
      records: [customer('BCFR-U001', { reportBuild: '', defectRelease: 'MicroStrategy ONE December 2025' })],
      lineage: [{ key: 'BCFR-U001', pointer: history.pointer, edges: history.edges, legacy: null }],
      scope: { kind: 'report-build', reportBuild: '25.12' },
      context: originContext({ featureRelease: '25.12', bundleVersion: 'bundle-25.12' }),
    })
    const before = snapshot(input)
    const scoped = projectCustomerOrigins(input)
    const unknown = projectCustomerOrigins({
      ...input,
      scope: { kind: 'report-build', reportBuild: null, reportBuildState: 'unknown' },
    })
    expect(snapshot(input)).toBe(before)
    expect(scoped.scope.populationIds).toEqual([])
    expect(scoped.context.featureRelease).toBeNull()
    expect(scoped.context.bundleVersion).toBeNull()
    expect(unknown.scope.populationIds).toEqual(['BCFR-U001'])
    expect(unknown.cases[0]).toMatchObject({
      key: 'BCFR-U001', rawReportBuild: '', reportBuild: null, reportBuildState: 'unknown',
    })
    expect(unknown.cases[0].reportBuild).not.toBe('25.12')
    expect(unknown.cases[0].originState).toBe('source-release-unknown')
  })

  it('matrix and bucket members are identical', () => {
    const input = synthetic67()
    const before = snapshot(input)
    const projection = projectCustomerOrigins(input)
    const order = (token) => Number(token.slice(0, 2)) * 12 + Number(token.slice(3, 5))
    const matrixUnion = (predicate) => [...new Set(
      projection.matrix.cells.filter((cell) => cell.evaluationStatus === 'evaluated' && predicate(cell))
        .flatMap((cell) => cell.memberIds),
    )].toSorted()
    expect(snapshot(input)).toBe(before)
    expect(matrixUnion((cell) => cell.reportBuild === '25.12' && cell.sourceRelease != null && order(cell.sourceRelease) < order(cell.reportBuild)))
      .toEqual(bucketIds(projection, 'earlier-release').toSorted())
    expect(matrixUnion((cell) => cell.reportBuild === '25.12' && cell.sourceRelease === '25.12'))
      .toEqual(bucketIds(projection, 'same-release').toSorted())
    expect(matrixUnion((cell) => cell.reportBuild === '25.12' && cell.sourceRelease != null && order(cell.sourceRelease) > order(cell.reportBuild)))
      .toEqual(bucketIds(projection, 'later-label').toSorted())
    const buckets = projection.buckets.flatMap((row) => row.memberIds)
    expect(buckets.toSorted()).toEqual([...projection.scope.populationIds].toSorted())
    expect(new Set(buckets).size).toBe(67)
    expect(originMembers(projection, { sourceRelease: '25.11', reportBuild: '25.12' }).memberIds)
      .toEqual(['BCIN-6936', 'BCIN-6968'].toSorted())
  })

  it('not evaluated is not zero', () => {
    const populationDigest = 'pop-digest-s21'
    const input = smallInput({
      records: [customer('BCFR-Z001')],
      scope: { kind: 'report-build', reportBuild: '25.11' },
    })
    const withDigest = { ...input, population: { ...input.population, digest: populationDigest } }
    const before = snapshot(withDigest)
    const missing = projectCustomerOrigins(withDigest)
    const knownZero = projectCustomerOrigins({
      ...withDigest,
      scope: { kind: 'report-build', reportBuild: '25.10' },
      originScope: {
        schemaVersion: 'customer-defect-trends-origin-scope/v1',
        snapshotId: SNAPSHOT_ID,
        complete: true,
        reportBuilds: ['25.10'],
        populationDigest,
      },
    })
    expect(snapshot(withDigest)).toBe(before)
    expect(missing.scope.evaluationStatus).toBe('not-evaluated')
    expect(missing.counts.population).toBeNull()
    expect(missing.counts.knownOrigin).toBeNull()
    expect(missing.matrix.cells.every((cell) => cell.evaluationStatus === 'not-evaluated' && cell.count === null)).toBe(true)
    expect(missing.buckets.every((row) => row.count === null)).toBe(true)
    expect(originMembers(missing, 'earlier-release').count).toBeNull()
    expect(knownZero.scope.evaluationStatus).toBe('evaluated')
    expect(knownZero.counts).toEqual({ population: 0, reviewed: 0, knownOrigin: 0, unknownOrigin: 0 })
    expect(knownZero.matrix.cells.some((cell) => cell.reportBuild === '25.10' && cell.count === 0 && cell.memberIds.length === 0)).toBe(true)
  })

  it('known source with no release is not an unknown origin', () => {
    const source = { kind: 'defect', id: 'DE332316', release: null }
    const history = acceptedHistory('BCDA-9507', source)
    const input = smallInput({
      records: [customer('BCDA-9507')],
      lineage: [{ key: 'BCDA-9507', pointer: history.pointer, edges: history.edges, legacy: null }],
    })
    const before = snapshot(input)
    const projection = projectCustomerOrigins(input)
    expect(snapshot(input)).toBe(before)
    expect(projection.counts).toEqual({ population: 1, reviewed: 1, knownOrigin: 1, unknownOrigin: 0 })
    expect(projection.cases[0]).toMatchObject({
      source, decisionState: 'accepted', originState: 'source-release-unknown',
    })
    expect(bucketIds(projection, 'source-release-unknown')).toEqual(['BCDA-9507'])
    expect(bucketIds(projection, 'unknown')).toEqual([])
  })

  it('conflicting terminal stamps are explicit unknowns', () => {
    const stamps = [
      {
        key: 'BCDA-9507', release: '25.11', decision: 'in-cohort',
        source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' },
      },
      {
        key: 'BCDA-9507', release: '25.08', decision: 'not-in-cohort',
        source: { kind: 'defect', id: 'DE332316', release: '25.08' },
      },
    ]
    const input = smallInput({ records: [customer('BCDA-9507')], acceptedDecisions: stamps, lineage: [] })
    const before = snapshot(input)
    const projection = projectCustomerOrigins(input)
    const decision = selectAcceptedOrigin({ key: 'BCDA-9507', stamps })
    expect(snapshot(input)).toBe(before)
    expect(decision.decisionState).toBe('conflict')
    expect(decision.source).toBeNull()
    expect(decision.evidence).toHaveLength(2)
    expect(projection.counts).toEqual({ population: 1, reviewed: 0, knownOrigin: 0, unknownOrigin: 1 })
    expect(projection.cases[0]).toMatchObject({ decisionState: 'conflict', source: null, originState: 'unknown' })
    expect(bucketIds(projection, 'unknown')).toEqual(['BCDA-9507'])
  })
})
