import { wilson } from './wilson.mjs'
export function halfEven(value, digits = 1) {
  if (!Number.isFinite(value) || !Number.isInteger(digits) || digits < 0 || digits > 12) throw new Error('INVALID_ROUNDING')
  const negative = value < 0, [coefficient, exponent = '0'] = Math.abs(value).toString().split('e')
  const [whole, fraction = ''] = coefficient.split('.')
  const shift = Number(exponent) - fraction.length + digits
  const integer = BigInt(whole + fraction)
  const divisor = 10n ** BigInt(Math.max(0, -shift))
  const quotient = shift >= 0 ? integer * 10n ** BigInt(shift) : integer / divisor
  const remainder = shift >= 0 ? 0n : integer % divisor
  const rounded = quotient + (remainder * 2n > divisor || (remainder * 2n === divisor && quotient % 2n === 1n) ? 1n : 0n)
  const text = rounded.toString().padStart(digits + 1, '0')
  return `${negative && rounded !== 0n ? '-' : ''}${digits ? `${text.slice(0, -digits)}.${text.slice(-digits)}` : text}`
}
function ratioText(k, n, digits, scale = 1n) {
  const numerator = BigInt(k) * scale * 10n ** BigInt(digits), denominator = BigInt(n)
  const quotient = numerator / denominator, remainder = numerator % denominator
  const rounded = quotient + (remainder * 2n > denominator || (remainder * 2n === denominator && quotient % 2n === 1n) ? 1n : 0n)
  const text = rounded.toString().padStart(digits + 1, '0')
  return digits ? `${text.slice(0, -digits)}.${text.slice(-digits)}` : text
}
export function rateMeasure(k, n) {
  const interval = wilson(k, n)
  if (!n) return { k, n, rate: null, display: 'Unavailable', interval: null }
  return { k, n, rate: Number(ratioText(k, n, 6)), display: `${ratioText(k, n, 1, 100n)}%`,
    interval: { z: interval.z, lower: Number(halfEven(interval.lower, 6)), upper: Number(halfEven(interval.upper, 6)),
      display: `${halfEven(interval.lower * 100, 1)}–${halfEven(interval.upper * 100, 1)}%` } }
}
