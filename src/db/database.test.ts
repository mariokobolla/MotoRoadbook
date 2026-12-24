import { afterEach, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { MotoRoadbookDatabase, createBackup } from './database'
import { COUNTRY_REFERENCE_SCOPE, referenceCountries } from './countries'
import { seedAccommodations, seedRoutepoints, seedStages, seedTrip } from './seed'

const databases: MotoRoadbookDatabase[] = []

async function openDatabase() {
  const database = new MotoRoadbookDatabase(`test-${crypto.randomUUID()}`)
  databases.push(database)
  await database.open()
  return database
}

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.delete()))
})

describe('offline database', () => {
  it('creates a complete, linked example trip once and preserves user edits on reopen', async () => {
    const database = await openDatabase()
    const trip = await database.trips.toCollection().first()
    expect(trip?.name).toBe('Balkan Test-Tour')
    const stages = await database.stages.orderBy('[tripId+dayNumber]').toArray()
    const points = await database.routepoints.toArray()
    const stays = await database.accommodations.toArray()
    for (const point of points.filter((point) => point.googleMapsUrl)) {
      expect(new URL(point.googleMapsUrl!).searchParams.get('hl')).toBe('de')
    }
    expect(stages).toHaveLength(7)
    expect(new Set(stages.map((stage) => stage.type))).toEqual(new Set(['tour', 'roundtrip', 'ferry', 'rest']))
    for (const stage of stages) {
      expect(stage.tripId).toBe(trip?.id)
      for (const pointId of stage.routepointIds) {
        expect(points.some((point) => point.id === pointId && point.tripId === stage.tripId)).toBe(true)
      }
      for (const stayId of [stage.startAccommodationId, stage.endAccommodationId]) {
        expect(stays.some((stay) => stay.id === stayId && stay.tripId === stage.tripId)).toBe(true)
      }
    }
    expect((await database.countryInfos.where('tripId').equals(trip!.id).toArray()).map((country) => country.countryCode).sort())
      .toEqual(trip?.countryCodes.toSorted())
    await database.trips.update('balkan-test-tour', { notes: 'Meine lokale Notiz' })
    database.close()
    await database.open()
    expect(await database.trips.count()).toBe(1)
    expect((await database.trips.get('balkan-test-tour'))?.notes).toBe('Meine lokale Notiz')
  })

  it('exports all tables including edited data as a JSON-serializable snapshot', async () => {
    const database = await openDatabase()
    await database.routepoints.update('point-sedlo', { description: 'Mein Lieblingspass' })
    const backup = JSON.parse(JSON.stringify(await createBackup(database)))
    expect(backup.format).toBe('motoroadbook')
    expect(backup.schemaVersion).toBe(4)
    expect(backup.data.checklistItems).toEqual([])
    expect(backup.data.trips).toHaveLength(1)
    expect(backup.data.stages).toHaveLength(7)
    expect(backup.data.countryInfos).toHaveLength(3 + referenceCountries.length)
    expect(backup.data.accommodations).toHaveLength(6)
    expect(backup.data.routepoints).toHaveLength(9)
    expect(backup.data.routepoints.find((point: { id: string }) => point.id === 'point-sedlo').description)
      .toBe('Mein Lieblingspass')
  })

  it('upgrades a version 1 database without overwriting user data or reseeding the trip', async () => {
    const name = `test-${crypto.randomUUID()}`
    const legacy = new Dexie(name)
    legacy.version(1).stores({
      trips: 'id, startDate, region',
      countryInfos: 'id, tripId, [tripId+countryCode]',
      stages: 'id, tripId, [tripId+dayNumber], date',
      accommodations: 'id, tripId, status',
      routepoints: 'id, tripId, category',
    })
    await legacy.open()
    await legacy.table('trips').add({ ...seedTrip, notes: 'Meine unveränderte Reise', countryCodes: ['BA'] })
    await legacy.table('countryInfos').bulkAdd([
      { id: 'my-bosnia', tripId: seedTrip.id, countryCode: 'BA', country: 'Bosnien', notes: 'Eigene Ländernotiz', tollsAndVignette: 'Eigene Mautnotiz', roamingAndMobile: 'Mein Tarif', entryAndDocuments: '', insuranceAndAdac: '', emergencyNumbers: [], foreignOfficeUrl: '' },
      { id: 'unknown-country', tripId: seedTrip.id, countryCode: 'XX', country: 'Eigenes Land', notes: 'Behalten', tollsAndVignette: 'Noch prüfen' },
    ])
    const { sunsetTime, ...oldStage } = seedStages[0]!
    expect(sunsetTime).toBeDefined()
    await legacy.table('stages').add({ ...oldStage, title: 'Meine bearbeitete Etappe', notes: 'Nichts löschen' })
    await legacy.table('routepoints').bulkAdd(seedRoutepoints)
    await legacy.table('accommodations').bulkAdd(seedAccommodations)
    legacy.close()
    const upgraded = new MotoRoadbookDatabase(name)
    databases.push(upgraded)
    await upgraded.open()
    expect(await upgraded.trips.get(seedTrip.id)).toMatchObject({ notes: 'Meine unveränderte Reise', countryCodes: ['BA'] })
    expect(await upgraded.countryInfos.get('my-bosnia')).toMatchObject({
      countryCode: 'BA', notes: 'Eigene Ländernotiz', tollsAndVignette: 'Eigene Mautnotiz', roamingAndMobile: 'Mein Tarif',
      roamingZone: 'WZ3_EXPENSIVE', greenCardRequired: true,
    })
    expect((await upgraded.countryInfos.get('unknown-country'))?.roamingZone).toBeUndefined()
    expect(await upgraded.stages.get(oldStage.id)).toMatchObject({ title: 'Meine bearbeitete Etappe', notes: 'Nichts löschen', sunsetTime: '18:45' })
    expect(await upgraded.stages.count()).toBe(1)
    expect(await upgraded.routepoints.count()).toBe(seedRoutepoints.length)
    expect(await upgraded.accommodations.count()).toBe(seedAccommodations.length)
    expect(await upgraded.countryInfos.where('tripId').equals(COUNTRY_REFERENCE_SCOPE).count()).toBe(referenceCountries.length)
    upgraded.close()
    await upgraded.open()
    expect(await upgraded.countryInfos.count()).toBe(2 + referenceCountries.length)
  })

  it('upgrades V2 to V4 without changing trips, pearl chains, bookings or story drafts', async () => {
    const name = `test-${crypto.randomUUID()}`
    const legacy = new Dexie(name)
    legacy.version(2).stores({
      trips: 'id, startDate, region', countryInfos: 'id, tripId, [tripId+countryCode]',
      stages: 'id, tripId, [tripId+dayNumber], date', accommodations: 'id, tripId, status', routepoints: 'id, tripId, category',
    })
    await legacy.open()
    const trip = { ...seedTrip, pearlChain: {
      pointIds: seedRoutepoints.map((point) => point.id), cutAfterPointIds: [],
      options: { mode: 'distance', maxKm: 200, maxDrivingMinutes: 240, averageSpeedKmh: 45, departureTime: '09:00', sunsetTime: '18:43', sunsetBufferMinutes: 30 },
    } }
    const stage = { ...seedStages[0]!, polarstepsDraft: { selectedPointIds: [], anecdotes: 'Erhalten', tone: 'adventure', generatedText: 'Meine Geschichte' } }
    const stay = { ...seedAccommodations[0]!, bookingNumber: 'Behalten-123', status: 'paid' }
    await legacy.table('trips').add(trip)
    await legacy.table('stages').add(stage)
    await legacy.table('accommodations').add(stay)
    await legacy.table('routepoints').bulkAdd(seedRoutepoints)
    legacy.close()
    const upgraded = new MotoRoadbookDatabase(name)
    databases.push(upgraded)
    await upgraded.open()
    expect(upgraded.verno).toBe(4)
    expect(await upgraded.trips.toArray()).toEqual([trip])
    expect(await upgraded.stages.toArray()).toEqual([stage])
    expect(await upgraded.accommodations.toArray()).toEqual([stay])
    expect(await upgraded.routepoints.toArray()).toEqual([...seedRoutepoints].sort((a, b) => a.id.localeCompare(b.id)))
    expect(await upgraded.countryInfos.where('tripId').equals(COUNTRY_REFERENCE_SCOPE).count()).toBe(referenceCountries.length)
    expect(await upgraded.checklistItems.count()).toBe(0)
  })

  it('migrates V3 with a new empty checklist table, preserving own credit-card notes and existing reference edits', async () => {
    const name = `test-${crypto.randomUUID()}`
    const legacy = new Dexie(name)
    legacy.version(3).stores({
      trips: 'id, startDate, region', countryInfos: 'id, tripId, [tripId+countryCode]',
      stages: 'id, tripId, [tripId+dayNumber], date', accommodations: 'id, tripId, status', routepoints: 'id, tripId, category',
    })
    await legacy.open()
    await legacy.table('trips').add(seedTrip)
    const reference = { ...referenceCountries[0]!, notes: 'Eigene Referenznotiz', creditCardAndCash: 'Meine Bankfreigabe bleibt' }
    await legacy.table('countryInfos').bulkAdd([reference, {
      ...referenceCountries[1]!, id: 'my-country', tripId: seedTrip.id, creditCardAndCash: undefined, notes: 'Eigene Ländernotiz',
    }])
    await legacy.table('stages').bulkAdd(seedStages)
    legacy.close()
    const database = new MotoRoadbookDatabase(name)
    databases.push(database)
    await database.open()
    expect(await database.trips.get(seedTrip.id)).toEqual(seedTrip)
    expect(await database.stages.count()).toBe(seedStages.length)
    expect(await database.checklistItems.count()).toBe(0)
    expect(await database.countryInfos.get(reference.id)).toEqual(reference)
    expect(await database.countryInfos.get('my-country')).toMatchObject({ notes: 'Eigene Ländernotiz', creditCardAndCash: expect.stringContaining('Geo-Blocking') })
    expect(await database.countryInfos.where('tripId').equals(COUNTRY_REFERENCE_SCOPE).count()).toBe(referenceCountries.length)
    database.close(); await database.open()
    expect(await database.countryInfos.count()).toBe(referenceCountries.length + 1)
  })
})
