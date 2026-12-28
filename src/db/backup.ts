import type { Accommodation, ChecklistItem, CountryInfo, PearlChainPlan, Routepoint, Stage, Trip } from '../types/tour'
import { list, numberValue, object, parseAccommodation, parseChecklistItem, parseCountryInfo, parseRoutepoint, parseStage, parseTrip, textValue, timestamp } from '../lib/tourValidation'
import { assertTripPlan } from '../lib/planningIntegrity'
import { COUNTRY_REFERENCE_SCOPE } from './countries'
import { db } from './database'
import { getUndoHistory } from './undo'
import { flushAllAutoSaves } from '../lib/autoSave'
import { simplifyStreetGeometry } from '../lib/streetRouting'

export interface RoadbookBackup {
  format: 'motoroadbook'
  schemaVersion: number
  exportedAt: string
  data: { trips: Trip[]; stages: Stage[]; routepoints: Routepoint[]; accommodations: Accommodation[]; countryInfos: CountryInfo[]; checklistItems: ChecklistItem[] }
}

export interface TripCounts {
  countryInfos: number
  stages: number
  accommodations: number
  routepoints: number
  checklistItems: number
}

export interface RoadbookTripFile {
  format: 'motoroadbook-trip'
  formatVersion: 1
  tripName: string
  version: number
  commitMessage?: string
  parentTripName?: string
  exportedAt: string
  counts: TripCounts
  data: {
    trip: Trip
    countryInfos: CountryInfo[]
    stages: Stage[]
    accommodations: Accommodation[]
    routepoints: Routepoint[]
    checklistItems: ChecklistItem[]
  }
}

export interface TripArchiveEntry {
  fileName: string
  tripFile: RoadbookTripFile
}

export interface TripArchiveScan {
  entries: TripArchiveEntry[]
  errors: { fileName: string; message: string }[]
}

export type TripImportMode = 'add' | 'replace'

function withoutTripCaches(trip: Trip): Trip {
  const rest = { ...trip }
  delete rest.escapeWeatherCache
  if (!rest.pearlChain?.streetRouting) return rest
  return { ...rest, pearlChain: { ...rest.pearlChain, streetRouting: { ...rest.pearlChain.streetRouting, routes: {} } } }
}

function withoutStageCache(stage: Stage): Stage {
  const rest = { ...stage }
  delete rest.weatherCache
  return rest
}

export function slimBackup(backup: RoadbookBackup): RoadbookBackup {
  return { ...backup, data: { ...backup.data, trips: backup.data.trips.map(withoutTripCaches), stages: backup.data.stages.map(withoutStageCache) } }
}

export function slimTripFile(file: RoadbookTripFile): RoadbookTripFile {
  return { ...file, data: { ...file.data, trip: withoutTripCaches(file.data.trip), stages: file.data.stages.map(withoutStageCache) } }
}

function compactTripCaches(trip: Trip): Trip {
  const routing = trip.pearlChain?.streetRouting
  if (!routing || !trip.pearlChain) return trip
  const routes = Object.fromEntries(Object.entries(routing.routes).map(([key, route]) => [key, { ...route, geometry: simplifyStreetGeometry(route.geometry) }]))
  return { ...trip, pearlChain: { ...trip.pearlChain, streetRouting: { ...routing, routes } } }
}

export function compactBackup(backup: RoadbookBackup): RoadbookBackup {
  return { ...backup, data: { ...backup.data, trips: backup.data.trips.map(compactTripCaches) } }
}

