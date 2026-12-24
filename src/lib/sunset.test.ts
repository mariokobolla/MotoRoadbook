import { describe, expect, it } from 'vitest'
import { seedRoutepoints, seedStages } from '../db/seed'
import { calculateArrival, checkSunset, formatArrivalTime } from './sunset'

const stage = { ...seedStages[0]!, departureTime: '15:00', sunsetTime: '18:30', estimatedDistanceKm: 120, averageSpeedKmh: 60, routepointIds: ['point-stari-most'] }

describe('sunset check', () => {
  it('includes all stays and accepts exactly 30 minutes of daylight buffer', () => {
    expect(checkSunset(stage, seedRoutepoints)).toEqual({ status: 'safe', arrivalMinutes: 1080, sunsetMinutes: 1110, bufferMinutes: 30 })
  })

  it.each([
    ['15:01', 29],
    ['15:30', 0],
    ['16:00', -30],
  ])('warns for departure %s with %i minutes of buffer', (departureTime, bufferMinutes) => {
    expect(checkSunset({ ...stage, departureTime }, seedRoutepoints)).toMatchObject({ status: 'warning', bufferMinutes })
  })

  it('does not wrap an arrival after midnight back into the previous day', () => {
    const result = checkSunset({ ...stage, departureTime: '23:00' }, seedRoutepoints)
    expect(result).toMatchObject({ status: 'warning', arrivalMinutes: 1560 })
    expect(formatArrivalTime(1560)).toBe('02:00 (+1 Tag)')
  })

  it('rounds fractional travel minutes up for a conservative buffer', () => {
    expect(checkSunset({ ...stage, estimatedDistanceKm: 120.1 }, seedRoutepoints))
      .toMatchObject({ status: 'warning', bufferMinutes: 29 })
  })

  it('reports incomplete or invalid data rather than a reassuring result', () => {
    expect(checkSunset({ ...stage, sunsetTime: '25:01' }, seedRoutepoints).status).toBe('unavailable')
    expect(checkSunset({ ...stage, departureTime: '' }, seedRoutepoints).status).toBe('unavailable')
    expect(checkSunset({ ...stage, averageSpeedKmh: 0 }, seedRoutepoints).status).toBe('unavailable')
    expect(checkSunset(stage, []).status).toBe('unavailable')
    expect(checkSunset(stage, seedRoutepoints.map((point) => ({ ...point, stayMinutes: -1 }))).status).toBe('unavailable')
    expect(calculateArrival({ ...stage, estimatedDistanceKm: Number.NaN }, seedRoutepoints).status).toBe('unavailable')
  })
})
