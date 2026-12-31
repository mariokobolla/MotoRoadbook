import { XMLParser, XMLValidator } from 'fast-xml-parser'
import type { Accommodation, Routepoint, Stage, TrackPoint, Trip } from '../types/tour'
import { trackDistanceKm, validCoordinates } from './geo'
import { parseIdeaValues, type RoutepointIdea } from './ideaImport'

type XmlNode = Record<string, unknown>
type ById<T> = Readonly<Record<string, T | undefined>>
type Place = { name: string; description: string; lat: number; lon: number }
export interface GpxExportOptions {
  waypoints: boolean
  route: boolean
  track: boolean
  accommodations: boolean
}
export interface ParsedGpx {
  name: string
  source: 'track' | 'route'
  waypoints: RoutepointIdea[]
  trackpoints: TrackPoint[]
  segments: TrackPoint[][]
  distanceKm: number
  durationMinutes?: number
  warnings: string[]
}
export interface ParsedKml { points: RoutepointIdea[]; warnings: string[] }

function isRecord(value: unknown): value is XmlNode {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function assertXmlCharacters(text: string) {
  for (const character of text) {
    const code = character.codePointAt(0)!
    if ((code < 32 && ![9, 10, 13].includes(code)) || (code >= 0xd800 && code <= 0xdfff) || code === 0xfffe || code === 0xffff) throw new Error('Der Text enthält in XML 1.0 unzulässige Zeichen.')
  }
}

export function escapeXml(text: string) {
  assertXmlCharacters(text)
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }
  return text.replace(/[&<>"']/g, (character) => entities[character]!)
}

function decimal(value: number) {
  const text = value.toString()
  if (!text.includes('e')) return text
  const [mantissa, exponent] = text.split('e')
  const negative = mantissa!.startsWith('-')
  const unsigned = mantissa!.replace('-', '')
  const [whole, fraction = ''] = unsigned.split('.')
  const digits = whole! + fraction
  const position = whole!.length + Number(exponent)
  const expanded = position <= 0 ? `0.${'0'.repeat(-position)}${digits}` : position >= digits.length ? digits + '0'.repeat(position - digits.length) : `${digits.slice(0, position)}.${digits.slice(position)}`
  return `${negative ? '-' : ''}${expanded}`
}

function gpxLongitude(lon: number) {
  // GPX 1.1 excludes +180; -180 denotes the same meridian.
  return decimal(lon === 180 ? -180 : lon)
}

function readXml(text: string, root: 'gpx' | 'kml'): XmlNode {
  assertXmlCharacters(text)
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(text)) throw new Error('XML mit DTD oder eigenen Entities wird nicht unterstützt.')
  const validation = XMLValidator.validate(text)
  if (validation !== true) throw new Error(`Ungültiges XML: ${validation.err.msg} (Zeile ${validation.err.line}).`)
  const result: unknown = new XMLParser({
    ignoreAttributes: false, attributeNamePrefix: '@_', removeNSPrefix: true,
    parseTagValue: false, parseAttributeValue: false, trimValues: false, processEntities: true,
  }).parse(text)
  if (!isRecord(result) || !isRecord(result[root])) throw new Error(`Eine ${root.toUpperCase()}-Datei mit <${root}>-Wurzel wird benötigt.`)
  const node = result[root]
  const namespace = node['@_xmlns']
  const accepted = root === 'gpx' ? ['http://www.topografix.com/GPX/1/1', 'http://www.topografix.com/GPX/1/0'] : ['http://www.opengis.net/kml/2.2', 'http://earth.google.com/kml/2.0', 'http://earth.google.com/kml/2.1']
  if (namespace !== undefined && !accepted.includes(String(namespace))) throw new Error(`Unbekannter ${root.toUpperCase()}-Namensraum.`)
  return node
}

function children(value: unknown): XmlNode[] {
  if (value === undefined) return []
  return (Array.isArray(value) ? value : [value]).map((node: unknown) => {
    if (isRecord(node)) return node
    if (node === '') return {}
    throw new Error('Unerwartete XML-Struktur.')
  })
}

function text(value: unknown): string {
  if (value === undefined) return ''
  if (typeof value === 'string') return value
  if (isRecord(value) && typeof value['#text'] === 'string') return value['#text']
  throw new Error('Ein XML-Textfeld enthält eine unerwartete Struktur.')
}

function number(value: unknown, label: string) {
  if (typeof value !== 'string' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim()) || !Number.isFinite(Number(value))) throw new Error(`${label}: gültige Zahl mit Dezimalpunkt erforderlich.`)
  return Number(value)
}

