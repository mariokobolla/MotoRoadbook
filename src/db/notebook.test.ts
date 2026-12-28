import { afterEach, describe, expect, it } from 'vitest'
import { createBackup, MotoRoadbookDatabase } from './database'
import { getUndoHistory } from './undo'
import { saveDayNotes, saveNotebookField, saveStoryDraft } from './notebook'
import { adoptPearlChain, appendEmergencyPackage, deleteChecklistItem, deleteRoutepoint, deleteStage, deleteTrip, loadStandardChecklist, saveChecklistItem, savePearlChain, saveRoutepoint, saveStage, saveTrip, setChecklistChecked } from './planning'
import { deleteAccommodation, saveAccommodation, setStageGpx } from './transfers'
import { initialStoryDraft } from '../lib/polarsteps'
import { parseBackupJson, restoreBackup, validateBackup } from './backup'
import { seedRoutepoints, seedStages, seedTrip } from './seed'
import { emergencyPackageFixture } from '../test/weatherFixtures'
import { parseEmergencyPackage } from '../lib/emergency'
import { parseGpxRouteOrTrack } from '../lib/routeExport'
import type { PearlChainPlan } from '../types/tour'
import { referenceCountries } from './countries'
import { saveCountryCheck, saveCountryResearch, saveManualCountryInfo } from './regulations'

const databases: MotoRoadbookDatabase[] = []
async function openDatabase() {
  const database = new MotoRoadbookDatabase(`notebook-${crypto.randomUUID()}`)
  databases.push(database); await database.open()
  return database
}
afterEach(async () => { await Promise.all(databases.splice(0).map((database) => database.delete())) })
const plan: PearlChainPlan = {
  pointIds: seedRoutepoints.slice(0, 3).map((point) => point.id), cutAfterPointIds: [seedRoutepoints[1]!.id],
  options: { mode: 'distance', maxKm: 10000, maxDrivingMinutes: 240, averageSpeedKmh: 1000, departureTime: '08:00', sunsetTime: '23:00', sunsetBufferMinutes: 30 },
}

