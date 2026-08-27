export class LocalRunError extends Error {
  constructor(message) {
    super(message)
    this.name = 'LocalRunError'
  }
}
