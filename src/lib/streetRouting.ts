import { trackDistanceKm, validCoordinates, type Coordinates } from './geo'
import type {
  Accommodation, PearlChainStreetRouting, Routepoint, Stage, StreetRouteCache, StreetRoutingAvoidOptions,
  StreetRoutingProfileId,
} from '../types/tour'

export const STREET_ROUTING_PROFILES: Record<StreetRoutingProfileId, { label: string; description: string; speedKmh: number; fallback: 'car-eco' | 'trekking' }> = {
  moto_smooth: { label: 'Motorrad flüssig', description: 'Keine Autobahn, kein Schotter, Ortsdurchfahrten und Ampeln meiden', speedKmh: 55, fallback: 'car-eco' },
  moto_curvy: { label: 'Gebirge / Nebenstraßen', description: 'Kurvige Nebenstraßen, langsameres Reisetempo', speedKmh: 42, fallback: 'trekking' },
  transit_fast: { label: 'Transit / Anreise', description: 'Autobahn und Maut erlaubt, zügige Verbindung', speedKmh: 90, fallback: 'car-eco' },
  enduro_gravel: { label: 'Enduro', description: 'Unbefestigte Wege und Pässe erlaubt', speedKmh: 45, fallback: 'trekking' },
}

export const DEFAULT_STREET_AVOID: StreetRoutingAvoidOptions = {
  avoidMotorways: true,
  avoidToll: false,
  avoidFerries: false,
  avoidUnpaved: true,
  avoidTownsAndSignals: true,
}

export const STREET_ROUTING_AVOID_PRESETS: Record<StreetRoutingProfileId, StreetRoutingAvoidOptions> = {
  moto_smooth: { avoidMotorways: true, avoidToll: false, avoidFerries: false, avoidUnpaved: true, avoidTownsAndSignals: true },
  moto_curvy: { avoidMotorways: true, avoidToll: false, avoidFerries: false, avoidUnpaved: true, avoidTownsAndSignals: true },
  transit_fast: { avoidMotorways: false, avoidToll: false, avoidFerries: false, avoidUnpaved: true, avoidTownsAndSignals: false },
  enduro_gravel: { avoidMotorways: true, avoidToll: false, avoidFerries: false, avoidUnpaved: false, avoidTownsAndSignals: false },
}

export function createDefaultStreetRouting(): PearlChainStreetRouting {
  return { defaultProfile: 'moto_smooth', defaultAvoid: { ...DEFAULT_STREET_AVOID }, legOverrides: {}, routes: {} }
}

export function streetLegKey(fromId: string, toId: string) {
  return JSON.stringify([fromId, toId])
}

export function getStreetLegSettings(routing: PearlChainStreetRouting, fromId: string, toId: string) {
  const override = routing.legOverrides[streetLegKey(fromId, toId)]
  return {
    profile: override?.profile ?? routing.defaultProfile,
    avoid: override?.avoid ?? routing.defaultAvoid,
  }
}

export function buildBrouterProfile(profile: StreetRoutingProfileId, avoid: StreetRoutingAvoidOptions) {
  const roadPreference = {
    moto_smooth: 'assign costfactor = if highway=primary|secondary|tertiary then 0.9 else 1',
    moto_curvy: 'assign costfactor = if highway=secondary|tertiary|unclassified then 0.75 else if highway=primary then 1.2 else 1',
    transit_fast: 'assign costfactor = if highway=motorway|motorway_link|trunk then 0.7 else 1',
    enduro_gravel: 'assign costfactor = if highway=track then 0.8 else if highway=unclassified then 0.9 else 1',
  }[profile]
  const costRules = [
    roadPreference,
    `assign costfactor = if highway=motorway|motorway_link then ${avoid.avoidMotorways ? '30' : 'costfactor'} else costfactor`,
    `assign costfactor = if toll=yes then ${avoid.avoidToll ? '25' : 'costfactor'} else costfactor`,
    `assign costfactor = if route=ferry|shuttle_train then ${avoid.avoidFerries ? '80' : 'costfactor'} else costfactor`,
    `assign costfactor = if surface=unpaved|gravel|ground|dirt|fine_gravel|compacted then ${avoid.avoidUnpaved ? '40' : 'costfactor'} else costfactor`,
  ]
  if (avoid.avoidTownsAndSignals) {
    costRules.push('assign costfactor = if highway=residential then 12 else costfactor')
    costRules.push('assign costfactor = if greater estimated_town_class 0 then max costfactor 8 else costfactor')
  }
  const signalRules = avoid.avoidTownsAndSignals
    ? 'assign initialcost = if highway=traffic_signals then 1200 else if highway=stop then 250 else 0'
    : 'assign initialcost = 0'
  return [
    `# MotoRoadbook ${profile}: ${STREET_ROUTING_PROFILES[profile].description}`,
    '---context:global',
    'assign validForCars = true',
    '---context:way',
    'assign costfactor = 1',
    ...costRules,
    `assign initialcost = if route=ferry|shuttle_train then ${avoid.avoidFerries ? '5000' : '0'} else 0`,
    '---context:node',
    signalRules,
    '',
  ].join('\n')
}

