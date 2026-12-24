import { describe, expect, it } from 'vitest'
import { seedStages, seedRoutepoints } from '../db/seed'
import { drivingMinutes, formatDate, formatKm, formatMinutes, stagePoints } from './format'

describe('stage planning', () => {
  it('formats all kilometers in German with at most one decimal without changing the source precision', () => {
    expect([267.490149, 402.449, 200, 0, 1234.56, 999.96].map(formatKm)).toEqual(['267,5', '402,4', '200', '0', '1.234,6', '1.000'])
    expect(() => formatKm(NaN)).toThrow(/Kilometer/)
    expect(() => formatKm(-1)).toThrow(/Kilometer/)
  })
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
