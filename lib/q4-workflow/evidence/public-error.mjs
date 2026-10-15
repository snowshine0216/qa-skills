// Only exact declared codes may cross public error boundaries.
export const safeErrorCode = (error, codes) => codes.includes(error?.message) ? error.message : 'EXECUTION_OR_STORE_FAILURE'
