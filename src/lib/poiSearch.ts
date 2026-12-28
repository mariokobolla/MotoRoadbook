import { haversineKm, validCoordinates, type Coordinates } from './geo'
import { list, numberValue, object, textValue } from './validation'
import type { RoutepointCategory } from '../types/tour'
import type { OsmPoi, PoiSearchKind } from './overpass'

export type PoiSource = 'photon' | 'wikipedia' | 'overpass'
export interface PoiSearchResult extends Coordinates {
  id: string
  name: string
  category: RoutepointCategory
  source: PoiSource
  sourceUrl?: string
  distanceKm: number
  osmValue?: string
  openingHours?: string
  surface?: string
  brand?: string
  operator?: string
  parking?: string
  access?: string
}

function boundedUrl(base: string, params: Record<string, string>) {
  const url = new URL(base)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return url
}

async function fetchJson(url: URL, signal?: AbortSignal): Promise<unknown> {
  signal?.throwIfAborted()
  const controller = new AbortController()
  let timedOut = false
  const abort = () => controller.abort(signal?.reason)
  signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(() => { timedOut = true; controller.abort() }, 10_000)
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' } })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const payload: unknown = await response.json()
    controller.signal.throwIfAborted()
    return payload
  } catch (error) {
    signal?.throwIfAborted()
    if (timedOut) throw new Error(`Zeitlimit nach 10 Sekunden (${url.hostname}).`, { cause: error })
    throw new Error(`${url.hostname}: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
    controller.abort()
  }
}

function categoryFor(osmKey: unknown, osmValue: unknown): RoutepointCategory | undefined {
  if (typeof osmKey !== 'string' || typeof osmValue !== 'string') return undefined
  if (osmKey === 'amenity' && osmValue === 'fuel') return 'fuel'
  if (osmKey === 'amenity' && ['cafe', 'restaurant', 'fast_food', 'bar', 'biergarten'].includes(osmValue)) return 'food'
  if (osmKey === 'tourism' && ['hotel', 'guest_house', 'motel', 'hostel', 'camp_site'].includes(osmValue)) return 'accommodation'
  if (['tourism', 'historic', 'leisure'].includes(osmKey) && ['attraction', 'viewpoint', 'museum', 'castle', 'monument', 'museum', 'zoo', 'theme_park'].includes(osmValue)) return 'sight'
  if (osmKey === 'place') return 'other'
  return undefined
}

export function parsePhotonResponse(value: unknown, center: Coordinates, kind: PoiSearchKind = 'pause'): PoiSearchResult[] {
  if (!validCoordinates(center)) throw new Error('Photon-Suche: gültige Suchkoordinaten erforderlich.')
  const response = object(value, 'Photon-Antwort')
  const seen = new Set<string>()
  return list(response.features, 'Photon-Treffer').flatMap((feature): PoiSearchResult[] => {
    const row = object(feature, 'Photon-Treffer'), properties = object(row.properties, 'Photon-Eigenschaften')
    const category = categoryFor(properties.osm_key, properties.osm_value)
    if (!category || (kind === 'fuel' && category !== 'fuel')) return []
    const geometry = object(row.geometry, 'Photon-Geometrie')
    const coordinates = list(geometry.coordinates, 'Photon-Koordinaten')
    if (coordinates.length < 2) throw new Error('Photon-Koordinaten brauchen Längengrad und Breitengrad.')
    const lon = numberValue(coordinates[0], 'Photon lon'), lat = numberValue(coordinates[1], 'Photon lat')
    if (!validCoordinates({ lat, lon })) throw new Error('Photon-Treffer hat ungültige GPS-Koordinaten.')
    const id = String(properties.osm_id ?? `${properties.osm_key}:${properties.osm_value}:${lat},${lon}`)
    if (seen.has(id)) return []
    seen.add(id)
    const name = typeof properties.name === 'string' && properties.name.trim() ? properties.name.trim()
      : typeof properties.street === 'string' ? properties.street : `${String(properties.osm_value)}`
    const osmType = properties.osm_type === 'N' ? 'node' : properties.osm_type === 'W' ? 'way' : properties.osm_type === 'R' ? 'relation' : undefined
    const osmId = Number(properties.osm_id)
    const sourceUrl = osmType && Number.isSafeInteger(osmId) && osmId > 0 ? `https://www.openstreetmap.org/${osmType}/${osmId}` : undefined
    const result: PoiSearchResult = { id, name, category, source: 'photon', lat, lon, distanceKm: haversineKm(center, { lat, lon }) }
    if (sourceUrl) result.sourceUrl = sourceUrl
    if (typeof properties.osm_value === 'string') result.osmValue = properties.osm_value
    return [result]
  })
}

