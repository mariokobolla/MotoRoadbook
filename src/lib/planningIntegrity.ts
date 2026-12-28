import type { Accommodation, Routepoint, Stage, Trip } from '../types/tour'
import { expandRoundtrip, previewDays } from './stageCutter'

export function assertTripPlan(trip: Trip, stages: Stage[], points: Routepoint[], stays: Accommodation[]) {
  const pointIds = new Set(points.filter((point) => point.tripId === trip.id).map((point) => point.id))
  const stayIds = new Set(stays.filter((stay) => stay.tripId === trip.id).map((stay) => stay.id))
  const days = new Set<number>()
  for (const stage of stages.filter((stage) => stage.tripId === trip.id)) {
    if (days.has(stage.dayNumber)) throw new Error('Tag-Nummern müssen innerhalb einer Reise eindeutig sein.')
    days.add(stage.dayNumber)
    for (const id of stage.routepointIds) if (!pointIds.has(id)) throw new Error(`Etappe ${stage.title}: Ziel ${id} fehlt oder gehört zu einer anderen Reise.`)
    for (const id of [stage.startAccommodationId, stage.endAccommodationId]) if (id !== undefined && !stayIds.has(id)) throw new Error(`Etappe ${stage.title}: Unterkunft fehlt oder gehört zu einer anderen Reise.`)
    if (stage.polarstepsDraft?.selectedPointIds.some((id) => !stage.routepointIds.includes(id))) throw new Error(`Etappe ${stage.title}: Story-Auswahl enthält nicht zugeordnete Ziele.`)
  }
  if (trip.pearlChain) {
    const plan = trip.pearlChain
    const selected = plan.pointIds.map((id) => {
      const point = points.find((point) => point.id === id && point.tripId === trip.id)
      if (!point) throw new Error('Eine Perlenkette verweist auf fehlende oder fremde Ziele.')
      return point
    })
    previewDays(expandRoundtrip(selected, !!plan.roundtripToStart), plan.cutAfterPointIds, plan.options, plan.streetRouting)
    if ((plan.startPointId && plan.startPointId !== plan.pointIds[0]) || (plan.endPointId && plan.endPointId !== plan.pointIds.at(-1)) || (plan.startPointId && plan.startPointId === plan.endPointId)) throw new Error('Ungültige Start-/Zielzuordnung in der Perlenkette.')
  }
}
