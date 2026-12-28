import type { Accommodation, ChecklistItem, PearlChainPlan, ResearchNote, Routepoint, Stage, Trip } from '../types/tour'
import { mapsCheckUrl, type Coordinates } from '../lib/geo'
import { optionalHttpUrl, parseIdeaValues, type RoutepointIdea } from '../lib/ideaImport'
import { addCalendarDays, expandRoundtrip, previewDays } from '../lib/stageCutter'
import { timeMinutes } from '../lib/sunset'
import { db, type MotoRoadbookDatabase } from './database'
import { parseChecklistItem, parseResearchNote, parseTrip } from '../lib/tourValidation'
import { canonicalCountryCode, COUNTRY_REFERENCE_SCOPE, countryInfoForTrip } from './countries'
import { standardChecklist } from './checklistSeed'
import { parseEmergencyPackage, type EmergencyPackage } from '../lib/emergency'
import { getUndoHistory, mutate } from './undo'
import { flushAllAutoSaves } from '../lib/autoSave'
import { readTripFile, remapTripFileIds, validateTripFile } from './backup'
import { getCurrentStreetRoute } from '../lib/streetRouting'

async function requireTrip(tripId: string, database: MotoRoadbookDatabase) {
  const trip = await database.trips.get(tripId)
  if (!trip) throw new Error('Die Reise wurde nicht gefunden.')
  return trip
}

export async function saveTrip(trip: Trip, isNew: boolean, database = db) {
  const checked = parseTrip(trip)
  if (checked.id === COUNTRY_REFERENCE_SCOPE) throw new Error('Diese Reise-ID ist für Länder-Referenzen reserviert.')
  checked.name = checked.name.trim(); checked.region = checked.region.trim()
  checked.countryCodes = [...new Set(checked.countryCodes.map(canonicalCountryCode))]
  if (checked.countryCodes.some((code) => !/^[A-Z]{1,3}$/.test(code))) throw new Error('Länderkürzel müssen aus 1–3 Buchstaben bestehen.')
  return database.transaction('rw', [database.trips, database.countryInfos], async () => {
    const existing = isNew ? undefined : await requireTrip(checked.id, database)
    const saved: Trip = { ...existing, ...checked }
    if (existing?.pearlChain) saved.pearlChain = existing.pearlChain
    else delete saved.pearlChain
    for (const key of ['version', 'commitMessage', 'parentTripName', 'parentVersion', 'branchedAt', 'emergencyNotes', 'escapeWeatherCache', 'journalEntries', 'logPlanningChanges', 'prologDraft'] as const) {
      delete saved[key]
    }
    if (existing?.version !== undefined) saved.version = existing.version
    if (existing?.commitMessage !== undefined) saved.commitMessage = existing.commitMessage
    if (existing?.parentTripName !== undefined) saved.parentTripName = existing.parentTripName
    if (existing?.parentVersion !== undefined) saved.parentVersion = existing.parentVersion
    if (existing?.branchedAt !== undefined) saved.branchedAt = existing.branchedAt
    if (existing?.emergencyNotes !== undefined) saved.emergencyNotes = existing.emergencyNotes
    if (existing?.escapeWeatherCache) saved.escapeWeatherCache = existing.escapeWeatherCache
    if (existing?.journalEntries) saved.journalEntries = existing.journalEntries
    if (existing?.logPlanningChanges !== undefined) saved.logPlanningChanges = existing.logPlanningChanges
    if (existing?.prologDraft) saved.prologDraft = existing.prologDraft
    if (isNew) await database.trips.add(saved)
    else await database.trips.put(saved)
    const current = await database.countryInfos.where('tripId').equals(saved.id).toArray()
    const references = await database.countryInfos.where('tripId').equals(COUNTRY_REFERENCE_SCOPE).toArray()
    for (const code of saved.countryCodes) {
      if (current.some((country) => canonicalCountryCode(country.countryCode) === code)) continue
      await database.countryInfos.add(countryInfoForTrip(code, saved.id, references.find((country) => canonicalCountryCode(country.countryCode) === code)))
    }
    return saved
  })
}

