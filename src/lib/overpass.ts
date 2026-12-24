import { haversineKm, validCoordinates, type Coordinates } from './geo'
import { list, numberValue, object, textValue } from './validation'
import type { RoutepointCategory } from '../types/tour'

export type PoiSearchKind = 'pause' | 'fuel' | 'snap'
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
  const filters = kind === 'fuel' ? [`nwr${around}["amenity"="fuel"];`] : kind === 'snap' ? [`nwr${around}["amenity"~"^(parking|cafe|restaurant|fuel)$"];`, `nwr${around}["tourism"="viewpoint"];`] : [`nwr${around}["amenity"~"^(cafe|restaurant|fast_food)$"];`, `nwr${around}["tourism"~"^(viewpoint|attraction)$"];`]
  return `[out:json][timeout:20];(${filters.join('')});out center tags;`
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
  const controller = new AbortController()
  let timedOut = false
  const abort = () => controller.abort(signal?.reason)
  if (signal?.aborted) abort()
  else signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(() => { timedOut = true; controller.abort() }, 30_000)
  try {
    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ data: query }).toString(), signal: controller.signal,
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
    })
    if (!response.ok) throw new Error(response.status === 429 ? 'Overpass ist ausgelastet (HTTP 429). Bitte später manuell erneut versuchen.' : `Overpass-Abruf fehlgeschlagen (HTTP ${response.status}).`)
    const pois = parseOverpassResponse(await response.json()).sort((a, b) => haversineKm(center, a) - haversineKm(center, b))
    return { pois, fetchedAt: new Date().toISOString() }
  } catch (error) {
    if (timedOut) throw new Error('Overpass-Zeitlimit nach 30 Sekunden. Bitte später manuell erneut versuchen.', { cause: error })
    throw error
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort) }
}
