function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
export function object(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`${label}: Objekt erforderlich.`)
  return value
}
export function textValue(value: unknown, label: string, nonempty = false) {
  if (typeof value !== 'string' || (nonempty && !value.trim())) throw new Error(`${label}: ${nonempty ? 'nicht leerer ' : ''}Text erforderlich.`)
  return value
}
export function numberValue(value: unknown, label: string, minimum = -Infinity) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum) throw new Error(`${label}: endliche Zahl${minimum === -Infinity ? '' : ` ≥ ${minimum}`} erforderlich.`)
  return value
}
export function list(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${label}: Array erforderlich.`)
  return value
}
export function timestamp(value: unknown, label: string) {
  const result = textValue(value, label, true)
  if (!/^\d{4}-\d{2}-\d{2}T/.test(result) || !Number.isFinite(Date.parse(result))) throw new Error(`${label}: ISO-Zeitstempel erforderlich.`)
  return result
}