function gpxPoint(node: XmlNode): TrackPoint {
  const point: TrackPoint = { lat: number(node['@_lat'], 'GPX lat'), lon: number(node['@_lon'], 'GPX lon') }
  if (!validCoordinates(point)) throw new Error('GPX-Koordinaten liegen außerhalb von lat ±90 / lon ±180.')
  if (node.ele !== undefined) point.elevation = number(text(node.ele), 'GPX Höhe')
  return point
}

function gpxIdea(node: XmlNode, index: number): RoutepointIdea {
  const point = gpxPoint(node)
  return { name: text(node.name).trim() || `GPX-Punkt ${index + 1}`, category: 'other', lat: point.lat, lon: point.lon, stayMinutes: 0, description: text(node.desc) }
}

function orderedPlaces(stage: Stage, start: Accommodation | undefined, points: readonly Routepoint[], end: Accommodation | undefined): Place[] {
  function stayPlace(stay: Accommodation | undefined, role: string, expectedId: string | undefined): Place {
    if (!stay || stay.id !== expectedId || stay.tripId !== stage.tripId || stay.lat === undefined || stay.lon === undefined || !validCoordinates({ lat: stay.lat, lon: stay.lon })) throw new Error(`${role}: Unterkunft mit gültigen GPS-Koordinaten erforderlich.`)
    return { name: `${role}: ${stay.name}`, description: stay.address, lat: stay.lat, lon: stay.lon }
  }
  const byId = new Map(points.map((point) => [point.id, point]))
  return [
    stayPlace(start, 'Start', stage.startAccommodationId),
    ...stage.routepointIds.map((id) => {
      const point = byId.get(id)
      if (!point || point.tripId !== stage.tripId || !validCoordinates(point)) throw new Error('Ein Etappenziel fehlt, gehört nicht zur Reise oder hat ungültige GPS-Koordinaten.')
      return { name: point.name, description: point.description, lat: point.lat, lon: point.lon }
    }),
    stayPlace(end, 'Ziel', stage.endAccommodationId),
  ]
}

export function buildKurvigerPlanUrl(stage: Stage, startStay: Accommodation | undefined, points: readonly Routepoint[], endStay: Accommodation | undefined) {
  return buildKurvigerPointsUrl(orderedPlaces(stage, startStay, points, endStay))
}

export function buildKurvigerPointsUrl(points: readonly Pick<Place, 'lat' | 'lon'>[]) {
  if (!points.length) throw new Error('Mindestens ein Punkt für den Kurviger-Link erforderlich.')
  return `https://kurviger.com/de/plan?${points.map((point) => `point=${decimal(point.lat)},${decimal(point.lon)}`).join('&')}`
}

export function kurvigerPointLimitWarning(pointCount: number) {
  return pointCount > 25 ? `Der Kurviger-Übersichtslink enthält ${pointCount} Punkte. Kurviger unterstützt hier höchstens 25; bitte stattdessen GPX exportieren.` : ''
}

