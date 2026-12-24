import type { DayRules, Stage } from '../types/tour'
import type { OsmPoi } from '../lib/overpass'
import { db } from './database'
import { mutate } from './undo'
import { parseDayRules } from '../lib/daySchedule'
import { describeOsmPoi, osmPoiUrl } from '../lib/overpass'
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
export async function adoptOsmPoi(stage: Stage, poi: OsmPoi, stayMinutes: number, beforePointId: string | undefined, database = db) {
  const osmUrl = osmPoiUrl(poi)
  const point = parseRoutepoint({
    id: crypto.randomUUID(), tripId: stage.tripId, name: poi.name, category: poi.category, lat: poi.lat, lon: poi.lon,
    stayMinutes, description: describeOsmPoi(poi), links: [{ label: 'OpenStreetMap-Objekt', url: osmUrl }], googleMapsUrl: mapsCheckUrl(poi),
  })
  return mutate(database, stage.tripId, poi.category === 'fuel' ? 'OSM-Abend-Tankstopp übernommen' : 'OSM-Pausenziel übernommen', [database.stages, database.routepoints], async () => {
    if (!await database.trips.get(stage.tripId)) throw new Error('Die Reise wurde inzwischen gelöscht.')
    const current = await database.stages.get(stage.id)
    if (!current || current.tripId !== stage.tripId) throw new Error('Die Etappe wurde inzwischen gelöscht.')
    const keys = ['routepointIds', 'startAccommodationId', 'endAccommodationId', 'departureTime', 'averageSpeedKmh', 'estimatedDistanceKm', 'dayRules', 'importedTrack'] as const
    if (keys.some((key) => JSON.stringify(stage[key]) !== JSON.stringify(current[key]))) throw new Error('Die Etappenplanung wurde zwischenzeitlich geändert. Suchposition neu prüfen und erneut suchen.')
    const assigned = await database.routepoints.bulkGet(current.routepointIds)
    if (assigned.some((goal) => goal?.links.some((link) => link.url === osmUrl))) throw new Error('Dieses OSM-Objekt ist dieser Etappe bereits zugeordnet.')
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
