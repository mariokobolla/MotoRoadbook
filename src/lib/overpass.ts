import { haversineKm, validCoordinates, type Coordinates } from './geo'
import { list, numberValue, object, textValue } from './validation'
import type { RoutepointCategory } from '../types/tour'

export type PoiSearchKind = 'pause' | 'fuel' | 'snap'
const endpoints = ['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter']

export function buildPoiMapsSearchUrl(center: Coordinates, kind: PoiSearchKind) {
  if (!validCoordinates(center)) throw new Error('Ungültige Koordinaten für die Google-Maps-Alternative.')
  const label = kind === 'fuel' ? 'Tankstelle' : kind === 'snap' ? 'Parkplatz' : 'Café Restaurant'
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${label} bei ${center.lat},${center.lon}`)}&hl=de`
}
export interface OsmPoi extends Coordinates {
  id: number
  type: 'node' | 'way' | 'relation'
  name: string
  category: RoutepointCategory
  osmValue: string
  openingHours?: string
  surface?: string
  brand?: string
  operator?: string
  parking?: string
  access?: string
}
export function osmPoiUrl(poi: Pick<OsmPoi, 'id' | 'type'>) {
  if (!['node', 'way', 'relation'].includes(poi.type) || !Number.isSafeInteger(poi.id) || poi.id <= 0) throw new Error('Ungültige OSM-Objektkennung.')
  return `https://www.openstreetmap.org/${poi.type}/${poi.id}`
}
export function buildOverpassQuery(center: Coordinates, radiusKm: number, kind: PoiSearchKind) {
  if (!validCoordinates(center) || !Number.isFinite(radiusKm) || radiusKm < 1 || radiusKm > 10 || !['pause', 'fuel', 'snap'].includes(kind)) throw new Error('POI-Suche: gültige Koordinaten, Suchtyp und Radius von 1–10 km erforderlich.')
  const around = `(around:${Math.round(radiusKm * 1000)},${center.lat},${center.lon})`
  const tags = kind === 'fuel' ? ['["amenity"="fuel"]'] : kind === 'snap' ? ['["amenity"~"^(parking|cafe|restaurant|fuel)$"]', '["tourism"="viewpoint"]'] : ['["amenity"~"^(cafe|restaurant|fast_food)$"]', '["tourism"~"^(viewpoint|attraction)$"]']
  const filters = tags.flatMap((tag) => ['node', 'way'].map((type) => `${type}${around}${tag};`))
  return `[out:json][timeout:15];(${filters.join('')});out center 25;`
}
export function parseOverpassResponse(value: unknown): OsmPoi[] {
  const response = object(value, 'Overpass-Antwort')
  if (response.remark !== undefined) throw new Error(`Overpass meldet einen unvollständigen Abruf: ${textValue(response.remark, 'Overpass-Hinweis')}`)
  const seen = new Set<string>()
  return list(response.elements, 'OSM-Objekte').flatMap((value): OsmPoi[] => {
    const row = object(value, 'OSM-Objekt'), tags = object(row.tags ?? {}, 'OSM-Tags')
    if (Object.values(tags).some((value) => typeof value !== 'string')) throw new Error('OSM-Tags müssen Text enthalten.')
    const amenity = tags.amenity, tourism = tags.tourism
    const category = amenity === 'fuel' ? 'fuel' : amenity === 'parking' ? 'other' : ['cafe', 'restaurant', 'fast_food'].includes(String(amenity)) ? 'food' : ['viewpoint', 'attraction'].includes(String(tourism)) ? 'sight' : undefined
    if (!category) return []
    if (row.type !== 'node' && row.type !== 'way' && row.type !== 'relation') throw new Error('OSM-Objekt hat einen unbekannten Typ.')
    const id = numberValue(row.id, 'OSM-ID', 1), type = row.type
    const url = osmPoiUrl({ id, type }), position = type === 'node' ? row : object(row.center, 'OSM-Flächenmittelpunkt')
    const lat = numberValue(position.lat, 'OSM lat'), lon = numberValue(position.lon, 'OSM lon')
    if (!validCoordinates({ lat, lon })) throw new Error('OSM-Ergebnis hat ungültige GPS-Koordinaten.')
    if (seen.has(url)) return []
    seen.add(url)
    const osmValue = textValue(category === 'sight' ? tourism : amenity, 'OSM-Kategorie', true)
    const poi: OsmPoi = { id, type, lat, lon, category, osmValue, name: typeof tags.name === 'string' && tags.name.trim() ? tags.name : typeof tags.brand === 'string' && tags.brand.trim() ? tags.brand : `OSM ${osmValue} (${type} ${id})` }
    for (const [field, tag] of [['openingHours', 'opening_hours'], ['surface', 'surface'], ['brand', 'brand'], ['operator', 'operator'], ['access', 'access']] as const) {
      if (tags[tag] !== undefined) poi[field] = textValue(tags[tag], tag)
    }
    const parking = ['parking', 'parking:condition', 'capacity:parking', 'capacity:motorcycle', 'motorcycle', 'fee'].filter((key) => tags[key] !== undefined).map((key) => `${key}: ${textValue(tags[key], key)}`)
    if (parking.length) poi.parking = parking.join(' · ')
    return [poi]
  })
}
export function surfaceWarning(surface: string | undefined) {
  return surface?.split(';').some((value) => ['unpaved', 'gravel', 'fine_gravel', 'dirt', 'ground', 'sand', 'mud', 'pebblestone'].includes(value.trim().toLowerCase())) ?? false
}
export function describeOsmPoi(poi: OsmPoi) {
  return [
    `OSM ${poi.osmValue}: ${poi.name}. Ungeprüfte OpenStreetMap-Planungsnotiz, keine bestätigte Erreichbarkeit.`,
    `Öffnungszeiten: ${poi.openingHours || 'in OSM nicht hinterlegt'} (nicht als aktuell geöffnet geprüft).`,
    `Belag am OSM-Objekt: ${poi.surface || 'unbekannt'}${surfaceWarning(poi.surface) ? ' – unbefestigt / Schotter möglich!' : ''}. Keine Aussage über die Zufahrtsstraße.`,
    `Marke / Betreiber: ${[poi.brand, poi.operator].filter(Boolean).join(' / ') || 'unbekannt'}.`,
    `Parken: ${poi.parking || 'keine Angaben'}. Zugang: ${poi.access || 'nicht hinterlegt'}.`,
    'Straße, Zufahrt, Öffnungszeiten und mögliche Umwege vor der Fahrt prüfen; keine automatische Neuberechnung von GPX / Fahrkilometern.',
  ].join('\n')
}
export async function fetchOverpassPois(center: Coordinates, radiusKm: number, kind: PoiSearchKind, signal?: AbortSignal) {
  const query = buildOverpassQuery(center, radiusKm, kind)
  const failures: string[] = []
  for (const endpoint of endpoints) {
    signal?.throwIfAborted()
    const controller = new AbortController()
    let timedOut = false
    const abort = () => controller.abort(signal?.reason)
    signal?.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(() => { timedOut = true; controller.abort() }, 15_000)
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ data: query }).toString(), signal: controller.signal,
        credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      })
      if (response.status >= 500 && response.status <= 599) { failures.push(`${new URL(endpoint).hostname}: HTTP ${response.status}`); continue }
      if (!response.ok) throw new Error(response.status === 429 ? 'Overpass ist ausgelastet (HTTP 429). Bitte später manuell erneut versuchen.' : `Overpass-Abruf fehlgeschlagen (HTTP ${response.status}).`)
      const payload: unknown = await response.json()
      controller.signal.throwIfAborted()
      if (typeof payload === 'object' && payload !== null && 'remark' in payload && typeof payload.remark === 'string' && /\b(?:timed?\s*out|timeout)\b/i.test(payload.remark)) {
        failures.push(`${new URL(endpoint).hostname}: Server-Zeitlimit`); continue
      }
      const pois = parseOverpassResponse(payload).sort((a, b) => haversineKm(center, a) - haversineKm(center, b))
      return { pois, fetchedAt: new Date().toISOString(), endpoint }
    } catch (error) {
      signal?.throwIfAborted()
      if (!timedOut) throw error
      failures.push(`${new URL(endpoint).hostname}: Zeitlimit nach 15 Sekunden`)
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); controller.abort() }
  }
  throw new Error(`Overpass an beiden Endpunkten fehlgeschlagen: ${failures.join(' · ')}. Bitte später manuell erneut versuchen oder Google Maps nutzen.`)
}
