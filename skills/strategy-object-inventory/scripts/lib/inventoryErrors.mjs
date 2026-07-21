export class InventoryStoreError extends Error {
  constructor(code, message, context = {}, options = {}) {
    super(`${code}: ${message}`, options)
    // Identity is assigned AFTER the context spread: context is caller-supplied and may
    // legitimately carry another error's `code`/`name`/`message` (e.g. `rollbackCause`
    // details), which must never rewrite this error's own identity — downstream dispatch
    // is `err.code === '...'`.
    Object.assign(this, context, { name: 'InventoryStoreError', code, message: this.message })
  }
}

export const inventoryError = (code, message, context = {}, options = {}) => new InventoryStoreError(code, message, context, options)
