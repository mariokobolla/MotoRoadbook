import { afterEach, describe, expect, it } from 'vitest'
import { createBackup, MotoRoadbookDatabase } from './database'
import { adoptPearlChain, branchTrip, createEveningFuelStop, deleteResearchNote, deleteRoutepoint, deleteStage, deleteTrip, importIdeas, loadStandardChecklist, savePearlChain, saveResearchNote, saveRoutepoint, saveRoutepointPosition, saveRoutepointStatus, saveStage, saveTrip } from './planning'
import { COUNTRY_REFERENCE_SCOPE, referenceCountries } from './countries'
import { seedRoutepoints, seedStages, seedTrip } from './seed'
import { addCalendarDays, previewDays } from '../lib/stageCutter'
import type { PearlChainPlan } from '../types/tour'
import { getUndoHistory } from './undo'
import { createDefaultStreetRouting, createStreetRouteCache, streetLegKey } from '../lib/streetRouting'
import { validateBackup } from './backup'

const databases: MotoRoadbookDatabase[] = []
async function openDatabase() {
  const database = new MotoRoadbookDatabase(`planning-${crypto.randomUUID()}`)
  databases.push(database)
  await database.open()
  return database
}
afterEach(async () => { await Promise.all(databases.splice(0).map((database) => database.delete())) })
const plan: PearlChainPlan = {
  pointIds: seedRoutepoints.slice(0, 3).map((point) => point.id), cutAfterPointIds: [seedRoutepoints[1]!.id],
  options: { mode: 'distance', maxKm: 10000, maxDrivingMinutes: 240, averageSpeedKmh: 1000, departureTime: '08:00', sunsetTime: '23:00', sunsetBufferMinutes: 30 },
}