export async function saveResearchNote(tripId: string, value: ResearchNote, isNew: boolean, database = db) {
  const note = parseResearchNote(value)
  return mutate(database, tripId, isNew ? 'Recherche-Notiz angelegt' : 'Recherche-Notiz geändert', [database.trips], async () => {
    const trip = await requireTrip(tripId, database)
    const notes = trip.researchNotes ?? []
    const index = notes.findIndex((item) => item.id === note.id)
    if (isNew && index !== -1) throw new Error('Diese Recherche-Notiz existiert bereits.')
    if (!isNew && index === -1) throw new Error('Die Recherche-Notiz wurde nicht gefunden.')
    const researchNotes = [...notes]
    if (index === -1) researchNotes.push(note)
    else researchNotes[index] = note
    await database.trips.update(tripId, { researchNotes })
    return note
  })
}

export async function deleteResearchNote(tripId: string, noteId: string, confirmed: boolean, database = db) {
  if (!confirmed) throw new Error('Das Löschen der Recherche-Notiz muss ausdrücklich bestätigt werden.')
  return mutate(database, tripId, 'Recherche-Notiz gelöscht', [database.trips], async () => {
    const trip = await requireTrip(tripId, database)
    const notes = trip.researchNotes ?? []
    if (!notes.some((note) => note.id === noteId)) throw new Error('Die Recherche-Notiz wurde nicht gefunden.')
    await database.trips.update(tripId, { researchNotes: notes.filter((note) => note.id !== noteId) })
  })
}

export async function branchTrip(tripId: string, commitMessage: string, database = db) {
  const message = commitMessage.trim()
  if (!message) throw new Error('Bitte eine kurze Versionsnotiz für die Variante eingeben.')
  const original = await requireTrip(tripId, database)
  const parentVersion = original.version ?? 1
  if (parentVersion >= Number.MAX_SAFE_INTEGER) throw new Error('Die Reiseversion kann nicht weiter erhöht werden.')
  const source = await readTripFile(tripId, database)
  const branch = remapTripFileIds(source)
  const branchedTrip: Trip = {
    ...branch.data.trip,
    version: parentVersion + 1,
    commitMessage: message,
    parentTripName: original.name,
    parentVersion,
    branchedAt: new Date().toISOString(),
  }
  branch.data.trip = branchedTrip
  branch.version = parentVersion + 1
  branch.commitMessage = message
  branch.parentTripName = original.name
  const checked = validateTripFile(branch)
  await flushAllAutoSaves()
  await database.transaction('rw', database.tables, async () => {
    if (await database.trips.get(branchedTrip.id)) throw new Error('Die neue Varianten-ID ist bereits vorhanden. Bitte erneut versuchen.')
    await database.trips.add(checked.data.trip)
    await database.countryInfos.bulkAdd(checked.data.countryInfos)
    await database.accommodations.bulkAdd(checked.data.accommodations)
    await database.routepoints.bulkAdd(checked.data.routepoints)
    await database.stages.bulkAdd(checked.data.stages)
    await database.checklistItems.bulkAdd(checked.data.checklistItems)
  })
  return checked.data.trip
}

export async function deleteTrip(tripId: string, confirmed: boolean, database = db) {
  if (!confirmed) throw new Error('Das endgültige Löschen der Reise muss ausdrücklich bestätigt werden.')
  if (tripId === COUNTRY_REFERENCE_SCOPE) throw new Error('Länder-Referenzen dürfen nicht als Reise gelöscht werden.')
  await flushAllAutoSaves()
  await database.transaction('rw', database.tables, async () => {
    await requireTrip(tripId, database)
    for (const table of [database.stages, database.routepoints, database.accommodations, database.countryInfos, database.checklistItems]) {
      await table.where('tripId').equals(tripId).delete()
    }
    await database.trips.delete(tripId)
  })
  getUndoHistory(database).clear()
}

export async function loadStandardChecklist(tripId: string, database = db) {
  return mutate(database, tripId, 'Standard-Packliste ergänzt', [database.trips, database.checklistItems], async () => {
    await requireTrip(tripId, database)
    const templates = standardChecklist(tripId)
    const existing = await database.checklistItems.bulkGet(templates.map((item) => item.id))
    if (existing.some((item) => item && item.tripId !== tripId)) throw new Error('Eine Vorlagen-ID gehört zu einer anderen Reise. Backup-Zuordnungen prüfen.')
    const missing = templates.filter((_, index) => !existing[index])
    await database.checklistItems.bulkAdd(missing)
    return missing.length
  })
}

