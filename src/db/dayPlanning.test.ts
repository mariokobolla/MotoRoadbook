import { afterEach, describe, expect, it } from 'vitest'
import { createBackup, MotoRoadbookDatabase } from './database'
import { seedStages } from './seed'
import { adoptOsmPoi, saveDayRules } from './dayPlanning'
import { defaultDayRules } from '../lib/daySchedule'
import { getUndoHistory } from './undo'
import { parseBackupJson, validateBackup } from './backup'
import { parseOverpassResponse } from '../lib/overpass'
import { saveStage } from './planning'

const databases: MotoRoadbookDatabase[] = []
async function openDatabase() { const database = new MotoRoadbookDatabase(`day-planning-${crypto.randomUUID()}`); databases.push(database); await database.open(); return database }
afterEach(async () => { await Promise.all(databases.splice(0).map((database) => database.delete())) })
const poi = parseOverpassResponse({ elements: [{ type: 'node', id: 123, lat: 43.3, lon: 17.9, tags: { amenity: 'fuel', brand: 'Test', opening_hours: '24/7', surface: 'gravel', parking: 'yes' } }] })[0]!
describe('daily rules and OSM adoption persistence', () => {
  it('saves optional stage rules with Undo and V4 backup support, preserving them across stale metadata saves', async () => {
    const database = await openDatabase(), stage = seedStages[0]!, rules = { ...defaultDayRules(), latestArrival: '17:30' }
    await saveDayRules(stage, rules, database)
    await saveStage({ ...stage, title: 'Neuer Titel' }, false, database)
    expect((await database.stages.get(stage.id))?.dayRules).toEqual(rules)
    const backup = await createBackup(database)
    expect(backup.schemaVersion).toBe(4)
    expect(parseBackupJson(JSON.stringify(backup))).toEqual(backup)
    expect(() => validateBackup({ ...backup, data: { ...backup.data, stages: backup.data.stages.map((row) => ({ ...row, dayRules: { ...rules, eveningFuelStop: 'yes' } })) } })).toThrow(/Tankstopp/)
    await getUndoHistory(database).undo(); await getUndoHistory(database).undo()
    expect((await database.stages.get(stage.id))?.dayRules).toBeUndefined()
  })
  it('atomically inserts a source-attributed point before the chosen stop or last before the hotel, and undoes both rows', async () => {
    const database = await openDatabase(), stage = seedStages[0]!, before = (await createBackup(database)).data
    const added = await adoptOsmPoi(stage, poi, 15, stage.routepointIds[0], database)
    expect((await database.stages.get(stage.id))?.routepointIds).toEqual([added.id, ...stage.routepointIds])
    expect(added).toMatchObject({ stayMinutes: 15, category: 'fuel', links: [{ url: 'https://www.openstreetmap.org/node/123' }] })
    expect(added.description).toContain('gravel'); expect(added.description).toContain('24/7')
    await getUndoHistory(database).undo()
    expect((await createBackup(database)).data).toEqual(before)
    const fuel = await adoptOsmPoi(stage, poi, 10, undefined, database)
    expect((await database.stages.get(stage.id))?.routepointIds.at(-1)).toBe(fuel.id)
    expect((await database.stages.get(stage.id))?.estimatedDistanceKm).toBe(stage.estimatedDistanceKm)
    const current = (await database.stages.get(stage.id))!
    await expect(adoptOsmPoi(current, poi, 10, undefined, database)).rejects.toThrow(/bereits/)
  })
  it('rejects stale targets and rolls back a goal creation if updating its stage fails', async () => {
    const database = await openDatabase(), stage = seedStages[0]!
    await database.stages.update(stage.id, { departureTime: '09:15' })
    await expect(adoptOsmPoi(stage, poi, 10, undefined, database)).rejects.toThrow(/zwischenzeitlich/)
    const fresh = (await database.stages.get(stage.id))!, before = (await createBackup(database)).data
    database.stages.hook('updating', () => { throw new Error('Schreibfehler') })
    await expect(adoptOsmPoi(fresh, poi, 10, undefined, database)).rejects.toThrow(/Schreibfehler/)
    expect((await createBackup(database)).data).toEqual(before)
    expect(getUndoHistory(database).getSnapshot().count).toBe(0)
  })
})
