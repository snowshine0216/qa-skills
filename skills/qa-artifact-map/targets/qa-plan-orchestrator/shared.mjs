export const CROSS_PHASE = 'cross-phase'
export const REFINE = 'refine'
export const POST_RUN = 'post-run'

export function promptSidecar(relPath) {
  return `${relPath}.prompt.txt`
}