async function requireChecklistItem(tripId: string, id: string, database: MotoRoadbookDatabase) {
  await requireTrip(tripId, database)
  const item = await database.checklistItems.get(id)
  if (!item || item.tripId !== tripId) throw new Error('Der Checklisten-Eintrag fehlt oder gehört nicht zu dieser Reise.')
  return item
}

export async function saveChecklistItem(item: ChecklistItem, isNew: boolean, database = db) {
  const checked = parseChecklistItem(item)
  return mutate(database, item.tripId, isNew ? 'Checklistenpunkt angelegt' : 'Checklistenpunkt geändert', [database.trips, database.checklistItems], async () => {
    await requireTrip(checked.tripId, database)
    if (isNew) await database.checklistItems.add(checked)
    else {
      const current = await requireChecklistItem(checked.tripId, checked.id, database)
      checked.checked = current.checked
      await database.checklistItems.put(checked)
    }
    return checked
  })
}

export async function setChecklistChecked(tripId: string, id: string, checked: boolean, database = db) {
  if (typeof checked !== 'boolean') throw new Error('Checklisten-Status muss true oder false sein.')
  return mutate(database, tripId, checked ? 'Checklistenpunkt abgehakt' : 'Checklistenpunkt wieder geöffnet', [database.trips, database.checklistItems], async () => {
    await requireChecklistItem(tripId, id, database)
    await database.checklistItems.update(id, { checked })
  })
}

export async function deleteChecklistItem(tripId: string, id: string, database = db) {
  return mutate(database, tripId, 'Checklistenpunkt gelöscht', [database.trips, database.checklistItems], async () => {
    await requireChecklistItem(tripId, id, database)
    await database.checklistItems.delete(id)
  })
}

async function orderedPoints(tripId: string, ids: string[], database: MotoRoadbookDatabase) {
  if (new Set(ids).size !== ids.length) throw new Error('Die Zielauswahl enthält doppelte IDs.')
  const rows = await database.routepoints.bulkGet(ids)
  return rows.map((point) => {
    if (!point || point.tripId !== tripId) throw new Error('Ein ausgewähltes Ziel wurde gelöscht oder gehört nicht zu dieser Reise. Bitte die Planung neu öffnen.')
    return point
  })
}

export async function importIdeas(tripId: string, ideas: RoutepointIdea[], database = db) {
  const checked = parseIdeaValues(ideas)
  return mutate(database, tripId, 'Ziele importiert', [database.trips, database.routepoints], async () => {
    await requireTrip(tripId, database)
    const points: Routepoint[] = checked.map((idea) => ({ ...idea, id: crypto.randomUUID(), tripId, links: [], status: 'active', googleMapsUrl: mapsCheckUrl(idea) }))
    await database.routepoints.bulkAdd(points)
    return points
  })
}

export async function appendEmergencyPackage(tripId: string, value: EmergencyPackage, confirmed: boolean, database = db) {
  if (!confirmed) throw new Error('Das Anhängen des ungeprüften Notfallplans muss ausdrücklich bestätigt werden.')
  const checked = parseEmergencyPackage(value)
  return mutate(database, tripId, 'Notfall-Etappen angehängt', [database.trips, database.routepoints, database.stages], async () => {
    const trip = await requireTrip(tripId, database)
    const points = await importIdeas(tripId, checked.routepoints, database)
    const existing = await database.stages.where('tripId').equals(tripId).toArray()
    const lastNumber = existing.reduce((max, stage) => Math.max(max, stage.dayNumber), 0)
    const stages: Stage[] = checked.stages.map(({ pointIndexes, ...stage }, index) => ({
      ...stage, id: crypto.randomUUID(), tripId, dayNumber: lastNumber + index + 1,
      routepointIds: pointIndexes.map((pointIndex) => points[pointIndex]!.id),
      notes: `UNGEPRÜFTER Notfall-Vorschlag: Keine bestätigte Befahrbarkeit. Vor Fahrt amtliche Warnungen und Sperrungen prüfen.\n${stage.notes}`,
    }))
    if (stages.some((stage) => !Number.isSafeInteger(stage.dayNumber))) throw new Error('Keine freie sichere Etappennummer verfügbar.')
    await database.stages.bulkAdd(stages)
    await database.trips.update(tripId, {
      startDate: stages.reduce((date, stage) => stage.date < date ? stage.date : date, trip.startDate),
      endDate: stages.reduce((date, stage) => stage.date > date ? stage.date : date, trip.endDate),
    })
    return { points, stages }
  }, { log: true })
}

