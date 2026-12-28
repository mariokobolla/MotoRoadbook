import Dexie, { type EntityTable } from 'dexie'
import type { Accommodation, ChecklistItem, CountryInfo, Routepoint, Stage, Trip } from '../types/tour'
import { seedAccommodations, seedCountries, seedRoutepoints, seedStages, seedTrip } from './seed'
import { canonicalCountryCode, COUNTRY_REFERENCE_SCOPE, countryReference, creditCardPlanningNote, referenceCountries } from './countries'

export class MotoRoadbookDatabase extends Dexie {
  trips!: EntityTable<Trip, 'id'>
  countryInfos!: EntityTable<CountryInfo, 'id'>
  stages!: EntityTable<Stage, 'id'>
  accommodations!: EntityTable<Accommodation, 'id'>
  routepoints!: EntityTable<Routepoint, 'id'>
  checklistItems!: EntityTable<ChecklistItem, 'id'>

  constructor(name = 'MotoRoadbook') {
    super(name)
    this.version(1).stores({
      trips: 'id, startDate, region',
      countryInfos: 'id, tripId, [tripId+countryCode]',
      stages: 'id, tripId, [tripId+dayNumber], date',
      accommodations: 'id, tripId, status',
      routepoints: 'id, tripId, category',
    })
    this.version(2).stores({}).upgrade(async (transaction) => {
      await transaction.table<CountryInfo>('countryInfos').toCollection().modify((country) => {
        const reference = countryReference(country.countryCode)
        if (reference?.roamingZone) country.roamingZone ??= reference.roamingZone
        if (reference?.greenCardRequired !== undefined) country.greenCardRequired ??= reference.greenCardRequired
        country.roamingWarning ??= reference?.roamingWarning ?? 'Roamingzone unbekannt. Tarif vor Abfahrt prüfen.'
        country.greenCardNote ??= reference?.greenCardNote ?? 'Nachweispflicht und Versicherungsdeckung noch prüfen.'
        country.tollMotorcycle ??= reference?.tollMotorcycle ?? country.tollsAndVignette
        country.tollCostEstimate ??= reference?.tollCostEstimate ?? 'Keine Kostenschätzung hinterlegt.'
      })
      const countries = transaction.table<CountryInfo>('countryInfos')
      const existing = await countries.bulkGet(referenceCountries.map((country) => country.id))
      await countries.bulkAdd(referenceCountries.filter((_, index) => !existing[index]))
      await transaction.table<Stage>('stages').where('tripId').equals(seedTrip.id).modify((stage) => {
        const example = seedStages.find((item) => item.id === stage.id && item.date === stage.date)
        if (example?.sunsetTime) stage.sunsetTime ??= example.sunsetTime
      })
    })

    this.version(3).stores({})
    this.version(4).stores({ checklistItems: 'id, tripId, [tripId+phase], [tripId+group], [tripId+context]' }).upgrade(async (transaction) => {
      const countries = transaction.table<CountryInfo>('countryInfos')
      await countries.toCollection().modify((country) => { country.creditCardAndCash ??= creditCardPlanningNote })
      const existing = await countries.where('tripId').equals(COUNTRY_REFERENCE_SCOPE).toArray()
      const codes = new Set(existing.map((country) => canonicalCountryCode(country.countryCode)))
      for (const reference of referenceCountries.filter((country) => !codes.has(country.countryCode))) {
        await countries.add({ ...reference, id: await countries.get(reference.id) ? crypto.randomUUID() : reference.id })
      }
    })

    // populate runs only on database creation, within Dexie's creation transaction.
    this.on('populate', async () => {
      await this.trips.add(seedTrip)
      await this.countryInfos.bulkAdd([...seedCountries, ...referenceCountries])
      await this.accommodations.bulkAdd(seedAccommodations)
      await this.routepoints.bulkAdd(seedRoutepoints)
      await this.stages.bulkAdd(seedStages)
    })
  }
}

export const db = new MotoRoadbookDatabase()

export async function createBackup(database: MotoRoadbookDatabase = db) {
  return database.transaction('r', database.tables, async () => ({
    format: 'motoroadbook' as const,
    schemaVersion: database.verno,
    exportedAt: new Date().toISOString(),
    data: {
      trips: await database.trips.toArray(),
      countryInfos: await database.countryInfos.toArray(),
      stages: await database.stages.toArray(),
      accommodations: await database.accommodations.toArray(),
      routepoints: await database.routepoints.toArray(),
      checklistItems: await database.checklistItems.toArray(),
    },
  }))
}