export interface StreetRouteResult {
  distanceKm: number
  geometry: Coordinates[]
  engine: 'brouter' | 'brouter_builtin' | 'osrm'
  note?: string
}

export type RoutingFetch = typeof fetch

interface RouteRequestOptions {
  signal?: AbortSignal
  fetcher?: RoutingFetch
  timeoutMs?: number
}

class RoutingRequestError extends Error {
  readonly status: number | undefined
  readonly timedOut: boolean

  constructor(message: string, status?: number, timedOut = false) {
    super(message)
    this.name = 'RoutingRequestError'
    this.status = status
    this.timedOut = timedOut
  }
}

function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

async function fetchWithTimeout(url: string, init: RequestInit, options: RouteRequestOptions) {
  const controller = new AbortController()
  let timedOut = false
  const timeout = setTimeout(() => { timedOut = true; controller.abort() }, options.timeoutMs ?? 15_000)
  const abort = () => controller.abort(options.signal?.reason)
  options.signal?.addEventListener('abort', abort, { once: true })
  if (options.signal?.aborted) abort()
  try {
    return await (options.fetcher ?? fetch)(url, { ...init, signal: controller.signal })
  } catch (error) {
    if (options.signal?.aborted) throw new DOMException('Routing abgebrochen.', 'AbortError')
    if (timedOut) throw new RoutingRequestError('BRouter-Zeitüberschreitung.', undefined, true)
    throw new RoutingRequestError(error instanceof Error ? error.message : 'Netzwerkfehler beim Routing.')
  } finally {
    clearTimeout(timeout)
    options.signal?.removeEventListener('abort', abort)
  }
}

function parseLineGeometry(value: unknown): Coordinates[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Ungültige GeoJSON-Antwort.')
  const root = value as Record<string, unknown>
  const feature = root.type === 'FeatureCollection' && Array.isArray(root.features) ? root.features[0] : root
  if (typeof feature !== 'object' || feature === null || Array.isArray(feature)) throw new Error('GeoJSON enthält keine Route.')
  const geometry = (feature as Record<string, unknown>).geometry
  if (typeof geometry !== 'object' || geometry === null || Array.isArray(geometry)) throw new Error('GeoJSON enthält keine Liniengeometrie.')
  const geometryRecord = geometry as Record<string, unknown>
  if (geometryRecord.type !== 'LineString' || !Array.isArray(geometryRecord.coordinates)) throw new Error('GeoJSON-Route muss eine LineString-Geometrie sein.')
  const coordinates = geometryRecord.coordinates.map((pair): Coordinates => {
    if (!Array.isArray(pair) || pair.length < 2 || typeof pair[0] !== 'number' || typeof pair[1] !== 'number') throw new Error('GeoJSON enthält ungültige Koordinaten.')
    const point = { lon: pair[0], lat: pair[1] }
    if (!validCoordinates(point)) throw new Error('GeoJSON enthält Koordinaten außerhalb des gültigen Bereichs.')
    return point
  })
  if (coordinates.length < 2) throw new Error('GeoJSON-Route braucht mindestens zwei Koordinaten.')
  return coordinates
}

export function parseBrouterGeoJson(value: unknown): StreetRouteResult {
  const geometry = parseLineGeometry(value)
  return { distanceKm: trackDistanceKm([geometry]), geometry, engine: 'brouter' }
}

