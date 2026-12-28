import { afterEach, describe, expect, it } from 'vitest'
import { createBackup, MotoRoadbookDatabase } from './database'
import { createTripFile, importTripFile, parseBackupJson, parseTripArchive, parseTripFileJson, restoreBackup, validateBackup } from './backup'
import { parseGpxRouteOrTrack } from '../lib/routeExport'
import { saveAccommodation, setStageGpx, setStageStreetRoute } from './transfers'
import { loadStandardChecklist, saveStage, saveTrip, setChecklistChecked } from './planning'
import { getUndoHistory } from './undo'
import { drivingMinutes } from '../lib/format'
import { streetLegKey } from '../lib/streetRouting'
import { seedTrip } from './seed'

const databases: MotoRoadbookDatabase[] = []
async function openDatabase() {
  const database = new MotoRoadbookDatabase(`backup-${crypto.randomUUID()}`)
  databases.push(database)
  await database.open()
  return database
}
afterEach(async () => { await Promise.all(databases.splice(0).map((database) => database.delete())) })

async function prepareVersionedTrip(database: MotoRoadbookDatabase) {
  const [trip] = await database.trips.toArray()
  const points = await database.routepoints.where('tripId').equals(trip!.id).toArray()
  const stage = (await database.stages.where('tripId').equals(trip!.id).first())!
  const key = streetLegKey(points[0]!.id, points[1]!.id)
  await loadStandardChecklist(trip!.id, database)
  const routing = {
    defaultProfile: 'moto_smooth' as const,
    defaultAvoid: { avoidMotorways: true, avoidToll: false, avoidFerries: false, avoidUnpaved: true, avoidTownsAndSignals: true },
    legOverrides: { [key]: { profile: 'moto_curvy' as const } },
    routes: {
      [key]: {
        fromId: points[0]!.id, toId: points[1]!.id,
        from: { lat: points[0]!.lat, lon: points[0]!.lon }, to: { lat: points[1]!.lat, lon: points[1]!.lon },
        profile: 'moto_curvy' as const,
        avoid: { avoidMotorways: true, avoidToll: false, avoidFerries: false, avoidUnpaved: true, avoidTownsAndSignals: true },
        distanceKm: 25, geometry: [{ lat: points[0]!.lat, lon: points[0]!.lon }, { lat: points[1]!.lat, lon: points[1]!.lon }],
        engine: 'brouter' as const, calculatedAt: '2026-01-01T00:00:00.000Z',
      },
    },
  }
  await database.trips.update(trip!.id, {
    version: 2, commitMessage: 'Basisreise', journalEntries: [{ id: 'journal-entry', date: trip!.startDate, text: 'Notiz', source: 'manual' }],
    pearlChain: {
      pointIds: points.slice(0, 2).map((point) => point.id), startPointId: points[0]!.id,
      cutAfterPointIds: [], options: { mode: 'distance', maxKm: 200, maxDrivingMinutes: 240, averageSpeedKmh: 45, departureTime: '09:00', sunsetTime: '18:30', sunsetBufferMinutes: 0 },
      streetRouting: routing,
    },
    researchNotes: [{
      id: 'research-note', title: 'Küstenvergleich', tag: 'region', content: '| Ort | Stärke |\n| --- | --- |',
      countryCodes: ['ME'], linkedPointIds: points.slice(0, 2).map((point) => point.id),
      region: { lat: 43, lon: 18, radiusKm: 30, label: 'Montenegro' }, showOnMap: true,
      sourceUrl: 'https://example.com/recherche', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
    }],
  })
  await database.stages.update(stage.id, { polarstepsDraft: { selectedPointIds: stage.routepointIds.slice(0, 1), anecdotes: 'Fähranleger', tone: 'adventure', generatedText: 'Notiz' } })
  return { trip: (await database.trips.get(trip!.id))!, points, stage }
}

