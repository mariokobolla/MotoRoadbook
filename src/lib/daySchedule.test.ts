import { describe, expect, it } from 'vitest'
import type { Accommodation, Routepoint, Stage } from '../types/tour'
import { buildDaySchedule, defaultDayRules, parseDayRules } from './daySchedule'
import { trackDistanceKm } from './geo'
import { averageSpeedFromDuration } from './drivingTime'
import { checkSunset } from './sunset'

const stage: Stage = { id: 'day', tripId: 'trip', dayNumber: 1, date: '2027-05-01', title: 'Taktung', type: 'tour', startAccommodationId: 'start', endAccommodationId: 'end', departureTime: '08:00', averageSpeedKmh: 60, estimatedDistanceKm: 600, routepointIds: [], notes: '' }
const stays: Accommodation[] = [
  { id: 'start', tripId: 'trip', name: 'Start', type: 'hotel', address: '', lat: 0, lon: 0, status: 'idea', notes: '' },
  { id: 'end', tripId: 'trip', name: 'Ziel', type: 'hotel', address: '', lat: 0, lon: 10, status: 'idea', notes: '' },
]
const stop: Routepoint = { id: 'pause', tripId: 'trip', name: 'Vorhandene Pause', category: 'food', lat: 0, lon: 2, stayMinutes: 30, description: '', links: [] }
describe('10 / 12 / 14 / 18 daily schedule', () => {
  it('uses the exact calibrated driving duration for anchors, the 18:00 deadline and sunset, adding stays separately', () => {
    const calibrated = { ...stage, departureTime: '12:40', sunsetTime: '18:30', estimatedDistanceKm: 100.2, averageSpeedKmh: averageSpeedFromDuration(100.2, '05:20') }
    const schedule = buildDaySchedule(calibrated, [], stays)
    if (schedule.status !== 'available') throw new Error(schedule.reason)
    expect(schedule.arrivalMinutes).toBe(18 * 60)
    expect(schedule.lateMinutes).toBe(0)
    expect(schedule.anchors[2]?.position?.lon).toBeCloseTo(2.5)
    expect(checkSunset(calibrated, [])).toMatchObject({ status: 'safe', bufferMinutes: 30 })
    const withStop = { ...calibrated, routepointIds: [stop.id] }
    expect(buildDaySchedule(withStop, [stop], stays)).toMatchObject({ arrivalMinutes: 18 * 60 + 30, lateMinutes: 30 })
    expect(checkSunset(withStop, [stop])).toMatchObject({ status: 'warning', bufferMinutes: 0 })
  })
  it('places pause windows along the chain and does not invent extra breaks or a late arrival at exactly 18:00', () => {
    const schedule = buildDaySchedule(stage, [], stays)
    expect(schedule.status).toBe('available')
    if (schedule.status !== 'available') throw new Error(schedule.reason)
    expect(schedule.arrivalMinutes).toBe(18 * 60)
    expect(schedule.lateMinutes).toBe(0)
    expect(schedule.anchors.map((anchor) => anchor.time)).toEqual(['10:00', '12:00', '14:00'])
    expect(schedule.anchors.map((anchor) => anchor.position?.lon)).toEqual([2, 4, 6])
    expect(schedule.fuelPosition).toEqual({ lat: 0, lon: 10 })
  })
  it('includes existing stay durations, identifies an anchor during a stop and warns after the chosen deadline', () => {
    const schedule = buildDaySchedule({ ...stage, routepointIds: [stop.id] }, [stop], stays)
    if (schedule.status !== 'available') throw new Error(schedule.reason)
    expect(schedule.arrivalMinutes).toBe(18 * 60 + 30)
    expect(schedule.lateMinutes).toBe(30)
    expect(schedule.anchors[0]).toMatchObject({ atStop: stop.name, position: { lat: 0, lon: 2 } })
    expect(schedule.anchors[1]?.position?.lon).toBeCloseTo(3.5)
    const earlier = buildDaySchedule({ ...stage, dayRules: { ...defaultDayRules(), latestArrival: '17:00', eveningFuelStop: false } }, [], stays)
    if (earlier.status !== 'available') throw new Error(earlier.reason)
    expect(earlier.lateMinutes).toBe(60); expect(earlier.fuelPosition).toBeUndefined()
  })
  it('interpolates within GPX segments, never across recording gaps, and maps sparse-segment stops to their interior', () => {
    const segments = [[{ lat: 0, lon: 0 }, { lat: 0, lon: 2 }], [{ lat: 0, lon: 8 }, { lat: 0, lon: 10 }]]
    const distance = trackDistanceKm(segments)
    const tracked = { ...stage, estimatedDistanceKm: distance, averageSpeedKmh: distance / 4, importedTrack: { name: 'GPX', source: 'track' as const, segments, distanceKm: distance, importedAt: '2026-12-24T12:00:00Z' } }
    const schedule = buildDaySchedule(tracked, [], [])
    if (schedule.status !== 'available') throw new Error(schedule.reason)
    expect(schedule.anchors[0]?.position?.lon).toBeCloseTo(2)
    expect(schedule.anchors[1]?.position?.lon).toBeCloseTo(10)
    expect(schedule.anchors[2]?.position).toBeUndefined()
    const withStop = buildDaySchedule({ ...tracked, importedTrack: { ...tracked.importedTrack, segments: [[{ lat: 0, lon: 0 }, { lat: 0, lon: 10 }]] }, routepointIds: [stop.id] }, [stop], [])
    if (withStop.status !== 'available') throw new Error(withStop.reason)
    expect(withStop.anchors[0]?.position?.lon).toBeCloseTo(3.75)
  })
  it('does not fabricate coordinates outside travel time, without endpoints, or for ferry/rest days and off-track goals', () => {
    const short = buildDaySchedule({ ...stage, departureTime: '11:00', estimatedDistanceKm: 60 }, [], stays)
    expect(short.anchors[0]?.reason).toContain('Vor')
    expect(short.anchors[2]?.reason).toContain('Nach')
    expect(buildDaySchedule(stage, [], []).anchors[0]?.reason).toContain('Unterkunft')
    expect(buildDaySchedule({ ...stage, type: 'ferry' }, [], stays).anchors[0]?.reason).toContain('Fährtagen')
    const far = buildDaySchedule({ ...stage, routepointIds: ['far'], importedTrack: { name: 'Spur', source: 'track', segments: [[{ lat: 0, lon: 0 }, { lat: 0, lon: 10 }]], distanceKm: 1000, importedAt: '2026-12-24T12:00:00Z' } }, [{ ...stop, id: 'far', lat: 40 }], stays)
    expect(far.anchors[0]?.reason).toContain('abseits')
    const missingDeparture = { ...stage }; delete missingDeparture.departureTime
    expect(buildDaySchedule(missingDeparture, [], stays).status).toBe('unavailable')
    expect(() => parseDayRules({ ...defaultDayRules(), pauseTimes: { coffee: '14:00', lunch: '12:00', afternoon: '10:00' } })).toThrow(/aufsteigend/)
    expect(() => parseDayRules({ ...defaultDayRules(), latestArrival: '25:00' })).toThrow(/HH:mm/)
  })
})
