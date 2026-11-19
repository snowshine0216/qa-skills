// Shot fixtures: tiny real PNG bytes, a screenshot-mismatch case with Spectre evidence,
// and the run.json gather.spectre records the renderer reads reasons from.
import { createHash } from 'node:crypto'
import { makeCase } from './synthetic.mjs'

// A real 1×1 PNG (67 bytes).
export const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
export const PNG_URI = `data:image/png;base64,${PNG_1X1.toString('base64')}`
export const SPECTRE = 'http://spectre.test:3000/projects/wdio_ci/suites/grid-suite/runs/42'
const sha = (b) => createHash('sha256').update(b).digest('hex')

const shotEvidence = (dir, testId) => [
  { kind: 'spectre-run', path: 'evidence/_spectre/run-42.html', url: `${SPECTRE}#test_${testId}`, sha256: 'a'.repeat(64) },
  ...['baseline', 'test', 'diff'].map((role) => ({ kind: `spectre-${role}`, path: `${dir}/${role}.png`, url: `http://spectre.test:3000/media/${role}${testId}`, sha256: sha(PNG_1X1) })),
]

/** A case with the screenshot-mismatch signal and `shots` complete Spectre sets. */
export const shotCase = ({ job = 'Shot_WDIO', n = 7, tcId = 'TC3001', signature = 'abab1212', shots = 1, over = {} } = {}) => {
  const base = makeCase({ job, n, tcId, title: `${tcId} grid`, signature })
  const evidence = Array.from({ length: shots }, (_, k) => shotEvidence(`evidence/${tcId}/spectre${k ? `/shot-${k + 1}` : ''}`, 900 + k)).flat()
  return { ...base, signals: [{ id: 'screenshot-mismatch', evidence: 'console:L30' }], evidence, ...over }
}

/** path → bytes for every image of the given cases. */
export const imagesOf = (cases, bytes = PNG_1X1) =>
  Object.fromEntries(cases.flatMap((c) => c.evidence.filter((e) => /^spectre-(baseline|test|diff)$/.test(e.kind)).map((e) => [e.path, bytes])))

// JPEG copies made at gather (lib/media/downscale.mjs): distinct bytes per kind so a test
// can tell which one was embedded.
export const JPEG_THUMB = Buffer.from('ffd8ffe000104a46494600', 'hex')
export const JPEG_VIEW = Buffer.from('ffd8ffe000104a46494601', 'hex')
export const THUMB_URI = `data:image/jpeg;base64,${JPEG_THUMB.toString('base64')}`
export const VIEW_URI = `data:image/jpeg;base64,${JPEG_VIEW.toString('base64')}`

/** path → bytes for the `<name>.thumb.jpg` / `<name>.view.jpg` copies of every image (kinds to include). */
export const copiesOf = (cases, kinds = ['thumb', 'view']) =>
  Object.fromEntries(cases.flatMap((c) => c.evidence.filter((e) => /^spectre-(baseline|test|diff)$/.test(e.kind)).flatMap((e) =>
    kinds.map((kind) => [e.path.replace(/\.png$/, `.${kind}.jpg`), kind === 'thumb' ? JPEG_THUMB : JPEG_VIEW]))))