describe('validated backup replacement', () => {
  it('round-trips V4 including checklists, card notes, bookings, drafts and tracks; replaces extras instead of merging', async () => {
    const database = await openDatabase()
    await database.trips.toCollection().modify({ travelerProfile: { greeting: 'Hallo, ', farewell: 'Bis bald', ridersAndBikes: 'Testfahrer mit Reisemotorrad und Koffern' } })
    const stage = (await database.stages.toArray())[0]!
    const track = parseGpxRouteOrTrack('<gpx><trk><trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon="0.1"/></trkseg></trk></gpx>')
    await setStageGpx(stage.tripId, stage.id, track, database)
    await database.stages.update(stage.id, { polarstepsDraft: { selectedPointIds: [], anecdotes: 'Kaffee', tone: 'adventure', generatedText: 'Unverändert erhalten' } })
    await loadStandardChecklist(stage.tripId, database)
    const item = (await database.checklistItems.toArray())[0]!
    await setChecklistChecked(stage.tripId, item.id, true, database)
    await database.checklistItems.update(item.id, { note: 'Meine Vorbereitung' })
    const backup = await createBackup(database)
    const checked = parseBackupJson(`\uFEFF${JSON.stringify(backup)}`)
    expect(checked).toEqual(backup)
    const inconsistent = structuredClone(checked)
    inconsistent.data.stages[0]!.estimatedDistanceKm += 1
    expect(() => validateBackup(inconsistent)).toThrow(/GPX-Distanz/)
    await database.trips.add({ ...backup.data.trips[0]!, id: 'local-extra' })
    await database.accommodations.update(backup.data.accommodations[0]!.id, { bookingNumber: 'Lokal geändert' })
    await expect(restoreBackup(checked, false, database)).rejects.toThrow(/bestätigt/)
    expect(await database.trips.count()).toBe(2)
    await restoreBackup(checked, true, database)
    expect((await createBackup(database)).data).toEqual(backup.data)
    database.close()
    await database.open()
    expect((await createBackup(database)).data).toEqual(backup.data)
  })

  it('validates research notes in full and single-trip V4 exports without changing the schema version', async () => {
    const database = await openDatabase()
    const prepared = await prepareVersionedTrip(database)
    const note = prepared.trip.researchNotes?.[0]
    expect(note?.content).toContain('| Ort | Stärke |')
    const backup = await createBackup(database)
    expect(backup.schemaVersion).toBe(4)
    expect(parseBackupJson(JSON.stringify(backup)).data.trips.find((trip) => trip.id === prepared.trip.id)?.researchNotes).toEqual(prepared.trip.researchNotes)
    const invalid = structuredClone(backup)
    invalid.data.trips.find((trip) => trip.id === prepared.trip.id)!.researchNotes![0]!.region!.radiusKm = -1
    expect(() => validateBackup(invalid)).toThrow(/Regionsradius/)
    const file = await createTripFile(prepared.trip.id, 'Recherche ergänzt', false, database)
    expect(parseTripFileJson(JSON.stringify(file)).data.trip.researchNotes).toEqual(prepared.trip.researchNotes)
  })
  it('accepts existing V2 snapshots and rejects wrong formats, unsupported versions, missing tables and broken references', async () => {
    const database = await openDatabase()
    const backup = await createBackup(database)
    expect(validateBackup({ ...backup, schemaVersion: 2 }).data).toEqual(backup.data)
    expect(() => parseBackupJson('not json')).toThrow(/JSON/)
    expect(() => validateBackup({ ...backup, format: 'other' })).toThrow(/Format/)
    expect(() => validateBackup({ ...backup, schemaVersion: 5 })).toThrow(/Schema/)
    expect(() => validateBackup({ ...backup, data: { trips: [] } })).toThrow(/Array/)
    expect(() => validateBackup({ ...backup, data: { ...backup.data, trips: [...backup.data.trips, ...backup.data.trips] } })).toThrow(/doppelte IDs/)
    expect(() => validateBackup({ ...backup, data: { ...backup.data, accommodations: [] } })).toThrow(/Unterkunft fehlt/)
    expect(() => validateBackup({ ...backup, data: { ...backup.data, routepoints: backup.data.routepoints.map((point, index) => index ? point : { ...point, lat: 999 }) } })).toThrow(/GPS/)
    const before = (await createBackup(database)).data
    await expect(restoreBackup({ ...backup, data: { ...backup.data, trips: [] } }, true, database)).rejects.toThrow(/Reisezuordnung/)
    expect((await createBackup(database)).data).toEqual(before)
  })
  it('rolls back all six tables if the final checklist write fails after clearing and writing the other tables', async () => {
    const database = await openDatabase()
    await loadStandardChecklist((await database.trips.toArray())[0]!.id, database)
    const backup = await createBackup(database), target = backup.data.checklistItems[0]!.id
    database.checklistItems.hook('creating', (_key, item) => { if (item.id === target) throw new Error('Simulierter Schreibfehler') })
    await expect(restoreBackup(backup, true, database)).rejects.toThrow(/Schreibfehler/)
    expect((await createBackup(database)).data).toEqual(backup.data)
  })
  it('accepts V2/V3 without checklists but requires the table for V4 and rejects invalid or orphaned checklist rows', async () => {
    const database = await openDatabase(), backup = await createBackup(database)
    const legacyData = { ...backup.data }
    Reflect.deleteProperty(legacyData, 'checklistItems')
    for (const version of [2, 3]) expect(validateBackup({ ...backup, schemaVersion: version, data: legacyData }).data.checklistItems).toEqual([])
    expect(() => validateBackup({ ...backup, data: legacyData })).toThrow(/checklistItems/)
    await loadStandardChecklist(backup.data.trips[0]!.id, database)
    const full = await createBackup(database), item = full.data.checklistItems[0]!
    for (const change of [{ checked: 1 }, { phase: 'later' }, { context: 'hotel' }, { group: 'invalid' }, { note: 12 }, { title: ' ' }]) {
      expect(() => validateBackup({ ...full, data: { ...full.data, checklistItems: [{ ...item, ...change }] } })).toThrow()
    }
    expect(() => validateBackup({ ...full, data: { ...full.data, checklistItems: [item, item] } })).toThrow(/doppelte IDs/)
    expect(() => validateBackup({ ...full, data: { ...full.data, checklistItems: [{ ...item, tripId: 'missing' }] } })).toThrow(/Reisezuordnung/)
    await restoreBackup({ ...backup, schemaVersion: 3, data: legacyData }, true, database)
    expect(await database.checklistItems.count()).toBe(0)
  })
})

