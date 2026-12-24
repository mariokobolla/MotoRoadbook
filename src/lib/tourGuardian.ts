import type { Accommodation, CountryInfo, Routepoint, Stage } from '../types/tour'
import { canonicalCountryCode } from '../db/countries'
import { haversineKm, validCoordinates, type Coordinates } from './geo'

export type GuardianLevel = 'safe_wz1' | 'approaching_wz3' | 'inside_wz3'
export interface GuardianPosition extends Coordinates { accuracyMeters: number; timestamp: number }
type Vertex = readonly [lat: number, lon: number]
interface CountryZone { code: string; name: string; wz3: boolean; polygon: readonly Vertex[]; borders?: readonly Vertex[] }

// Hand-rounded schematic outlines, not surveyed or administrative borders.
const zones: readonly CountryZone[] = [
  { code: 'CH', name: 'Schweiz', wz3: true, polygon: [[47.59, 7.59], [47.81, 8.57], [47.68, 9.18], [47.52, 9.57], [47.06, 9.53], [46.85, 10.46], [46.54, 10.46], [46.39, 9.57], [45.83, 9.03], [46.10, 8.46], [45.98, 7.87], [46.42, 6.81], [46.12, 5.96], [46.83, 6.13], [47.37, 7.02]], borders: [[47.58, 7.60], [47.65, 9.18], [45.84, 9.03]] },
  { code: 'TR', name: 'Türkei', wz3: true, polygon: [[41.73, 26.36], [41.98, 27.01], [41.70, 28.0], [41.25, 29.10], [41.20, 32.0], [42.10, 35.1], [41.50, 41.55], [41.51, 42.82], [41.1, 43.5], [39.78, 44.80], [37.15, 44.78], [36.72, 42.35], [36.92, 38.0], [35.82, 36.0], [36.80, 34.0], [36.10, 32.0], [36.0, 29.0], [36.65, 28.0], [36.7, 27.4], [38.5, 26.2], [40.0, 26.15], [40.72, 26.04]], borders: [[41.72, 26.36], [41.98, 27.01], [41.52, 41.55]] },
  { code: 'GE', name: 'Georgien', wz3: true, polygon: [[43.56, 40.0], [43.25, 41.1], [43.55, 42.0], [42.75, 43.75], [42.5, 44.8], [42.65, 45.7], [41.9, 46.7], [41.05, 46.2], [41.30, 45.1], [41.0, 44.5], [41.35, 43.45], [41.51, 42.82], [41.5, 41.55], [42.0, 41.65]], borders: [[41.52, 41.55], [41.22, 43.80], [42.75, 44.63]] },
  { code: 'GB', name: 'Großbritannien', wz3: true, polygon: [[50.05, -5.72], [51.0, -4.8], [51.4, -3.4], [51.55, -5.3], [52.75, -4.8], [53.45, -3.0], [54.6, -3.7], [54.65, -5.2], [55.6, -4.8], [56.4, -6.2], [58.65, -5.0], [58.65, -3.0], [57.7, -1.7], [56.0, -2.0], [55.8, -2.0], [54.0, -0.1], [52.8, 1.8], [51.0, 1.4], [50.7, -0.8]] },
  { code: 'GB', name: 'Großbritannien (Nordirland)', wz3: true, polygon: [[55.3, -7.0], [55.0, -5.95], [54.1, -5.6], [54.05, -6.25], [54.2, -7.3], [54.5, -8.15], [55.0, -7.4]] },
  { code: 'MA', name: 'Marokko', wz3: true, polygon: [[35.92, -5.40], [35.4, -4.8], [35.1, -2.2], [34.5, -1.75], [32.1, -1.0], [31.0, -3.7], [29.5, -5.0], [28.0, -8.7], [29.0, -10.2], [30.5, -9.8], [32.5, -9.25], [33.7, -7.5], [35.5, -6.0]], borders: [[35.88, -5.35], [35.27, -2.94]] },
  { code: 'RKS', name: 'Kosovo', wz3: true, polygon: [[43.27, 20.80], [43, 21.30], [42.65, 21.77], [42.23, 21.58], [41.85, 20.60], [42.10, 20.55], [42.55, 20.10], [42.84, 20.20], [43.16, 20.58]], borders: [[42.94, 21.23], [42.13, 21.30], [42.16, 20.57]] },
  { code: 'BIH', name: 'Bosnien-Herzegowina', wz3: true, polygon: [[45.24, 15.78], [45.20, 16.20], [45.16, 16.95], [45.15, 17.93], [44.88, 19.15], [44.25, 19.35], [43.60, 19.45], [43.36, 19.20], [42.56, 18.44], [42.91, 17.61], [43.10, 17.30], [43.50, 16.55], [44.10, 16.48], [44.80, 15.74]], borders: [[45.145, 18.01], [45.15, 17.25], [43.12, 17.59], [43.06, 17.68], [42.95, 17.60]] },
  { code: 'MNE', name: 'Montenegro', wz3: true, polygon: [[43.53, 18.45], [43.56, 18.95], [43.15, 19.25], [43, 19.60], [42.60, 20.05], [42.18, 19.37], [41.85, 19.37], [42.10, 19.02], [42.40, 18.52], [42.50, 18.44], [42.56, 18.44]], borders: [[42.49, 18.44], [42.33, 19.40]] },
  { code: 'AL', name: 'Albanien', wz3: true, polygon: [[42.66, 19.65], [42.55, 20.10], [42.10, 20.55], [41.85, 20.60], [41, 20.98], [40.40, 20.99], [39.65, 20.01], [39.82, 19.97], [40.42, 19.26], [41.40, 19.43], [41.85, 19.37], [42.18, 19.37]], borders: [[39.96, 20.36], [40.62, 21.05]] },
  { code: 'SRB', name: 'Serbien', wz3: true, polygon: [[46.18, 18.85], [46.17, 19.65], [46, 20.30], [45.30, 21.55], [44.84, 21.36], [44.66, 22.68], [44.10, 22.65], [43.62, 22.45], [43.15, 23], [42.34, 22.36], [42.23, 21.58], [42.80, 21.50], [43.16, 20.58], [42.84, 20.20], [43, 19.60], [43.53, 19.20], [44.25, 19.35], [44.88, 19.15], [45.18, 19.06], [45.56, 18.88]], borders: [[45.05, 19.10], [46.17, 19.97], [43.01, 22.84], [45.26, 21.28]] },
  { code: 'NMK', name: 'Nordmazedonien', wz3: true, polygon: [[42.37, 22.36], [42.23, 21.58], [42.10, 21], [41.85, 20.60], [41, 20.48], [40.85, 21], [41.14, 22.10], [41.35, 22.95], [41.75, 23.03], [42.01, 22.87]], borders: [[41.14, 22.55], [42.24, 22.46]] },
  { code: 'HR', name: 'Kroatien', wz3: false, polygon: [[46.55, 16.35], [46.05, 17.10], [45.90, 18.40], [45.18, 19.06], [44.88, 19.15], [45.15, 17.93], [45.16, 16.95], [45.20, 16.20], [45.24, 15.78], [44.80, 15.74], [44.10, 16.48], [43.50, 16.55], [43.10, 17.30], [42.91, 17.61], [42.56, 18.44], [42.40, 18.52], [42.75, 17.70], [43.40, 16], [44.10, 14.90], [44.90, 13.80], [45.50, 13.50], [45.45, 14.70], [46.10, 15.55]] },
  { code: 'SLO', name: 'Slowenien', wz3: false, polygon: [[46.88, 13.72], [46.65, 16.10], [46.40, 16.60], [46.05, 16.35], [46.10, 15.55], [45.45, 14.70], [45.50, 13.50], [46.35, 13.38]] },
  { code: 'GR', name: 'Griechenland', wz3: false, polygon: [[39.65, 20.01], [40.40, 20.99], [40.85, 21], [41.14, 22.10], [41.35, 22.95], [41.75, 24.80], [41.70, 26.60], [40.80, 26.10], [38, 24.80], [35, 27], [34.80, 23.50], [35, 20]] },
  { code: 'BG', name: 'Bulgarien', wz3: false, polygon: [[44.22, 22.68], [44.22, 23], [43.75, 25.25], [44.14, 27], [43.74, 28.60], [42, 28], [41.98, 27], [41.70, 26.60], [41.75, 24.80], [41.35, 22.95], [42.01, 22.87], [42.34, 22.36], [43.15, 23], [43.62, 22.45], [44.10, 22.65]] },
  { code: 'RO', name: 'Rumänien', wz3: false, polygon: [[46.18, 20.25], [48, 23], [48.27, 26.70], [46.35, 28.20], [45.47, 28.20], [45.20, 29.70], [43.74, 28.60], [44.14, 27], [43.75, 25.25], [44.22, 23], [44.66, 22.68], [44.84, 21.36], [45.30, 21.55]] },
]

