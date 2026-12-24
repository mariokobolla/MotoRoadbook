import type { Routepoint, RoutepointCategory, Stage, StageType } from '../types/tour'

export const stageLabels: Record<StageType, string> = {
  tour: 'Motorradtour',
  ferry: 'Fähre',
  rest: 'Ruhetag',
  roundtrip: 'Rundtour',
}

export const categoryLabels: Record<RoutepointCategory, string> = {
  sight: 'Sehenswert',
  pass: 'Pass & Panorama',
  fuel: 'Tankstopp',
  food: 'Essen & Trinken',
  ferry: 'Fähre',
  accommodation: 'Unterkunft',
  other: 'Sonstiges',
}

export function formatDate(date: string, options: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short' }) {
  return new Intl.DateTimeFormat('de-DE', options).format(new Date(`${date}T12:00:00`))
}

export function formatMinutes(minutes: number) {
  const rounded = Math.round(minutes)
  const hours = Math.floor(rounded / 60)
  const rest = rounded % 60
  return hours ? `${hours} Std.${rest ? ` ${rest} Min.` : ''}` : `${rest} Min.`
}

export function drivingMinutes(stage: Stage): number | undefined {
  if (stage.type === 'rest' || stage.estimatedDistanceKm === 0) return 0
  if (stage.averageSpeedKmh <= 0) return undefined
  return stage.estimatedDistanceKm / stage.averageSpeedKmh * 60
}

export function stagePoints(stage: Stage, points: Routepoint[]) {
  const byId = new Map(points.map((point) => [point.id, point]))
  return stage.routepointIds.flatMap((id) => {
    const point = byId.get(id)
    return point ? [point] : []
  })
}
