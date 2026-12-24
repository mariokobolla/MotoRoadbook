import type { AccommodationType, BookingStatus, Routepoint, RoutepointCategory, Stage, StageType } from '../types/tour'

export const bookingStatusLabels: Record<BookingStatus, string> = { idea: 'Idee · nicht gebucht', booked: 'Gebucht', paid: 'Bezahlt' }
export const accommodationTypeLabels: Record<AccommodationType, string> = { hotel: 'Hotel', apartment: 'Apartment', camping: 'Camping', other: 'Sonstiges' }

const distanceFormatter = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })
export function formatKm(distance: number) {
  if (!Number.isFinite(distance) || distance < 0) throw new Error('Die Kilometer müssen eine endliche, nichtnegative Zahl sein.')
  return distanceFormatter.format(distance)
}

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
  const minutes = stage.estimatedDistanceKm / stage.averageSpeedKmh * 60
  const nearest = Math.round(minutes)
  // Avoid adding a minute when reversing a duration-derived speed with floating-point noise.
  return Math.abs(minutes - nearest) <= Number.EPSILON * Math.max(1, Math.abs(minutes)) * 8 ? nearest : minutes
}

export function stagePoints(stage: Stage, points: Routepoint[]) {
  const byId = new Map(points.map((point) => [point.id, point]))
  return stage.routepointIds.flatMap((id) => {
    const point = byId.get(id)
    return point ? [point] : []
  })
}