function coordinates([lat, lon]: Vertex): Coordinates { return { lat, lon } }

function inside(point: Coordinates, polygon: readonly Vertex[]) {
  let result = false
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const [aLat, aLon] = polygon[index]!, [bLat, bLon] = polygon[previous]!
    if ((aLat > point.lat) !== (bLat > point.lat) && point.lon < (bLon - aLon) * (point.lat - aLat) / (bLat - aLat) + aLon) result = !result
  }
  return result
}

function segmentDistance(point: Coordinates, a: Vertex, b: Vertex) {
  const longitudeScale = Math.cos(point.lat * Math.PI / 180)
  const dx = (b[1] - a[1]) * longitudeScale, dy = b[0] - a[0]
  const length = dx * dx + dy * dy
  const t = length ? Math.max(0, Math.min(1, ((point.lon - a[1]) * longitudeScale * dx + (point.lat - a[0]) * dy) / length)) : 0
  return haversineKm(point, { lat: a[0] + t * (b[0] - a[0]), lon: a[1] + t * (b[1] - a[1]) })
}

function borderDistance(point: Coordinates, zone: CountryZone) {
  let distance = Infinity
  zone.polygon.forEach((vertex, index) => { distance = Math.min(distance, segmentDistance(point, vertex, zone.polygon[(index + 1) % zone.polygon.length]!)) })
  for (const border of zone.borders ?? []) distance = Math.min(distance, haversineKm(point, coordinates(border)))
  return distance
}

