import type { PearlChainPlan, Routepoint, StageCuttingOptions } from '../types/tour'
import { assertUniquePoints, estimatedRoadKm } from './geo'
import { getCurrentStreetRoute, streetLegKey, STREET_ROUTING_PROFILES } from './streetRouting'
import type { PearlChainStreetRouting } from '../types/tour'
import { timeMinutes } from './sunset'

export interface DaySlice {
  dayNumber: number
  points: Routepoint[]
  start: Routepoint
  end: Routepoint
  distanceKm: number
  drivingMinutes: number
  routedLegs: number
  estimatedLegs: number
  stopMinutes: number
  arrivalMinutes: number
  daylightBufferMinutes: number
  warnings: string[]
}

export function expandRoundtrip(points: Routepoint[], enabled: boolean) {
  if (!enabled || !points.length) return points
  const start = points[0]!
  return [...points, { ...start, id: `${start.id}::roundtrip`, name: `${start.name} · Rückkehr` }]
}

export function reversePearlChain(plan: PearlChainPlan): PearlChainPlan {
  const pointIds = plan.roundtripToStart && plan.pointIds.length > 1
    ? [plan.pointIds[0]!, ...plan.pointIds.slice(1).reverse()]
    : [...plan.pointIds].reverse()
  const next: PearlChainPlan = { ...plan, pointIds, cutAfterPointIds: [] }
  if (pointIds.length) next.startPointId = pointIds[0]!
  else delete next.startPointId
  if (plan.roundtripToStart) delete next.endPointId
  else if (plan.startPointId && plan.startPointId !== pointIds[0]) next.endPointId = plan.startPointId
  else delete next.endPointId
  return next
}

export function validateCuttingOptions(options: StageCuttingOptions) {
  if (!['distance', 'drivingTime'].includes(options.mode)) throw new Error('Bitte Kilometer oder Fahrzeit als Schnitt-Richtwert wählen.')
  if (!Number.isFinite(options.averageSpeedKmh) || options.averageSpeedKmh <= 0) throw new Error('Die Durchschnittsgeschwindigkeit muss größer als 0 sein.')
  if (!Number.isFinite(options.maxKm) || options.maxKm < 0 || !Number.isFinite(options.maxDrivingMinutes) || options.maxDrivingMinutes < 0) throw new Error('Kilometer- und Fahrzeit-Richtwerte müssen endliche, nichtnegative Zahlen sein.')
  if (options.mode === 'distance' && (!Number.isFinite(options.maxKm) || options.maxKm <= 0)) throw new Error('Maximale Kilometer pro Tag müssen größer als 0 sein.')
  if (options.mode === 'drivingTime' && (!Number.isFinite(options.maxDrivingMinutes) || options.maxDrivingMinutes <= 0)) throw new Error('Maximale Fahrzeit muss größer als 0 sein.')
  const departure = timeMinutes(options.departureTime)
  const sunset = timeMinutes(options.sunsetTime)
  if (departure === undefined || sunset === undefined) throw new Error('Gültige Abfahrts- und Sonnenuntergangszeit angeben.')
  if (!Number.isFinite(options.sunsetBufferMinutes) || options.sunsetBufferMinutes < 0) throw new Error('Der Sonnenuntergangs-Puffer darf nicht negativ sein.')
  if (sunset - options.sunsetBufferMinutes <= departure) throw new Error('Zwischen Abfahrt und Sonnenuntergang inklusive Wunsch-Puffer muss Fahr-/Aufenthaltszeit verbleiben.')
}

function validatePoints(points: Routepoint[]) {
  assertUniquePoints(points)
  if (points.some((point) => !Number.isFinite(point.stayMinutes) || point.stayMinutes < 0)) throw new Error('Alle Verweildauern müssen nichtnegative Zahlen sein.')
  if (new Set(points.map((point) => point.tripId)).size > 1) throw new Error('Alle Ziele müssen zur selben Reise gehören.')
}

