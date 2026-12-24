import { afterEach, describe, expect, it } from 'vitest'
import { createBackup, MotoRoadbookDatabase } from './database'
import { parseBackupJson, restoreBackup, validateBackup } from './backup'
import { parseGpxRouteOrTrack } from '../lib/routeExport'
import { saveAccommodation, setStageGpx } from './transfers'
import { loadStandardChecklist, saveStage, setChecklistChecked } from './planning'
import { getUndoHistory } from './undo'
import { drivingMinutes } from '../lib/format'

const databases: MotoRoadbookDatabase[] = []
async function openDatabase() {
  const database = new MotoRoadbookDatabase(`backup-${crypto.randomUUID()}`)
  databases.push(database)
  await database.open()
  return database
}
afterEach(async () => { await Promise.all(databases.splice(0).map((database) => database.delete())) })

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

describe('bookings and GPX persistence', () => {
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
