import type { Accommodation } from '../types/tour'
import type { ParsedGpx } from '../lib/routeExport'
import { parseAccommodation, parseImportedTrack } from '../lib/tourValidation'
import { db } from './database'
import { mutate } from './undo'
import { averageSpeedFromDuration } from '../lib/drivingTime'

export async function saveAccommodation(stay: Accommodation, stageId: string, field: 'startAccommodationId' | 'endAccommodationId', isNew: boolean, database = db) {
  const checked = parseAccommodation(stay)
  return mutate(database, stay.tripId, isNew ? 'Unterkunft angelegt und zugeordnet' : 'Unterkunft geändert', [database.trips, database.accommodations, database.stages], async () => {
    const trip = await database.trips.get(stay.tripId)
    const stage = await database.stages.get(stageId)
    if (!trip || !stage || stage.tripId !== trip.id) throw new Error('Die zugehörige Reise oder Etappe wurde nicht gefunden.')
    if (isNew) await database.accommodations.add(checked)
    else {
      const current = await database.accommodations.get(stay.id)
      if (!current || current.tripId !== stay.tripId || stage[field] !== stay.id) throw new Error('Unterkunft oder Zuordnung wurde zwischenzeitlich geändert. Bitte den Dialog neu öffnen.')
      await database.accommodations.put(checked)
    }
    stage[field] = checked.id
    await database.stages.put(stage)
  }, { log: true })
}

export async function deleteAccommodation(tripId: string, stayId: string, confirmed: boolean, database = db) {
  if (!confirmed) throw new Error('Das Löschen der Unterkunft und aller Zuordnungen muss bestätigt werden.')
  return mutate(database, tripId, 'Unterkunft gelöscht', [database.accommodations, database.stages], async () => {
    const stay = await database.accommodations.get(stayId)
    if (!stay || stay.tripId !== tripId) throw new Error('Unterkunft nicht mehr vorhanden.')
    await database.stages.where('tripId').equals(tripId).modify((stage) => {
      if (stage.startAccommodationId === stayId) delete stage.startAccommodationId
      if (stage.endAccommodationId === stayId) delete stage.endAccommodationId
    })
    await database.accommodations.delete(stayId)
  }, { log: true })
}
export async function setStageGpx(tripId: string, stageId: string, parsed: ParsedGpx | null, database = db, drivingDuration = '') {
  const track = parsed ? parseImportedTrack({
    name: parsed.name, source: parsed.source, segments: parsed.segments, distanceKm: parsed.distanceKm, importedAt: new Date().toISOString(),
  }) : undefined
  if (!track && drivingDuration.trim()) throw new Error('Eine Fahrzeit kann nur zusammen mit einer GPX-Spur übernommen werden.')
  const speed = track && drivingDuration.trim() ? averageSpeedFromDuration(track.distanceKm, drivingDuration) : undefined
  await mutate(database, tripId, track ? 'GPX-Spur übernommen' : 'GPX-Spur entfernt', [database.trips, database.stages], async () => {
    const trip = await database.trips.get(tripId)
    const stage = await database.stages.get(stageId)
    if (!trip || !stage || stage.tripId !== tripId) throw new Error('Reise oder Etappe nicht mehr vorhanden.')
    if (track) {
      if (stage.type === 'rest' && track.distanceKm > 0) throw new Error('Ein Ruhetag kann keine Fahrstrecke übernehmen. Zuerst den Etappentyp ändern.')
      if (speed !== undefined) stage.averageSpeedKmh = speed
      if (track.distanceKm > 0 && stage.averageSpeedKmh <= 0) throw new Error('Zuerst eine positive Durchschnittsgeschwindigkeit oder Kurviger-Fahrzeit eintragen.')
      stage.importedTrack = track
      stage.estimatedDistanceKm = track.distanceKm
    } else delete stage.importedTrack
    await database.stages.put(stage)
  })
}