function summarize(points: Routepoint[], from: number, to: number, dayNumber: number, options: StageCuttingOptions, routing?: PearlChainStreetRouting): DaySlice {
  const visits = points.slice(from, to)
  const start = points[Math.max(0, from - 1)]!
  const end = visits[visits.length - 1]!
  let distanceKm = 0
  let drivingMinutes = 0
  let routedLegs = 0
  let estimatedLegs = 0
  // The connecting leg belongs to the next day; the previous endpoint's stay does not.
  for (let index = Math.max(1, from); index < to; index++) {
    const previous = points[index - 1]!, current = points[index]!
    const route = getCurrentStreetRoute(routing, previous, current)
    if (route) {
      distanceKm += route.distanceKm
      drivingMinutes += route.distanceKm / STREET_ROUTING_PROFILES[route.profile].speedKmh * 60
      routedLegs++
    } else {
      const estimate = estimatedRoadKm(previous, current)
      distanceKm += estimate
      const sectionProfile = routing?.legOverrides[streetLegKey(previous.id, current.id)]?.profile
      const speed = sectionProfile ? STREET_ROUTING_PROFILES[sectionProfile].speedKmh : options.averageSpeedKmh
      drivingMinutes += estimate / speed * 60
      estimatedLegs++
    }
  }
  const stopMinutes = visits.reduce((sum, point) => sum + point.stayMinutes, 0)
  const arrivalMinutes = timeMinutes(options.departureTime)! + Math.ceil(drivingMinutes + stopMinutes)
  const daylightBufferMinutes = timeMinutes(options.sunsetTime)! - arrivalMinutes
  const warnings: string[] = []
  const gravelStops = visits.filter((point) => point.roadSurface === 'gravel')
  if (gravelStops.length) warnings.push(`Schotter-/Offroad-Warnung: ${gravelStops.map((point) => point.name).join(', ')}.`)
  if (options.mode === 'distance' && distanceKm > options.maxKm) warnings.push('Kilometer-Richtwert überschritten.')
  if (options.mode === 'drivingTime' && drivingMinutes > options.maxDrivingMinutes) warnings.push('Fahrzeit-Richtwert überschritten.')
  if (daylightBufferMinutes < options.sunsetBufferMinutes) warnings.push('Gewünschter Puffer vor Sonnenuntergang unterschritten.')
  if (daylightBufferMinutes < 30) warnings.push(daylightBufferMinutes <= 0 ? 'Ankunft bei oder nach Sonnenuntergang!' : 'Weniger als 30 Minuten Tageslicht-Puffer!')
  return { dayNumber, points: visits, start, end, distanceKm, drivingMinutes, routedLegs, estimatedLegs, stopMinutes, arrivalMinutes, daylightBufferMinutes, warnings }
}

export function previewDays(points: Routepoint[], cutAfterPointIds: string[], options: StageCuttingOptions, routing?: PearlChainStreetRouting) {
  validateCuttingOptions(options)
  validatePoints(points)
  const allowedCuts = new Set(points.slice(0, -1).map((point) => point.id))
  if (new Set(cutAfterPointIds).size !== cutAfterPointIds.length || cutAfterPointIds.some((id) => !allowedCuts.has(id))) {
    throw new Error('Schnittmarken müssen eindeutig zwischen ausgewählten Zielen liegen.')
  }
  const cuts = new Set(cutAfterPointIds)
  const result: DaySlice[] = []
  let from = 0
  points.forEach((point, index) => {
    if (cuts.has(point.id) || index === points.length - 1) {
      result.push(summarize(points, from, index + 1, result.length + 1, options, routing))
      from = index + 1
    }
  })
  return result
}

export function automaticCuts(points: Routepoint[], options: StageCuttingOptions, routing?: PearlChainStreetRouting) {
  validateCuttingOptions(options)
  validatePoints(points)
  const cuts: string[] = []
  let from = 0
  for (let index = 1; index < points.length; index++) {
    const candidate = summarize(points, from, index + 1, 1, options, routing)
    const overLimit = options.mode === 'distance' ? candidate.distanceKm > options.maxKm : candidate.drivingMinutes > options.maxDrivingMinutes
    if (index > 1 && (overLimit || candidate.daylightBufferMinutes < options.sunsetBufferMinutes)) {
      cuts.push(points[index - 1]!.id)
      from = index
    }
  }
  return cuts
}

export function addCalendarDays(date: string, days: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Gültiges Kalenderdatum im Format YYYY-MM-DD angeben.')
  const parsed = new Date(`${date}T12:00:00Z`)
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new Error('Das Kalenderdatum ist ungültig.')
  if (!Number.isSafeInteger(days)) throw new Error('Der Tagesversatz muss eine sichere ganze Zahl sein.')
  parsed.setUTCDate(parsed.getUTCDate() + days)
  if (!Number.isFinite(parsed.getTime()) || parsed.getUTCFullYear() > 9999 || parsed.getUTCFullYear() < 0) throw new Error('Der geplante Tag liegt außerhalb des unterstützten Kalenderbereichs.')
  return parsed.toISOString().slice(0, 10)
}
