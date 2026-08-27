export class PrError extends Error {
  constructor(message) {
    super(message)
    this.name = 'PrError'
  }
}
