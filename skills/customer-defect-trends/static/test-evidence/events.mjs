import { loadTestMatrix as readMatrix } from '../api.js'
import { transitionTestMatrix } from './state.mjs'

function matrixOf(state) {
  return state.testMatrix ?? {
    generation: 0, matrix: null, context: null, requestedContext: null, unavailableReason: null,
  }
}

function releaseOf(ctx, activator) {
  return activator?.getAttribute('data-matrix-release')
    || ctx.getState().investigation?.packet?.source?.release
    || ctx.getState().featureRelease
    || null
}

function commitMatrix(ctx, event) {
  const current = ctx.getState()
  ctx.setState({
    ...current,
    testMatrix: transitionTestMatrix(matrixOf(current), event),
  })
  ctx.paint()
}

export function attachTestEvidenceEvents(ctx) {
  ctx.app.addEventListener('click', (event) => {
    if (event.target.closest?.('[data-matrix-close]')) {
      commitMatrix(ctx, { type: 'close' })
      return
    }
    const open = event.target.closest?.('[data-open-test-matrix]')
    if (open) void openTestMatrix(ctx, open)
  })
}

export async function openTestMatrix(ctx, activator) {
  const generation = (matrixOf(ctx.getState()).generation ?? 0) + 1
  const release = releaseOf(ctx, activator)
  commitMatrix(ctx, { type: 'request', generation, context: { featureRelease: release } })
  try {
    const { body } = await readMatrix({ release })
    commitMatrix(ctx, { type: 'ready', generation, context: body.context, matrix: body })
  } catch (error) {
    commitMatrix(ctx, {
      type: 'unavailable', generation, context: { featureRelease: release },
      reason: error?.message ?? 'unavailable', matrix: { cells: [] },
    })
  }
}

export function ensureTestEvidenceStyles() {
  if (document.querySelector('[data-test-matrix-css]')) return
  const style = document.createElement('style')
  style.dataset.testMatrixCss = ''
  style.textContent = '[data-page="manager"][data-view="changes"]{overflow-x:hidden}'
  document.head.appendChild(style)
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = '/test-evidence/matrix.css'
  document.head.appendChild(link)
}