export interface GuardianEvaluation {
  level: GuardianLevel
  coverage: 'reference_wz1' | 'reference_wz3' | 'unknown'
  country: { code: string; name: string } | undefined
  nearestWz3: { code: string; name: string; distanceKm: number }
  instruction: string
  nearestRoutepoint: { point: Routepoint; distanceKm: number } | undefined
  nearestAccommodation: { accommodation: Accommodation; distanceKm: number } | undefined
  matchingStage: Stage | undefined
}

export function evaluatePosition(lat: number, lon: number, stages: readonly Stage[], routepoints: readonly Routepoint[], accommodations: readonly Accommodation[], countryInfos: readonly CountryInfo[]): GuardianEvaluation {
  const position = { lat, lon }
  if (!validCoordinates(position)) throw new Error('Tour-Wächter: ungültige GPS-Koordinaten.')
  const wz3 = zones.filter((zone) => zone.wz3)
  const containing = wz3.find((zone) => inside(position, zone.polygon))
  const distances = wz3.map((zone) => ({ zone, distanceKm: borderDistance(position, zone) })).sort((a, b) => a.distanceKm - b.distanceKm)
  const nearest = containing ? { zone: containing, distanceKm: 0 } : distances[0]!
  const level: GuardianLevel = containing ? 'inside_wz3' : nearest.distanceKm < 15 ? 'approaching_wz3' : 'safe_wz1'
  const eu = zones.find((zone) => !zone.wz3 && inside(position, zone.polygon))
  const country = containing ?? (level === 'approaching_wz3' ? nearest.zone : eu)
  const coverage = containing ? 'reference_wz3' : eu ? 'reference_wz1' : 'unknown'
  const info = countryInfos.find((row) => canonicalCountryCode(row.countryCode) === country?.code)
  const instruction = level === 'safe_wz1'
    ? coverage === 'unknown'
      ? 'Außerhalb der groben Länderabdeckung: keine verlässliche Roaming-Einordnung. Tarif und Netz prüfen; dies ist keine Entwarnung.'
      : 'Kein WZ3-Hinweis in den groben Daten. EU-/WZ1-Konditionen, Fair-Use und tatsächlich eingebuchtes Netz selbst prüfen; keine Roaming-Garantie.'
    : [
      'Datenroaming & Mailbox deaktivieren! Netz und Tarif vor Grenznähe prüfen; Grenznetze können vor der Grenze einbuchen.',
      country?.code === 'RKS'
        ? 'Kosovo: Grüne Karte gilt laut Reisevorlage nicht; lokale Grenz-Haftpflichtversicherung einplanen (Richtwert ca. 10–15 €, aktuell prüfen).'
        : 'Grüne Karte / Länderdeckung prüfen, HUK24-Nachweis vorsorglich auf Papier ausdrucken.',
      info?.roamingWarning, info?.greenCardNote,
    ].filter(Boolean).join(' ')
  let nearestRoutepoint: GuardianEvaluation['nearestRoutepoint']
  for (const point of routepoints) {
    if (!validCoordinates(point)) throw new Error(`Tour-Wächter: Ziel „${point.name}“ hat ungültige GPS-Koordinaten.`)
    const distanceKm = haversineKm(position, point)
    if (!nearestRoutepoint || distanceKm < nearestRoutepoint.distanceKm) nearestRoutepoint = { point, distanceKm }
  }
  let nearestAccommodation: GuardianEvaluation['nearestAccommodation']
  for (const accommodation of accommodations) {
    if (accommodation.lat === undefined && accommodation.lon === undefined) continue
    if (accommodation.lat === undefined || accommodation.lon === undefined || !validCoordinates({ lat: accommodation.lat, lon: accommodation.lon })) throw new Error(`Tour-Wächter: Unterkunft „${accommodation.name}“ hat unvollständige oder ungültige GPS-Koordinaten.`)
    const distanceKm = haversineKm(position, { lat: accommodation.lat, lon: accommodation.lon })
    if (!nearestAccommodation || distanceKm < nearestAccommodation.distanceKm) nearestAccommodation = { accommodation, distanceKm }
  }
  const orderedStages = [...stages].sort((a, b) => a.dayNumber - b.dayNumber || a.id.localeCompare(b.id))
  const matchingStage = nearestRoutepoint
    ? orderedStages.find((stage) => stage.tripId === nearestRoutepoint.point.tripId && stage.routepointIds.includes(nearestRoutepoint.point.id))
    : nearestAccommodation
      ? orderedStages.find((stage) => stage.tripId === nearestAccommodation.accommodation.tripId && stage.endAccommodationId === nearestAccommodation.accommodation.id)
        ?? orderedStages.find((stage) => stage.tripId === nearestAccommodation.accommodation.tripId && stage.startAccommodationId === nearestAccommodation.accommodation.id)
      : undefined
  return { level, coverage, country: country ? { code: country.code, name: country.name } : undefined, nearestWz3: { code: nearest.zone.code, name: nearest.zone.name, distanceKm: nearest.distanceKm }, instruction, nearestRoutepoint, nearestAccommodation, matchingStage }
}