export async function saveRoutepoint(point: Routepoint, isNew: boolean, database = db) {
  const checked = parseIdeaValues([point])[0]!
  const saved = { ...point, ...checked, googleMapsUrl: mapsCheckUrl(checked) }
  if (isNew) saved.status ??= 'active'
  if (!checked.wikipediaUrl) delete saved.wikipediaUrl
  return mutate(database, point.tripId, isNew ? 'Ziel angelegt' : 'Ziel geändert', [database.trips, database.routepoints], async () => {
    await requireTrip(point.tripId, database)
    if (isNew) await database.routepoints.add(saved)
    else {
      const existing = await database.routepoints.get(point.id)
      if (!existing || existing.tripId !== point.tripId) throw new Error('Das Ziel wurde inzwischen gelöscht oder gehört nicht zu dieser Reise.')
      saved.links = existing.links
      await database.routepoints.put(saved)
    }

    return saved
  })
}

export async function saveRoutepointStatus(point: Routepoint, status: NonNullable<Routepoint['status']>, planOverride?: PearlChainPlan, database = db) {
  const checked = parseIdeaValues([point])[0]!
  const saved: Routepoint = { ...point, ...checked, status, googleMapsUrl: mapsCheckUrl(checked) }
  const planResult = await mutate(database, point.tripId, status === 'parked' ? 'Ziel geparkt' : 'Ziel aktiviert', [database.trips, database.routepoints], async () => {
    const trip = await requireTrip(point.tripId, database)
    const current = await database.routepoints.get(point.id)
    if (!current || current.tripId !== point.tripId) throw new Error('Das Ziel wurde inzwischen gelöscht oder gehört nicht zu dieser Reise.')
    saved.links = current.links
    await database.routepoints.put(saved)
    const currentPlan = planOverride ?? trip.pearlChain
    if (!currentPlan) return undefined
    const nextPlan = status === 'parked' && currentPlan.pointIds.includes(point.id)
      ? { ...currentPlan, pointIds: currentPlan.pointIds.filter((id) => id !== point.id) }
      : { ...currentPlan }
    if (nextPlan.pointIds.length) nextPlan.startPointId = nextPlan.pointIds[0]!
    else { delete nextPlan.startPointId; delete nextPlan.endPointId }
    if (nextPlan.endPointId && (!nextPlan.pointIds.includes(nextPlan.endPointId) || nextPlan.endPointId === nextPlan.startPointId)) delete nextPlan.endPointId
    nextPlan.cutAfterPointIds = nextPlan.cutAfterPointIds.filter((id) => nextPlan.pointIds.includes(id))
    validateEndpoints(nextPlan)
    const selected = await orderedPoints(point.tripId, nextPlan.pointIds, database)
    previewDays(expandRoundtrip(selected, !!nextPlan.roundtripToStart), nextPlan.cutAfterPointIds, nextPlan.options, nextPlan.streetRouting)
    await database.trips.update(point.tripId, { pearlChain: nextPlan })
    return nextPlan
  })
  return { point: saved, plan: planResult }
}

export async function createEveningFuelStop(tripId: string, stageId: string, input: Pick<Routepoint, 'name' | 'lat' | 'lon'>, database = db) {
  const idea = parseIdeaValues([{ ...input, category: 'fuel', stayMinutes: 0, description: 'Tankstopp vor der Ziel-Unterkunft.' }])[0]!
  const point: Routepoint = { ...idea, id: crypto.randomUUID(), tripId, category: 'fuel', links: [], status: 'active', googleMapsUrl: mapsCheckUrl(idea) }
  return mutate(database, tripId, 'Abend-Tankstopp hinzugefügt', [database.trips, database.routepoints, database.stages], async () => {
    await requireTrip(tripId, database)
    const stage = await database.stages.get(stageId)
    if (!stage || stage.tripId !== tripId) throw new Error('Die Etappe wurde nicht gefunden.')
    await database.routepoints.add(point)
    stage.routepointIds = [...stage.routepointIds.filter((id) => id !== point.id), point.id]
    await database.stages.put(stage)
    return point
  })
}

