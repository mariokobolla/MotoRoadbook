import { validCoordinates, type Coordinates } from './geo'

const KM_PER_DEGREE = Math.PI * 6371.0088 / 180
export function longitudeDelta(value: number) { return ((value + 180) % 360 + 360) % 360 - 180 }
export function interpolatePosition(from: Coordinates, to: Coordinates, fraction: number): Coordinates {
  if (!validCoordinates(from) || !validCoordinates(to) || !Number.isFinite(fraction) || fraction < 0 || fraction > 1) throw new Error('Ungültige Koordinaten oder Interpolationsposition.')
  return { lat: from.lat + (to.lat - from.lat) * fraction, lon: longitudeDelta(from.lon + longitudeDelta(to.lon - from.lon) * fraction) }
}
export function createOfflineProjection(points: readonly Coordinates[], width = 800, height = 480, padding = 48, focus?: Coordinates) {
  if (!points.length || points.some((point) => !validCoordinates(point))) throw new Error('Für die Skizze sind gültige GPS-Koordinaten erforderlich.')
  if (![width, height, padding].every(Number.isFinite) || padding < 0 || width <= padding * 2 || height <= padding * 2) throw new Error('Ungültige SVG-Abmessungen.')
  const longitudes = points.map((point) => ((point.lon % 360) + 360) % 360).sort((a, b) => a - b)
  let gap = -1, start = longitudes[0]!
  for (let index = 0; index < longitudes.length; index++) {
    const next = index + 1 < longitudes.length ? longitudes[index + 1]! : longitudes[0]! + 360
    if (next - longitudes[index]! > gap) { gap = next - longitudes[index]!; start = next % 360 }
  }
  const unwrap = (lon: number) => start + ((lon - start) % 360 + 360) % 360
  const south = points.reduce((min, point) => Math.min(min, point.lat), 90), north = points.reduce((max, point) => Math.max(max, point.lat), -90)
  const west = start, east = points.reduce((max, point) => Math.max(max, unwrap(point.lon)), start)
  const latitude = (south + north) / 2, cos = Math.max(0.0001, Math.cos(latitude * Math.PI / 180))
  const center = { lat: focus?.lat ?? latitude, lon: focus ? unwrap(focus.lon) : (west + east) / 2 }
  const spanX = Math.max(2, (east - west) * cos * KM_PER_DEGREE), spanY = Math.max(2, (north - south) * KM_PER_DEGREE)
  const pixelsPerKm = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanY)
  const targetKm = 100 / pixelsPerKm, magnitude = 10 ** Math.floor(Math.log10(targetKm))
  const scaleKm = [5, 2, 1].map((factor) => factor * magnitude).find((value) => value <= targetKm) ?? magnitude
  return {
    width, height, bounds: { west, east, south, north }, center, pixelsPerKm, scaleKm, scalePixels: scaleKm * pixelsPerKm,
    project(point: Coordinates) {
      if (!validCoordinates(point)) throw new Error('Ungültige GPS-Koordinaten.')
      return { x: width / 2 + (unwrap(point.lon) - center.lon) * cos * KM_PER_DEGREE * pixelsPerKm, y: height / 2 - (point.lat - center.lat) * KM_PER_DEGREE * pixelsPerKm }
    },
  }
}
