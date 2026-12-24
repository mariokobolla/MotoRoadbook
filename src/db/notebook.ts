import type { PolarstepsDraft, Trip } from '../types/tour'
import { db } from './database'
import { mutate } from './undo'
import { parsePolarstepsDraft, parseTrip } from '../lib/tourValidation'
import { initialStoryDraft } from '../lib/polarsteps'

type Notebook = Required<Pick<Trip, 'notes' | 'journalEntries' | 'logPlanningChanges' | 'prologDraft'>>
const defaults: Notebook = { notes: '', journalEntries: [], logPlanningChanges: false, prologDraft: { title: '', text: '' } }
export async function saveNotebookField<K extends keyof Notebook>(tripId: string, field: K, value: Notebook[K], expected: Notebook[K], database = db): Promise<Notebook[K]> {
  return mutate(database, tripId, field === 'notes' ? 'Reisenotizen gespeichert' : field === 'prologDraft' ? 'Prolog-Entwurf gespeichert' : 'Planungs-Log geändert', [database.trips], async () => {
    const trip = await database.trips.get(tripId)
    if (!trip) throw new Error('Die Reise wurde inzwischen gelöscht.')
    if (JSON.stringify(trip[field] ?? defaults[field]) !== JSON.stringify(expected)) throw new Error('Der gespeicherte Stand wurde zwischenzeitlich geändert. Bitte Eingabe sichern oder den gespeicherten Stand laden.')
    await database.trips.put(parseTrip({ ...trip, [field]: value }))
    return structuredClone(value)
  }, { autoSave: true })
}
export async function saveDayNotes(tripId: string, stageId: string, value: string, expected: string, database = db) {
  return mutate(database, tripId, 'Unterwegs-Notiz gespeichert', [database.stages], async () => {
    const stage = await database.stages.get(stageId)
    if (!stage || stage.tripId !== tripId) throw new Error('Die Etappe wurde inzwischen gelöscht.')
    if ((stage.dayNotes ?? '') !== expected) throw new Error('Die Unterwegs-Notiz wurde zwischenzeitlich geändert. Bitte gespeicherten Stand prüfen.')
    await database.stages.update(stageId, { dayNotes: value })
    return value
  }, { autoSave: true })
}
export async function saveStoryDraft(tripId: string, stageId: string, value: PolarstepsDraft, expected: PolarstepsDraft, database = db) {
  return mutate(database, tripId, 'Polarsteps-Entwurf gespeichert', [database.stages], async () => {
    const stage = await database.stages.get(stageId)
    if (!stage || stage.tripId !== tripId) throw new Error('Die Etappe wurde inzwischen gelöscht.')
    if (JSON.stringify(initialStoryDraft(stage)) !== JSON.stringify(expected)) throw new Error('Der Story-Entwurf wurde zwischenzeitlich geändert. Bitte Eingabe sichern oder gespeicherten Stand laden.')
    const saved = parsePolarstepsDraft({ ...value, updatedAt: new Date().toISOString() })
    if (saved.selectedPointIds.some((id) => !stage.routepointIds.includes(id))) throw new Error('Ein ausgewähltes Story-Ziel gehört nicht mehr zur Etappe.')
    await database.stages.update(stageId, { polarstepsDraft: saved })
    return saved
  }, { autoSave: true })
}
