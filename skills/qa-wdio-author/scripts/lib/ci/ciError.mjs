export class CiError extends Error {
  constructor(message) {
    super(message)
    this.name = 'CiError'
  }
}
