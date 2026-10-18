// Read failures are classified, never collapsed into an empty success.
export const readStatusOf = error => ([401, 403].includes(error?.status) ? 'denied' : 'failed')

export const readError = error => ({ status: Number.isInteger(error?.status) ? error.status : null,
  code: typeof error?.type === 'string' ? error.type : 'READ_FAILURE' })
