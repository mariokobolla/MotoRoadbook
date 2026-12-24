import { afterEach, describe, expect, it } from 'vitest'
import { MotoRoadbookDatabase, createBackup } from './database'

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
    expect((await database.countryInfos.toArray()).map((country) => country.countryCode).sort())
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
    expect(backup.schemaVersion).toBe(1)
    expect(backup.data.trips).toHaveLength(1)
    expect(backup.data.stages).toHaveLength(7)
    expect(backup.data.countryInfos).toHaveLength(3)
    expect(backup.data.accommodations).toHaveLength(6)
    expect(backup.data.routepoints).toHaveLength(9)
    expect(backup.data.routepoints.find((point: { id: string }) => point.id === 'point-sedlo').description)
      .toBe('Mein Lieblingspass')
  })
})
