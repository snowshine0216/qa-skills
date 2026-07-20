export class InventoryStoreError extends Error {
  constructor(code, message, context = {}, options = {}) {
    super(`${code}: ${message}`, options)
    this.name = 'InventoryStoreError'
    this.code = code
    Object.assign(this, context)
  }
}

export const inventoryError = (code, message, context = {}, options = {}) => new InventoryStoreError(code, message, context, options)
