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

export function stageAccommodationConnections(start: Coordinates | undefined, points: readonly Coordinates[], end: Coordinates | undefined): Coordinates[][] {
  const first = points[0], last = points[points.length - 1]
  const pairs: (Coordinates | undefined)[][] = points.length ? [[start, first], [last, end]] : [[start, end]]
  return pairs.flatMap(([from, to]) => from && to && validCoordinates(from) && validCoordinates(to) && (from.lat !== to.lat || from.lon !== to.lon) ? [[from, to]] : [])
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

export function insertCheapest(points: Routepoint[], point: Routepoint, options: { startPointId?: string; endPointId?: string; roundtrip?: boolean } = {}) {
  assertUniquePoints(points)
  if (!validCoordinates(point)) throw new Error('Das neue Ziel enthält ungültige GPS-Koordinaten.')
  if (points.some((item) => item.id === point.id)) throw new Error('Dieses Ziel ist bereits in der Perlenkette.')
  if (!points.length) return [point]
  const startIndex = options.startPointId ? points.findIndex((item) => item.id === options.startPointId) : 0
  const endIndex = options.endPointId ? points.findIndex((item) => item.id === options.endPointId) : -1
  if (startIndex < 0 || options.endPointId && endIndex < 0) throw new Error('Start und festes Ziel müssen ausgewählte Punkte sein.')
  const candidates: { index: number; cost: number }[] = []
  for (let index = startIndex + 1; index <= (endIndex >= 0 ? endIndex : points.length); index++) {
    const from = points[index - 1]!
    const to = index < points.length ? points[index]! : options.roundtrip ? points[startIndex]! : undefined
    const cost = to
      ? haversineKm(from, point) + haversineKm(point, to) - haversineKm(from, to)
      : haversineKm(from, point)
    candidates.push({ index, cost })
  }
  const best = candidates.reduce((selected, candidate) => candidate.cost < selected.cost ? candidate : selected)
  return [...points.slice(0, best.index), point, ...points.slice(best.index)]
}

export function movePointAfter(points: Routepoint[], pointId: string, predecessorId?: string) {
  const from = points.findIndex((point) => point.id === pointId)
  const predecessor = predecessorId === undefined ? -1 : points.findIndex((point) => point.id === predecessorId)
  if (from < 0 || predecessorId !== undefined && predecessor < 0) throw new Error('Ziel und Vorgänger müssen in der Perlenkette liegen.')
  if (pointId === predecessorId) return [...points]
  const next = [...points]
  const [point] = next.splice(from, 1)
  const insertAt = predecessorId === undefined ? 0 : next.findIndex((item) => item.id === predecessorId) + 1
  next.splice(insertAt, 0, point!)
  return next
}

export function sortPointsAlongCorridor(points: Routepoint[], path: readonly Coordinates[], corridorKm: number) {
  if (path.length < 2 || path.some((point) => !validCoordinates(point))) throw new Error('Die gezeichnete Runde braucht mindestens zwei gültige GPS-Punkte.')
  if (!Number.isFinite(corridorKm) || corridorKm <= 0) throw new Error('Der Magnet-Korridor muss größer als 0 km sein.')
  assertUniquePoints(points)
  const referenceLat = path.reduce((sum, point) => sum + point.lat, 0) / path.length
  const xScale = 111.32 * Math.cos(referenceLat * Math.PI / 180)
  const xy = (point: Coordinates) => ({ x: point.lon * xScale, y: point.lat * 110.574 })
  const projectedPath = path.map(xy)
  const cumulative = [0]
  for (let index = 1; index < projectedPath.length; index++) {
    const previous = projectedPath[index - 1]!, current = projectedPath[index]!
    cumulative.push(cumulative[index - 1]! + Math.hypot(current.x - previous.x, current.y - previous.y))
  }
  const matches: { point: Routepoint; along: number; index: number }[] = []
  points.forEach((point, index) => {
    if (!validCoordinates(point)) return
    const target = xy(point)
    let nearestDistance = Infinity
    let along = 0
    for (let segment = 0; segment < projectedPath.length - 1; segment++) {
      const start = projectedPath[segment]!, end = projectedPath[segment + 1]!
      const dx = end.x - start.x, dy = end.y - start.y
      const lengthSquared = dx * dx + dy * dy
      const fraction = lengthSquared ? Math.max(0, Math.min(1, ((target.x - start.x) * dx + (target.y - start.y) * dy) / lengthSquared)) : 0
      const projectedX = start.x + fraction * dx, projectedY = start.y + fraction * dy
      const distance = Math.hypot(target.x - projectedX, target.y - projectedY)
      if (distance < nearestDistance) {
        nearestDistance = distance
        along = cumulative[segment]! + fraction * Math.sqrt(lengthSquared)
      }
    }
    if (nearestDistance <= corridorKm) matches.push({ point, along, index })
  })
  return matches.sort((a, b) => a.along - b.along || a.index - b.index).map(({ point }) => point)
}

export function isRoutepointDimmed(point: Routepoint, selectedIds: ReadonlySet<string>) {
  return point.status === 'parked' || !selectedIds.has(point.id)
}
