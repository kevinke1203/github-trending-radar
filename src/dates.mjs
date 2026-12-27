const dayMs = 86_400_000

export function assertDay(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) {
    throw new Error("Invalid calendar date: " + day)
  }
}

export function beijingDay(ms = Date.now()) {
  return new Date(ms + 8 * 3_600_000).toISOString().slice(0, 10)
}

export function shift(day, n) {
  assertDay(day)
  return new Date(Date.parse(day) + n * dayMs).toISOString().slice(0, 10)
}