describe('single trip version files and archive index', () => {
  it('exports one validated trip with version metadata and all child table counts', async () => {
    const database = await openDatabase()
    const prepared = await prepareVersionedTrip(database)
    const file = await createTripFile(prepared.trip.id, 'Mehr Durmitor', true, database)
    expect(file.format).toBe('motoroadbook-trip')
    expect(file.formatVersion).toBe(1)
    expect(file.tripName).toBe(prepared.trip.name)
    expect(file.version).toBe(3)
    expect(file.commitMessage).toBe('Mehr Durmitor')
    expect(file.counts).toEqual({
      countryInfos: file.data.countryInfos.length,
      stages: file.data.stages.length,
      accommodations: file.data.accommodations.length,
      routepoints: file.data.routepoints.length,
      checklistItems: file.data.checklistItems.length,
    })
    expect(file.data.trip.id).toBe(prepared.trip.id)
    expect(parseTripFileJson(JSON.stringify(file))).toEqual(file)
    expect((await database.trips.get(prepared.trip.id))?.version).toBe(3)
  })

  it('imports additively with every relationship remapped and leaves all existing trips and their rows unchanged', async () => {
    const database = await openDatabase()
    const prepared = await prepareVersionedTrip(database)
    const other = await saveTrip({ ...seedTrip, id: 'foreign-trip', name: 'Fremde Reise', countryCodes: ['CH'] }, true, database)
    const sourceFile = await createTripFile(prepared.trip.id, 'Abzweig', false, database)
    const before = await createBackup(database)
    const imported = await importTripFile(sourceFile, 'add', false, database)
    expect(imported.id).not.toBe(sourceFile.data.trip.id)
    expect(imported).toMatchObject({ version: 2, parentTripName: sourceFile.tripName, parentVersion: 2, commitMessage: 'Abzweig' })
    expect(imported.journalEntries?.[0]?.id).not.toBe('journal-entry')
    expect(imported.researchNotes?.[0]?.id).not.toBe('research-note')

    const addedPoints = await database.routepoints.where('tripId').equals(imported.id).toArray()
    const addedStages = await database.stages.where('tripId').equals(imported.id).toArray()
    const addedStays = await database.accommodations.where('tripId').equals(imported.id).toArray()
    const originalPointIds = new Set(sourceFile.data.routepoints.map((point) => point.id))
    expect(addedPoints).toHaveLength(sourceFile.counts.routepoints)
    expect(addedPoints.every((point) => !originalPointIds.has(point.id))).toBe(true)
    expect(imported.researchNotes?.[0]?.linkedPointIds?.every((id) => addedPoints.some((point) => point.id === id))).toBe(true)
    expect(addedStages.every((stage) => stage.routepointIds.every((id) => addedPoints.some((point) => point.id === id)))).toBe(true)
    expect(addedStages.every((stage) => !sourceFile.data.stages.some((source) => source.id === stage.id))).toBe(true)
    expect(addedStages.every((stage) => [stage.startAccommodationId, stage.endAccommodationId].every((id) => id === undefined || addedStays.some((stay) => stay.id === id)))).toBe(true)
    const sourceStoryStage = sourceFile.data.stages.find((stage) => stage.polarstepsDraft)
    if (!sourceStoryStage?.polarstepsDraft) throw new Error('Quell-Etappe mit Polarsteps-Entwurf fehlt')
    const importedStoryStage = addedStages.find((stage) => stage.title === sourceStoryStage.title)
    expect(importedStoryStage?.polarstepsDraft?.selectedPointIds).toHaveLength(sourceStoryStage.polarstepsDraft.selectedPointIds.length)
    expect(importedStoryStage?.polarstepsDraft?.selectedPointIds.every((id) => addedPoints.some((point) => point.id === id))).toBe(true)
    const chain = imported.pearlChain!
    const route = Object.values(chain.streetRouting!.routes)[0]!
    expect(chain.pointIds.every((id) => addedPoints.some((point) => point.id === id))).toBe(true)
    expect(chain.streetRouting!.legOverrides[streetLegKey(route.fromId, route.toId)]).toEqual({ profile: 'moto_curvy' })
    expect(chain.streetRouting!.routes[streetLegKey(route.fromId, route.toId)]?.fromId).toBe(route.fromId)
    expect(await database.trips.get(other.id)).toEqual(other)
    for (const tableName of ['trips', 'countryInfos', 'stages', 'accommodations', 'routepoints', 'checklistItems'] as const) {
      for (const row of before.data[tableName]) expect(await database.table(tableName).get(row.id)).toEqual(row)
    }
  })

  it('indexes single-trip files and full backups while reporting malformed and unsupported files', async () => {
    const database = await openDatabase()
    const prepared = await prepareVersionedTrip(database)
    const tripFile = await createTripFile(prepared.trip.id, 'Archivstand', false, database)
    const backup = await createBackup(database)
    const scan = parseTripArchive([
      { name: 'tour.json', text: JSON.stringify(tripFile) },
      { name: 'vollbackup.json', text: JSON.stringify(backup) },
      { name: 'defekt.json', text: '{kaputt' },
      { name: 'unbekannt.json', text: JSON.stringify({ format: 'other' }) },
      { name: 'notiz.txt', text: 'Kein JSON' },
    ])
    expect(scan.entries).toHaveLength(2)
    expect(scan.entries.map((entry) => entry.tripFile.tripName)).toEqual([prepared.trip.name, prepared.trip.name])
    expect(scan.errors).toHaveLength(3)
    expect(scan.errors.map((error) => error.fileName)).toEqual(['defekt.json', 'unbekannt.json', 'notiz.txt'])
  })
})