function parseOsrm(value: unknown): StreetRouteResult {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Ungültige OSRM-Antwort.')
  const root = value as Record<string, unknown>
  if (root.code !== 'Ok' || !Array.isArray(root.routes) || !root.routes.length) throw new Error('OSRM hat keine Route gefunden.')
  const route = root.routes[0]
  if (typeof route !== 'object' || route === null || Array.isArray(route)) throw new Error('Ungültige OSRM-Route.')
  const item = route as Record<string, unknown>
  const geometry = parseLineGeometry({ type: 'Feature', geometry: item.geometry })
  if (typeof item.distance !== 'number' || !Number.isFinite(item.distance) || item.distance <= 0) throw new Error('OSRM hat keine gültige Routendistanz geliefert.')
  return {
    distanceKm: item.distance / 1000,
    geometry,
    engine: 'osrm',
    note: 'via OSRM berechnet, ohne BRouter-Ortsvermeidung',
  }
}

async function requestGeoJson(url: string, init: RequestInit, options: RouteRequestOptions) {
  const response = await fetchWithTimeout(url, init, options)
  if (!response.ok) throw new RoutingRequestError(`Routing-Server antwortet mit HTTP ${response.status}.`, response.status)
  return response.json() as Promise<unknown>
}

function brouterCoordinates(from: Coordinates, to: Coordinates) {
  return `${from.lon},${from.lat}|${to.lon},${to.lat}`
}

async function requestBrouterPost(from: Coordinates, to: Coordinates, profile: StreetRoutingProfileId, avoid: StreetRoutingAvoidOptions, options: RouteRequestOptions) {
  const body = new URLSearchParams({
    lonlats: brouterCoordinates(from, to),
    nogos: '',
    profile: 'remote',
    remoteProfile: buildBrouterProfile(profile, avoid),
    alternativeidx: '0',
    format: 'geojson',
  })
  return parseBrouterGeoJson(await requestGeoJson('https://brouter.de/brouter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: body.toString(),
  }, options))
}

async function requestBrouterBuiltin(from: Coordinates, to: Coordinates, profile: StreetRoutingProfileId, options: RouteRequestOptions) {
  const params = new URLSearchParams({
    lonlats: brouterCoordinates(from, to),
    nogos: '',
    profile: STREET_ROUTING_PROFILES[profile].fallback,
    alternativeidx: '0',
    format: 'geojson',
  })
  const result = parseBrouterGeoJson(await requestGeoJson(`https://brouter.de/brouter?${params}`, { method: 'GET' }, options))
  return { ...result, engine: 'brouter_builtin' as const, note: 'via BRouter-Standardprofil, ohne Remote-Profil-Vermeidung' }
}

async function requestOsrm(from: Coordinates, to: Coordinates, options: RouteRequestOptions) {
  const coordinates = `${from.lon},${from.lat};${to.lon},${to.lat}`
  const url = `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson`
  return parseOsrm(await requestGeoJson(url, { method: 'GET' }, options))
}

