import type { Accommodation, ChecklistItem, CountryInfo, Routepoint, Stage, Trip } from '../types/tour'
import { list, numberValue, object, parseAccommodation, parseChecklistItem, parseCountryInfo, parseRoutepoint, parseStage, parseTrip, timestamp } from '../lib/tourValidation'
import { previewDays } from '../lib/stageCutter'
import { COUNTRY_REFERENCE_SCOPE } from './countries'
import { db } from './database'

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
  const points = new Map(data.routepoints.map((point) => [point.id, point]))
  const stays = new Map(data.accommodations.map((stay) => [stay.id, stay]))
  for (const entity of [...data.routepoints, ...data.accommodations, ...data.stages, ...data.checklistItems]) if (!trips.has(entity.tripId)) throw new Error(`Verwaiste Reisezuordnung: ${entity.id}.`)
  for (const country of data.countryInfos) if (country.tripId !== COUNTRY_REFERENCE_SCOPE && !trips.has(country.tripId)) throw new Error(`Länderinfo ${country.id} gehört zu keiner vorhandenen Reise.`)
  const days = new Set<string>()
  for (const stage of data.stages) {
    const key = JSON.stringify([stage.tripId, stage.dayNumber])
    if (days.has(key)) throw new Error('Tag-Nummern müssen innerhalb einer Reise eindeutig sein.')
    days.add(key)
    for (const id of stage.routepointIds) if (points.get(id)?.tripId !== stage.tripId) throw new Error(`Etappe ${stage.title}: Ziel ${id} fehlt oder gehört zu einer anderen Reise.`)
    for (const id of [stage.startAccommodationId, stage.endAccommodationId]) if (id !== undefined && stays.get(id)?.tripId !== stage.tripId) throw new Error(`Etappe ${stage.title}: Unterkunft fehlt oder gehört zu einer anderen Reise.`)
    if (stage.polarstepsDraft?.selectedPointIds.some((id) => !stage.routepointIds.includes(id))) throw new Error(`Etappe ${stage.title}: Story-Auswahl enthält nicht zugeordnete Ziele.`)
  }
  for (const trip of data.trips) if (trip.pearlChain) {
    const plan = trip.pearlChain
    const selected = plan.pointIds.map((id) => {
      const point = points.get(id)
      if (!point || point.tripId !== trip.id) throw new Error('Eine Perlenkette verweist auf fehlende oder fremde Ziele.')
      return point
    })
    previewDays(selected, plan.cutAfterPointIds, plan.options)
    if ((plan.startPointId && plan.startPointId !== plan.pointIds[0]) ||
        (plan.endPointId && plan.endPointId !== plan.pointIds[plan.pointIds.length - 1]) ||
        (plan.startPointId && plan.startPointId === plan.endPointId)) throw new Error('Ungültige Start-/Zielzuordnung in der Perlenkette.')
  }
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
  await database.transaction('rw', database.tables, async () => {
    for (const table of database.tables) await table.clear()
    await database.trips.bulkAdd(backup.data.trips)
    await database.countryInfos.bulkAdd(backup.data.countryInfos)
    await database.accommodations.bulkAdd(backup.data.accommodations)
    await database.routepoints.bulkAdd(backup.data.routepoints)
    await database.stages.bulkAdd(backup.data.stages)
    await database.checklistItems.bulkAdd(backup.data.checklistItems)
  })
}