describe('transactional Undo and optional journal persistence', () => {
  it('restores a deleted goal together with stage/story/chain references in one step', async () => {
    const database = await openDatabase(), stage = seedStages[0]!, point = seedRoutepoints.find((point) => point.id === stage.routepointIds[0])!
    await database.stages.update(stage.id, { polarstepsDraft: { ...initialStoryDraft(stage), generatedText: 'Geschichte' } })
    await savePearlChain(seedTrip.id, { ...plan, startPointId: plan.pointIds[0]! }, database)
    const before = (await createBackup(database)).data, history = getUndoHistory(database); history.clear()
    await deleteRoutepoint(seedTrip.id, point.id, database)
    expect(await database.routepoints.get(point.id)).toBeUndefined()
    expect(history.getSnapshot()).toMatchObject({ count: 1, label: 'Ziel gelöscht' })
    await history.undo()
    expect((await createBackup(database)).data).toEqual(before)
  })
  it('undoes goal edits while preserving unrelated new fields, rejects conflicting changes without partial restoration', async () => {
    const database = await openDatabase(), point = seedRoutepoints[0]!, history = getUndoHistory(database)
    await saveRoutepoint({ ...point, name: 'Neuer Name' }, false, database)
    await database.routepoints.update(point.id, { description: 'Unabhängige neue Beschreibung' })
    await history.undo()
    expect(await database.routepoints.get(point.id)).toMatchObject({ name: point.name, description: 'Unabhängige neue Beschreibung' })
    await deleteRoutepoint(seedTrip.id, point.id, database)
    await database.routepoints.add({ ...point, name: 'Anderer Tab' })
    const before = (await createBackup(database)).data
    await expect(history.undo()).rejects.toThrow(/außerhalb/)
    expect((await createBackup(database)).data).toEqual(before)
    expect(history.getSnapshot().count).toBe(1)
  })
  it('undoes stage edits/deletion and shared accommodation edits/deletion without orphaning references', async () => {
    const database = await openDatabase(), stage = seedStages[0]!, history = getUndoHistory(database)
    const stay = (await database.accommodations.get(stage.endAccommodationId!))!
    const before = (await createBackup(database)).data
    await saveAccommodation({ ...stay, bookingNumber: 'NEU' }, stage.id, 'endAccommodationId', false, database); await history.undo()
    expect((await createBackup(database)).data).toEqual(before)
    await expect(deleteAccommodation(seedTrip.id, stay.id, false, database)).rejects.toThrow(/bestätigt/)
    await deleteAccommodation(seedTrip.id, stay.id, true, database)
    expect((await database.stages.toArray()).every((item) => item.startAccommodationId !== stay.id && item.endAccommodationId !== stay.id)).toBe(true)
    await history.undo(); expect((await createBackup(database)).data).toEqual(before)
    await saveStage({ ...stage, title: 'Neuer Titel' }, false, database); await history.undo()
    await deleteStage(seedTrip.id, stage.id, database); await history.undo()
    expect((await createBackup(database)).data).toEqual(before)
    const track = parseGpxRouteOrTrack('<gpx><rte><rtept lat="0" lon="0"/><rtept lat="0" lon="1"/></rte></gpx>')
    await setStageGpx(seedTrip.id, stage.id, track, database); await history.undo()
    expect((await createBackup(database)).data).toEqual(before)
  })
  it('undoes checklist changes/deletion and a nested emergency import as single atomic actions', async () => {
    const database = await openDatabase(), history = getUndoHistory(database)
    await loadStandardChecklist(seedTrip.id, database)
    const item = (await database.checklistItems.toArray())[0]!
    await setChecklistChecked(seedTrip.id, item.id, true, database); await history.undo()
    expect((await database.checklistItems.get(item.id))?.checked).toBe(false)
    await saveChecklistItem({ ...item, title: 'Bearbeitet' }, false, database); await history.undo()
    await deleteChecklistItem(seedTrip.id, item.id, database); await history.undo()
    expect(await database.checklistItems.get(item.id)).toEqual(item)
    history.clear()
    const before = (await createBackup(database)).data
    await appendEmergencyPackage(seedTrip.id, parseEmergencyPackage(emergencyPackageFixture()), true, database)
    expect(history.getSnapshot().count).toBe(1)
    await history.undo(); expect((await createBackup(database)).data).toEqual(before)
  })
  it('restores complete pre-adoption stages/drafts/bookings and removes only new placeholders, with opt-in logging', async () => {
    const database = await openDatabase(), history = getUndoHistory(database), stage = seedStages[0]!
    await saveStage({ ...stage, title: 'Ohne Log' }, false, database)
    expect((await database.trips.get(seedTrip.id))?.journalEntries).toBeUndefined()
    await saveNotebookField(seedTrip.id, 'logPlanningChanges', true, false, database)
    await saveDayNotes(seedTrip.id, stage.id, 'Historische Erinnerung', '', database)
    await saveStoryDraft(seedTrip.id, stage.id, { ...initialStoryDraft(stage), generatedText: 'Alter Entwurf' }, initialStoryDraft(stage), database)
    const before = (await createBackup(database)).data; history.clear()
    await adoptPearlChain(seedTrip.id, plan, await database.stages.toArray(), true, database)
    const log = (await database.trips.get(seedTrip.id))?.journalEntries
    expect(log).toHaveLength(1)
    expect(log?.[0]).toMatchObject({ source: 'automatic' })
    expect(history.getSnapshot().count).toBe(1)
    await history.undo()
    expect((await createBackup(database)).data).toEqual(before)
  })
  it('records neither failed writes nor no-ops, and rolls back an Undo whose later write fails', async () => {
    const database = await openDatabase(), history = getUndoHistory(database), point = seedRoutepoints[0]!
    await saveRoutepoint(point, false, database)
    expect(history.getSnapshot().count).toBe(0)
    await expect(saveStage({ ...seedStages[0]!, dayNumber: 2 }, false, database)).rejects.toThrow(/vergeben/)
    expect(history.getSnapshot().count).toBe(0)
    await deleteRoutepoint(seedTrip.id, point.id, database)
    const before = (await createBackup(database)).data
    database.routepoints.hook('creating', () => { throw new Error('Wiederherstellung fehlgeschlagen') })
    await expect(history.undo()).rejects.toThrow(/Wiederherstellung/)
    expect((await createBackup(database)).data).toEqual(before)
    expect(history.getSnapshot().count).toBe(1)
  })
  it('retains newest independent notes during metadata saves and rejects stale Auto-Save values', async () => {
    const database = await openDatabase(), stage = seedStages[0]!, trip = seedTrip
    await saveDayNotes(trip.id, stage.id, 'Eine echte Erinnerung', '', database)
    await expect(saveDayNotes(trip.id, stage.id, 'Veraltet', '', database)).rejects.toThrow(/zwischenzeitlich/)
    await saveStage({ ...stage, title: 'Bearbeitete Etappe' }, false, database)
    expect((await database.stages.get(stage.id))?.dayNotes).toBe('Eine echte Erinnerung')
    await saveNotebookField(trip.id, 'journalEntries', [{ id: 'log', date: trip.startDate, text: 'Bikes gepackt', source: 'manual' }], [], database)
    await saveNotebookField(trip.id, 'prologDraft', { title: 'Vorfreude', text: 'Geplant, noch nicht gefahren' }, { title: '', text: '' }, database)
    await saveTrip({ ...trip, name: 'Geändert' }, false, database)
    expect(await database.trips.get(trip.id)).toMatchObject({ journalEntries: [{ text: 'Bikes gepackt' }], prologDraft: { title: 'Vorfreude' } })
    const notes = await saveNotebookField(trip.id, 'notes', 'Neu', trip.notes, database)
    expect(notes).toBe('Neu')
    await expect(saveNotebookField(trip.id, 'notes', 'Nicht überschreiben', trip.notes, database)).rejects.toThrow(/zwischenzeitlich/)
    await getUndoHistory(database).undo()
    expect((await database.trips.get(trip.id))?.notes).toBe(trip.notes)
  })
  it('round-trips optional journals, opt-in, prolog and day notes in V4; replacement and trip deletion clear stale history', async () => {
    const database = await openDatabase(), stage = seedStages[0]!, history = getUndoHistory(database)
    await saveNotebookField(seedTrip.id, 'journalEntries', [{ id: 'log', date: '2026-09-01', text: 'Planung', source: 'manual' }], [], database)
    await saveNotebookField(seedTrip.id, 'logPlanningChanges', true, false, database)
    await saveNotebookField(seedTrip.id, 'prologDraft', { title: 'Prolog', text: 'Vorfreude' }, { title: '', text: '' }, database)
    await saveDayNotes(seedTrip.id, stage.id, 'Unterwegs', '', database)
    const backup = await createBackup(database)
    expect(backup.schemaVersion).toBe(4)
    expect(parseBackupJson(JSON.stringify(backup))).toEqual(backup)
    for (const changes of [{ logPlanningChanges: 1 }, { journalEntries: [{ id: 'x', date: 'not-a-date', text: 'x', source: 'manual' }] }, { prologDraft: { title: 12, text: 'x' } }]) {
      expect(() => validateBackup({ ...backup, data: { ...backup.data, trips: [{ ...backup.data.trips[0], ...changes }] } })).toThrow()
    }
    await restoreBackup(backup, true, database)
    expect((await createBackup(database)).data).toEqual(backup.data)
    expect(history.getSnapshot().count).toBe(0)
    await saveDayNotes(seedTrip.id, stage.id, 'Neu', 'Unterwegs', database)
    await deleteTrip(seedTrip.id, true, database)
    expect(history.getSnapshot().count).toBe(0)
  })
  it('appends dated, sourced web research without replacing concurrent country notes or mutating saved reference rules', async () => {
    const database = await openDatabase(), country = referenceCountries.find((country) => country.countryCode === 'F')!
    await database.countryInfos.update(country.id, { notes: 'Eigene neue Notiz', tollMotorcycle: 'Eigene Mautinfo' })
    const result = { text: 'Quellen prüfen', checkedAt: '2026-06-02T12:00:00.000Z', sources: [{ title: 'Betreiber', url: 'https://www.autoroutes.fr/' }] }
    await saveCountryResearch(country, result, database)
    const saved = (await database.countryInfos.get(country.id))!
    expect(saved.notes).toContain('Eigene neue Notiz')
    expect(saved.notes).toContain(result.checkedAt)
    expect(saved.notes).toContain(result.sources[0]!.url)
    expect(saved.tollMotorcycle).toBe('Eigene Mautinfo')
    await saveCountryResearch(country, result, database)
    expect((await database.countryInfos.get(country.id))?.notes).toBe(saved.notes)
  })
  it('saves structured country fields and source metadata with Undo, and supports manual edits', async () => {
    const database = await openDatabase(), country = referenceCountries.find((item) => item.countryCode === 'F')!
    const history = getUndoHistory(database)
    history.clear()
    const result = {
      format: 'motoroadbook-country-check' as const, checkedAt: '2026-06-02T12:00:00.000Z',
      tollMotorcycle: 'Neue Motorrad-Mautinfo', tollCostEstimate: 'Neue Kostenschätzung',
      entryAndDocuments: 'Neue Dokumenteninfo', insuranceAndAdac: 'Neue Versicherungsinfo',
      creditCardAndCash: 'Neue Bargeldinfo', roamingAndMobile: 'Neue Roaminginfo',
      notes: 'Neue KI-Notiz', sources: [{ title: 'Offizielle Quelle', url: 'https://www.autoroutes.fr/' }],
    }
    await saveCountryCheck(country, result, database)
    expect(await database.countryInfos.get(country.id)).toMatchObject({
      tollMotorcycle: result.tollMotorcycle, creditCardAndCash: result.creditCardAndCash,
      countryCheck: { checkedAt: result.checkedAt, sources: result.sources },
    })
    await history.undo()
    expect(await database.countryInfos.get(country.id)).toEqual(country)

    await saveManualCountryInfo(country, { tollMotorcycle: 'Manuell korrigiert', notes: 'Eigene Notiz' }, database)
    expect(await database.countryInfos.get(country.id)).toMatchObject({ tollMotorcycle: 'Manuell korrigiert', notes: 'Eigene Notiz' })
    await history.undo()
    expect(await database.countryInfos.get(country.id)).toEqual(country)
  })
})
