import { afterEach, describe, expect, it } from 'vitest'
import { MotoRoadbookDatabase, createBackup } from './database'
import { saveEmergencyNotes, saveEscapeWeather, saveStageWeather } from './weather'
import { appendEmergencyPackage, saveStage, saveTrip } from './planning'
import { parseEmergencyPackage } from '../lib/emergency'
import { parseEscapeResponse, parseOpenMeteoResponse, stageWeatherLocation } from '../lib/weather'
import { emergencyPackageFixture, escapeWeatherResponse, stageWeatherResponse } from '../test/weatherFixtures'
import { parseBackupJson, restoreBackup, validateBackup } from './backup'

const databases: MotoRoadbookDatabase[] = []
async function openDatabase() {
  const database = new MotoRoadbookDatabase(`weather-${crypto.randomUUID()}`)
  databases.push(database); await database.open()
  return database
}
afterEach(async () => { await Promise.all(databases.splice(0).map((database) => database.delete())) })
describe('persistent weather and additive emergency plans', () => {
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