export async function saveRoutepointPosition(point: Routepoint, position: Coordinates, descriptionAppend = '', database = db) {
  const googleMapsUrl = mapsCheckUrl(position)
  if (typeof descriptionAppend !== 'string') throw new Error('POI-Hinweise müssen Text sein.')
  return mutate(database, point.tripId, 'Zielposition justiert', [database.trips, database.routepoints], async () => {
    await requireTrip(point.tripId, database)
    const current = await database.routepoints.get(point.id)
    if (!current || current.tripId !== point.tripId) throw new Error('Das Ziel wurde inzwischen gelöscht oder gehört nicht zu dieser Reise.')
    if (current.lat !== point.lat || current.lon !== point.lon) throw new Error('Die Zielposition wurde zwischenzeitlich geändert. Bitte den Dialog neu öffnen.')
    const saved: Routepoint = {
      ...current, lat: position.lat, lon: position.lon, googleMapsUrl,
      description: descriptionAppend.trim() ? [current.description, descriptionAppend.trim()].filter(Boolean).join('\n\n') : current.description,
    }
    await database.routepoints.put(saved)
    return saved
  })
}

export async function deleteRoutepoint(tripId: string, pointId: string, database = db) {
  return mutate(database, tripId, 'Ziel gelöscht', [database.trips, database.routepoints, database.stages], async () => {
    const trip = await requireTrip(tripId, database)
    const point = await database.routepoints.get(pointId)
    if (!point || point.tripId !== tripId) throw new Error('Das Ziel wurde nicht gefunden.')
    await database.stages.where('tripId').equals(tripId).modify((stage) => {
      stage.routepointIds = stage.routepointIds.filter((id) => id !== pointId)
      if (stage.polarstepsDraft) stage.polarstepsDraft.selectedPointIds = stage.polarstepsDraft.selectedPointIds.filter((id) => id !== pointId)
    })
    if (trip.pearlChain) {
      const plan = { ...trip.pearlChain, pointIds: trip.pearlChain.pointIds.filter((id) => id !== pointId) }
      plan.cutAfterPointIds = plan.cutAfterPointIds.filter((id) => plan.pointIds.slice(0, -1).includes(id))
      if (plan.startPointId === pointId) delete plan.startPointId
      if (plan.endPointId === pointId) delete plan.endPointId
      await database.trips.update(tripId, { pearlChain: plan })
    }
    await database.routepoints.delete(pointId)
  })
}

function validateStage(stage: Stage) {
  if (!stage.title.trim()) throw new Error('Die Etappe braucht einen Titel.')
  if (!Number.isSafeInteger(stage.dayNumber) || stage.dayNumber < 1) throw new Error('Die Tag-Nummer muss eine positive sichere ganze Zahl sein.')
  addCalendarDays(stage.date, 0)
  if (!Number.isFinite(stage.estimatedDistanceKm) || stage.estimatedDistanceKm < 0 ||
      !Number.isFinite(stage.averageSpeedKmh) || stage.averageSpeedKmh < 0 ||
      (stage.estimatedDistanceKm > 0 && stage.averageSpeedKmh === 0)) throw new Error('Distanz muss nichtnegativ und die Geschwindigkeit bei Fahrstrecken größer als 0 sein.')
  if (stage.type === 'rest' && stage.estimatedDistanceKm !== 0) throw new Error('Ein Ruhetag muss 0 km haben.')
  for (const time of [stage.departureTime, stage.sunsetTime, stage.ferry?.checkInTime, stage.ferry?.departureTime]) {
    if (time !== undefined && timeMinutes(time) === undefined) throw new Error('Uhrzeiten im Format HH:mm angeben oder leer lassen.')
  }
  if (stage.kurvigerUrl) optionalHttpUrl(stage.kurvigerUrl, 'Kurviger-URL')
}