describe('bookings and GPX persistence', () => {
  it('saves and undoes calculated street routes, rejecting changed route coordinates', async () => {
    const database = await openDatabase()
    const stage = (await database.stages.toArray())[0]!
    const points = await database.routepoints.toArray(), stays = await database.accommodations.toArray()
    const route = { name: 'Straßenroute', source: 'route' as const, distanceSource: 'street-routing' as const, segments: [[{ lat: 43, lon: 17 }, { lat: 43.1, lon: 17.1 }]], distanceKm: 25.123456, importedAt: new Date().toISOString() }
    await setStageStreetRoute(stage, points, stays, route, database)
    expect(await database.stages.get(stage.id)).toMatchObject({ importedTrack: route, estimatedDistanceKm: route.distanceKm })
    const awaitedBackup = await createBackup(database)
    expect(() => validateBackup(awaitedBackup)).not.toThrow()
    await getUndoHistory(database).undo()
    expect(await database.stages.get(stage.id)).toEqual(stage)
    await database.routepoints.update(stage.routepointIds[0]!, { lat: 40 })
    await expect(setStageStreetRoute(stage, points, stays, route, database)).rejects.toThrow(/zwischenzeitlich/)
    expect(await database.stages.get(stage.id)).toEqual(stage)
  })
  it('atomically imports track, distance and calibrated speed with one Undo and preserves unrelated later notes', async () => {
    const database = await openDatabase(), stage = (await database.stages.toArray())[0]!
    await database.stages.update(stage.id, { estimatedDistanceKm: 0, averageSpeedKmh: 0 })
    const track = parseGpxRouteOrTrack('<gpx><trk><trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon="2.1"/></trkseg></trk></gpx>')
    await setStageGpx(stage.tripId, stage.id, track, database, '05:20')
    const saved = (await database.stages.get(stage.id))!
    expect(saved).toMatchObject({ estimatedDistanceKm: track.distanceKm, averageSpeedKmh: track.distanceKm / 320 * 60, notes: stage.notes, importedTrack: { segments: track.segments } })
    expect(drivingMinutes(saved)).toBe(320)
    const history = getUndoHistory(database)
    expect(history.getSnapshot().count).toBe(1)
    await database.stages.update(stage.id, { notes: 'Spätere unabhängige Notiz' })
    await history.undo()
    const restored = (await database.stages.get(stage.id))!
    expect(restored).toMatchObject({ estimatedDistanceKm: 0, averageSpeedKmh: 0, notes: 'Spätere unabhängige Notiz' })
    expect(restored.importedTrack).toBeUndefined()
    await expect(setStageGpx(stage.tripId, stage.id, track, database, '05:80')).rejects.toThrow(/HH:MM/)
    expect(await database.stages.get(stage.id)).toEqual(restored)
    expect(history.getSnapshot().count).toBe(0)
  })
  it('edits shared accommodation IDs and creates/assigns stays atomically without overwriting stage data', async () => {
    const database = await openDatabase(), stage = (await database.stages.toArray())[0]!
    const original = (await database.accommodations.get(stage.endAccommodationId!))!
    const stay = { ...original, name: 'Gebucht & bezahlt', status: 'paid' as const, bookingNumber: 'ABC-123', notes: 'Garage · Check-in 18 Uhr' }
    await saveAccommodation(stay, stage.id, 'endAccommodationId', false, database)
    expect(await database.accommodations.get(stay.id)).toEqual(stay)
    const newStay = { ...stay, id: 'new-stay', lat: 0, lon: 0 }
    await saveAccommodation(newStay, stage.id, 'startAccommodationId', true, database)
    expect(await database.stages.get(stage.id)).toMatchObject({ startAccommodationId: newStay.id, notes: stage.notes, routepointIds: stage.routepointIds })
    await expect(saveAccommodation({ ...newStay, id: 'orphan' }, 'missing', 'startAccommodationId', true, database)).rejects.toThrow(/Etappe/)
    expect(await database.accommodations.get('orphan')).toBeUndefined()
    await expect(saveAccommodation({ ...stay, lat: 91 }, stage.id, 'endAccommodationId', false, database)).rejects.toThrow(/GPS/)
  })
  it('updates exact GPX kilometers without losing notes/drafts, retains the latest geometry on metadata saves and explicitly removes it', async () => {
    const database = await openDatabase(), stage = (await database.stages.toArray())[0]!
    const track = parseGpxRouteOrTrack('<gpx><rte><rtept lat="0" lon="0"/><rtept lat="0" lon="0.1"/></rte></gpx>')
    await setStageGpx(stage.tripId, stage.id, track, database)
    const saved = (await database.stages.get(stage.id))!
    expect(saved).toMatchObject({ estimatedDistanceKm: track.distanceKm, importedTrack: { segments: track.segments }, notes: stage.notes, routepointIds: stage.routepointIds })
    await saveStage({ ...saved, title: 'Neuer Titel' }, false, database)
    expect((await database.stages.get(stage.id))?.importedTrack).toEqual(saved.importedTrack)
    await expect(saveStage({ ...saved, estimatedDistanceKm: 50 }, false, database)).rejects.toThrow(/GPX-Distanz/)
    await setStageGpx(stage.tripId, stage.id, null, database)
    expect((await database.stages.get(stage.id))?.importedTrack).toBeUndefined()
    expect((await database.stages.get(stage.id))?.estimatedDistanceKm).toBe(track.distanceKm)
  })
})