export function parseWikipediaGeoSearch(value: unknown, center: Coordinates): PoiSearchResult[] {
  if (!validCoordinates(center)) throw new Error('Wikipedia-Suche: gültige Suchkoordinaten erforderlich.')
  const response = object(value, 'Wikipedia-Antwort'), query = object(response.query, 'Wikipedia-Suchergebnis')
  const seen = new Set<number>()
  return list(query.geosearch, 'Wikipedia-Orte').map((item): PoiSearchResult => {
    const row = object(item, 'Wikipedia-Ort')
    const pageId = numberValue(row.pageid, 'Wikipedia pageid', 1)
    if (!Number.isSafeInteger(pageId)) throw new Error('Wikipedia pageid muss ganzzahlig sein.')
    const lat = numberValue(row.lat, 'Wikipedia lat'), lon = numberValue(row.lon, 'Wikipedia lon')
    if (!validCoordinates({ lat, lon })) throw new Error('Wikipedia-Treffer hat ungültige GPS-Koordinaten.')
    const title = textValue(row.title, 'Wikipedia-Titel', true)
    const result: PoiSearchResult = {
      id: String(pageId), name: title, category: 'sight', source: 'wikipedia', lat, lon,
      distanceKm: haversineKm(center, { lat, lon }),
      sourceUrl: `https://de.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
    }
    if (seen.has(pageId)) return { ...result, id: `duplicate-${pageId}` }
    seen.add(pageId)
    return result
  }).filter((poi) => !poi.id.startsWith('duplicate-'))
}

export function fromOverpassPoi(poi: OsmPoi, center: Coordinates): PoiSearchResult {
  return {
    id: `${poi.type}-${poi.id}`, name: poi.name, category: poi.category, source: 'overpass',
    sourceUrl: `https://www.openstreetmap.org/${poi.type}/${poi.id}`,
    lat: poi.lat, lon: poi.lon, distanceKm: haversineKm(center, poi), osmValue: poi.osmValue,
    ...(poi.openingHours ? { openingHours: poi.openingHours } : {}),
    ...(poi.surface ? { surface: poi.surface } : {}),
    ...(poi.brand ? { brand: poi.brand } : {}),
    ...(poi.operator ? { operator: poi.operator } : {}),
    ...(poi.parking ? { parking: poi.parking } : {}),
    ...(poi.access ? { access: poi.access } : {}),
  }
}

export async function fetchFastPois(center: Coordinates, kind: PoiSearchKind, signal?: AbortSignal, maxRadiusKm = 10) {
  if (!validCoordinates(center)) throw new Error('POI-Suche: gültige Suchkoordinaten erforderlich.')
  if (!Number.isFinite(maxRadiusKm) || maxRadiusKm <= 0 || maxRadiusKm > 10) throw new Error('POI-Suche: Radius zwischen mehr als 0 und 10 km erforderlich.')
  const query = kind === 'fuel' ? 'Tankstelle' : 'Café Restaurant Hotel Sehenswürdigkeit Ort'
  const angular = maxRadiusKm / 6371.0088
  const latitude = center.lat * Math.PI / 180
  const latitudeDelta = angular * 180 / Math.PI
  const longitudeDelta = Math.abs(latitude) + angular >= Math.PI / 2
    ? 180 : Math.asin(Math.sin(angular) / Math.cos(latitude)) * 180 / Math.PI
  const crossesDateLine = center.lon - longitudeDelta < -180 || center.lon + longitudeDelta > 180
  const bbox = [
    crossesDateLine ? -180 : center.lon - longitudeDelta,
    Math.max(-90, center.lat - latitudeDelta),
    crossesDateLine ? 180 : center.lon + longitudeDelta,
    Math.min(90, center.lat + latitudeDelta),
  ]
  const photonUrl = boundedUrl('https://photon.komoot.io/api', {
    q: query, lat: String(center.lat), lon: String(center.lon), zoom: '12',
    location_bias_scale: '0.1', lang: 'de', limit: '15', bbox: bbox.join(','),
  })
  const tags = kind === 'fuel' ? ['amenity:fuel'] : [
    'amenity:cafe', 'amenity:restaurant', 'amenity:fast_food', 'amenity:bar', 'amenity:biergarten',
    'amenity:fuel', 'tourism:hotel', 'tourism:guest_house', 'tourism:motel', 'tourism:hostel',
    'tourism:camp_site', 'tourism:attraction', 'tourism:viewpoint', 'tourism:museum',
    'historic:castle', 'historic:monument', 'leisure:zoo', 'leisure:theme_park', 'place',
  ]
  for (const tag of tags) photonUrl.searchParams.append('osm_tag', tag)
  const [photon, wikipedia] = await Promise.all([
    fetchJson(photonUrl, signal),
    fetchJson(boundedUrl('https://de.wikipedia.org/w/api.php', {
      origin: '*', action: 'query', list: 'geosearch', gscoord: `${center.lat}|${center.lon}`,
      gsradius: String(Math.max(1, Math.round(maxRadiusKm * 1000))), gslimit: '15', format: 'json',
    }), signal),
  ])
  const pois = [...parsePhotonResponse(photon, center, kind), ...parseWikipediaGeoSearch(wikipedia, center)]
    .filter((poi) => poi.distanceKm <= maxRadiusKm)
  return { pois: pois.sort((a, b) => a.distanceKm - b.distanceKm), fetchedAt: new Date().toISOString(), sources: ['Photon', 'Wikipedia GeoSearch'] }
}