export async function saveStage(stage: Stage, isNew: boolean, database = db) {
  validateStage(stage)
  return mutate(database, stage.tripId, isNew ? 'Etappe angelegt' : 'Etappe geändert', [database.trips, database.stages, database.routepoints, database.accommodations], async () => {
    const trip = await requireTrip(stage.tripId, database)
    let existing: Stage | undefined
    if (!isNew) {
      existing = await database.stages.get(stage.id)
      if (!existing || existing.tripId !== stage.tripId) throw new Error('Die Etappe wurde inzwischen gelöscht oder gehört nicht zu dieser Reise.')
    }
    const sameDay = await database.stages.where('[tripId+dayNumber]').equals([stage.tripId, stage.dayNumber]).toArray()
    if (sameDay.some((other) => other.id !== stage.id)) throw new Error('Diese Tag-Nummer ist bereits vergeben. Bitte eine freie Nummer wählen.')
    const points = await database.routepoints.bulkGet(stage.routepointIds)
    if (points.some((point) => !point || point.tripId !== stage.tripId)) throw new Error('Ein zugeordnetes Ziel fehlt oder gehört nicht zu dieser Reise.')
    for (const id of [stage.startAccommodationId, stage.endAccommodationId]) {
      if (id) {
        const stay = await database.accommodations.get(id)
        if (!stay || stay.tripId !== stage.tripId) throw new Error('Eine Unterkunft fehlt oder gehört nicht zu dieser Reise.')
      }
    }
    const saved: Stage = { ...existing, ...stage, title: stage.title.trim() }
    if (!isNew) {
      if (existing?.dayNotes !== undefined) saved.dayNotes = existing.dayNotes
      else delete saved.dayNotes
      if (existing?.dayRules) saved.dayRules = existing.dayRules
      else delete saved.dayRules
      if (existing?.weatherCache) saved.weatherCache = existing.weatherCache
      else delete saved.weatherCache
      if (existing?.polarstepsDraft) saved.polarstepsDraft = existing.polarstepsDraft
      else delete saved.polarstepsDraft
      if (existing?.importedTrack) {
        if (stage.estimatedDistanceKm !== (existing.importedTrack.partial ? existing.estimatedDistanceKm : existing.importedTrack.distanceKm)) throw new Error('Diese Etappe hat eine GPX-Distanz. Dialog neu öffnen oder zuerst die GPX-Spur entfernen, bevor Kilometer manuell geändert werden.')
        saved.importedTrack = existing.importedTrack
      } else delete saved.importedTrack
    }
    if (saved.polarstepsDraft) saved.polarstepsDraft = { ...saved.polarstepsDraft, selectedPointIds: saved.polarstepsDraft.selectedPointIds.filter((id) => saved.routepointIds.includes(id)) }
    if (isNew) await database.stages.add(saved)
    else await database.stages.put(saved)
    await database.trips.update(trip.id, { startDate: stage.date < trip.startDate ? stage.date : trip.startDate, endDate: stage.date > trip.endDate ? stage.date : trip.endDate })
    return saved
  }, { log: true })
}

export async function deleteStage(tripId: string, stageId: string, database = db) {
  return mutate(database, tripId, 'Etappe gelöscht', [database.trips, database.stages], async () => {
    await requireTrip(tripId, database)
    const stage = await database.stages.get(stageId)
    if (!stage || stage.tripId !== tripId) throw new Error('Die Etappe wurde nicht gefunden.')
    await database.stages.delete(stageId)
  }, { log: true })
}

function validateEndpoints(plan: PearlChainPlan) {
  if (plan.startPointId && plan.pointIds[0] !== plan.startPointId) throw new Error('Der gewählte Start muss am Anfang der Perlenkette stehen.')
  if (plan.endPointId && plan.pointIds[plan.pointIds.length - 1] !== plan.endPointId) throw new Error('Das gewählte Ziel muss am Ende der Perlenkette stehen.')
  if (plan.startPointId && plan.startPointId === plan.endPointId) throw new Error('Start und festes Ziel müssen verschieden sein.')
}

export async function savePearlChain(tripId: string, plan: PearlChainPlan, database = db) {
  return mutate(database, tripId, 'Perlenkette gespeichert', [database.trips, database.routepoints], async () => {
    await requireTrip(tripId, database)
    validateEndpoints(plan)
    const points = await orderedPoints(tripId, plan.pointIds, database)
    previewDays(expandRoundtrip(points, !!plan.roundtripToStart), plan.cutAfterPointIds, plan.options, plan.streetRouting)
    await database.trips.update(tripId, { pearlChain: plan })
  })
}

