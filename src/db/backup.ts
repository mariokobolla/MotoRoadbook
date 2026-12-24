import type { Accommodation, ChecklistItem, CountryInfo, Routepoint, Stage, Trip } from '../types/tour'
import { list, numberValue, object, parseAccommodation, parseChecklistItem, parseCountryInfo, parseRoutepoint, parseStage, parseTrip, timestamp } from '../lib/tourValidation'
import { assertTripPlan } from '../lib/planningIntegrity'
import { COUNTRY_REFERENCE_SCOPE } from './countries'
import { db } from './database'
import { getUndoHistory } from './undo'
import { flushAllAutoSaves } from '../lib/autoSave'

export interface RoadbookBackup {
  format: 'motoroadbook'
  schemaVersion: number
  exportedAt: string
  data: { trips: Trip[]; stages: Stage[]; routepoints: Routepoint[]; accommodations: Accommodation[]; countryInfos: CountryInfo[]; checklistItems: ChecklistItem[] }
}

function rows<T extends { id: string }>(value: unknown, table: string, parse: (value: unknown) => T) {
  const parsed = list(value, table).map((row, index) => {
    try { return parse(row) } catch (error) { throw new Error(`${table}, Eintrag ${index + 1}: ${error instanceof Error ? error.message : String(error)}`, { cause: error }) }
  })
  if (new Set(parsed.map((row) => row.id)).size !== parsed.length) throw new Error(`${table}: doppelte IDs sind nicht erlaubt.`)
  return parsed
}

export function validateBackup(value: unknown): RoadbookBackup {
  const root = object(value, 'Backup')
  if (root.format !== 'motoroadbook') throw new Error('Falsches Backup-Format. Erwartet: format = "motoroadbook".')
  const schemaVersion = numberValue(root.schemaVersion, 'Schema-Version')
  if (schemaVersion !== 2 && schemaVersion !== 3 && schemaVersion !== 4) throw new Error('Unterstützt werden Backups der Schema-Versionen 2, 3 und 4. App auf beiden Geräten aktualisieren; ältere V1-Backups zuerst in der passenden App-Version migrieren.')
  const source = object(root.data, 'Backup-Daten')
  const data = {
    trips: rows(source.trips, 'trips', parseTrip), stages: rows(source.stages, 'stages', parseStage),
    routepoints: rows(source.routepoints, 'routepoints', parseRoutepoint), accommodations: rows(source.accommodations, 'accommodations', parseAccommodation),
    countryInfos: rows(source.countryInfos, 'countryInfos', parseCountryInfo),
    checklistItems: schemaVersion < 4 && source.checklistItems === undefined ? [] : rows(source.checklistItems, 'checklistItems', parseChecklistItem),
  }
  const trips = new Map(data.trips.map((trip) => [trip.id, trip]))
  if (trips.has(COUNTRY_REFERENCE_SCOPE)) throw new Error('Reservierte Länder-Referenz-ID darf keine Reise-ID sein.')
  for (const entity of [...data.routepoints, ...data.accommodations, ...data.stages, ...data.checklistItems]) if (!trips.has(entity.tripId)) throw new Error(`Verwaiste Reisezuordnung: ${entity.id}.`)
  for (const country of data.countryInfos) if (country.tripId !== COUNTRY_REFERENCE_SCOPE && !trips.has(country.tripId)) throw new Error(`Länderinfo ${country.id} gehört zu keiner vorhandenen Reise.`)
  for (const trip of data.trips) assertTripPlan(trip, data.stages, data.routepoints, data.accommodations)
  return { format: 'motoroadbook', schemaVersion, exportedAt: timestamp(root.exportedAt, 'Exportzeit'), data }
}

export function parseBackupJson(text: string) {
  let value: unknown
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')) } catch { throw new Error('Die Datei enthält kein gültiges JSON.') }
  return validateBackup(value)
}

export async function restoreBackup(value: unknown, confirmed: boolean, database = db) {
  if (!confirmed) throw new Error('Das vollständige Ersetzen muss ausdrücklich bestätigt werden.')
  const backup = validateBackup(value)
  await flushAllAutoSaves()
  await database.transaction('rw', database.tables, async () => {
    for (const table of database.tables) await table.clear()
    await database.trips.bulkAdd(backup.data.trips)
    await database.countryInfos.bulkAdd(backup.data.countryInfos)
    await database.accommodations.bulkAdd(backup.data.accommodations)
    await database.routepoints.bulkAdd(backup.data.routepoints)
    await database.stages.bulkAdd(backup.data.stages)
    await database.checklistItems.bulkAdd(backup.data.checklistItems)
  })
  getUndoHistory(database).clear()
}
