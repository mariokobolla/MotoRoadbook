import type { Accommodation, DayRules, PauseKind, Routepoint, Stage } from '../types/tour'
import { haversineKm, validCoordinates, type Coordinates } from './geo'
import { calculateArrival, timeMinutes } from './sunset'
import { interpolatePosition, longitudeDelta } from './offlineProjection'
import { object, textValue } from './validation'

export const pauseLabels: Record<PauseKind, string> = { coffee: 'Kaffee / Bistro', lunch: 'Mittag', afternoon: 'Nachmittag' }
export const pauseKinds: PauseKind[] = ['coffee', 'lunch', 'afternoon']
export function defaultDayRules(): DayRules { return { latestArrival: '18:00', pauseTimes: { coffee: '10:00', lunch: '12:00', afternoon: '14:00' }, eveningFuelStop: true } }
export function parseDayRules(value: unknown): DayRules {
  const row = object(value, 'Tagesregeln'), times = object(row.pauseTimes, 'Pausenzeiten')
  const time = (value: unknown) => { const result = textValue(value, 'Uhrzeit'); if (timeMinutes(result) === undefined) throw new Error('Tagesregeln: Uhrzeit im Format HH:mm erforderlich.'); return result }
  if (typeof row.eveningFuelStop !== 'boolean') throw new Error('Abend-Tankstopp muss true oder false sein.')
  const result = { latestArrival: time(row.latestArrival), pauseTimes: { coffee: time(times.coffee), lunch: time(times.lunch), afternoon: time(times.afternoon) }, eveningFuelStop: row.eveningFuelStop }
  if (!(timeMinutes(result.pauseTimes.coffee)! < timeMinutes(result.pauseTimes.lunch)! && timeMinutes(result.pauseTimes.lunch)! < timeMinutes(result.pauseTimes.afternoon)!)) throw new Error('Pausenzeiten müssen aufsteigend sein: Kaffee vor Mittag vor Nachmittag.')
  return result
}
export interface PauseAnchor {
  kind: PauseKind
  time: string
  reason?: string
  position?: Coordinates
  insertBeforePointId?: string
  atStop?: string
}
type Edge = { from: Coordinates; to: Coordinates; start: number; length: number }
function geometry(segments: Coordinates[][]) {
  const edges: Edge[] = []
  let length = 0
  for (const segment of segments) {
    if (segment.some((point) => !validCoordinates(point))) throw new Error('Ungültige Koordinaten in der Etappengeometrie.')
    for (let index = 1; index < segment.length; index++) {
      const from = segment[index - 1]!, to = segment[index]!, distance = haversineKm(from, to)
      edges.push({ from, to, start: length, length: distance }); length += distance
    }
  }
  function positionAt(distance: number): Coordinates | undefined {
    const edge = edges.find((edge) => edge.length > 0 && distance <= edge.start + edge.length + 1e-8) ?? edges.at(-1)
    if (!edge) return segments[0]?.[0]
    return interpolatePosition(edge.from, edge.to, edge.length ? Math.max(0, Math.min(1, (distance - edge.start) / edge.length)) : 0)
  }
  function nearest(point: Coordinates, minimum: number) {
    let best: { distance: number; offset: number } | undefined
    for (const edge of edges) {
      if (edge.start + edge.length < minimum) continue
      const cos = Math.max(0.0001, Math.cos(point.lat * Math.PI / 180))
      const dx = longitudeDelta(edge.to.lon - edge.from.lon) * cos, dy = edge.to.lat - edge.from.lat
      const x = longitudeDelta(point.lon - edge.from.lon) * cos, y = point.lat - edge.from.lat
      const floor = edge.length ? Math.max(0, (minimum - edge.start) / edge.length) : 0
      const fraction = Math.max(floor, Math.min(1, dx * dx + dy * dy ? (x * dx + y * dy) / (dx * dx + dy * dy) : 0))
      const offset = haversineKm(point, interpolatePosition(edge.from, edge.to, fraction)), distance = edge.start + edge.length * fraction
      if (!best || offset < best.offset) best = { distance, offset }
    }
    return best
  }
  return { length, positionAt, nearest }
}
function stayPosition(stay: Accommodation | undefined): Coordinates | undefined {
  if (stay?.lat === undefined || stay.lon === undefined || !validCoordinates({ lat: stay.lat, lon: stay.lon })) return undefined
  return { lat: stay.lat, lon: stay.lon }
}
export function buildDaySchedule(stage: Stage, routepoints: Routepoint[], accommodations: Accommodation[]) {
  const rules = parseDayRules(stage.dayRules ?? defaultDayRules())
  const arrival = calculateArrival(stage, routepoints)
  const end = stayPosition(accommodations.find((stay) => stay.id === stage.endAccommodationId && stay.tripId === stage.tripId))
  const fuelPosition = rules.eveningFuelStop ? end : undefined
  if (arrival.status === 'unavailable') return { status: 'unavailable' as const, reason: arrival.reason, anchors: [] as PauseAnchor[], fuelPosition }
  const latest = timeMinutes(rules.latestArrival)!, departure = timeMinutes(stage.departureTime)!
  const stops = stage.routepointIds.map((id) => routepoints.find((point) => point.id === id && point.tripId === stage.tripId)!)
  const start = stayPosition(accommodations.find((stay) => stay.id === stage.startAccommodationId && stay.tripId === stage.tripId))
  let issue = ''
  if (stage.type === 'rest' || stage.type === 'ferry') issue = 'Bei Ruhe-/Fährtagen wird keine Fahrposition aus einer Straßen-Durchschnittsgeschwindigkeit abgeleitet.'
  else if ((!stage.importedTrack || stage.importedTrack.partial) && (!start || !end)) issue = 'Ohne vollständige Spur werden gültige GPS-Koordinaten von Start- und Ziel-Unterkunft benötigt.'
  const path = geometry(stage.importedTrack && !stage.importedTrack.partial ? stage.importedTrack.segments : [[...(start ? [start] : []), ...stops, ...(end ? [end] : [])]])
  if (!path.length) issue ||= 'Die Geometrie hat keine auswertbare Fahrstrecke.'
  const distances: number[] = []
  if (!issue) {
    let previous = 0
    for (const point of stops) {
      const nearest = path.nearest(point, previous)
      if (!nearest || nearest.offset > 5) { issue = 'Ein Etappenziel liegt mehr als 5 km abseits der geordneten GPX-/Streckengeometrie. Zuordnung prüfen; keine verlässlichen Pausen-Koordinaten.'; break }
      distances.push(nearest.distance); previous = nearest.distance
    }
  }
  const anchors: PauseAnchor[] = pauseKinds.map((kind) => {
    const anchor: PauseAnchor = { kind, time: rules.pauseTimes[kind] }, minute = timeMinutes(anchor.time)!
    if (minute < departure) return { ...anchor, reason: 'Vor der geplanten Abfahrt.' }
    if (minute > arrival.arrivalMinutes) return { ...anchor, reason: 'Nach der geplanten Ankunft; keine zusätzliche Pause vorgeschlagen.' }
    if (issue) return { ...anchor, reason: issue }
    let stopped = 0, distance = 0
    for (let index = 0; index < stops.length; index++) {
      const point = stops[index]!, along = distances[index]!
      const reachedAt = departure + arrival.drivingMinutes * along / path.length + stopped
      if (minute < reachedAt) { anchor.insertBeforePointId = point.id; break }
      if (minute <= reachedAt + point.stayMinutes) {
        return { ...anchor, position: { lat: point.lat, lon: point.lon }, atStop: point.name, insertBeforePointId: point.id }
      }
      stopped += point.stayMinutes; distance = along
    }
    const progress = arrival.drivingMinutes ? (minute - departure - stopped) / arrival.drivingMinutes : 0
    const position = path.positionAt(Math.max(distance, Math.min(path.length, progress * path.length)))
    return position ? { ...anchor, position } : { ...anchor, reason: 'Keine auswertbare Position.' }
  })
  return {
    status: 'available' as const, arrivalMinutes: arrival.arrivalMinutes, lateMinutes: Math.max(0, arrival.arrivalMinutes - latest),
    anchors, fuelPosition, geometryIssue: issue,
    geometryNote: stage.importedTrack && !stage.importedTrack.partial ? 'Spur-Interpolation; Stopps werden näherungsweise in Etappenreihenfolge auf die Spur projiziert. Segmentlücken enthalten keine geschätzte Fahrtzeit.' : 'Interpolation entlang der Unterkunfts-/Zielkette. Fahrzeit proportional zur geplanten Etappen-Distanz, keine vollständige Straßenberechnung.',
  }
}
