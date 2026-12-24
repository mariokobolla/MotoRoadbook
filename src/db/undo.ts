import Dexie from 'dexie'
import type { MotoRoadbookDatabase } from './database'
import { UndoHistory } from '../lib/undoHistory'
import { flushAllAutoSaves } from '../lib/autoSave'
import { assertTripPlan } from '../lib/planningIntegrity'
import { localCalendarDate } from '../lib/booking'

const histories = new WeakMap<MotoRoadbookDatabase, UndoHistory>()
export function getUndoHistory(database: MotoRoadbookDatabase) {
  let history = histories.get(database)
  if (!history) { history = new UndoHistory(); histories.set(database, history) }
  return history
}
type Row = { id: string; [key: string]: unknown }
type Change = { table: string; id: string; before: Row | undefined; after: Row | undefined; keys: string[] }
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
function sameField(a: Row, b: Row, key: string) { return Object.hasOwn(a, key) === Object.hasOwn(b, key) && equal(a[key], b[key]) }

export async function mutate<T>(database: MotoRoadbookDatabase, tripId: string, label: string, tables: readonly { name: string }[], operation: () => Promise<T>, options: { autoSave?: boolean; log?: boolean } = {}): Promise<T> {
  const actualTables = [...new Set(['trips', ...tables.map((table) => table.name)])].map((name) => database.table<Row>(name))
  if (Dexie.currentTransaction?.db === database) return database.transaction('rw', actualTables, operation)
  if (!options.autoSave) await flushAllAutoSaves()
  const history = getUndoHistory(database)
  return history.run(async () => {
    const changes: Change[] = []
    const result = await database.transaction('rw', actualTables, async () => {
      const snapshot = () => Promise.all(actualTables.map(async (table) => ({ table: table.name, rows: table.name === 'trips' ? [await table.get(tripId)].filter((row) => row !== undefined) : await table.where('tripId').equals(tripId).toArray() })))
      const before = await snapshot()
      const result = await operation()
      if (options.log && !equal(before, await snapshot())) {
        const trip = await database.trips.get(tripId)
        if (trip?.logPlanningChanges) await database.trips.update(tripId, { journalEntries: [...(trip.journalEntries ?? []), { id: crypto.randomUUID(), date: localCalendarDate(), text: label, source: 'automatic' }] })
      }
      const after = await snapshot()
      for (const oldTable of before) {
        const oldRows = new Map(oldTable.rows.map((row) => [row.id, row])), newRows = new Map(after.find((table) => table.table === oldTable.table)!.rows.map((row) => [row.id, row]))
        for (const id of new Set([...oldRows.keys(), ...newRows.keys()])) {
          const oldRow = oldRows.get(id), newRow = newRows.get(id)
          const keys = [...new Set([...Object.keys(oldRow ?? {}), ...Object.keys(newRow ?? {})])].filter((key) => !oldRow || !newRow || !sameField(oldRow, newRow, key))
          if (keys.length) changes.push({ table: oldTable.table, id, before: structuredClone(oldRow), after: structuredClone(newRow), keys })
        }
      }
      return result
    })
    if (changes.length) history.push({ label, undo: async () => {
      await database.transaction('rw', database.tables, async () => {
        const trip = await database.trips.get(tripId)
        if (!trip) throw new Error('Die Reise fehlt. Dieser Verlauf kann nicht mehr angewendet werden.')
        for (const change of changes) {
          const table = database.table<Row>(change.table), current = await table.get(change.id)
          if (!change.before || !change.after) {
            if (!equal(current, change.after)) throw new Error('Daten wurden außerhalb dieses Verlaufs geändert. Rückgängig würde neuere Daten überschreiben.')
            if (change.before) await table.add(change.before)
            else await table.delete(change.id)
          } else {
            if (!current || change.keys.some((key) => !sameField(current, change.after!, key))) throw new Error('Betroffene Felder wurden zwischenzeitlich geändert. Rückgängig wurde nicht angewendet.')
            for (const key of change.keys) {
              if (Object.hasOwn(change.before, key)) current[key] = structuredClone(change.before[key])
              else delete current[key]
            }
            await table.put(current)
          }
        }
        const restored = await database.trips.get(tripId)
        if (!restored) throw new Error('Reise fehlt nach dem Wiederherstellen.')
        assertTripPlan(restored, await database.stages.where('tripId').equals(tripId).toArray(), await database.routepoints.where('tripId').equals(tripId).toArray(), await database.accommodations.where('tripId').equals(tripId).toArray())
      })
    } })
    return result
  })
}
