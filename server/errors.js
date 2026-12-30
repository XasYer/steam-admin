export class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function check(value, message, status = 400) {
  if (!value) throw new Problem(status, message)
}

export function requireConfirmation(actual, expected) {
  check(typeof actual === 'string' && actual === expected, '请重新核对确认内容')
}

export function bounded(value, min, max, fallback) {
  const n = Number(value)
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback
}
