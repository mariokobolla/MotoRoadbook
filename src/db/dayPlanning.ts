import type { DayRules, Stage } from '../types/tour'
import type { OsmPoi } from '../lib/overpass'
import { fromOverpassPoi, type PoiSearchResult } from '../lib/poiSearch'
import { db } from './database'
import { mutate } from './undo'
import { parseDayRules } from '../lib/daySchedule'
import { parseRoutepoint } from '../lib/tourValidation'
import { mapsCheckUrl } from '../lib/geo'

export async function saveDayRules(stage: Stage, value: DayRules, database = db) {
  const rules = parseDayRules(value)
  await mutate(database, stage.tripId, 'Tagesregeln geändert', [database.stages], async () => {
    if (!await database.trips.get(stage.tripId)) throw new Error('Die Reise wurde inzwischen gelöscht.')
    const current = await database.stages.get(stage.id)
    if (!current || current.tripId !== stage.tripId) throw new Error('Die Etappe wurde inzwischen gelöscht.')
    if (JSON.stringify(current.dayRules) !== JSON.stringify(stage.dayRules)) throw new Error('Die Tagesregeln wurden zwischenzeitlich geändert. Bitte gespeicherten Stand neu öffnen.')
    await database.stages.update(stage.id, { dayRules: rules })
  }, { log: true })
}
export async function adoptPoi(stage: Stage, poi: PoiSearchResult, stayMinutes: number, beforePointId: string | undefined, database = db) {
  const sourceLabel = poi.source === 'wikipedia' ? 'Wikipedia' : poi.source === 'photon' ? 'Photon / OpenStreetMap' : 'OpenStreetMap'
  const sourceLink = poi.sourceUrl ? [{ label: poi.source === 'wikipedia' ? 'Wikipedia-Artikel' : 'OpenStreetMap-Objekt', url: poi.sourceUrl }] : []
  const description = poi.source === 'overpass' ? [
    `OSM ${poi.osmValue}: ${poi.name}. Ungeprüfte OpenStreetMap-Planungsnotiz, keine bestätigte Erreichbarkeit.`,
    `Öffnungszeiten: ${poi.openingHours || 'in OSM nicht hinterlegt'} (nicht als aktuell geöffnet geprüft).`,
    `Belag am OSM-Objekt: ${poi.surface || 'unbekannt'}. Keine Aussage über die Zufahrtsstraße.`,
    `Marke / Betreiber: ${[poi.brand, poi.operator].filter(Boolean).join(' / ') || 'unbekannt'}.`,
    `Parken: ${poi.parking || 'keine Angaben'}. Zugang: ${poi.access || 'nicht hinterlegt'}.`,
    'Straße, Zufahrt, Öffnungszeiten und mögliche Umwege vor der Fahrt prüfen; keine automatische Neuberechnung von GPX / Fahrkilometern.',
  ].join('\n') : `${sourceLabel}-Treffer · ${poi.distanceKm.toFixed(1)} km Luftlinie vom Suchzentrum. Datenstand und Erreichbarkeit vor der Fahrt prüfen.`
  const point = parseRoutepoint({
    id: crypto.randomUUID(), tripId: stage.tripId, name: poi.name, category: poi.category, lat: poi.lat, lon: poi.lon,
    stayMinutes, description, links: sourceLink, googleMapsUrl: mapsCheckUrl(poi),
    ...(poi.source === 'wikipedia' && poi.sourceUrl ? { wikipediaUrl: poi.sourceUrl } : {}),
  })
  const undoLabel = poi.source === 'overpass' ? 'OSM' : poi.source === 'wikipedia' ? 'Wikipedia' : 'Photon'
  return mutate(database, stage.tripId, `${undoLabel}-${poi.category === 'fuel' ? 'Abend-Tankstopp' : 'Pausenziel'} übernommen`, [database.stages, database.routepoints], async () => {
    if (!await database.trips.get(stage.tripId)) throw new Error('Die Reise wurde inzwischen gelöscht.')
    const current = await database.stages.get(stage.id)
    if (!current || current.tripId !== stage.tripId) throw new Error('Die Etappe wurde inzwischen gelöscht.')
    const keys = ['routepointIds', 'startAccommodationId', 'endAccommodationId', 'departureTime', 'averageSpeedKmh', 'estimatedDistanceKm', 'dayRules', 'importedTrack'] as const
    if (keys.some((key) => JSON.stringify(stage[key]) !== JSON.stringify(current[key]))) throw new Error('Die Etappenplanung wurde zwischenzeitlich geändert. Suchposition neu prüfen und erneut suchen.')
    const assigned = await database.routepoints.bulkGet(current.routepointIds)
    if (poi.sourceUrl && assigned.some((goal) => goal?.links.some((link) => link.url === poi.sourceUrl) || goal?.wikipediaUrl === poi.sourceUrl)) throw new Error('Dieser Suchtreffer ist dieser Etappe bereits zugeordnet.')
    const index = beforePointId === undefined ? current.routepointIds.length : current.routepointIds.indexOf(beforePointId)
    if (index < 0) throw new Error('Die Einfügeposition ist nicht mehr vorhanden.')
    const ids = [...current.routepointIds]; ids.splice(index, 0, point.id)
    await database.routepoints.add(point)
    await database.stages.update(current.id, {
      routepointIds: ids,
      notes: `${current.notes}\nOSM-Stopp „${point.name}“ hinzugefügt. Umweg / Zufahrt noch nicht in Kilometern oder GPX berücksichtigt; Route vor der Fahrt neu prüfen.`.trim(),
    })
    return point
  }, { log: true })
}

export async function adoptOsmPoi(stage: Stage, poi: OsmPoi, stayMinutes: number, beforePointId: string | undefined, database = db) {
  return adoptPoi(stage, fromOverpassPoi(poi, poi), stayMinutes, beforePointId, database)
}