export function generateZumoGpx(trip: Trip, stages: readonly Stage[], accommodationsById: ById<Accommodation>, routepointsById: ById<Routepoint>, options: GpxExportOptions = { waypoints: true, route: true, track: true, accommodations: true }) {
  if (!stages.length) throw new Error('Mindestens eine Etappe für den GPX-Export auswählen.')
  const routes = [...stages].sort((a, b) => a.dayNumber - b.dayNumber).map((stage) => {
    if (stage.tripId !== trip.id) throw new Error('Die Etappe gehört nicht zur exportierten Reise.')
    const points = stage.routepointIds.map((id) => {
      const point = routepointsById[id]
      if (!point) throw new Error(`Etappenziel ${id} fehlt.`)
      if (point.tripId !== trip.id || !validCoordinates(point)) throw new Error(`Etappenziel ${id} gehört nicht zur Reise oder hat ungültige GPS-Koordinaten.`)
      return point
    })
    const accommodationPlace = (id: string | undefined, role: string) => {
      if (!id || !options.accommodations) return undefined
      const stay = accommodationsById[id]
      if (!stay || stay.tripId !== trip.id || stay.lat === undefined || stay.lon === undefined || !validCoordinates({ lat: stay.lat, lon: stay.lon })) throw new Error(`${role}: Unterkunft mit gültigen GPS-Koordinaten erforderlich.`)
      return { name: `${role}: ${stay.name}`, description: stay.address, lat: stay.lat, lon: stay.lon }
    }
    const startPlace = accommodationPlace(stage.startAccommodationId, 'Start')
    const endPlace = accommodationPlace(stage.endAccommodationId, 'Ziel')
    const waypointPlaces: Place[] = [
      ...(startPlace ? [startPlace] : []),
      ...points.map((point) => ({ name: point.name, description: point.description, lat: point.lat, lon: point.lon })),
      ...(endPlace ? [endPlace] : []),
    ]
    const places = options.route
      ? orderedPlaces(stage, stage.startAccommodationId ? accommodationsById[stage.startAccommodationId] : undefined, points, stage.endAccommodationId ? accommodationsById[stage.endAccommodationId] : undefined)
      : waypointPlaces
    return { stage, places, waypointPlaces }
  })
  const tag = (kind: 'wpt' | 'rtept', place: Place, day: number, index: number) => `<${kind} lat="${decimal(place.lat)}" lon="${gpxLongitude(place.lon)}"><name>${escapeXml(`Tag ${day} · ${index + 1} · ${place.name}`)}</name><desc>${escapeXml(place.description)}</desc></${kind}>`
  const waypoints = options.waypoints ? routes.flatMap(({ stage, waypointPlaces }) => waypointPlaces.map((place, index) => tag('wpt', place, stage.dayNumber, index))).join('\n') : ''
  const routeXml = options.route ? routes.map(({ stage, places }) => `<rte><name>${escapeXml(`Tag ${stage.dayNumber} · ${stage.title}`)}</name>${places.map((place, index) => tag('rtept', place, stage.dayNumber, index)).join('')}</rte>`).join('\n') : ''
  const tracks = options.track ? routes.filter(({ stage }) => stage.importedTrack).map(({ stage }) => {
    const track = stage.importedTrack!
    if (!track.segments.length || track.segments.some((segment) => !segment.length)) throw new Error('Die gespeicherte GPX-Spur enthält keine vollständigen Segmente.')
    trackDistanceKm(track.segments)
    return `<trk><name>${escapeXml(`Tag ${stage.dayNumber} · ${track.name}`)}</name>${track.segments.map((segment) => `<trkseg>${segment.map((point) => {
      if (point.elevation !== undefined && !Number.isFinite(point.elevation)) throw new Error('Die GPX-Spur enthält eine ungültige Höhe.')
      return `<trkpt lat="${decimal(point.lat)}" lon="${gpxLongitude(point.lon)}">${point.elevation === undefined ? '' : `<ele>${decimal(point.elevation)}</ele>`}</trkpt>`
    }).join('')}</trkseg>`).join('')}</trk>`
  }).join('\n') : ''
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="MotoRoadbook" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${escapeXml(trip.name)}</name></metadata>\n${waypoints}\n${routeXml}\n${tracks}\n</gpx>`
}

function gpxDuration(segments: XmlNode[][], warnings: string[]) {
  if (!segments.some((segment) => segment.some((point) => point.time !== undefined))) return undefined
  let total = 0, previous: number | undefined
  for (const segment of segments) {
    let first: number | undefined, last: number | undefined
    for (const point of segment) {
      const value = typeof point.time === 'string' ? point.time.trim() : ''
      const timestamp = Date.parse(value)
      const day = Date.parse(`${value.slice(0, 10)}T00:00:00Z`)
      if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.test(value) ||
        !Number.isFinite(timestamp) || !Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== value.slice(0, 10) || (previous !== undefined && timestamp < previous)) {
        warnings.push('GPX-Zeitstempel fehlen teilweise, sind ungültig oder rückläufig. Keine verlässliche Zeitspanne; Kurviger-Fahrzeit bei Bedarf manuell eingeben.')
        return undefined
      }
      first ??= timestamp
      last = timestamp; previous = timestamp
    }
    if (first !== undefined && last !== undefined) total += last - first
  }
  if (total <= 0) { warnings.push('GPX-Zeitstempel liefern keine positive Zeitspanne. Kurviger-Fahrzeit bei Bedarf manuell eingeben.'); return undefined }
  return total / 60_000
}

export function parseGpxRouteOrTrack(xmlText: string): ParsedGpx {
  const root = readXml(xmlText, 'gpx')
  const tracks = children(root.trk)
  const routes = children(root.rte)
  const trackSegments = tracks.flatMap((track) => children(track.trkseg).map((segment) => children(segment.trkpt))).filter((segment) => segment.length)
  const source = trackSegments.length ? 'track' : 'route'
  const nodes = source === 'track' ? trackSegments : routes.map((route) => children(route.rtept)).filter((segment) => segment.length)
  const segments = nodes.map((segment) => segment.map(gpxPoint))
  if (!segments.length) throw new Error('GPX enthält weder Trackpoints noch eine Route. Eine reine Wegpunkt-Datei liefert keine Streckendistanz.')
  const waypointNodes = children(root.wpt)
  const routeNodes = routes.flatMap((route) => children(route.rtept))
  const waypoints = (waypointNodes.length ? waypointNodes : routeNodes).map(gpxIdea)
  const warnings: string[] = []
  if ((source === 'track' ? tracks.length : routes.length) > 1) warnings.push('Mehrere Tracks / Routen werden gemeinsam übernommen. Bitte prüfen, ob diese Datei wirklich nur die gewünschte Etappe enthält.')
  if (segments.length > 1) warnings.push('Segmentgrenzen bleiben erhalten; Lücken zwischen Segmenten zählen nicht als Strecke.')
  const durationMinutes = gpxDuration(nodes, warnings)
  return {
    name: text((source === 'track' ? tracks[0] : routes[0])?.name).trim() || 'Importierte GPX-Spur',
    source, waypoints, segments, trackpoints: segments.flat(), distanceKm: trackDistanceKm(segments), warnings,
    ...(durationMinutes !== undefined ? { durationMinutes } : {}),
  }
}

export function generateKml(tripName: string, points: readonly RoutepointIdea[]) {
  const checked = parseIdeaValues(points)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${escapeXml(tripName)}</name>${checked.map((point) => `<Placemark><name>${escapeXml(point.name)}</name><description>${escapeXml(point.description)}</description><ExtendedData><Data name="category"><value>${point.category}</value></Data><Data name="stayMinutes"><value>${decimal(point.stayMinutes)}</value></Data>${point.wikipediaUrl ? `<Data name="wikipediaUrl"><value>${escapeXml(point.wikipediaUrl)}</value></Data>` : ''}</ExtendedData><Point><coordinates>${decimal(point.lon)},${decimal(point.lat)},0</coordinates></Point></Placemark>`).join('')}</Document></kml>`
}

