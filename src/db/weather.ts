import { db } from './database'
import { parseEscapeWeatherCache, parseStageWeatherCache, stageWeatherLocation, type EscapeWeatherCache, type StageWeatherCache } from '../lib/weather'

export async function saveStageWeather(tripId: string, stageId: string, value: StageWeatherCache, database = db) {
  const cache = parseStageWeatherCache(value)
  await database.transaction('rw', [database.stages, database.routepoints, database.accommodations], async () => {
    const stage = await database.stages.get(stageId)
    if (!stage || stage.tripId !== tripId) throw new Error('Die Etappe wurde inzwischen gelöscht.')
    const location = stageWeatherLocation(stage, await database.routepoints.where('tripId').equals(tripId).toArray(), await database.accommodations.where('tripId').equals(tripId).toArray())
    if (!location || location.lat !== cache.location.lat || location.lon !== cache.location.lon) throw new Error('Das Etappenziel wurde während des Abrufs geändert. Wetter bitte erneut laden.')
    await database.stages.update(stageId, { weatherCache: cache })
  })
}
export async function saveEscapeWeather(tripId: string, value: EscapeWeatherCache, database = db) {
  const cache = parseEscapeWeatherCache(value)
  if (await database.trips.update(tripId, { escapeWeatherCache: cache }) !== 1) throw new Error('Die Reise wurde inzwischen gelöscht.')
}
export async function saveEmergencyNotes(tripId: string, notes: string, database = db) {
  if (await database.trips.update(tripId, { emergencyNotes: notes }) !== 1) throw new Error('Die Reise wurde inzwischen gelöscht.')
}
