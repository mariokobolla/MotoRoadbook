import type { Routepoint, Stage } from '../types/tour'
import { drivingMinutes, stagePoints } from './format'

type Unavailable = { status: 'unavailable'; reason: string }
type Arrival = { status: 'available'; arrivalMinutes: number; stopMinutes: number; drivingMinutes: number }
export type SunsetCheck = Unavailable | {
  status: 'safe' | 'warning'
  arrivalMinutes: number
  sunsetMinutes: number
  bufferMinutes: number
}

export function timeMinutes(time: string | undefined) {
  if (!time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return undefined
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
}

export function calculateArrival(stage: Stage, points: Routepoint[]): Arrival | Unavailable {
  const departure = timeMinutes(stage.departureTime)
  if (departure === undefined) return { status: 'unavailable', reason: 'Abfahrtszeit fehlt oder ist ungültig.' }
  const driving = drivingMinutes(stage)
  if (!Number.isFinite(stage.estimatedDistanceKm) || stage.estimatedDistanceKm < 0 ||
      !Number.isFinite(stage.averageSpeedKmh) || stage.averageSpeedKmh < 0 ||
      driving === undefined || !Number.isFinite(driving)) {
    return { status: 'unavailable', reason: 'Distanz oder Durchschnittsgeschwindigkeit ist ungültig.' }
  }
  const stops = stagePoints(stage, points)
  if (stops.length !== stage.routepointIds.length || stops.some((point) => point.tripId !== stage.tripId || !Number.isFinite(point.stayMinutes) || point.stayMinutes < 0)) {
    return { status: 'unavailable', reason: 'Routenpunkte oder gültige Verweildauern fehlen.' }
  }
  const stopMinutes = stops.reduce((total, point) => total + point.stayMinutes, 0)
  return { status: 'available', arrivalMinutes: departure + Math.ceil(driving + stopMinutes), stopMinutes, drivingMinutes: driving }
}

export function checkSunset(stage: Stage, points: Routepoint[]): SunsetCheck {
  const arrival = calculateArrival(stage, points)
  if (arrival.status === 'unavailable') return arrival
  const sunset = timeMinutes(stage.sunsetTime)
  if (sunset === undefined) return { status: 'unavailable', reason: 'Sonnenuntergangszeit fehlt oder ist ungültig.' }
  const bufferMinutes = sunset - arrival.arrivalMinutes
  return { status: bufferMinutes < 30 ? 'warning' : 'safe', arrivalMinutes: arrival.arrivalMinutes, sunsetMinutes: sunset, bufferMinutes }
}

export function formatArrivalTime(minutes: number) {
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor(minutes % 1440 / 60).toString().padStart(2, '0')
  const rest = (minutes % 60).toString().padStart(2, '0')
  return `${hours}:${rest}${days ? ` (+${days} ${days === 1 ? 'Tag' : 'Tage'})` : ''}`
}