export function compactTripFile(file: RoadbookTripFile): RoadbookTripFile {
  return { ...file, data: { ...file.data, trip: compactTripCaches(file.data.trip) } }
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

function tripCounts(data: RoadbookTripFile['data']): TripCounts {
  return {
    countryInfos: data.countryInfos.length,
    stages: data.stages.length,
    accommodations: data.accommodations.length,
    routepoints: data.routepoints.length,
    checklistItems: data.checklistItems.length,
  }
}

function makeTripFile(data: RoadbookTripFile['data'], exportedAt = new Date().toISOString()): RoadbookTripFile {
  const trip = parseTrip(data.trip)
  const filtered = {
    trip,
    countryInfos: rows(data.countryInfos, 'countryInfos', parseCountryInfo),
    stages: rows(data.stages, 'stages', parseStage),
    accommodations: rows(data.accommodations, 'accommodations', parseAccommodation),
    routepoints: rows(data.routepoints, 'routepoints', parseRoutepoint),
    checklistItems: rows(data.checklistItems, 'checklistItems', parseChecklistItem),
  }
  const values = [filtered.countryInfos, filtered.stages, filtered.accommodations, filtered.routepoints, filtered.checklistItems]
  if (values.some((items) => items.some((item) => item.tripId !== trip.id))) throw new Error('Ein Datensatz im Einzelreise-Export gehört zu einer anderen Reise.')
  assertTripPlan(trip, filtered.stages, filtered.routepoints, filtered.accommodations)
  const file: RoadbookTripFile = {
    format: 'motoroadbook-trip',
    formatVersion: 1,
    tripName: trip.name,
    version: trip.version ?? 1,
    exportedAt: timestamp(exportedAt, 'Exportzeit'),
    counts: tripCounts(filtered),
    data: filtered,
  }
  if (trip.commitMessage !== undefined) file.commitMessage = trip.commitMessage
  if (trip.parentTripName !== undefined) file.parentTripName = trip.parentTripName
  return file
}

export function validateTripFile(value: unknown): RoadbookTripFile {
  const root = object(value, 'Einzelreise-Datei')
  if (root.format !== 'motoroadbook-trip') throw new Error('Falsches Format. Erwartet: format = "motoroadbook-trip".')
  if (root.formatVersion !== 1) throw new Error('Unterstützt wird motoroadbook-trip Version 1.')
  const data = object(root.data, 'Einzelreise-Daten')
  const checkedData = {
    trip: parseTrip(data.trip),
    countryInfos: rows(data.countryInfos, 'countryInfos', parseCountryInfo),
    stages: rows(data.stages, 'stages', parseStage),
    accommodations: rows(data.accommodations, 'accommodations', parseAccommodation),
    routepoints: rows(data.routepoints, 'routepoints', parseRoutepoint),
    checklistItems: rows(data.checklistItems, 'checklistItems', parseChecklistItem),
  }
  const trip = checkedData.trip
  if (trip.id === COUNTRY_REFERENCE_SCOPE) throw new Error('Reservierte Länder-Referenz-ID darf keine Reise-ID sein.')
  for (const table of [checkedData.countryInfos, checkedData.stages, checkedData.accommodations, checkedData.routepoints, checkedData.checklistItems]) {
    if (table.some((row) => row.tripId !== trip.id)) throw new Error('Ein Einzelreise-Datensatz gehört nicht zur enthaltenen Reise.')
  }
  assertTripPlan(trip, checkedData.stages, checkedData.routepoints, checkedData.accommodations)
  const pointIds = new Set(checkedData.routepoints.map((point) => point.id))
  for (const [key, route] of Object.entries(trip.pearlChain?.streetRouting?.routes ?? {})) {
    if (key !== JSON.stringify([route.fromId, route.toId]) || !pointIds.has(route.fromId) || !pointIds.has(route.toId)) throw new Error('Straßenrouten-Cache verweist auf ungültige Ziele.')
  }
  for (const key of Object.keys(trip.pearlChain?.streetRouting?.legOverrides ?? {})) {
    let ids: unknown
    try { ids = JSON.parse(key) } catch { throw new Error('Abschnittsprofil hat einen ungültigen Schlüssel.') }
    if (!Array.isArray(ids) || ids.length !== 2 || ids.some((id) => typeof id !== 'string' || !pointIds.has(id))) throw new Error('Abschnittsprofil verweist auf ungültige Ziele.')
  }
  const exportedAt = timestamp(root.exportedAt, 'Exportzeit')
  const version = numberValue(root.version, 'Exportversion', 1)
  if (!Number.isSafeInteger(version)) throw new Error('Exportversion muss eine positive ganze Zahl sein.')
  const counts = object(root.counts, 'Datensatzanzahlen')
  const checkedCounts: TripCounts = {
    countryInfos: numberValue(counts.countryInfos, 'Länderinfos', 0),
    stages: numberValue(counts.stages, 'Etappen', 0),
    accommodations: numberValue(counts.accommodations, 'Unterkünfte', 0),
    routepoints: numberValue(counts.routepoints, 'Ziele', 0),
    checklistItems: numberValue(counts.checklistItems, 'Checklistenpunkte', 0),
  }
  if (JSON.stringify(checkedCounts) !== JSON.stringify(tripCounts(checkedData))) throw new Error('Die angegebenen Datensatzanzahlen stimmen nicht mit der Einzelreise-Datei überein.')
  if (root.tripName !== trip.name || version !== (trip.version ?? 1)) throw new Error('Kopfzeile und Reise-Metadaten stimmen nicht überein.')
  if (root.commitMessage !== undefined && root.commitMessage !== trip.commitMessage) throw new Error('Versionsnotiz in Kopfzeile und Reise-Metadaten stimmt nicht überein.')
  if (root.parentTripName !== undefined && root.parentTripName !== trip.parentTripName) throw new Error('Vorgängerreise in Kopfzeile und Reise-Metadaten stimmt nicht überein.')
  const result: RoadbookTripFile = {
    format: 'motoroadbook-trip',
    formatVersion: 1,
    tripName: textValue(root.tripName, 'Reisename', true),
    version,
    exportedAt,
    counts: checkedCounts,
    data: checkedData,
  }
  if (root.commitMessage !== undefined) result.commitMessage = textValue(root.commitMessage, 'Versionsnotiz')
  if (root.parentTripName !== undefined) result.parentTripName = textValue(root.parentTripName, 'Vorgänger-Reisename', true)
  return result
}

export function parseTripFileJson(text: string) {
  let value: unknown
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')) } catch { throw new Error('Die Datei enthält kein gültiges JSON.') }
  return validateTripFile(value)
}

export async function createTripFile(tripId: string, commitMessage: string, incrementVersion = false, database = db): Promise<RoadbookTripFile> {
  const message = textValue(commitMessage.trim(), 'Versionsnotiz', true)
  await flushAllAutoSaves()
  return database.transaction('rw', database.tables, async () => {
    const current = await database.trips.get(tripId)
    if (!current) throw new Error('Die Reise wurde nicht gefunden.')
    const version = current.version ?? 1
    if (incrementVersion && version >= Number.MAX_SAFE_INTEGER) throw new Error('Die Reiseversion kann nicht weiter erhöht werden.')
    const updated: Trip = { ...current, version: version + (incrementVersion ? 1 : 0), commitMessage: message }
    await database.trips.put(updated)
    const data = {
      trip: updated,
      countryInfos: await database.countryInfos.where('tripId').equals(tripId).toArray(),
      stages: await database.stages.where('tripId').equals(tripId).toArray(),
      accommodations: await database.accommodations.where('tripId').equals(tripId).toArray(),
      routepoints: await database.routepoints.where('tripId').equals(tripId).toArray(),
      checklistItems: await database.checklistItems.where('tripId').equals(tripId).toArray(),
    }
    return makeTripFile(data)
  })
}

export async function readTripFile(tripId: string, database = db): Promise<RoadbookTripFile> {
  await flushAllAutoSaves()
  return database.transaction('r', database.tables, async () => {
    const trip = await database.trips.get(tripId)
    if (!trip) throw new Error('Die Reise wurde nicht gefunden.')
    return makeTripFile({
      trip,
      countryInfos: await database.countryInfos.where('tripId').equals(tripId).toArray(),
      stages: await database.stages.where('tripId').equals(tripId).toArray(),
      accommodations: await database.accommodations.where('tripId').equals(tripId).toArray(),
      routepoints: await database.routepoints.where('tripId').equals(tripId).toArray(),
      checklistItems: await database.checklistItems.where('tripId').equals(tripId).toArray(),
    })
  })
}

export function remapTripFileIds(input: RoadbookTripFile, newTripId = crypto.randomUUID()): RoadbookTripFile {
  const file = validateTripFile(input)
  const idMap = new Map<string, string>([[file.data.trip.id, newTripId]])
  for (const row of [...file.data.countryInfos, ...file.data.stages, ...file.data.accommodations, ...file.data.routepoints, ...file.data.checklistItems]) {
    idMap.set(row.id, crypto.randomUUID())
  }
  const id = (value: string | undefined) => value === undefined ? undefined : idMap.get(value) ?? value
  const pointIds = (values: string[]) => values.map((value) => idMap.get(value) ?? value)
  const trip: Trip = { ...file.data.trip, id: newTripId }
  if (trip.journalEntries) trip.journalEntries = trip.journalEntries.map((entry) => ({ ...entry, id: crypto.randomUUID() }))
  if (trip.researchNotes) trip.researchNotes = trip.researchNotes.map((note) => ({
    ...note,
    id: crypto.randomUUID(),
    ...(note.linkedPointIds ? { linkedPointIds: pointIds(note.linkedPointIds) } : {}),
  }))
  if (trip.pearlChain) {
    const chain: PearlChainPlan = {
      ...trip.pearlChain,
      pointIds: pointIds(trip.pearlChain.pointIds),
      cutAfterPointIds: pointIds(trip.pearlChain.cutAfterPointIds),
    }
    const startPointId = id(trip.pearlChain.startPointId), endPointId = id(trip.pearlChain.endPointId)
    if (startPointId !== undefined) chain.startPointId = startPointId
    if (endPointId !== undefined) chain.endPointId = endPointId
    if (trip.pearlChain.streetRouting) {
      const routing = trip.pearlChain.streetRouting
      const legOverrides: typeof routing.legOverrides = {}
      for (const [key, value] of Object.entries(routing.legOverrides)) {
        const [fromId, toId] = JSON.parse(key) as [string, string]
        legOverrides[JSON.stringify([id(fromId), id(toId)])] = value
      }
      const routes: typeof routing.routes = {}
      for (const route of Object.values(routing.routes)) {
        const fromId = id(route.fromId)!, toId = id(route.toId)!
        routes[JSON.stringify([fromId, toId])] = { ...route, fromId, toId }
      }
      chain.streetRouting = { ...routing, legOverrides, routes }
    }
    trip.pearlChain = chain
  }
  trip.parentTripName ??= file.data.trip.name
  trip.parentVersion ??= file.data.trip.version ?? file.version
  trip.branchedAt = new Date().toISOString()
  const data: RoadbookTripFile['data'] = {
    trip,
    countryInfos: file.data.countryInfos.map((row) => ({ ...row, id: id(row.id)!, tripId: newTripId })),
    accommodations: file.data.accommodations.map((row) => ({ ...row, id: id(row.id)!, tripId: newTripId })),
    routepoints: file.data.routepoints.map((row) => ({ ...row, id: id(row.id)!, tripId: newTripId })),
    checklistItems: file.data.checklistItems.map((row) => ({ ...row, id: id(row.id)!, tripId: newTripId })),
    stages: file.data.stages.map((row) => {
      const stage: Stage = {
        ...row,
        id: id(row.id)!,
        tripId: newTripId,
        routepointIds: pointIds(row.routepointIds),
      }
      const startAccommodationId = id(row.startAccommodationId), endAccommodationId = id(row.endAccommodationId)
      if (startAccommodationId !== undefined) stage.startAccommodationId = startAccommodationId
      else delete stage.startAccommodationId
      if (endAccommodationId !== undefined) stage.endAccommodationId = endAccommodationId
      else delete stage.endAccommodationId
      if (row.polarstepsDraft) stage.polarstepsDraft = { ...row.polarstepsDraft, selectedPointIds: pointIds(row.polarstepsDraft.selectedPointIds) }
      return stage
    }),
  }
  const remapped = makeTripFile(data, file.exportedAt)
  if (remapped.data.trip.commitMessage !== undefined) remapped.commitMessage = remapped.data.trip.commitMessage
  if (remapped.data.trip.parentTripName !== undefined) remapped.parentTripName = remapped.data.trip.parentTripName
  return remapped
}

export async function importTripFile(value: unknown, mode: TripImportMode, confirmed = false, database = db): Promise<Trip> {
  const file = validateTripFile(value)
  if (mode === 'replace' && !confirmed) throw new Error('Das Ersetzen der gleichnamigen Reise muss ausdrücklich bestätigt werden.')
  const importFile = mode === 'add' ? remapTripFileIds(file) : file
  const tripId = importFile.data.trip.id
  const insert = async () => {
    const existing = await database.trips.get(tripId)
    if (mode === 'add' && existing) throw new Error('Die neue Reise-ID ist bereits vorhanden. Import bitte erneut starten.')
    if (mode === 'replace' && !existing) throw new Error('Keine bestehende Reise mit dieser ID gefunden; als neue Variante importieren.')
    if (existing) {
      for (const table of [database.stages, database.routepoints, database.accommodations, database.countryInfos, database.checklistItems]) {
        await table.where('tripId').equals(tripId).delete()
      }
      await database.trips.delete(tripId)
    }
    await database.trips.add(importFile.data.trip)
    await database.countryInfos.bulkAdd(importFile.data.countryInfos)
    await database.accommodations.bulkAdd(importFile.data.accommodations)
    await database.routepoints.bulkAdd(importFile.data.routepoints)
    await database.stages.bulkAdd(importFile.data.stages)
    await database.checklistItems.bulkAdd(importFile.data.checklistItems)
  }
  await flushAllAutoSaves()
  await database.transaction('rw', database.tables, insert)
  if (mode === 'replace') getUndoHistory(database).clear()
  return importFile.data.trip
}

export function parseTripArchive(files: readonly { name: string; text: string }[]): TripArchiveScan {
  const entries: TripArchiveEntry[] = []
  const errors: TripArchiveScan['errors'] = []
  for (const file of files) {
    try {
      if (!/\.json$/i.test(file.name)) throw new Error('Datei ist keine .json-Datei.')
      let raw: unknown
      try { raw = JSON.parse(file.text.replace(/^\uFEFF/, '')) } catch { throw new Error('Kein gültiges JSON.') }
      const root = object(raw, 'Archivdatei')
      if (root.format === 'motoroadbook-trip') {
        entries.push({ fileName: file.name, tripFile: validateTripFile(root) })
      } else if (root.format === 'motoroadbook') {
        const backup = validateBackup(root)
        for (const trip of backup.data.trips) {
          const tripData: RoadbookTripFile['data'] = {
            trip,
            countryInfos: backup.data.countryInfos.filter((row) => row.tripId === trip.id),
            stages: backup.data.stages.filter((row) => row.tripId === trip.id),
            accommodations: backup.data.accommodations.filter((row) => row.tripId === trip.id),
            routepoints: backup.data.routepoints.filter((row) => row.tripId === trip.id),
            checklistItems: backup.data.checklistItems.filter((row) => row.tripId === trip.id),
          }
          entries.push({ fileName: file.name, tripFile: makeTripFile(tripData, backup.exportedAt) })
        }
      } else throw new Error('Unbekanntes MotoRoadbook-Format.')
    } catch (error) {
      errors.push({ fileName: file.name, message: error instanceof Error ? error.message : String(error) })
    }
  }
  return { entries, errors }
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
