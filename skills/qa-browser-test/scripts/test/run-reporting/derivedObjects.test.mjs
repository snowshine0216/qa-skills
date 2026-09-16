import { describe, it, expect } from 'vitest'
import { derivedObjectsForUnit } from '../../lib/run-reporting/derivedObjects.mjs'

const RECORDED_OID = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
const OPERATOR_OID = 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB'
const INFERRED_OID = 'A7825FC4E9426ADFC0FD138BB6CF66CB'
const SOURCE_OID = '9F0722F8F744D7F31260D2B574772613'
const INFERRED_NAME = 'S38_AddRF_USA_20260915T0112'
const AUTHORING_ID = 'scenario-10--Library-Report--authoring'
const CONSUMPTION_ID = 'scenario-10--Library-Report--consumption'
const PROJECT_ID = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'
const LIBRARY_URL = 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary'

function recordedResult() {
  return {
    instance_state: { savedOid: RECORDED_OID, savedName: 'S38_X', saveKind: 'save_as' },
  }
}

function inferredObservedResult() {
  return {
    check_results: [{
      evidence: { observed: { copyOid: INFERRED_OID, copyName: INFERRED_NAME } },
    }],
  }
}

describe('derivedObjectsForUnit', () => {
  it('derivedObjectsForUnit yields recorded, operator and inferred entries with provenance and inherits the authoring sibling\'s copy on the consumption unit', () => {
    expect(derivedObjectsForUnit({ result: recordedResult() })).toMatchObject([{
      name: 'S38_X', object_id: RECORDED_OID, kind: 'save_as', provenance: 'recorded',
    }])

    expect(derivedObjectsForUnit({
      result: {},
      operatorPins: { S38_Y: { object_id: OPERATOR_OID } },
    })).toMatchObject([{
      name: 'S38_Y', object_id: OPERATOR_OID, provenance: 'operator',
    }])

    expect(derivedObjectsForUnit({ result: inferredObservedResult() })).toMatchObject([{
      name: INFERRED_NAME, object_id: INFERRED_OID, provenance: 'inferred',
    }])

    const siblingResults = new Map([[AUTHORING_ID, inferredObservedResult()]])
    expect(derivedObjectsForUnit({
      result: {},
      unitId: CONSUMPTION_ID,
      siblingResults,
    })).toMatchObject([{
      name: INFERRED_NAME, object_id: INFERRED_OID, provenance: 'inferred',
    }])

    expect(derivedObjectsForUnit({ result: { observations: ['nothing'] } })).toEqual([])
  })

  it('drops recorded entries whose savedOid is not 32-hex', () => {
    expect(derivedObjectsForUnit({
      result: { instance_state: { savedOid: 'not-an-oid', savedName: 'S38_X', saveKind: 'save_as' } },
    })).toEqual([])
  })

  it('infers name, oid and kind from verification[].observed saveAs and overwrite strings', () => {
    const saveAs = `name ${INFERRED_NAME}; Save in BCIN-9446; Keep this report prompted checked; Confirm Overwrite absent; POST /api/model/reports/${SOURCE_OID}/instances/saveAs => 201 overwrite:false; href .../${INFERRED_OID}/edit title ${INFERRED_NAME}`
    expect(derivedObjectsForUnit({ result: { verification: [{ observed: saveAs }] } })).toMatchObject([{
      name: INFERRED_NAME, object_id: INFERRED_OID, kind: 'save_as', provenance: 'inferred',
    }])

    const overwrite = 'name RPT_S40_Theme_Tgt; Save in BCIN-9446; Confirm Overwrite Yes/No; POST /api/model/reports/3A085DFEF9411150BEE80CAFEF65BA2F/instances/saveAs => 400 overwrite:false then 201 overwrite:true destinationFolderId CB9FB34F384928014059329A6EC38EA3; href .../DC1F41805C4C5A08AA1F619BA5D25AE3/edit title RPT_S40_Theme_Tgt'
    expect(derivedObjectsForUnit({ result: { verification: [{ observed: overwrite }] } })).toMatchObject([{
      name: 'RPT_S40_Theme_Tgt',
      object_id: 'DC1F41805C4C5A08AA1F619BA5D25AE3',
      kind: 'overwrite',
      provenance: 'inferred',
    }])
  })

  it('uses the last 32-hex when verification text has no href oid, ignoring the saveAs source path', () => {
    const text = `name S38_Z; leftover ${INFERRED_OID}; POST /api/model/reports/${SOURCE_OID}/instances/saveAs => 201`
    expect(derivedObjectsForUnit({ result: { verification: [{ observed: text }] } })).toMatchObject([{
      name: 'S38_Z', object_id: INFERRED_OID, provenance: 'inferred',
    }])
  })

  it('composes open_url from env.url, env.project_id and object_id', () => {
    const env = { url: `${LIBRARY_URL}/`, project_id: PROJECT_ID }
    expect(derivedObjectsForUnit({ result: recordedResult(), env })[0].open_url).toBe(
      `${LIBRARY_URL}/app/${PROJECT_ID}/${RECORDED_OID}`,
    )
    expect(derivedObjectsForUnit({ result: recordedResult() })[0].open_url).toBeNull()
  })

  it('recorded beats operator beats inferred for the same object_id', () => {
    const result = {
      instance_state: { savedOid: RECORDED_OID, savedName: 'S38_X', saveKind: 'save_as' },
      check_results: [{ evidence: { observed: { copyOid: RECORDED_OID, copyName: 'inferred-name' } } }],
    }
    const out = derivedObjectsForUnit({
      result,
      operatorPins: { S38_Y: { object_id: RECORDED_OID } },
    })
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ provenance: 'recorded', name: 'S38_X' })
  })

  it('skips key-pairing when check_results evidence.observed is a string', () => {
    expect(derivedObjectsForUnit({
      result: { check_results: [{ evidence: { observed: `copyOid ${INFERRED_OID} copyName ${INFERRED_NAME}` } }] },
    })).toEqual([])
  })

  it('inherits from a scenario-NN prefix sibling when the authoring id key is absent', () => {
    expect(derivedObjectsForUnit({
      result: {},
      unitId: CONSUMPTION_ID,
      siblingResults: { 'scenario-10--Web-Report--authoring': inferredObservedResult() },
    })).toMatchObject([{ name: INFERRED_NAME, object_id: INFERRED_OID, provenance: 'inferred' }])
  })

  it('passes operator pin source_oid and kind through', () => {
    expect(derivedObjectsForUnit({
      operatorPins: {
        S38_Y: { object_id: OPERATOR_OID, source_oid: SOURCE_OID, kind: 'overwrite' },
      },
    })).toMatchObject([{
      name: 'S38_Y',
      object_id: OPERATOR_OID,
      kind: 'overwrite',
      source_object_id: SOURCE_OID,
      provenance: 'operator',
    }])
  })

  it('never throws on missing or malformed arguments', () => {
    expect(derivedObjectsForUnit()).toEqual([])
    expect(derivedObjectsForUnit({ result: null, siblingResults: 'nope', operatorPins: 3, unitId: 1, env: null })).toEqual([])
  })
})
