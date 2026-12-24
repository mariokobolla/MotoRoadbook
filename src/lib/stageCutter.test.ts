import { describe, expect, it } from 'vitest'
import { addCalendarDays, automaticCuts, previewDays } from './stageCutter'
import { estimatedRoadKm } from './geo'
import type { Routepoint, StageCuttingOptions } from '../types/tour'

const point = (id: string, lon: number, stayMinutes = 0): Routepoint => ({ id, tripId: 'trip', name: id, category: 'other', lat: 0, lon, stayMinutes, description: '', links: [] })
const options: StageCuttingOptions = { mode: 'distance', maxKm: 200, maxDrivingMinutes: 240, averageSpeedKmh: 60, departureTime: '09:00', sunsetTime: '18:00', sunsetBufferMinutes: 30 }
const points = [point('a', 0, 10), point('b', 0.1, 20), point('c', 0.2, 30)]
const legKm = estimatedRoadKm(points[0]!, points[1]!)

describe('day cutter', () => {
  it('cuts at kilometer thresholds, preserving every leg and counting each stay once', () => {
    const cuts = automaticCuts(points, { ...options, maxKm: legKm })
    expect(cuts).toEqual(['b'])
    const days = previewDays(points, cuts, { ...options, maxKm: legKm })
    expect(days.map((day) => day.points.map((item) => item.id))).toEqual([['a', 'b'], ['c']])
    expect(days[1]?.start.id).toBe('b')
    expect(days[1]?.end.id).toBe('c')
    expect(days.reduce((sum, day) => sum + day.distanceKm, 0)).toBeCloseTo(legKm * 2, 10)
    expect(days.reduce((sum, day) => sum + day.stopMinutes, 0)).toBe(60)
    expect(days[0]?.arrivalMinutes).toBe(540 + Math.ceil(legKm + 30))
    expect(days.every((day) => !day.warnings.length)).toBe(true)
  })
  it('supports pure riding-time limits and manual cuts independently of kilometer limits', () => {
    expect(automaticCuts(points, { ...options, mode: 'drivingTime', maxDrivingMinutes: legKm })).toEqual(['b'])
    const days = previewDays(points, ['a'], options)
    expect(days.map((day) => day.distanceKm)).toEqual([0, legKm * 2])
    expect(days.map((day) => day.stopMinutes)).toEqual([10, 50])
  })
  it('uses stays for daylight cuts, honors exact requested buffer and always warns below 30 minutes', () => {
    const pauses = [point('a', 0, 30), point('b', 0, 30), point('c', 0, 30)]
    const late = { ...options, departureTime: '17:00', sunsetTime: '18:00' }
    expect(automaticCuts(pauses, late)).toEqual(['a', 'b'])
    expect(previewDays(pauses, ['a', 'b'], late).every((day) => day.daylightBufferMinutes === 30 && !day.warnings.length)).toBe(true)
    const short = previewDays([point('a', 0, 31)], [], { ...late, sunsetBufferMinutes: 0 })[0]!
    expect(short.daylightBufferMinutes).toBe(29)
    expect(short.warnings).toContain('Weniger als 30 Minuten Tageslicht-Puffer!')
    expect(previewDays([point('a', 0, 70)], [], late)[0]?.warnings).toContain('Ankunft bei oder nach Sonnenuntergang!')
  })
  it('preserves impossible long legs with explicit warnings instead of dropping points or looping', () => {
    const opts = { ...options, maxKm: legKm / 2 }
    const cuts = automaticCuts(points, opts)
    expect(cuts).toEqual(['a', 'b'])
    const days = previewDays(points, cuts, opts)
    expect(days).toHaveLength(3)
    expect(days.flatMap((day) => day.points.map((item) => item.id))).toEqual(['a', 'b', 'c'])
    expect(days[1]?.warnings).toContain('Kilometer-Richtwert überschritten.')
    expect(days[2]?.warnings).toContain('Kilometer-Richtwert überschritten.')
    const night = previewDays([point('night', 0, 300)], [], { ...options, departureTime: '20:00', sunsetTime: '21:00' })[0]!
    expect(night.arrivalMinutes).toBe(1500)
    expect(night.warnings).toContain('Ankunft bei oder nach Sonnenuntergang!')
  })
  it('handles empty/singleton lists and rejects invalid cuts, options or visits', () => {
    expect(previewDays([], [], options)).toEqual([])
    expect(automaticCuts([points[0]!], options)).toEqual([])
    expect(previewDays([points[0]!], [], options)[0]?.stopMinutes).toBe(10)
    for (const cuts of [['c'], ['missing'], ['a', 'a']]) expect(() => previewDays(points, cuts, options)).toThrow(/Schnittmarken/)
    expect(() => automaticCuts(points, { ...options, averageSpeedKmh: 0 })).toThrow(/geschwindigkeit/i)
    expect(() => automaticCuts(points, { ...options, sunsetTime: '08:00' })).toThrow(/Puffer/)
    expect(() => previewDays([{ ...points[0]!, stayMinutes: -1 }], [], options)).toThrow(/Verweildauern/)
    expect(() => previewDays([points[0]!, { ...points[1]!, tripId: 'other' }], [], options)).toThrow(/selben Reise/)
  })
  it('advances calendar dates across leap days and DST without UTC date shifts', () => {
    expect(addCalendarDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addCalendarDays('2026-03-28', 2)).toBe('2026-03-30')
    expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(() => addCalendarDays('2026-02-30', 1)).toThrow(/ungültig/)
    expect(() => addCalendarDays('9999-12-31', 1)).toThrow(/Kalenderbereich/)
  })
})
