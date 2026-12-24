import { afterEach, describe, expect, it } from 'vitest'
import { MotoRoadbookDatabase } from './database'
import { deleteChecklistItem, loadStandardChecklist, saveChecklistItem, setChecklistChecked } from './planning'
import { seedTrip } from './seed'

const databases: MotoRoadbookDatabase[] = []
async function openDatabase() {
  const database = new MotoRoadbookDatabase(`checklist-${crypto.randomUUID()}`)
  databases.push(database); await database.open()
  return database
}
afterEach(async () => { await Promise.all(databases.splice(0).map((database) => database.delete())) })

describe('persistent trip checklist', () => {
  it('loads missing templates only, retaining changed titles, notes, phases and checks, and can restore removed templates', async () => {
    const database = await openDatabase()
    expect(await loadStandardChecklist(seedTrip.id, database)).toBeGreaterThan(0)
    const original = (await database.checklistItems.toArray())[0]!
    await setChecklistChecked(seedTrip.id, original.id, true, database)
    const saved = await saveChecklistItem({ ...original, title: 'Mein angepasster Titel', note: 'Meine Notiz', phase: 'departure_day' }, false, database)
    expect(saved.checked).toBe(true)
    expect(await loadStandardChecklist(seedTrip.id, database)).toBe(0)
    expect(await database.checklistItems.get(original.id)).toEqual(saved)
    await deleteChecklistItem(seedTrip.id, original.id, database)
    expect(await loadStandardChecklist(seedTrip.id, database)).toBe(1)
    expect(await database.checklistItems.get(original.id)).toEqual(original)
    database.close(); await database.open()
    expect(await database.checklistItems.get(original.id)).toEqual(original)
  })

  it('saves own items independently and rejects missing trips, invalid phases and foreign or deleted edits', async () => {
    const database = await openDatabase()
    const item = { id: 'own-item', tripId: seedTrip.id, title: 'Eigene Vorbereitung', group: 'other' as const, phase: 'days_before' as const, context: 'always' as const, checked: false }
    await saveChecklistItem(item, true, database)
    await loadStandardChecklist(seedTrip.id, database)
    expect(await database.checklistItems.get(item.id)).toEqual(item)
    await expect(loadStandardChecklist('missing', database)).rejects.toThrow(/Reise/)
    await expect(saveChecklistItem({ ...item, title: ' ' }, false, database)).rejects.toThrow(/Titel/)
    await database.trips.add({ ...seedTrip, id: 'other-trip' })
    await expect(setChecklistChecked('other-trip', item.id, true, database)).rejects.toThrow(/gehört nicht/)
    await expect(deleteChecklistItem('other-trip', item.id, database)).rejects.toThrow(/gehört nicht/)
    await deleteChecklistItem(seedTrip.id, item.id, database)
    await expect(saveChecklistItem(item, false, database)).rejects.toThrow(/fehlt/)
  })
})
