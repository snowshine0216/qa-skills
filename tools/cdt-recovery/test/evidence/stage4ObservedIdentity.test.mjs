import { describe, expect, test } from 'vitest'
import { orderAssetSet } from '../../scripts/lib/evidence/stage3Evidence.mjs'
import {
  observedStage4Identity, projectObservedAssetSet,
} from '../../scripts/lib/evidence/stage4ObservedIdentity.mjs'

const INDEX = Object.freeze({ path: '/', sha256: '11'.repeat(32) })
const INVESTIGATION_JS = Object.freeze({ path: '/investigation.js', sha256: '22'.repeat(32) })
const TEST_EVIDENCE_JS = Object.freeze({ path: '/test-evidence.js', sha256: '33'.repeat(32) })
const INVESTIGATION_CSS = Object.freeze({ path: '/investigation.css', sha256: '44'.repeat(32) })
const EXTRA = Object.freeze({ path: '/unrelated-extra.js', sha256: '55'.repeat(32) })
const CHANGED_JS = Object.freeze({ path: '/investigation.js', sha256: '66'.repeat(32) })
const CONFLICT_JS = Object.freeze({ path: '/investigation.js', sha256: '77'.repeat(32) })
const STATIC_SHA = 'aa'.repeat(32)
const snapshot = value => JSON.stringify(value)

const expectedAssetSet = () => Object.freeze({
  index: INDEX,
  scripts: Object.freeze([{ ...INVESTIGATION_JS }, { ...TEST_EVIDENCE_JS }]),
  styles: Object.freeze([{ ...INVESTIGATION_CSS }]),
})

const completeObserved = () => ({
  index: { ...INDEX },
  scripts: [{ ...INVESTIGATION_JS }, { ...TEST_EVIDENCE_JS }],
  styles: [{ ...INVESTIGATION_CSS }],
})

function assertUnmutated(observed, expected, observedSnap, expectedSnap) {
  expect(snapshot(observed)).toBe(observedSnap)
  expect(snapshot(expected)).toBe(expectedSnap)
}

function assertProjected(observed, expected, actual) {
  const observedSnap = snapshot(observed)
  const expectedSnap = snapshot(expected)
  const projected = projectObservedAssetSet(observed, expected)
  const identity = observedStage4Identity(
    [{ servedAssets: observed, manager: { snapshotId: 'snap-1', bundleVersion: 'bundle-1', reviewRevision: 3 } }],
    STATIC_SHA, { assetSet: expected },
  )
  assertUnmutated(observed, expected, observedSnap, expectedSnap)
  expect(projected).toEqual(actual)
  expect(identity.assetSet).toEqual(actual)
}

describe('stage 4 observed identity', () => {
  test('observed asset projection never fills missing observed assets from expected identity', () => {
    const expected = expectedAssetSet()
    const complete = orderAssetSet(completeObserved())
    const cases = [
      ['absent observed set', undefined, undefined],
      ['absent observed null', null, null],
      ['absent index', {
        scripts: [{ ...INVESTIGATION_JS }, { ...TEST_EVIDENCE_JS }],
        styles: [{ ...INVESTIGATION_CSS }],
      }, orderAssetSet({
        scripts: [{ ...INVESTIGATION_JS }, { ...TEST_EVIDENCE_JS }],
        styles: [{ ...INVESTIGATION_CSS }],
      })],
      ['missing expected script', {
        index: { ...INDEX },
        scripts: [{ ...INVESTIGATION_JS }],
        styles: [{ ...INVESTIGATION_CSS }],
      }, orderAssetSet({
        index: { ...INDEX },
        scripts: [{ ...INVESTIGATION_JS }],
        styles: [{ ...INVESTIGATION_CSS }],
      })],
      ['missing expected style', {
        index: { ...INDEX },
        scripts: [{ ...INVESTIGATION_JS }, { ...TEST_EVIDENCE_JS }],
        styles: [],
      }, orderAssetSet({
        index: { ...INDEX },
        scripts: [{ ...INVESTIGATION_JS }, { ...TEST_EVIDENCE_JS }],
        styles: [],
      })],
      ['changed observed hash', {
        index: { ...INDEX },
        scripts: [{ ...CHANGED_JS }, { ...TEST_EVIDENCE_JS }],
        styles: [{ ...INVESTIGATION_CSS }],
      }, orderAssetSet({
        index: { ...INDEX },
        scripts: [{ ...CHANGED_JS }, { ...TEST_EVIDENCE_JS }],
        styles: [{ ...INVESTIGATION_CSS }],
      })],
      ['duplicate same-path conflicting hashes', {
        index: { ...INDEX },
        scripts: [{ ...CONFLICT_JS }, { ...INVESTIGATION_JS }, { ...TEST_EVIDENCE_JS }],
        styles: [{ ...INVESTIGATION_CSS }],
      }, orderAssetSet({
        index: { ...INDEX },
        scripts: [{ ...CONFLICT_JS }, { ...INVESTIGATION_JS }, { ...TEST_EVIDENCE_JS }],
        styles: [{ ...INVESTIGATION_CSS }],
      })],
      ['all observed assets plus an unrelated extra asset', {
        index: { ...INDEX },
        scripts: [{ ...INVESTIGATION_JS }, { ...TEST_EVIDENCE_JS }, { ...EXTRA }],
        styles: [{ ...INVESTIGATION_CSS }],
      }, orderAssetSet({
        index: { ...INDEX },
        scripts: [{ ...INVESTIGATION_JS }, { ...TEST_EVIDENCE_JS }, { ...EXTRA }],
        styles: [{ ...INVESTIGATION_CSS }],
      })],
      ['complete identical observed set', completeObserved(), complete],
      ['identical duplicate path and hash', {
        index: { ...INDEX },
        scripts: [{ ...INVESTIGATION_JS }, { ...INVESTIGATION_JS }, { ...TEST_EVIDENCE_JS }],
        styles: [{ ...INVESTIGATION_CSS }],
      }, complete],
    ]
    for (const [label, observed, actual] of cases) {
      assertProjected(observed, expected, actual)
      const projected = projectObservedAssetSet(observed, expected)
      if (actual != null && actual !== complete) expect(projected, label).not.toEqual(complete)
    }
    const extraObserved = {
      index: { ...INDEX },
      scripts: [{ ...INVESTIGATION_JS }, { ...EXTRA }],
      styles: [{ ...INVESTIGATION_CSS }],
    }
    const extraSnap = snapshot(extraObserved)
    expect(projectObservedAssetSet(extraObserved, undefined)).toEqual(orderAssetSet(extraObserved))
    expect(projectObservedAssetSet(extraObserved, null)).toEqual(orderAssetSet(extraObserved))
    expect(snapshot(extraObserved)).toBe(extraSnap)
  })
})