export async function routeStreetLeg(from: Coordinates, to: Coordinates, profile: StreetRoutingProfileId, avoid: StreetRoutingAvoidOptions, options: RouteRequestOptions = {}): Promise<StreetRouteResult> {
  if (!validCoordinates(from) || !validCoordinates(to)) throw new Error('Für Straßenrouting gültige Start- und Zielkoordinaten angeben.')
  if (options.signal?.aborted) throw new DOMException('Routing abgebrochen.', 'AbortError')
  let postError: unknown
  try {
    return await requestBrouterPost(from, to, profile, avoid, options)
  } catch (error) {
    if (isAbort(error)) throw error
    postError = error
  }

  const shouldTryBuiltin = !(postError instanceof RoutingRequestError) ||
    (postError.status !== undefined && postError.status >= 400 && postError.status < 500)
  const firstError = postError instanceof Error ? postError.message : 'BRouter nicht erreichbar.'
  let builtinError: unknown
  if (shouldTryBuiltin) {
    try {
      const result = await requestBrouterBuiltin(from, to, profile, options)
      return { ...result, note: `${result.note} (Remote-Profil: ${firstError})` }
    } catch (error) {
      if (isAbort(error)) throw error
      builtinError = error
    }
  }

  const builtinMessage = builtinError instanceof Error ? `; Standardprofil: ${builtinError.message}` : ''
  try {
    const result = await requestOsrm(from, to, options)
    return { ...result, note: `${result.note} (BRouter: ${firstError}${builtinMessage})` }
  } catch (error) {
    if (isAbort(error)) throw error
    throw new Error(`BRouter und OSRM konnten keine Route berechnen. BRouter: ${firstError}${builtinMessage} OSRM: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
}

export function isStreetRouteCurrent(route: StreetRouteCache | undefined, from: Routepoint, to: Routepoint, profile: StreetRoutingProfileId, avoid: StreetRoutingAvoidOptions) {
  return !!route && route.fromId === from.id && route.toId === to.id &&
    route.from.lat === from.lat && route.from.lon === from.lon &&
    route.to.lat === to.lat && route.to.lon === to.lon &&
    route.profile === profile && Object.keys(avoid).every((key) => route.avoid[key as keyof StreetRoutingAvoidOptions] === avoid[key as keyof StreetRoutingAvoidOptions])
}

export function getCurrentStreetRoute(routing: PearlChainStreetRouting | undefined, from: Routepoint, to: Routepoint) {
  if (!routing) return undefined
  const key = streetLegKey(from.id, to.id)
  const settings = getStreetLegSettings(routing, from.id, to.id)
  const route = routing.routes[key]
  return isStreetRouteCurrent(route, from, to, settings.profile, settings.avoid) ? route : undefined
}

export function stageRoutingPath(stage: Stage, points: readonly Routepoint[], accommodations: readonly Accommodation[]): Coordinates[] {
  const stay = (id: string | undefined, role: string) => {
    const item = accommodations.find((candidate) => candidate.id === id && candidate.tripId === stage.tripId)
    if (!item || item.lat === undefined || item.lon === undefined || !validCoordinates({ lat: item.lat, lon: item.lon })) throw new Error(`${role}-Unterkunft mit gültigen GPS-Koordinaten erforderlich.`)
    return { lat: item.lat, lon: item.lon }
  }
  const path = [stay(stage.startAccommodationId, 'Start'), ...stage.routepointIds.map((id) => {
    const point = points.find((candidate) => candidate.id === id && candidate.tripId === stage.tripId)
    if (!point || !validCoordinates(point)) throw new Error('Ein Etappenziel fehlt oder hat ungültige GPS-Koordinaten.')
    return { lat: point.lat, lon: point.lon }
  }), stay(stage.endAccommodationId, 'Ziel')]
  const distinct = path.filter((point, index) => !index || point.lat !== path[index - 1]!.lat || point.lon !== path[index - 1]!.lon)
  if (distinct.length < 2) throw new Error('Mindestens zwei unterschiedliche Positionen für die Straßenroute erforderlich.')
  return distinct
}

export function simplifyStreetGeometry(points: readonly Coordinates[], toleranceMeters = 80): Coordinates[] {
  if (!Number.isFinite(toleranceMeters) || toleranceMeters < 0 || points.some((point) => !validCoordinates(point))) throw new Error('Ungültige Straßen-Geometrie oder Toleranz.')
  if (points.length < 2) throw new Error('Eine Straßenroute braucht mindestens zwei Koordinaten.')
  const keep = new Set([0, points.length - 1])
  const pending: [number, number][] = [[0, points.length - 1]]
  while (pending.length) {
    const [first, last] = pending.pop()!
    const start = points[first]!, end = points[last]!
    const scale = 111195 * Math.cos((start.lat + end.lat) * Math.PI / 360)
    const longitudeDifference = (lon: number) => ((lon - start.lon + 540) % 360) - 180
    const dx = longitudeDifference(end.lon) * scale, dy = (end.lat - start.lat) * 111195
    const lengthSquared = dx * dx + dy * dy
    let furthest = -1, maxDistance = toleranceMeters
    for (let index = first + 1; index < last; index++) {
      const point = points[index]!
      const x = longitudeDifference(point.lon) * scale, y = (point.lat - start.lat) * 111195
      const fraction = lengthSquared ? Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared)) : 0
      const distance = Math.hypot(x - fraction * dx, y - fraction * dy)
      if (distance > maxDistance) { maxDistance = distance; furthest = index }
    }
    if (furthest >= 0) { keep.add(furthest); pending.push([first, furthest], [furthest, last]) }
  }
  return [...keep].sort((a, b) => a - b).map((index) => ({
    lat: Number(points[index]!.lat.toFixed(5)), lon: Number(points[index]!.lon.toFixed(5)),
  }))
}

export function createStreetRouteCache(from: Routepoint, to: Routepoint, profile: StreetRoutingProfileId, avoid: StreetRoutingAvoidOptions, result: StreetRouteResult): StreetRouteCache {
  return {
    fromId: from.id,
    toId: to.id,
    from: { lat: from.lat, lon: from.lon },
    to: { lat: to.lat, lon: to.lon },
    profile,
    avoid: { ...avoid },
    distanceKm: result.distanceKm,
    geometry: simplifyStreetGeometry(result.geometry),
    engine: result.engine,
    calculatedAt: new Date().toISOString(),
  }
}
