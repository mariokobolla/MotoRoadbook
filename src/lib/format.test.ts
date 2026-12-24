import { describe, expect, it } from 'vitest'
import { seedStages, seedRoutepoints } from '../db/seed'
import { drivingMinutes, formatDate, formatMinutes, stagePoints } from './format'

describe('stage planning', () => {
  it('retains the planned point order rather than the database order', () => {
    expect(stagePoints(seedStages[0]!, seedRoutepoints).map((point) => point.id))
      .toEqual(['point-blagaj', 'point-stari-most'])
  })

  it('handles rest days and unknown driving times without dividing by zero', () => {
    expect(drivingMinutes(seedStages[6]!)).toBe(0)
    expect(drivingMinutes({ ...seedStages[0]!, averageSpeedKmh: 0 })).toBeUndefined()
    expect(drivingMinutes(seedStages[0]!)).toBeCloseTo(193.333)
    expect(formatMinutes(119.6)).toBe('2 Std.')
  })

  it('formats calendar dates without shifting the travel day', () => {
    expect(formatDate('2026-09-21', { day: 'numeric', month: 'long', year: 'numeric' }))
      .toBe('21. September 2026')
  })
})
