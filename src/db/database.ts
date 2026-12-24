import Dexie, { type EntityTable } from 'dexie'
import type { Accommodation, CountryInfo, Routepoint, Stage, Trip } from '../types/tour'
import { seedAccommodations, seedCountries, seedRoutepoints, seedStages, seedTrip } from './seed'

export class MotoRoadbookDatabase extends Dexie {
  trips!: EntityTable<Trip, 'id'>
  countryInfos!: EntityTable<CountryInfo, 'id'>
  stages!: EntityTable<Stage, 'id'>
  accommodations!: EntityTable<Accommodation, 'id'>
  routepoints!: EntityTable<Routepoint, 'id'>

  constructor(name = 'MotoRoadbook') {
    super(name)
    this.version(1).stores({
      trips: 'id, startDate, region',
      countryInfos: 'id, tripId, [tripId+countryCode]',
      stages: 'id, tripId, [tripId+dayNumber], date',
      accommodations: 'id, tripId, status',
      routepoints: 'id, tripId, category',
    })

    // populate runs only on database creation, within Dexie's creation transaction.
    this.on('populate', async () => {
      await this.trips.add(seedTrip)
      await this.countryInfos.bulkAdd(seedCountries)
      await this.accommodations.bulkAdd(seedAccommodations)
      await this.routepoints.bulkAdd(seedRoutepoints)
      await this.stages.bulkAdd(seedStages)
    })
  }
}

export const db = new MotoRoadbookDatabase()

export async function createBackup(database: MotoRoadbookDatabase = db) {
  return database.transaction('r', database.tables, async () => ({
    format: 'motoroadbook',
    schemaVersion: database.verno,
    exportedAt: new Date().toISOString(),
    data: {
      trips: await database.trips.toArray(),
      countryInfos: await database.countryInfos.toArray(),
      stages: await database.stages.toArray(),
      accommodations: await database.accommodations.toArray(),
      routepoints: await database.routepoints.toArray(),
    },
  }))
}