describe('atomic planning operations', () => {
  it('corrects only position / Maps link, optionally appends POI notes and undoes them without losing newer metadata', async () => {
    const database = await openDatabase(), original = seedRoutepoints[0]!
    const before = (await createBackup(database)).data
    await database.routepoints.update(original.id, { name: 'Neuer Name', description: 'Neuere Beschreibung' })
    const corrected = await saveRoutepointPosition(original, { lat: 42.7, lon: 22.3 }, 'OSM: Parkplatz · 24/7', database)
    expect(corrected).toMatchObject({ name: 'Neuer Name', lat: 42.7, lon: 22.3, description: 'Neuere Beschreibung\n\nOSM: Parkplatz · 24/7', googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=42.7,22.3&hl=de' })
    expect((await createBackup(database)).data.stages).toEqual(before.stages)
    expect((await createBackup(database)).data.accommodations).toEqual(before.accommodations)
    expect(getUndoHistory(database).getSnapshot()).toMatchObject({ count: 1, label: 'Zielposition justiert' })
    await database.routepoints.update(original.id, { name: 'Noch neuerer Name' })
    await getUndoHistory(database).undo()
    expect(await database.routepoints.get(original.id)).toEqual({ ...original, name: 'Noch neuerer Name', description: 'Neuere Beschreibung' })
    await saveRoutepointPosition(original, { lat: 43.4, lon: 17.9 }, '', database)
    expect((await database.routepoints.get(original.id))?.description).toBe('Neuere Beschreibung')
    database.close(); await database.open()
    expect((await database.routepoints.get(original.id))?.lat).toBe(43.4)
  })
  it('rejects stale, foreign, missing or invalid position updates without adding history', async () => {
    const database = await openDatabase(), point = seedRoutepoints[0]!
    await expect(saveRoutepointPosition(point, { lat: 91, lon: 0 }, '', database)).rejects.toThrow(/GPS/)
    await database.trips.add({ ...seedTrip, id: 'foreign-trip' })
    await expect(saveRoutepointPosition({ ...point, tripId: 'foreign-trip' }, { lat: 0, lon: 0 }, '', database)).rejects.toThrow(/gehört nicht/)
    await expect(saveRoutepointPosition({ ...point, id: 'missing' }, { lat: 0, lon: 0 }, '', database)).rejects.toThrow(/gelöscht/)
    await database.routepoints.update(point.id, { lat: 44 })
    await expect(saveRoutepointPosition(point, { lat: 43, lon: 18 }, '', database)).rejects.toThrow(/zwischenzeitlich/)
    expect((await database.routepoints.get(point.id))?.lat).toBe(44)
    expect(getUndoHistory(database).getSnapshot().count).toBe(0)
  })
  it('rolls back coordinate / description changes on a write failure and records no Undo action', async () => {
    const database = await openDatabase(), point = seedRoutepoints[0]!, before = (await createBackup(database)).data
    database.routepoints.hook('updating', () => { throw new Error('GPS-Schreibfehler') })
    await expect(saveRoutepointPosition(point, { lat: 0, lon: 0 }, 'POI-Notiz', database)).rejects.toThrow(/Schreibfehler/)
    expect((await createBackup(database)).data).toEqual(before)
    expect(getUndoHistory(database).getSnapshot().count).toBe(0)
  })
  it('creates and edits trips with normalized country codes, preserving archived country notes and the latest chain', async () => {
    const database = await openDatabase()
    const created = await saveTrip({ ...seedTrip, id: 'new-trip', name: ' Meine Reise ', countryCodes: ['ch', 'CHE', 'ge', 'XYZ'] }, true, database)
    expect(created.name).toBe('Meine Reise')
    expect(created.countryCodes).toEqual(['CH', 'GE', 'XYZ'])
    const countries = await database.countryInfos.where('tripId').equals(created.id).toArray()
    expect(countries).toHaveLength(3)
    expect(countries.find((country) => country.countryCode === 'XYZ')).toMatchObject({ roamingWarning: expect.stringContaining('unbekannt') })
    const swiss = countries.find((country) => country.countryCode === 'CH')!
    await database.countryInfos.update(swiss.id, { notes: 'Eigene Notiz', creditCardAndCash: 'Bank erledigt' })
    const savedNote = { id: 'preserved-research', title: 'Recherche', tag: 'tech' as const, content: 'Notiztext', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
    await database.trips.update(created.id, { researchNotes: [savedNote] })
    await saveTrip({ ...created, countryCodes: ['TR'] }, false, database)
    expect((await database.trips.get(created.id))?.researchNotes).toEqual([savedNote])
    await database.trips.update(created.id, { pearlChain: { ...plan, pointIds: [], cutAfterPointIds: [] } })
    await saveTrip({ ...created, countryCodes: ['TR'] }, false, database)
    expect((await database.trips.get(created.id))?.countryCodes).toEqual(['TR'])
    await saveTrip({ ...created, countryCodes: ['CH', 'TR'] }, false, database)
    expect(await database.countryInfos.get(swiss.id)).toMatchObject({ notes: 'Eigene Notiz', creditCardAndCash: 'Bank erledigt' })
    expect((await database.trips.get(created.id))?.pearlChain).toMatchObject({ pointIds: [] })
    expect(await database.stages.where('tripId').equals(created.id).count()).toBe(0)
    await expect(saveTrip({ ...created, endDate: '2000-01-01' }, false, database)).rejects.toThrow(/Reiseende/)
    await expect(saveTrip({ ...created, countryCodes: ['invalid'] }, false, database)).rejects.toThrow(/Länderkürzel/)
    await expect(saveTrip({ ...created, id: COUNTRY_REFERENCE_SCOPE }, true, database)).rejects.toThrow(/reserviert/)
    await expect(saveTrip({ ...created, id: 'missing-trip' }, false, database)).rejects.toThrow(/Reise/)
  })

  it('creates, edits and deletes research notes with conflict-safe Undo', async () => {
    const database = await openDatabase()
    const note = {
      id: 'research-note', title: 'Küstenvergleich', tag: 'region' as const, content: '| Ort | Stärke |\n| --- | --- |',
      linkedPointIds: [seedRoutepoints[0]!.id], region: { lat: 43, lon: 18, radiusKm: 30 },
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }
    await saveResearchNote(seedTrip.id, note, true, database)
    await saveResearchNote(seedTrip.id, { ...note, title: 'Aktualisierter Vergleich', updatedAt: '2026-01-02T00:00:00.000Z' }, false, database)
    expect((await database.trips.get(seedTrip.id))?.researchNotes?.[0]?.title).toBe('Aktualisierter Vergleich')
    await getUndoHistory(database).undo()
    expect((await database.trips.get(seedTrip.id))?.researchNotes?.[0]?.title).toBe('Küstenvergleich')

    await expect(deleteResearchNote(seedTrip.id, note.id, false, database)).rejects.toThrow(/bestätigt/)
    await deleteResearchNote(seedTrip.id, note.id, true, database)
    expect((await database.trips.get(seedTrip.id))?.researchNotes).toEqual([])
    await getUndoHistory(database).undo()
    expect((await database.trips.get(seedTrip.id))?.researchNotes?.[0]).toEqual(note)
  })

  it('requires confirmation and cascades only the deleted trip, retaining other trips and reference countries', async () => {
    const database = await openDatabase()
    await loadStandardChecklist(seedTrip.id, database)
    const other = await saveTrip({ ...seedTrip, id: 'other', countryCodes: ['CH'] }, true, database)
    await loadStandardChecklist(other.id, database)
    const before = (await createBackup(database)).data
    await expect(deleteTrip(seedTrip.id, false, database)).rejects.toThrow(/bestätigt/)
    expect((await createBackup(database)).data).toEqual(before)
    await deleteTrip(seedTrip.id, true, database)
    expect(await database.trips.toArray()).toEqual([other])
    for (const table of [database.stages, database.routepoints, database.accommodations, database.countryInfos, database.checklistItems]) {
      expect(await table.where('tripId').equals(seedTrip.id).count()).toBe(0)
    }
    expect(await database.checklistItems.where('tripId').equals(other.id).count()).toBeGreaterThan(0)
    expect(await database.countryInfos.where('tripId').equals(COUNTRY_REFERENCE_SCOPE).count()).toBe(referenceCountries.length)
    await deleteTrip(other.id, true, database)
    database.close(); await database.open()
    expect(await database.trips.count()).toBe(0)
    expect(await database.checklistItems.count()).toBe(0)
  })

  it('branches the complete trip with new IDs and parent/version metadata without changing the source', async () => {
    const database = await openDatabase()
    const selected = seedRoutepoints.slice(0, 3).map((point) => point.id)
    await loadStandardChecklist(seedTrip.id, database)
    await savePearlChain(seedTrip.id, { ...plan, pointIds: selected, startPointId: selected[0]!, cutAfterPointIds: [selected[1]!] }, database)
    const original = (await database.trips.get(seedTrip.id))!
    await database.trips.update(seedTrip.id, { version: 4, journalEntries: [{ id: 'old-log', date: seedTrip.startDate, text: 'Original', source: 'manual' }] })
    const sourceStages = await database.stages.where('tripId').equals(seedTrip.id).toArray()
    const sourcePoints = await database.routepoints.where('tripId').equals(seedTrip.id).toArray()
    const sourceStays = await database.accommodations.where('tripId').equals(seedTrip.id).toArray()
    const undoCount = getUndoHistory(database).getSnapshot().count
    const branch = await branchTrip(seedTrip.id, 'Mehr Bergpässe', database)

    expect(branch).toMatchObject({ name: original.name, version: 5, commitMessage: 'Mehr Bergpässe', parentTripName: original.name, parentVersion: 4 })
    expect(branch.id).not.toBe(seedTrip.id)
    expect(branch.branchedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(branch.journalEntries?.[0]?.id).not.toBe('old-log')
    const branchPoints = await database.routepoints.where('tripId').equals(branch.id).toArray()
    const branchStages = await database.stages.where('tripId').equals(branch.id).toArray()
    const branchStays = await database.accommodations.where('tripId').equals(branch.id).toArray()
    const branchCountries = await database.countryInfos.where('tripId').equals(branch.id).toArray()
    const branchChecklist = await database.checklistItems.where('tripId').equals(branch.id).toArray()
    expect(branchPoints.every((point) => !sourcePoints.some((originalPoint) => originalPoint.id === point.id))).toBe(true)
    expect(branchStages.every((stage) => !sourceStages.some((originalStage) => originalStage.id === stage.id))).toBe(true)
    expect(branchStays.every((stay) => !sourceStays.some((originalStay) => originalStay.id === stay.id))).toBe(true)
    expect(branchStages.every((stage) => stage.routepointIds.every((id) => branchPoints.some((point) => point.id === id)))).toBe(true)
    expect(branchStages.every((stage) => [stage.startAccommodationId, stage.endAccommodationId].every((id) => id === undefined || branchStays.some((stay) => stay.id === id)))).toBe(true)
    expect(branch.pearlChain?.pointIds.every((id) => branchPoints.some((point) => point.id === id))).toBe(true)
    expect(branch.pearlChain?.cutAfterPointIds.every((id) => branchPoints.some((point) => point.id === id))).toBe(true)
    expect(branchCountries.length).toBeGreaterThan(0)
    expect(branchChecklist.length).toBeGreaterThan(0)
    expect(await database.trips.get(seedTrip.id)).toMatchObject({ version: 4, journalEntries: [{ id: 'old-log', text: 'Original' }] })
    expect(getUndoHistory(database).getSnapshot().count).toBe(undoCount)
  })

  it('rolls back metadata creation and cascading deletion if a dependent write fails', async () => {
    const database = await openDatabase()
    await loadStandardChecklist(seedTrip.id, database)
    const before = (await createBackup(database)).data
    database.countryInfos.hook('creating', (_key, country) => { if (country.tripId === 'will-fail') throw new Error('Länder-Schreibfehler') })
    await expect(saveTrip({ ...seedTrip, id: 'will-fail', countryCodes: ['CH'] }, true, database)).rejects.toThrow(/Schreibfehler/)
    expect((await createBackup(database)).data).toEqual(before)
    database.checklistItems.hook('deleting', () => { throw new Error('Checklisten-Löschfehler') })
    await expect(deleteTrip(seedTrip.id, true, database)).rejects.toThrow(/Löschfehler/)
    expect((await createBackup(database)).data).toEqual(before)
  })
  it('imports only valid batches into an existing trip with generated IDs and Maps links', async () => {
    const database = await openDatabase()
    const idea = { name: 'Eigene Idee', category: 'sight' as const, lat: 43, lon: 18, stayMinutes: 20, description: 'Aussicht' }
    const count = await database.routepoints.count()
    await expect(importIdeas(seedTrip.id, [idea, { ...idea, lat: 200 }], database)).rejects.toThrow(/Zeile 2/)
    expect(await database.routepoints.count()).toBe(count)
    await expect(importIdeas('missing', [idea], database)).rejects.toThrow(/Reise/)
    const added = await importIdeas(seedTrip.id, [idea], database)
    expect(added[0]).toMatchObject({ tripId: seedTrip.id, googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=43,18&hl=de' })
    expect(await database.routepoints.get(added[0]!.id)).toEqual(added[0])
  })
  it('parks and reactivates routepoints with Undo, and appends an undoable evening fuel stop to the stage end', async () => {
    const database = await openDatabase()
    const original = seedRoutepoints[0]!
    await saveRoutepointStatus(original, 'parked', { ...plan, pointIds: [original.id, ...plan.pointIds.filter((id) => id !== original.id)], cutAfterPointIds: [] }, database)
    expect(await database.routepoints.get(original.id)).toMatchObject({ status: 'parked' })
    expect((await database.trips.get(seedTrip.id))?.pearlChain?.pointIds).not.toContain(original.id)
    await getUndoHistory(database).undo()
    expect(await database.routepoints.get(original.id)).toEqual(original)
    const stage = seedStages[0]!
    const point = await createEveningFuelStop(seedTrip.id, stage.id, { name: 'Abend-Tankstopp', lat: 43.3, lon: 17.8 }, database)
    expect(point).toMatchObject({ category: 'fuel', name: 'Abend-Tankstopp', lat: 43.3, lon: 17.8 })
    expect((await database.stages.get(stage.id))?.routepointIds.at(-1)).toBe(point.id)
    await getUndoHistory(database).undo()
    expect(await database.routepoints.get(point.id)).toBeUndefined()
    expect((await database.stages.get(stage.id))?.routepointIds).toEqual(stage.routepointIds)
  })
  it('cleans point references, selected story IDs and stored chain endpoints without erasing written stories', async () => {
    const database = await openDatabase()
    const stage = seedStages[0]!
    const id = stage.routepointIds[0]!
    const otherIds = seedRoutepoints.filter((point) => point.id !== id).slice(0, 2).map((point) => point.id)
    await database.stages.update(stage.id, { polarstepsDraft: { selectedPointIds: [id], anecdotes: '', tone: 'photobook_short', generatedText: 'Historische Erinnerung' } })
    await savePearlChain(seedTrip.id, { ...plan, pointIds: [id, ...otherIds], startPointId: id, endPointId: otherIds[1]!, cutAfterPointIds: [id, otherIds[0]!] }, database)
    await deleteRoutepoint(seedTrip.id, id, database)
    expect(await database.routepoints.get(id)).toBeUndefined()
    const saved = await database.stages.get(stage.id)
    expect(saved?.routepointIds).not.toContain(id)
    expect(saved?.polarstepsDraft).toMatchObject({ selectedPointIds: [], generatedText: 'Historische Erinnerung' })
    expect((await database.trips.get(seedTrip.id))?.pearlChain).toMatchObject({ pointIds: otherIds, cutAfterPointIds: [otherIds[0]] })
    expect((await database.trips.get(seedTrip.id))?.pearlChain?.startPointId).toBeUndefined()
  })
  it('refuses unconfirmed or stale replacement, then creates linked placeholders without deleting old bookings', async () => {
    const database = await openDatabase()
    const previous = await database.stages.toArray()
    const stays = await database.accommodations.toArray()
    await expect(adoptPearlChain(seedTrip.id, plan, previous, false, database)).rejects.toThrow(/bestätigt/)
    expect(await database.accommodations.count()).toBe(stays.length)
    await database.stages.update(previous[0]!.id, { notes: 'Zwischenzeitlich bearbeitet' })
    await expect(adoptPearlChain(seedTrip.id, plan, previous, true, database)).rejects.toThrow(/zwischenzeitlich/)
    expect(await database.stages.count()).toBe(7)
    const fresh = await database.stages.toArray()
    const created = await adoptPearlChain(seedTrip.id, plan, fresh, true, database)
    expect(created).toHaveLength(2)
    expect(created[0]?.endAccommodationId).toBe(created[1]?.startAccommodationId)
    expect(created[1]?.date).toBe(addCalendarDays(seedTrip.startDate, 1))
    expect(created.flatMap((stage) => stage.routepointIds)).toEqual(plan.pointIds)
    expect(created.map((stage) => stage.estimatedDistanceKm)).toEqual(previewDays(seedRoutepoints.slice(0, 3), plan.cutAfterPointIds, plan.options).map((day) => day.distanceKm))
    expect(await database.accommodations.count()).toBe(stays.length + 3)
    expect(await database.accommodations.bulkGet(stays.map((stay) => stay.id))).toEqual(stays)
    expect((await database.accommodations.get(created[0]!.endAccommodationId!))?.status).toBe('idea')
    expect(await database.trips.get(seedTrip.id)).toMatchObject({ pearlChain: plan, endDate: seedTrip.endDate })
    database.close()
    await database.open()
    expect(await database.stages.count()).toBe(2)
  })
  it('adopts a roundtrip homecoming without storing a synthetic routepoint ID', async () => {
    const database = await openDatabase()
    const previous = await database.stages.toArray()
    const roundtripPlan = { ...plan, pointIds: plan.pointIds.slice(0, 2), cutAfterPointIds: [], roundtripToStart: true }
    const created = await adoptPearlChain(seedTrip.id, roundtripPlan, previous, true, database)
    const routeIds = created.flatMap((stage) => stage.routepointIds)
    expect(routeIds).toEqual([...roundtripPlan.pointIds, roundtripPlan.pointIds[0]])
    expect(routeIds.every((id) => !id.includes('::roundtrip'))).toBe(true)
    expect(created.at(-1)?.title).toContain('Rückkehr')
  })
  it('adopts only fully routed days with exact cached distances and preserves undo and backup validation', async () => {
    const database = await openDatabase()
    const routing = createDefaultStreetRouting()
    const [a, b, c] = seedRoutepoints
    for (const [from, to, distanceKm] of [[a!, b!, 42.123456], [b!, c!, 31.765432]] as const) {
      routing.routes[streetLegKey(from.id, to.id)] = createStreetRouteCache(from, to, 'moto_smooth', routing.defaultAvoid, {
        distanceKm, geometry: [{ lat: from.lat, lon: from.lon }, { lat: to.lat, lon: to.lon }], engine: 'osrm',
      })
    }
    const previous = await database.stages.toArray()
    const created = await adoptPearlChain(seedTrip.id, { ...plan, streetRouting: routing }, previous, true, database)
    expect(created.map((stage) => stage.importedTrack?.distanceKm)).toEqual([42.123456, 31.765432])
    expect(created[1]?.importedTrack?.segments).toEqual([routing.routes[streetLegKey(b!.id, c!.id)]!.geometry])
    const awaitedBackup = await createBackup(database)
    expect(() => validateBackup(awaitedBackup)).not.toThrow()
    await getUndoHistory(database).undo()
    expect(await database.stages.toArray()).toEqual(previous)

    delete routing.routes[streetLegKey(b!.id, c!.id)]
    const mixed = await adoptPearlChain(seedTrip.id, { ...plan, cutAfterPointIds: [], streetRouting: routing }, previous, true, database)
    expect(mixed[0]?.importedTrack).toMatchObject({ partial: true, distanceKm: 42.123456, segments: [routing.routes[streetLegKey(a!.id, b!.id)]!.geometry] })
    expect(mixed[0]!.estimatedDistanceKm).toBeGreaterThan(42.123456)
    const mixedBackup = await createBackup(database)
    expect(() => validateBackup(mixedBackup)).not.toThrow()
    await saveStage({ ...mixed[0]!, title: 'Neuer Titel' }, false, database)
    await expect(saveStage({ ...mixed[0]!, estimatedDistanceKm: 1 }, false, database)).rejects.toThrow(/GPX-Distanz/)
  })
  it('rejects foreign/missing points and empty adoption without changing existing stages', async () => {
    const database = await openDatabase()
    const previous = await database.stages.toArray()
    await expect(adoptPearlChain(seedTrip.id, { ...plan, pointIds: [], cutAfterPointIds: [] }, previous, true, database)).rejects.toThrow(/Mindestens/)
    const foreign = { ...seedRoutepoints[0]!, id: 'foreign-point', tripId: 'foreign-trip' }
    await database.routepoints.add(foreign)
    await expect(adoptPearlChain(seedTrip.id, { ...plan, pointIds: [foreign.id], cutAfterPointIds: [] }, previous, true, database)).rejects.toThrow(/gehört nicht/)
    await expect(savePearlChain(seedTrip.id, { ...plan, pointIds: ['missing'], cutAfterPointIds: [] }, database)).rejects.toThrow(/gelöscht/)
    expect(await database.stages.toArray()).toEqual(previous)
  })
  it('edits points without losing custom links and rejects foreign ownership or deleted edits', async () => {
    const database = await openDatabase()
    const original = seedRoutepoints[0]!
    const latestLinks = [{ label: 'Eigener Link', url: 'https://example.com/' }]
    await database.routepoints.update(original.id, { links: latestLinks })
    await saveRoutepoint({ ...original, name: 'Bearbeitet' }, false, database)
    expect(await database.routepoints.get(original.id)).toMatchObject({ name: 'Bearbeitet', links: latestLinks })
    await database.trips.add({ ...seedTrip, id: 'foreign-trip' })
    await expect(saveRoutepoint({ ...original, tripId: 'foreign-trip' }, false, database)).rejects.toThrow(/gehört nicht/)
    await deleteRoutepoint(seedTrip.id, original.id, database)
    await expect(saveRoutepoint(original, false, database)).rejects.toThrow(/gelöscht/)
  })
  it('edits stages preserving the latest story, enforces unique day numbers, extends dates and deletes only the stage', async () => {
    const database = await openDatabase()
    const original = seedStages[0]!
    await database.stages.update(original.id, { polarstepsDraft: { selectedPointIds: original.routepointIds, anecdotes: '', tone: 'adventure', generatedText: 'Neuester Entwurf aus anderem Tab' } })
    await saveStage({ ...original, title: 'Neuer Titel', routepointIds: [] }, false, database)
    expect(await database.stages.get(original.id)).toMatchObject({ title: 'Neuer Titel', polarstepsDraft: { selectedPointIds: [], generatedText: 'Neuester Entwurf aus anderem Tab' } })
    const next = { ...original, id: 'new-stage', dayNumber: 8, date: addCalendarDays(seedTrip.endDate, 1) }
    await expect(saveStage({ ...next, dayNumber: 1 }, true, database)).rejects.toThrow(/bereits vergeben/)
    await expect(saveStage({ ...next, startAccommodationId: 'missing' }, true, database)).rejects.toThrow(/Unterkunft/)
    await saveStage(next, true, database)
    expect((await database.trips.get(seedTrip.id))?.endDate).toBe(next.date)
    const stays = await database.accommodations.count(), pointCount = await database.routepoints.count()
    await deleteStage(seedTrip.id, next.id, database)
    expect(await database.accommodations.count()).toBe(stays)
    expect(await database.routepoints.count()).toBe(pointCount)
    expect((await database.trips.get(seedTrip.id))?.endDate).toBe(next.date)
  })
})