function descendants(node: XmlNode, key: string): XmlNode[] {
  const result = children(node[key])
  for (const [name, value] of Object.entries(node)) {
    if (name === key || name.startsWith('@_') || name === '#text') continue
    if (isRecord(value)) result.push(...descendants(value, key))
    else if (Array.isArray(value)) for (const item of value) if (isRecord(item)) result.push(...descendants(item, key))
  }
  return result
}

export function parseKml(xmlText: string): ParsedKml {
  const root = readXml(xmlText, 'kml')
  const placemarks = descendants(root, 'Placemark')
  const ideas: RoutepointIdea[] = []
  let skipped = 0
  for (const placemark of placemarks) {
    const geometries = descendants(placemark, 'Point')
    if (!geometries.length) { skipped++; continue }
    const extras = new Map<string, string>()
    for (const data of descendants(placemark, 'Data')) extras.set(text(data['@_name']), text(data.value))
    for (const [index, geometry] of geometries.entries()) {
      const tuples = text(geometry.coordinates).trim().split(/\s+/)
      if (tuples.length !== 1) throw new Error('Ein KML-Point muss genau ein Koordinatentupel enthalten.')
      const parts = tuples[0]!.split(',')
      if (parts.length < 2 || parts.length > 3) throw new Error('KML-Koordinaten müssen lon,lat oder lon,lat,Höhe sein.')
      const lon = number(parts[0], 'KML lon'), lat = number(parts[1], 'KML lat')
      if (parts[2] !== undefined) number(parts[2], 'KML Höhe')
      const category = extras.get('category') ?? 'other'
      const value = {
        name: `${text(placemark.name).trim() || `KML-Ziel ${ideas.length + 1}`}${geometries.length > 1 ? ` (${index + 1})` : ''}`,
        lat, lon, category, stayMinutes: extras.get('stayMinutes') ?? 0, description: text(placemark.description),
        ...(extras.get('wikipediaUrl') ? { wikipediaUrl: extras.get('wikipediaUrl') } : {}),
      }
      ideas.push(...parseIdeaValues([value]))
    }
  }
  if (!ideas.length) throw new Error('Keine KML-Punktmarkierungen gefunden. KMZ, Linien, Polygone und NetworkLinks werden nicht als Ziele importiert.')
  return { points: ideas, warnings: skipped ? [`${skipped} Placemark(s) ohne Point-Geometrie nicht importiert (z. B. Linien oder Polygone).`] : [] }
}
