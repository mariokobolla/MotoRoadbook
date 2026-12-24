import { describe, expect, it } from 'vitest'
import { averageSpeedFromDuration, parseDrivingDuration } from './drivingTime'
import { drivingMinutes } from './format'
import { seedStages } from '../db/seed'

describe('pure Kurviger driving duration', () => {
  it('derives an unrounded average from elapsed HH:MM, including durations longer than a day', () => {
    expect(parseDrivingDuration(' 05:20 ')).toBe(320)
    expect(parseDrivingDuration('25:10')).toBe(1510)
    expect(averageSpeedFromDuration(240, '05:20')).toBe(45)
    const speed = averageSpeedFromDuration(100.2, '05:20')
    expect(100.2 / speed * 60).toBeGreaterThan(320)
    expect(drivingMinutes({ ...seedStages[0]!, estimatedDistanceKm: 100.2, averageSpeedKmh: speed })).toBe(320)
  })
  it('rejects invalid/zero durations and impossible distances rather than producing a misleading speed', () => {
    for (const input of ['', '00:00', '05:60', '-1:20', '5:2', '05.20', '01:00:00', '1e2:00']) expect(() => parseDrivingDuration(input)).toThrow()
    for (const distance of [0, -1, NaN, Infinity]) expect(() => averageSpeedFromDuration(distance, '05:20')).toThrow(/Distanz/)
  })
})