export async function adoptPearlChain(tripId: string, plan: PearlChainPlan, expectedStages: Stage[], replaceConfirmed: boolean, database = db) {
  return mutate(database, tripId, 'Perlenkette als Etappen übernommen', [database.trips, database.routepoints, database.stages, database.accommodations], async () => {
    const trip = await requireTrip(tripId, database)
    const current = await database.stages.where('tripId').equals(tripId).toArray()
    if (current.length !== expectedStages.length || current.some((stage) => JSON.stringify(stage) !== JSON.stringify(expectedStages.find((expected) => expected.id === stage.id)))) {
      throw new Error('Die vorhandenen Etappen wurden zwischenzeitlich geändert. Bitte Vorschau neu öffnen und erneut bestätigen.')
    }
    if (current.length && !replaceConfirmed) throw new Error('Das Ersetzen vorhandener Etappen muss ausdrücklich bestätigt werden.')
    validateEndpoints(plan)
    const points = await orderedPoints(tripId, plan.pointIds, database)
    if (!points.length) throw new Error('Mindestens ein Ziel für die neuen Etappen auswählen.')
    const days = previewDays(expandRoundtrip(points, !!plan.roundtripToStart), plan.cutAfterPointIds, plan.options, plan.streetRouting)
    const stays: Accommodation[] = [points[0]!, ...days.map((day) => day.end)].map((point, index) => ({
      id: crypto.randomUUID(), tripId, name: index ? `Ende Tag ${index} – ${point.name} (Platzhalter)` : `Reisestart – ${point.name} (Platzhalter)`,
      type: 'other', address: `Unterkunft bei ${point.name} noch auswählen.`, lat: point.lat, lon: point.lon,
      status: 'idea', notes: 'Automatischer Planungsplatzhalter, keine Buchung. Position entspricht dem Etappenziel, nicht einer echten Unterkunft.',
    }))
    const stages: Stage[] = days.map((day, index) => {
      const path = day.points[0]?.id === day.start.id ? day.points : [day.start, ...day.points]
      const routes = path.slice(1).flatMap((point, leg) => {
        const route = getCurrentStreetRoute(plan.streetRouting, path[leg]!, point)
        return route && route.geometry.length >= 2 && route.distanceKm > 0 ? [route] : []
      })
      const partial = routes.length !== path.length - 1
      const distanceKm = routes.reduce((sum, route) => sum + route.distanceKm, 0)
      const importedTrack = routes.length && distanceKm > 0
        ? { name: partial ? 'Straßen-Teilroute aus der Perlenkette' : 'Straßenroute aus der Perlenkette', source: 'route' as const, distanceSource: 'street-routing' as const, ...(partial ? { partial: true } : {}), segments: routes.map((route) => route.geometry), distanceKm, importedAt: new Date().toISOString() }
        : undefined
      return {
        id: crypto.randomUUID(), tripId, dayNumber: index + 1, date: addCalendarDays(trip.startDate, index),
        title: `${day.start.name} → ${day.end.name}`, type: 'tour',
        startAccommodationId: stays[index]!.id, endAccommodationId: stays[index + 1]!.id,
        departureTime: plan.options.departureTime, sunsetTime: plan.options.sunsetTime,
        averageSpeedKmh: day.drivingMinutes > 0 ? day.distanceKm / (day.drivingMinutes / 60) : plan.options.averageSpeedKmh, estimatedDistanceKm: day.distanceKm,
        routepointIds: day.points.map((point) => point.id === `${points[0]!.id}::roundtrip` ? points[0]!.id : point.id),
        notes: `Perlenketten-Planung: ${day.routedLegs} echte Straßenabschnitte, ${day.estimatedLegs} geschätzte Abschnitte (Luftlinie × 1,35). Wunsch-Puffer vor Sonnenuntergang: ${plan.options.sunsetBufferMinutes} Min. Die Verbindung vom vorherigen Tagesziel zählt zu diesem Tag; dessen Aufenthalt wird nicht erneut gezählt.${day.warnings.length ? ` Achtung: ${day.warnings.join(' ')}` : ''}`,
        ...(importedTrack ? { importedTrack } : {}),
      }
    })
    await database.accommodations.bulkAdd(stays)
    await database.stages.bulkDelete(current.map((stage) => stage.id))
    await database.stages.bulkAdd(stages)
    const lastDate = stages[stages.length - 1]!.date
    await database.trips.update(tripId, { pearlChain: plan, endDate: lastDate > trip.endDate ? lastDate : trip.endDate })
    return stages
  }, { log: true })
}
