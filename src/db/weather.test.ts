import { afterEach, describe, expect, it } from 'vitest'
import { MotoRoadbookDatabase, createBackup } from './database'
import { saveEmergencyNotes, saveEscapeWeather, saveStageWeather } from './weather'
import { appendEmergencyPackage, savePearlChain, saveStage, saveTrip } from './planning'
import { parseEmergencyPackage } from '../lib/emergency'
import { parseEscapeResponse, parseOpenMeteoResponse, stageWeatherLocation } from '../lib/weather'
import { emergencyPackageFixture, escapeWeatherResponse, stageWeatherResponse } from '../test/weatherFixtures'
import { compactBackup, compactTripFile, createTripFile, parseBackupJson, parseTripFileJson, restoreBackup, slimBackup, slimTripFile, validateBackup } from './backup'
import { createDefaultStreetRouting, createStreetRouteCache, streetLegKey } from '../lib/streetRouting'
import { parseGpxRouteOrTrack } from '../lib/routeExport'
import { setStageGpx } from './transfers'

const databases: MotoRoadbookDatabase[] = []
async function openDatabase() {
  const database = new MotoRoadbookDatabase(`weather-${crypto.randomUUID()}`)
  databases.push(database); await database.open()
  return database
}
afterEach(async () => { await Promise.all(databases.splice(0).map((database) => database.delete())) })
describe('persistent weather and additive emergency plans', () => {
  it('exports slim backups without weather or chain caches while preserving GPX and local data', async () => {
    const database = await openDatabase()
    const stage = (await database.stages.toArray())[0]!, trip = (await database.trips.toArray())[0]!
    const location = stageWeatherLocation(stage, await database.routepoints.toArray(), await database.accommodations.toArray())!
    await saveStageWeather(trip.id, stage.id, parseOpenMeteoResponse(stageWeatherResponse(), location), database)
    await saveEscapeWeather(trip.id, parseEscapeResponse(escapeWeatherResponse(), location, 150), database)
    const [from, to] = await database.routepoints.where('tripId').equals(trip.id).toArray()
    const routing = createDefaultStreetRouting()
    routing.routes[streetLegKey(from!.id, to!.id)] = createStreetRouteCache(from!, to!, 'moto_smooth', routing.defaultAvoid, { distanceKm: 20, geometry: [from!, to!], engine: 'osrm' })
    routing.routes[streetLegKey(from!.id, to!.id)]!.geometry = Array.from({ length: 100 }, (_, index) => ({
      lat: from!.lat + (to!.lat - from!.lat) * index / 99, lon: from!.lon + (to!.lon - from!.lon) * index / 99,
    }))
    await savePearlChain(trip.id, { pointIds: [from!.id, to!.id], cutAfterPointIds: [], options: { mode: 'distance', maxKm: 200, maxDrivingMinutes: 240, averageSpeedKmh: 45, departureTime: '09:00', sunsetTime: '18:30', sunsetBufferMinutes: 0 }, streetRouting: routing }, database)
    await setStageGpx(trip.id, stage.id, parseGpxRouteOrTrack('<gpx><trk><trkseg><trkpt lat="0.1234567" lon="0"/><trkpt lat="0" lon="0.1"/></trkseg></trk></gpx>'), database)
    const file = await createTripFile(trip.id, 'Test', false, database)
    const backup = await createBackup(database)
    const slim = slimBackup(backup), slimFile = slimTripFile(file)
    const compact = compactBackup(backup), compactFile = compactTripFile(file)
    expect(compact.data.trips[0]!.pearlChain!.streetRouting!.routes[streetLegKey(from!.id, to!.id)]!.geometry.length).toBeLessThan(100)
    expect(compact.data.trips[0]!.pearlChain!.streetRouting!.routes[streetLegKey(from!.id, to!.id)]!.distanceKm).toBe(20)
    expect(compact.data.stages.find((item) => item.id === stage.id)?.importedTrack).toEqual(backup.data.stages.find((item) => item.id === stage.id)?.importedTrack)
    expect(parseBackupJson(JSON.stringify(compact))).toEqual(compact)
    expect(parseTripFileJson(JSON.stringify(compactFile))).toEqual(compactFile)
    expect(JSON.stringify(compact).length).toBeLessThan(JSON.stringify(backup).length)
    expect(slim.data.trips[0]?.escapeWeatherCache).toBeUndefined()
    expect(slim.data.trips[0]?.pearlChain?.streetRouting).toMatchObject({ defaultProfile: 'moto_smooth', routes: {} })
    expect(slim.data.stages.find((item) => item.id === stage.id)?.weatherCache).toBeUndefined()
    expect(slim.data.stages.find((item) => item.id === stage.id)?.importedTrack).toEqual(backup.data.stages.find((item) => item.id === stage.id)?.importedTrack)
    expect(parseBackupJson(JSON.stringify(slim))).toEqual(slim)
    expect(parseTripFileJson(JSON.stringify(slimFile))).toEqual(slimFile)
    expect(slimFile.data.trip.escapeWeatherCache).toBeUndefined()
    expect(slimFile.data.trip.pearlChain?.streetRouting?.routes).toEqual({})
    expect((await createBackup(database)).data).toEqual(backup.data)
  })
  it('round-trips V4 forecast caches and private notes, retaining them across stale metadata saves and reopen', async () => {
    const database = await openDatabase()
    const stage = (await database.stages.toArray())[0]!, trip = (await database.trips.toArray())[0]!
    const location = stageWeatherLocation(stage, await database.routepoints.toArray(), await database.accommodations.toArray())!
    const weather = parseOpenMeteoResponse(stageWeatherResponse(), location)
    const escape = parseEscapeResponse(escapeWeatherResponse(), location, 150)
    await saveStageWeather(trip.id, stage.id, weather, database)
    await saveEscapeWeather(trip.id, escape, database)
    await saveEmergencyNotes(trip.id, 'Nur lokal: Testpolice', database)
    await saveStage({ ...stage, title: 'Neuer Titel' }, false, database)
    await saveTrip({ ...trip, name: 'Neuer Name' }, false, database)
    expect((await database.stages.get(stage.id))?.weatherCache).toEqual(weather)
    expect(await database.trips.get(trip.id)).toMatchObject({ emergencyNotes: 'Nur lokal: Testpolice', escapeWeatherCache: escape })
    const backup = await createBackup(database)
    expect(parseBackupJson(JSON.stringify(backup))).toEqual(backup)
    await restoreBackup(backup, true, database)
    database.close(); await database.open()
    expect((await createBackup(database)).data).toEqual(backup.data)
    const invalid = structuredClone(backup)
    invalid.data.trips[0]!.escapeWeatherCache!.readings[0]!.rainMm = -1
    expect(() => validateBackup(invalid)).toThrow(/Niederschlag/)
  })
  it('rejects a cache for changed destination coordinates, without replacing the prior valid cache', async () => {
    const database = await openDatabase(), stage = (await database.stages.toArray())[0]!
    const cache = parseOpenMeteoResponse(stageWeatherResponse(), { lat: 0, lon: 0 })
    await expect(saveStageWeather(stage.tripId, stage.id, cache, database)).rejects.toThrow(/geändert/)
    expect((await database.stages.get(stage.id))?.weatherCache).toBeUndefined()
    await expect(saveEscapeWeather('missing', parseEscapeResponse(escapeWeatherResponse(), { lat: 0, lon: 0 }, 150), database)).rejects.toThrow(/gelöscht/)
  })
  it('requires confirmation, reuses destination validation and appends uniquely numbered stages without modifying existing records', async () => {
    const database = await openDatabase(), trip = (await database.trips.toArray())[0]!
    const before = (await createBackup(database)).data, pack = parseEmergencyPackage(emergencyPackageFixture())
    await expect(appendEmergencyPackage(trip.id, pack, false, database)).rejects.toThrow(/bestätigt/)
    expect((await createBackup(database)).data).toEqual(before)
    const last = Math.max(...before.stages.map((stage) => stage.dayNumber))
    const added = await appendEmergencyPackage(trip.id, pack, true, database)
    expect(added.stages[0]).toMatchObject({ dayNumber: last + 1, routepointIds: [added.points[0]!.id], notes: expect.stringContaining('UNGEPRÜFTER') })
    expect(await database.stages.bulkGet(before.stages.map((stage) => stage.id))).toEqual(before.stages)
    expect(await database.accommodations.toArray()).toEqual(before.accommodations)
    expect(await database.routepoints.bulkGet(before.routepoints.map((point) => point.id))).toEqual(before.routepoints)
    const again = await appendEmergencyPackage(trip.id, pack, true, database)
    expect(again.stages[0]?.dayNumber).toBe(last + 2)
    expect(again.points[0]?.id).not.toBe(added.points[0]?.id)
  })
  it('rolls back newly imported goals and all metadata if any appended stage fails to save', async () => {
    const database = await openDatabase(), trip = (await database.trips.toArray())[0]!
    const before = (await createBackup(database)).data
    database.stages.hook('creating', () => { throw new Error('Simulierter Etappen-Schreibfehler') })
    await expect(appendEmergencyPackage(trip.id, parseEmergencyPackage(emergencyPackageFixture()), true, database)).rejects.toThrow(/Schreibfehler/)
    expect((await createBackup(database)).data).toEqual(before)
  })
})
