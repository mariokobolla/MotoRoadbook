import type { Routepoint } from '../types/tour'

export type Coordinates = Pick<Routepoint, 'lat' | 'lon'>
export const ROAD_DISTANCE_FACTOR = 1.35

export function validCoordinates(point: Coordinates) {
  return Number.isFinite(point.lat) && point.lat >= -90 && point.lat <= 90 &&
    Number.isFinite(point.lon) && point.lon >= -180 && point.lon <= 180
}

export function mapsCheckUrl(point: Coordinates) {
  if (!validCoordinates(point)) throw new Error('Ungültige GPS-Koordinaten für den Maps-Check.')
  return `https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lon}&hl=de`
}

export function haversineKm(from: Coordinates, to: Coordinates) {
  if (!validCoordinates(from) || !validCoordinates(to)) throw new Error('Breitengrad muss zwischen -90 und 90, Längengrad zwischen -180 und 180 liegen.')
  const radians = (value: number) => value * Math.PI / 180
  const a = Math.sin(radians(to.lat - from.lat) / 2) ** 2 +
    Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(radians(to.lon - from.lon) / 2) ** 2
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, a))))
}

export function estimatedRoadKm(from: Coordinates, to: Coordinates) {
  return haversineKm(from, to) * ROAD_DISTANCE_FACTOR
}

export function trackDistanceKm(segments: readonly (readonly Coordinates[])[]) {
  let distance = 0
  for (const segment of segments) {
    for (let index = 0; index < segment.length; index++) {
      if (!validCoordinates(segment[index]!)) throw new Error('Die Spur enthält ungültige GPS-Koordinaten.')
      if (index) distance += haversineKm(segment[index - 1]!, segment[index]!)
    }
  }
  return distance
}

export function assertUniquePoints(points: Routepoint[]) {
  if (new Set(points.map((point) => point.id)).size !== points.length) throw new Error('Jedes Ziel darf in der Perlenkette nur einmal vorkommen.')
  if (points.some((point) => !validCoordinates(point))) throw new Error('Die Perlenkette enthält ungültige GPS-Koordinaten.')
}

export function nearestNeighbor(points: Routepoint[], startId?: string, endId?: string) {
  assertUniquePoints(points)
  if (!points.length && !startId && !endId) return []
  const start = points.find((point) => point.id === (startId ?? points[0]?.id))
  const end = endId ? points.find((point) => point.id === endId) : undefined
  if (!start || (endId && !end)) throw new Error('Start und Ziel müssen ausgewählte Punkte der Perlenkette sein.')
  if (end?.id === start.id) throw new Error('Start und festes Ziel müssen verschiedene Punkte sein.')
  const remaining = points.filter((point) => point.id !== start.id && point.id !== end?.id)
  const result = [start]
  while (remaining.length) {
    const current = result[result.length - 1]!
    let bestIndex = 0
    let bestDistance = Infinity
    remaining.forEach((point, index) => {
      const distance = haversineKm(current, point)
      if (distance < bestDistance) { bestDistance = distance; bestIndex = index }
    })
    result.push(remaining.splice(bestIndex, 1)[0]!)
  }
  if (end) result.push(end)
  return result
}
