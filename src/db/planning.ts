import type { Accommodation, PearlChainPlan, Routepoint, Stage } from '../types/tour'
import { mapsCheckUrl } from '../lib/geo'
import { optionalHttpUrl, parseIdeaValues, type RoutepointIdea } from '../lib/ideaImport'
import { addCalendarDays, previewDays } from '../lib/stageCutter'
import { timeMinutes } from '../lib/sunset'
import { db, type MotoRoadbookDatabase } from './database'

async function requireTrip(tripId: string, database: MotoRoadbookDatabase) {
  const trip = await database.trips.get(tripId)
  if (!trip) throw new Error('Die Reise wurde nicht gefunden.')
  return trip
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
  return database.transaction('rw', [database.trips, database.routepoints], async () => {
    await requireTrip(tripId, database)
    const points: Routepoint[] = checked.map((idea) => ({ ...idea, id: crypto.randomUUID(), tripId, links: [], googleMapsUrl: mapsCheckUrl(idea) }))
    await database.routepoints.bulkAdd(points)
    return points
  })
}

export async function saveRoutepoint(point: Routepoint, isNew: boolean, database = db) {
  const checked = parseIdeaValues([point])[0]!
  const saved = { ...point, ...checked, googleMapsUrl: mapsCheckUrl(checked) }
  if (!checked.wikipediaUrl) delete saved.wikipediaUrl
  return database.transaction('rw', [database.trips, database.routepoints], async () => {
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

export async function deleteRoutepoint(tripId: string, pointId: string, database = db) {
  return database.transaction('rw', [database.trips, database.routepoints, database.stages], async () => {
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
  return database.transaction('rw', [database.trips, database.stages, database.routepoints, database.accommodations], async () => {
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
      if (existing?.polarstepsDraft) saved.polarstepsDraft = existing.polarstepsDraft
      else delete saved.polarstepsDraft
    }
    if (saved.polarstepsDraft) saved.polarstepsDraft = { ...saved.polarstepsDraft, selectedPointIds: saved.polarstepsDraft.selectedPointIds.filter((id) => saved.routepointIds.includes(id)) }
    if (isNew) await database.stages.add(saved)
    else await database.stages.put(saved)
    await database.trips.update(trip.id, { startDate: stage.date < trip.startDate ? stage.date : trip.startDate, endDate: stage.date > trip.endDate ? stage.date : trip.endDate })
    return saved
  })
}

export async function deleteStage(tripId: string, stageId: string, database = db) {
  return database.transaction('rw', [database.trips, database.stages], async () => {
    await requireTrip(tripId, database)
    const stage = await database.stages.get(stageId)
    if (!stage || stage.tripId !== tripId) throw new Error('Die Etappe wurde nicht gefunden.')
    await database.stages.delete(stageId)
  })
}

function validateEndpoints(plan: PearlChainPlan) {
  if (plan.startPointId && plan.pointIds[0] !== plan.startPointId) throw new Error('Der gewählte Start muss am Anfang der Perlenkette stehen.')
  if (plan.endPointId && plan.pointIds[plan.pointIds.length - 1] !== plan.endPointId) throw new Error('Das gewählte Ziel muss am Ende der Perlenkette stehen.')
  if (plan.startPointId && plan.startPointId === plan.endPointId) throw new Error('Start und festes Ziel müssen verschieden sein.')
}

export async function savePearlChain(tripId: string, plan: PearlChainPlan, database = db) {
  return database.transaction('rw', [database.trips, database.routepoints], async () => {
    await requireTrip(tripId, database)
    validateEndpoints(plan)
    const points = await orderedPoints(tripId, plan.pointIds, database)
    previewDays(points, plan.cutAfterPointIds, plan.options)
    await database.trips.update(tripId, { pearlChain: plan })
  })
}

export async function adoptPearlChain(tripId: string, plan: PearlChainPlan, expectedStages: Stage[], replaceConfirmed: boolean, database = db) {
  return database.transaction('rw', [database.trips, database.routepoints, database.stages, database.accommodations], async () => {
    const trip = await requireTrip(tripId, database)
    const current = await database.stages.where('tripId').equals(tripId).toArray()
    if (current.length !== expectedStages.length || current.some((stage) => JSON.stringify(stage) !== JSON.stringify(expectedStages.find((expected) => expected.id === stage.id)))) {
      throw new Error('Die vorhandenen Etappen wurden zwischenzeitlich geändert. Bitte Vorschau neu öffnen und erneut bestätigen.')
    }
    if (current.length && !replaceConfirmed) throw new Error('Das Ersetzen vorhandener Etappen muss ausdrücklich bestätigt werden.')
    validateEndpoints(plan)
    const points = await orderedPoints(tripId, plan.pointIds, database)
    if (!points.length) throw new Error('Mindestens ein Ziel für die neuen Etappen auswählen.')
    const days = previewDays(points, plan.cutAfterPointIds, plan.options)
    const stays: Accommodation[] = [points[0]!, ...days.map((day) => day.end)].map((point, index) => ({
      id: crypto.randomUUID(), tripId, name: index ? `Ende Tag ${index} – ${point.name} (Platzhalter)` : `Reisestart – ${point.name} (Platzhalter)`,
      type: 'other', address: `Unterkunft bei ${point.name} noch auswählen.`, lat: point.lat, lon: point.lon,
      status: 'idea', notes: 'Automatischer Planungsplatzhalter, keine Buchung. Position entspricht dem Etappenziel, nicht einer echten Unterkunft.',
    }))
    const stages: Stage[] = days.map((day, index) => ({
      id: crypto.randomUUID(), tripId, dayNumber: index + 1, date: addCalendarDays(trip.startDate, index),
      title: `${day.start.name} → ${day.end.name}`, type: 'tour',
      startAccommodationId: stays[index]!.id, endAccommodationId: stays[index + 1]!.id,
      departureTime: plan.options.departureTime, sunsetTime: plan.options.sunsetTime,
      averageSpeedKmh: plan.options.averageSpeedKmh, estimatedDistanceKm: day.distanceKm,
      routepointIds: day.points.map((point) => point.id),
      notes: `Perlenketten-Schätzung: Luftlinie × 1,35, keine berechnete Straßenroute. Wunsch-Puffer vor Sonnenuntergang: ${plan.options.sunsetBufferMinutes} Min. Die Verbindung vom vorherigen Tagesziel zählt zu diesem Tag; dessen Aufenthalt wird nicht erneut gezählt.${day.warnings.length ? ` Achtung: ${day.warnings.join(' ')}` : ''}`,
    }))
    await database.accommodations.bulkAdd(stays)
    await database.stages.bulkDelete(current.map((stage) => stage.id))
    await database.stages.bulkAdd(stages)
    const lastDate = stages[stages.length - 1]!.date
    await database.trips.update(tripId, { pearlChain: plan, endDate: lastDate > trip.endDate ? lastDate : trip.endDate })
    return stages
  })
}
